const Category = require('../models/category.model');
const Tag = require('../models/tag.model');
const Faq = require('../models/faq.model');
const News = require('../models/news.model');
const { transliterateSlug } = require('../utils/helper/slugify');
const { stripHtmlToPlainText } = require('./gemini.service');

const MIN_ARTICLE_CHARS = 2000;
const MAX_ARTICLE_CHARS = 7000;

function normalizeText(value = '') {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[-_/.,:;!?'"()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompactKey(value = '') {
  return normalizeText(value).replace(/\s+/g, '');
}

function getWordSet(value = '') {
  return new Set(
    normalizeText(value)
      .split(' ')
      .filter((w) => w.length > 2)
  );
}

function jaccardSimilarity(a = '', b = '') {
  const setA = getWordSet(a);
  const setB = getWordSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function matchAgainstList(name = '', slug = '', existingList = []) {
  const normName = normalizeText(name);
  const compactKey = normalizeCompactKey(name);
  const targetSlug = transliterateSlug(slug || name);

  for (const item of existingList) {
    const itemNorm = normalizeText(item.name);
    const itemCompact = normalizeCompactKey(item.name);
    const itemSlug = item.slug || transliterateSlug(item.name);

    if (
      (normName && itemNorm === normName) ||
      (compactKey && itemCompact === compactKey) ||
      (targetSlug && itemSlug && itemSlug === targetSlug)
    ) {
      return {
        isDuplicate: true,
        matchedExisting: {
          _id: String(item._id),
          name: item.name,
          slug: itemSlug,
        },
        reason: `Matches existing record "${item.name}"`,
      };
    }
  }

  return { isDuplicate: false, matchedExisting: null, reason: '' };
}

function matchFaqAgainstList(question = '', existingFaqs = []) {
  const normQ = normalizeText(question);
  for (const faq of existingFaqs) {
    const existingNorm = normalizeText(faq.question);
    if (normQ && existingNorm === normQ) {
      return {
        isDuplicate: true,
        matchedExisting: { _id: String(faq._id), question: faq.question },
        reason: 'Exact duplicate of an existing FAQ question',
      };
    }
    if (jaccardSimilarity(question, faq.question) >= 0.85) {
      return {
        isDuplicate: true,
        matchedExisting: { _id: String(faq._id), question: faq.question },
        reason: `Very similar to existing FAQ: "${faq.question}"`,
      };
    }
  }
  return { isDuplicate: false, matchedExisting: null, reason: '' };
}

function matchNewsAgainstList(name = '', slug = '', existingNews = []) {
  const normName = normalizeText(name);
  const targetSlug = transliterateSlug(slug || name);

  for (const doc of existingNews) {
    const existingNorm = normalizeText(doc.name);
    const existingSlug = doc.slug || transliterateSlug(doc.name);
    if (targetSlug && existingSlug === targetSlug) {
      return {
        isDuplicate: true,
        matchedExisting: { _id: String(doc._id), name: doc.name, slug: doc.slug },
        reason: `Slug "${targetSlug}" already exists in database`,
      };
    }
    if (normName && existingNorm === normName) {
      return {
        isDuplicate: true,
        matchedExisting: { _id: String(doc._id), name: doc.name, slug: doc.slug },
        reason: `Headline matches existing record "${doc.name}"`,
      };
    }
    if (jaccardSimilarity(name, doc.name) >= 0.82) {
      return {
        isDuplicate: true,
        matchedExisting: { _id: String(doc._id), name: doc.name, slug: doc.slug },
        reason: `Very similar to existing headline "${doc.name}"`,
      };
    }
  }
  return { isDuplicate: false, matchedExisting: null, reason: '' };
}

/**
 * Validates an array of AI-generated items against schema rules and existing DB records.
 */
async function validateGeneratedItems({ contentType, items = [] }) {
  const [existingCategories, existingTags, existingFaqs, existingNews] = await Promise.all([
    Category.find({}).select('_id name slug').lean(),
    Tag.find({}).select('_id name slug').lean(),
    contentType === 'faq' ? Faq.find({}).select('_id question').lean() : Promise.resolve([]),
    contentType === 'news' || contentType === 'article'
      ? News.find({}).select('_id name slug').sort({ createdAt: -1 }).limit(500).lean()
      : Promise.resolve([]),
  ]);

  // Also track intra-batch duplicates so we don't suggest two identical items in one batch
  const seenBatchKeys = new Set();

  const validatedItems = items.map((item, idx) => {
    const errors = [];
    const warnings = [];

    if (contentType === 'news' || contentType === 'article') {
      const name = String(item.name || '').trim();
      const shortDesc = String(item.short_description || '').trim();
      const longDesc = String(item.long_description || '').trim();
      const plainLen = stripHtmlToPlainText(longDesc).length;
      const slug = transliterateSlug(item.slug || name);

      if (name.length < 3 || name.length > 200) {
        errors.push('Title must be between 3 and 200 characters.');
      }
      if (!shortDesc) {
        errors.push('Short description / excerpt is required.');
      }
      if (plainLen < MIN_ARTICLE_CHARS) {
        errors.push(
          `Content body is ${plainLen} characters, below the ${MIN_ARTICLE_CHARS}-character minimum.`
        );
      }
      if (plainLen > MAX_ARTICLE_CHARS) {
        errors.push(
          `Content body is ${plainLen} characters, exceeding the ${MAX_ARTICLE_CHARS}-character CMS limit.`
        );
      }
      if (!item.seoTitle) warnings.push('SEO title is recommended.');
      if (!item.seoDescription) warnings.push('SEO meta description is recommended.');
      if (!Array.isArray(item.sourceUrls) || item.sourceUrls.length === 0) {
        warnings.push('No source URLs attached; please verify attribution.');
      }

      const dupNews = matchNewsAgainstList(name, slug, existingNews);
      if (dupNews.isDuplicate) {
        warnings.push(`Potential duplicate: ${dupNews.reason}`);
      }

      const batchKey = normalizeCompactKey(name);
      if (batchKey && seenBatchKeys.has(batchKey)) {
        warnings.push('Duplicate headline within this generated batch.');
      }
      if (batchKey) seenBatchKeys.add(batchKey);

      // Category resolution
      let categoryMatch = null;
      if (item.categoryId) {
        const found = existingCategories.find((c) => String(c._id) === String(item.categoryId));
        if (found) {
          categoryMatch = { _id: String(found._id), name: found.name, isNew: false };
        }
      }
      if (!categoryMatch && item.suggestedCategory) {
        const catDup = matchAgainstList(item.suggestedCategory, '', existingCategories);
        if (catDup.isDuplicate && catDup.matchedExisting) {
          categoryMatch = { ...catDup.matchedExisting, isNew: false };
        } else {
          categoryMatch = { _id: null, name: item.suggestedCategory, isNew: true };
        }
      }

      // Tag resolution
      const suggestedTags = Array.isArray(item.suggestedTags) ? item.suggestedTags : [];
      const tagMatches = suggestedTags.map((tName) => {
        const tagDup = matchAgainstList(tName, '', existingTags);
        if (tagDup.isDuplicate && tagDup.matchedExisting) {
          return { ...tagDup.matchedExisting, isNew: false };
        }
        return { _id: null, name: tName, isNew: true };
      });

      return {
        ...item,
        index: item.index ?? idx,
        slug,
        plainTextLength: plainLen,
        validation: {
          valid: errors.length === 0,
          errors,
          warnings,
          isDuplicate: dupNews.isDuplicate,
          matchedExisting: dupNews.matchedExisting,
          categoryMatch,
          tagMatches,
        },
      };
    }

    if (contentType === 'category') {
      const name = String(item.name || '').trim();
      const slug = transliterateSlug(item.slug || name);
      if (name.length < 3 || name.length > 200) {
        errors.push('Category name must be between 3 and 200 characters.');
      }
      const dup = matchAgainstList(name, slug, existingCategories);
      const batchKey = normalizeCompactKey(name);
      const inBatchDup = batchKey && seenBatchKeys.has(batchKey);
      if (batchKey) seenBatchKeys.add(batchKey);

      if (dup.isDuplicate) warnings.push(`${dup.reason} (will reuse existing)`);
      if (inBatchDup) warnings.push('Duplicate within this generated batch.');

      return {
        ...item,
        index: item.index ?? idx,
        slug,
        validation: {
          valid: errors.length === 0,
          errors,
          warnings,
          isDuplicate: dup.isDuplicate || inBatchDup,
          matchedExisting: dup.matchedExisting,
        },
      };
    }

    if (contentType === 'tag') {
      const name = String(item.name || '').trim();
      const slug = transliterateSlug(item.slug || name);
      if (name.length < 3 || name.length > 200) {
        errors.push('Tag name must be between 3 and 200 characters.');
      }
      const dup = matchAgainstList(name, slug, existingTags);
      const batchKey = normalizeCompactKey(name);
      const inBatchDup = batchKey && seenBatchKeys.has(batchKey);
      if (batchKey) seenBatchKeys.add(batchKey);

      if (dup.isDuplicate) warnings.push(`${dup.reason} (will reuse existing)`);
      if (inBatchDup) warnings.push('Duplicate within this generated batch.');

      return {
        ...item,
        index: item.index ?? idx,
        slug,
        validation: {
          valid: errors.length === 0,
          errors,
          warnings,
          isDuplicate: dup.isDuplicate || inBatchDup,
          matchedExisting: dup.matchedExisting,
        },
      };
    }

    if (contentType === 'faq') {
      const question = String(item.question || '').trim();
      const answer = String(item.answer || '').trim();
      if (question.length < 5 || question.length > 500) {
        errors.push('FAQ question must be between 5 and 500 characters.');
      }
      if (answer.length < 5 || answer.length > 5000) {
        errors.push('FAQ answer must be between 5 and 5000 characters.');
      }
      const dup = matchFaqAgainstList(question, existingFaqs);
      const batchKey = normalizeCompactKey(question);
      const inBatchDup = batchKey && seenBatchKeys.has(batchKey);
      if (batchKey) seenBatchKeys.add(batchKey);

      if (dup.isDuplicate) warnings.push(dup.reason);
      if (inBatchDup) warnings.push('Duplicate within this generated batch.');

      return {
        ...item,
        index: item.index ?? idx,
        validation: {
          valid: errors.length === 0,
          errors,
          warnings,
          isDuplicate: dup.isDuplicate || inBatchDup,
          matchedExisting: dup.matchedExisting,
        },
      };
    }

    return item;
  });

  return validatedItems;
}

module.exports = {
  MIN_ARTICLE_CHARS,
  MAX_ARTICLE_CHARS,
  normalizeText,
  normalizeCompactKey,
  matchAgainstList,
  matchFaqAgainstList,
  matchNewsAgainstList,
  validateGeneratedItems,
};
