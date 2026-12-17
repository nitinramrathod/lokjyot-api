const { GoogleGenAI } = require('@google/genai');
const { transliterateSlug } = require('../utils/helper/slugify');

const CONTENT_LIMITS = {
  news: 10,
  article: 10,
  category: 50,
  tag: 50,
  faq: 50,
};

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
const DEFAULT_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 90000;

function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'Gemini API key is not configured on the server. Set GEMINI_API_KEY in the backend environment.'
    );
    err.statusCode = 503;
    throw err;
  }
  return {
    apiKey,
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  };
}

function createClient() {
  const { apiKey } = getGeminiConfig();
  return new GoogleGenAI({ apiKey });
}

function withTimeout(promise, ms) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`AI request timed out after ${Math.round(ms / 1000)}s.`);
      err.statusCode = 504;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function isRetryableError(error) {
  const status = error?.status || error?.statusCode;
  const msg = String(error?.message || '').toLowerCase();
  if (status === 429 || status === 503 || status === 502) return true;
  if (msg.includes('rate limit') || msg.includes('quota') || msg.includes('resource_exhausted')) {
    return true;
  }
  if (msg.includes('econnreset') || msg.includes('etimedout') || msg.includes('temporarily')) {
    return true;
  }
  return false;
}

function normalizeGeminiError(error) {
  const status = error?.status || error?.statusCode;
  const msg = String(error?.message || '');
  const lower = msg.toLowerCase();

  if (status === 503 && lower.includes('not configured')) {
    return error;
  }
  if (status === 401 || status === 403 || lower.includes('api key not valid')) {
    const err = new Error('Gemini API authentication failed. Please verify the backend GEMINI_API_KEY.');
    err.statusCode = 502;
    return err;
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    console.error('[Gemini 429/Quota]', msg);
    if (lower.includes('limit: 0')) {
      const err = new Error(
        'Gemini API quota is 0 for the selected model/feature on this key. Enable Pay-as-you-go billing in Google AI Studio or check GEMINI_MODEL.'
      );
      err.statusCode = 429;
      return err;
    }
    const err = new Error(
      'Gemini API rate limit or quota reached. Please wait a moment and try again.'
    );
    err.statusCode = 429;
    return err;
  }
  if (status === 504 || lower.includes('timed out')) {
    const err = new Error('Gemini AI request timed out. Try reducing the quantity or simplifying the prompt.');
    err.statusCode = 504;
    return err;
  }
  const err = new Error(msg || 'Gemini AI service encountered a temporary error.');
  err.statusCode = status && status >= 400 && status < 600 ? status : 502;
  return err;
}

async function callGeminiWithRetry(fn, maxRetries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const { timeoutMs } = getGeminiConfig();
      return await withTimeout(fn(), timeoutMs);
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isRetryableError(err)) {
        const delayMs = 1500 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw normalizeGeminiError(err);
    }
  }
  throw normalizeGeminiError(lastErr);
}

async function callGeminiWithFallback(buildRequestFn) {
  const { model } = getGeminiConfig();
  const modelsToTry = [model, ...FALLBACK_MODELS.filter((m) => m !== model)];
  let lastErr;

  for (const m of modelsToTry) {
    try {
      return await callGeminiWithRetry(() => buildRequestFn(m));
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const shouldTryNextModel =
        err?.statusCode === 429 ||
        err?.statusCode === 404 ||
        msg.includes('quota') ||
        msg.includes('not found');
      if (!shouldTryNextModel) throw err;
    }
  }
  throw lastErr;
}

async function generateWithGroundingFallback(ai, contents, { useSearch = false, temperature = 0.3 } = {}) {
  try {
    return await callGeminiWithFallback((activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents,
        config: {
          tools: useSearch ? [{ googleSearch: {} }] : undefined,
          temperature,
        },
      })
    );
  } catch (err) {
    if (useSearch && err?.statusCode === 429) {
      return callGeminiWithFallback((activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents,
          config: { temperature },
        })
      );
    }
    throw err;
  }
}

function extractJsonFromText(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // Strip ```json ... ``` fences if present
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch {
    // Try finding the first { ... } or [ ... ] block
    const firstBrace = candidate.indexOf('{');
    const firstBracket = candidate.indexOf('[');
    let start = -1;
    let end = -1;
    if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      start = firstBrace;
      end = candidate.lastIndexOf('}');
    } else if (firstBracket !== -1) {
      start = firstBracket;
      end = candidate.lastIndexOf(']');
    }
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractGroundingSources(response) {
  const candidate = response?.candidates?.[0];
  const metadata = candidate?.groundingMetadata;
  if (!metadata) return [];

  const chunks = Array.isArray(metadata.groundingChunks) ? metadata.groundingChunks : [];
  const sources = [];
  const seen = new Set();

  for (const chunk of chunks) {
    const web = chunk?.web;
    if (web?.uri && !seen.has(web.uri)) {
      seen.add(web.uri);
      sources.push({
        title: web.title || 'Web Source',
        url: web.uri,
        publisher: web.title || '',
        publishedAt: '',
      });
    }
  }
  return sources;
}

function stripHtmlToPlainText(html = '') {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function getLanguageInstruction(language = 'Marathi') {
  if (language === 'English') {
    return 'Write all generated output strictly in clear, natural English.';
  }
  if (language === 'Marathi + English') {
    return 'Write primarily in natural Marathi (Devanagari script) with helpful English terms/subheadings where appropriate.';
  }
  return 'Write all headlines, summaries, bodies, and output content strictly in natural, fluent Marathi (Devanagari script).';
}

/**
 * Step 4: Research real, verifiable news/information using Gemini + Google Search grounding.
 */
async function researchTopic({ description, contentType = 'news', count = 5, language = 'Marathi' }) {
  const ai = createClient();
  const { model } = getGeminiConfig();
  const todayStr = new Date().toISOString().split('T')[0];

  const prompt = `You are a senior news researcher for "Jalna Lokjyot", a credible regional and national news portal based in Jalna, Maharashtra, India.
Today's date is ${todayStr}.
Output Language Preference: ${language} (${getLanguageInstruction(language)})

Administrator's request (${contentType}, target count: ${count}):
"${description}"

Research Instructions:
1. Use Google Search to find REAL, VERIFIABLE, RECENT news, official announcements, or factual information matching the request.
2. For local/district topics, prioritize authentic reporting from Jalna, Beed, Chhatrapati Sambhajinagar (Aurangabad), Parbhani, and other Maharashtra districts, including regional newspapers, local news portals, official district administration websites, and Maharashtra government press releases.
3. For Maharashtra, India, or International topics, use credible national/international news organizations and official government sources.
4. NEVER fabricate news, URLs, quotes, dates, or statistics.
5. Check publication dates and event dates carefully.
6. Distinguish each finding's classification: "original_reporting", "official_announcement", "opinion", "analysis", or "developing_news".
7. If any claim is unverified or still developing, set "needsVerification": true and explain why in "verificationNote".

Return ONLY valid JSON with this exact structure:
{
  "geographicScope": "Jalna | Marathwada | Maharashtra | India | International",
  "researchSummary": "Brief 2-3 sentence overview of what was found",
  "findings": [
    {
      "headline": "Factual topic/event headline",
      "summary": "Detailed factual summary of key verified facts, dates, figures, and context (3-5 sentences)",
      "keyFacts": ["Fact 1", "Fact 2", "Fact 3"],
      "location": "City/District, State",
      "publishedAt": "YYYY-MM-DD or approximate date if known",
      "classification": "original_reporting | official_announcement | opinion | analysis | developing_news",
      "needsVerification": false,
      "verificationNote": "",
      "sources": [
        {
          "title": "Source article or page title",
          "url": "https://...",
          "publisher": "Publisher name",
          "publishedAt": "Date string"
        }
      ]
    }
  ]
}`;

  const response = await generateWithGroundingFallback(ai, prompt, {
    useSearch: true,
    temperature: 0.2,
  });

  const parsed = extractJsonFromText(response.text) || {};
  const groundingSources = extractGroundingSources(response);
  const findings = Array.isArray(parsed.findings) ? parsed.findings : [];

  return {
    geographicScope: parsed.geographicScope || 'Maharashtra',
    researchSummary:
      parsed.researchSummary ||
      (findings.length
        ? `Researched ${findings.length} verifiable topic(s) for "${description.slice(0, 80)}".`
        : 'Research completed with Google Search grounding.'),
    findings,
    groundingSources,
    rawModel: model,
  };
}

/**
 * Generates a single News or Article item with >= 2,000 plain-text characters,
 * original human-journalist writing, and proper HTML structure.
 */
async function generateSingleNewsOrArticle({
  contentType,
  description,
  language = 'Marathi',
  finding,
  groundingSources,
  existingCategories,
  existingTags,
  index,
  total,
}) {
  const ai = createClient();
  const { model } = getGeminiConfig();
  const todayStr = new Date().toISOString().split('T')[0];

  const categoryNames = existingCategories.map((c) => c.name).slice(0, 60);
  const tagNames = existingTags.map((t) => t.name).slice(0, 80);

  const findingContext = finding
    ? `Focused Research Topic (${index + 1} of ${total}):
Headline: ${finding.headline || ''}
Summary: ${finding.summary || ''}
Key Facts: ${JSON.stringify(finding.keyFacts || [])}
Location: ${finding.location || ''}
Published Date: ${finding.publishedAt || todayStr}
Classification: ${finding.classification || 'original_reporting'}
Needs Verification: ${Boolean(finding.needsVerification)} (${finding.verificationNote || ''})
Sources: ${JSON.stringify(finding.sources || [])}`
    : `Topic Item ${index + 1} of ${total} for request: "${description}"`;

  const prompt = `You are a Senior Human Journalist and SEO Editor at "Jalna Lokjyot" (Maharashtra, India).
Today's date is ${todayStr}.
Write ONE original, publication-ready ${contentType === 'article' ? 'in-depth Feature Article' : 'News Report'} based on verified facts.
LANGUAGE REQUIREMENT: ${getLanguageInstruction(language)}

Administrator Request: "${description}"
${findingContext}
Additional Verified Grounding Sources: ${JSON.stringify((groundingSources || []).slice(0, 8))}

Existing Categories in Database (reuse one of these exact names if it fits): ${JSON.stringify(categoryNames)}
Existing Tags in Database (reuse matching exact names where relevant): ${JSON.stringify(tagNames)}

CRITICAL ORIGINALITY & COPYRIGHT RULES:
- NEVER copy-paste sentences or imitate the structure of any single source.
- Synthesize verified facts into completely original, natural, human-journalistic prose.
- Avoid robotic AI clichés ("In today's fast-paced world", "In conclusion", "It is worth noting", "delve into", etc.).
- NEVER fabricate quotes, statistics, or source URLs. If a fact is developing or uncertain, note it transparently in researchNotes.
- Match the language of the administrator's request (if the prompt is in Marathi, write in natural journalistic Marathi; if in English, write in clear Indian English).

STRICT LENGTH & STRUCTURE REQUIREMENTS:
- "long_description" MUST be valid semantic HTML using <h2>, <h3>, <p>, <ul>, <li>, <strong> tags.
- Plain-text length of "long_description" (excluding HTML tags) MUST be AT LEAST 2,200 characters and AT MOST 6,200 characters.
- Include:
  1. Strong, factual lead paragraph (who, what, when, where, why)
  2. Proper <h2> and <h3> subheadings
  3. Short, readable paragraphs + bullet points for key facts/highlights
  4. Relevant background context & local/citizen impact (especially for Jalna/Marathwada/Maharashtra)
  5. Official/government details where applicable
  6. Clear key takeaways

Return ONLY valid JSON with this exact schema:
{
  "name": "SEO-friendly headline (15-160 chars)",
  "slug": "clean-lowercase-hyphenated-roman-slug",
  "short_description": "Compelling 2-3 sentence excerpt (120-350 chars)",
  "long_description": "<h2>...</h2><p>...</p>...",
  "suggestedCategory": "Exact existing category name or a concise new category name",
  "suggestedTags": ["Tag 1", "Tag 2", "Tag 3", "Tag 4"],
  "seoTitle": "Unique SEO meta title (50-65 chars)",
  "seoDescription": "Unique SEO meta description (130-160 chars)",
  "entities": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "location": "City/District, State (e.g. Jalna, Maharashtra)",
  "taluka": "Taluka name if applicable, else empty string",
  "contentLabel": "news | opinion | press_release | fact_check",
  "sourceUrls": [
    { "title": "Source title", "url": "https://...", "publisher": "Publisher", "publishedAt": "Date" }
  ],
  "sourceInfo": "Formatted source attribution string",
  "researchNotes": "Editorial verification notes, classification (original reporting / official announcement / developing news), and any items flagged for admin review"
}`;

  const response = await generateWithGroundingFallback(ai, prompt, {
    useSearch: true,
    temperature: 0.45,
  });

  const parsed = extractJsonFromText(response.text);
  if (!parsed || !parsed.name || !parsed.long_description) {
    throw new Error(`Model returned incomplete ${contentType} JSON for item ${index + 1}.`);
  }

  const extraSources = extractGroundingSources(response);
  const mergedSources = [
    ...(Array.isArray(parsed.sourceUrls) ? parsed.sourceUrls : []),
    ...(Array.isArray(finding?.sources) ? finding.sources : []),
    ...extraSources,
  ].filter((s) => s && s.url);

  // Deduplicate sourceUrls by URL
  const uniqueSources = [];
  const seenUrls = new Set();
  for (const s of mergedSources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      uniqueSources.push({
        title: String(s.title || 'Source').slice(0, 200),
        url: String(s.url).trim(),
        publisher: String(s.publisher || '').slice(0, 120),
        publishedAt: String(s.publishedAt || '').slice(0, 60),
      });
    }
  }

  const plainLen = stripHtmlToPlainText(parsed.long_description).length;
  const cleanSlug = transliterateSlug(parsed.slug || parsed.name) || `ai-${Date.now()}-${index}`;

  return {
    name: String(parsed.name).trim().slice(0, 200),
    slug: cleanSlug,
    short_description: String(parsed.short_description || '').trim().slice(0, 1000),
    long_description: String(parsed.long_description).trim(),
    plainTextLength: plainLen,
    type: contentType,
    suggestedCategory: String(parsed.suggestedCategory || '').trim(),
    suggestedTags: Array.isArray(parsed.suggestedTags)
      ? parsed.suggestedTags.map((t) => String(t).trim()).filter(Boolean)
      : [],
    seoTitle: String(parsed.seoTitle || parsed.name).trim().slice(0, 160),
    seoDescription: String(parsed.seoDescription || parsed.short_description || '').trim().slice(0, 300),
    entities: Array.isArray(parsed.entities)
      ? parsed.entities.map((e) => String(e).trim()).filter(Boolean)
      : [],
    location: String(parsed.location || 'Jalna, Maharashtra').trim().slice(0, 100),
    taluka: String(parsed.taluka || '').trim().slice(0, 100),
    contentLabel: ['news', 'opinion', 'sponsored', 'press_release', 'fact_check'].includes(
      parsed.contentLabel
    )
      ? parsed.contentLabel
      : 'news',
    sourceUrls: uniqueSources,
    sourceInfo:
      String(parsed.sourceInfo || '').trim() ||
      uniqueSources.map((s) => `${s.publisher || s.title}: ${s.url}`).join(' | '),
    researchNotes: String(parsed.researchNotes || '').trim(),
  };
}

/**
 * Generates Categories, Tags, or FAQs in structured JSON, avoiding existing records.
 */
async function generateTaxonomyOrFaqs({
  contentType,
  description,
  language = 'Marathi',
  count,
  existingRecords = [],
  researchContext = null,
}) {
  const ai = createClient();
  const { model } = getGeminiConfig();

  const existingSummary = existingRecords.slice(0, 150);

  let schemaInstructions = '';
  if (contentType === 'category') {
    schemaInstructions = `Generate up to ${count} genuinely distinct, relevant news Categories for Jalna Lokjyot.
Do NOT generate irrelevant categories just to reach ${count}. Never duplicate existing categories (even by case, hyphenation, or singular/plural).
Existing categories: ${JSON.stringify(existingSummary)}
Return ONLY valid JSON:
{
  "items": [
    {
      "name": "Category Name (3-60 chars)",
      "slug": "category-slug",
      "description": "Clear 1-2 sentence editorial description",
      "seoTitle": "SEO title for category archive page",
      "seoDescription": "SEO meta description (120-160 chars)"
    }
  ]
}`;
  } else if (contentType === 'tag') {
    schemaInstructions = `Generate up to ${count} genuinely distinct, relevant news Tags for Jalna Lokjyot.
Do NOT generate irrelevant tags just to reach ${count}. Never duplicate existing tags (case-insensitive, hyphenated, or semantic equivalents).
Existing tags: ${JSON.stringify(existingSummary)}
Return ONLY valid JSON:
{
  "items": [
    {
      "name": "Tag Name (3-60 chars)",
      "slug": "tag-slug",
      "description": "Brief 1-sentence description of what stories use this tag"
    }
  ]
}`;
  } else if (contentType === 'faq') {
    schemaInstructions = `Generate up to ${count} helpful, accurate, SEO-friendly FAQs for website visitors.
Use simple, clear language. Never duplicate existing FAQ questions.
Existing FAQ questions: ${JSON.stringify(existingSummary)}
Return ONLY valid JSON:
{
  "items": [
    {
      "question": "Clear visitor question (10-300 chars)",
      "answer": "Accurate, helpful, detailed answer (40-1500 chars)",
      "category": "FAQ section category (e.g. General, Government Schemes, Agriculture, Jalna District, Editorial)"
    }
  ]
}`;
  }

  const prompt = `You are a Senior Content Strategist & SEO Specialist for "Jalna Lokjyot" (Maharashtra, India).
LANGUAGE REQUIREMENT: ${getLanguageInstruction(language)}
Administrator Request: "${description}"
${researchContext?.researchSummary ? `Research Context: ${researchContext.researchSummary}` : ''}

${schemaInstructions}`;

  const response = await generateWithGroundingFallback(ai, prompt, {
    useSearch: contentType === 'faq',
    temperature: 0.35,
  });

  const parsed = extractJsonFromText(response.text);
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

  return rawItems.slice(0, count).map((item, idx) => {
    if (contentType === 'faq') {
      return {
        question: String(item.question || '').trim(),
        answer: String(item.answer || '').trim(),
        category: String(item.category || 'General').trim(),
      };
    }
    const name = String(item.name || '').trim();
    return {
      name,
      slug: transliterateSlug(item.slug || name) || `${contentType}-${Date.now()}-${idx}`,
      description: String(item.description || '').trim(),
      ...(contentType === 'category'
        ? {
            seoTitle: String(item.seoTitle || name).trim(),
            seoDescription: String(item.seoDescription || item.description || '').trim(),
          }
        : {}),
    };
  });
}

/**
 * Orchestrates generation for any supported contentType with partial success handling.
 */
async function generateContentItems({
  contentType,
  description,
  count,
  language = 'Marathi',
  researchContext = null,
  existingCategories = [],
  existingTags = [],
  existingFaqs = [],
}) {
  const maxLimit = CONTENT_LIMITS[contentType];
  if (!maxLimit) {
    const err = new Error(`Unsupported content type: ${contentType}`);
    err.statusCode = 400;
    throw err;
  }

  const safeCount = Math.min(maxLimit, Math.max(1, Number(count) || 1));

  if (contentType === 'news' || contentType === 'article') {
    const findings = Array.isArray(researchContext?.findings) ? researchContext.findings : [];
    const groundingSources = Array.isArray(researchContext?.groundingSources)
      ? researchContext.groundingSources
      : [];

    const items = [];
    const failed = [];

    // Controlled concurrency of 2 to respect Gemini rate limits while keeping latency reasonable
    const concurrency = 2;
    let cursor = 0;

    async function worker() {
      while (cursor < safeCount) {
        const idx = cursor;
        cursor += 1;
        const finding = findings[idx] || findings[idx % Math.max(1, findings.length)] || null;
        try {
          const generated = await generateSingleNewsOrArticle({
            contentType,
            description,
            language,
            finding,
            groundingSources,
            existingCategories,
            existingTags,
            index: idx,
            total: safeCount,
          });
          items.push({ index: idx, ...generated });
        } catch (err) {
          failed.push({
            index: idx,
            headline: finding?.headline || `Item ${idx + 1}`,
            error: err.message || 'Generation failed',
          });
        }
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, safeCount) }, () => worker());
    await Promise.all(workers);

    items.sort((a, b) => a.index - b.index);
    return { items, failed, model: getGeminiConfig().model };
  }

  // Category, Tag, FAQ
  const existingNames =
    contentType === 'category'
      ? existingCategories.map((c) => c.name)
      : contentType === 'tag'
      ? existingTags.map((t) => t.name)
      : existingFaqs.map((f) => f.question);

  const items = await generateTaxonomyOrFaqs({
    contentType,
    description,
    language,
    count: safeCount,
    existingRecords: existingNames,
    researchContext,
  });

  return { items, failed: [], model: getGeminiConfig().model };
}

module.exports = {
  CONTENT_LIMITS,
  stripHtmlToPlainText,
  researchTopic,
  generateContentItems,
  generateSingleNewsOrArticle,
};
