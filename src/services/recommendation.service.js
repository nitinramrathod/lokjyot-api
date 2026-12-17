const mongoose = require('mongoose');
const News = require('../models/news.model');
const { transliterateSlug } = require('../utils/helper/slugify');

const WEIGHTS = {
  EDITORIAL_LINK: 40,
  SHARED_TAG: 30,
  SHARED_TAG_CAP: 60,
  SAME_CATEGORY: 25,
  SAME_SUB_DISTRICT: 25,
  SAME_DISTRICT: 18,
  SAME_STATE: 10,
  SHARED_ENTITY: 14,
  SHARED_ENTITY_CAP: 42,
  FRESHNESS_MAX: 15,
};

const STOPWORDS = new Set([
  // English pronouns, auxiliaries, prepositions, conjunctions & common filler
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'so', 'yet',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'has', 'have', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should',
  'can', 'could', 'may', 'might', 'must',
  'i', 'me', 'my', 'mine', 'we', 'us', 'our', 'ours',
  'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers',
  'it', 'its', 'they', 'them', 'their', 'theirs',
  'this', 'that', 'these', 'those', 'who', 'whom', 'whose', 'which', 'what',
  'where', 'when', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more',
  'most', 'other', 'some', 'such', 'no', 'not', 'only', 'own', 'same', 'than',
  'too', 'very', 'just', 'also', 'now', 'here', 'there', 'then',
  'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
  'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up',
  'down', 'out', 'off', 'over', 'under', 'again', 'further', 'once',
  'new', 'said', 'says', 'amid', 'via', 'per',
  // Marathi pronouns, auxiliaries, postpositions, conjunctions & common news filler
  'आहे', 'आहेत', 'नाही', 'नाहीत', 'होता', 'होती', 'होते', 'होत्या',
  'आणि', 'व', 'किंवा', 'पण', 'परंतु', 'मात्र', 'म्हणून', 'म्हणजे', 'कारण',
  'साठी', 'मध्ये', 'मधून', 'मधील', 'वर', 'वरती', 'खाली', 'जवळ', 'सोबत', 'बरोबर',
  'कडून', 'कडे', 'पर्यंत', 'पासून', 'शिवाय', 'ऐवजी', 'प्रमाणे', 'नुसार', 'बाबत', 'विषयी', 'संदर्भात',
  'करून', 'करणे', 'करण्यात', 'करणार', 'केली', 'केला', 'केले', 'केल्या', 'केल्याने',
  'झाली', 'झाला', 'झाले', 'झाल्या', 'झाल्याने', 'होणार', 'येणार',
  'आली', 'आला', 'आले', 'आल्या', 'गेली', 'गेला', 'गेले', 'गेल्या',
  'दिली', 'दिला', 'दिले', 'दिल्या', 'घेतली', 'घेतला', 'घेतले', 'घेतल्या',
  'असून', 'असल्याचे', 'असलेल्या', 'असलेले', 'असलेला', 'असलेली', 'असते', 'असतो', 'असतात',
  'येथे', 'येथील', 'तेथे', 'तेथील', 'त्या', 'ती', 'तो', 'ते', 'हा', 'ही', 'हे', 'या',
  'यांनी', 'यांच्या', 'यांना', 'यांचे', 'यांची', 'याचा', 'याची', 'याचे',
  'त्यांनी', 'त्यांच्या', 'त्यांना', 'त्यांचे', 'त्यांची', 'त्याचा', 'त्याची', 'त्याचे',
  'आपण', 'तुम्ही', 'तुमच्या', 'तुमचे', 'आमच्या', 'आमचे', 'माझ्या', 'माझे',
  'एक', 'दोन', 'सर्व', 'काही', 'अनेक', 'इतर', 'दरम्यान', 'नंतर', 'पूर्वी', 'आधी',
  'आज', 'काल', 'उद्या', 'पुढील', 'मागील', 'असे', 'असा', 'अशी', 'असल्यास',
]);

const extractKeywords = (text = '') => {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  );
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Pure scoring function (easy to unit test without DB).
 */
const scoreCandidateArticle = (source, candidate, nowMs = Date.now()) => {
  let score = 0;

  // 1. Editorial override
  const editorialIds = (source.relatedArticles || []).map((id) => String(id));
  if (editorialIds.includes(String(candidate._id))) {
    score += WEIGHTS.EDITORIAL_LINK;
  }

  // 2. Tag overlap
  const sourceTags = new Set((source.tags || []).map((t) => String(t._id || t)));
  const candidateTags = (candidate.tags || []).map((t) => String(t._id || t));
  let tagMatches = 0;
  for (const tagId of candidateTags) {
    if (sourceTags.has(tagId)) tagMatches += 1;
  }
  score += Math.min(tagMatches * WEIGHTS.SHARED_TAG, WEIGHTS.SHARED_TAG_CAP);

  // 3. Same category
  const sourceCat = String(source.category?._id || source.category || '');
  const candCat = String(candidate.category?._id || candidate.category || '');
  if (sourceCat && candCat && sourceCat === candCat) {
    score += WEIGHTS.SAME_CATEGORY;
  }

  // 4. Geographic hierarchy
  const sameSub =
    source.subDistrict &&
    candidate.subDistrict &&
    String(source.subDistrict._id || source.subDistrict) ===
      String(candidate.subDistrict._id || candidate.subDistrict);
  const sameDist =
    source.district &&
    candidate.district &&
    String(source.district._id || source.district) ===
      String(candidate.district._id || candidate.district);
  const sameState =
    source.state &&
    candidate.state &&
    String(source.state._id || source.state) ===
      String(candidate.state._id || candidate.state);

  if (sameSub) score += WEIGHTS.SAME_SUB_DISTRICT;
  else if (sameDist) score += WEIGHTS.SAME_DISTRICT;
  else if (sameState) score += WEIGHTS.SAME_STATE;

  // 5. Entities & Title/Summary Keyword overlap (always evaluated, not skipped)
  const sourceEntities = new Set(
    (source.entities || []).map((e) => String(e).toLowerCase().trim())
  );
  const candEntities = (candidate.entities || []).map((e) =>
    String(e).toLowerCase().trim()
  );
  let entityMatches = 0;
  for (const ent of candEntities) {
    if (sourceEntities.has(ent)) entityMatches += 1;
  }

  const srcWords = extractKeywords(`${source.name || ''} ${source.short_description || ''}`);
  const candWords = extractKeywords(`${candidate.name || ''} ${candidate.short_description || ''}`);
  for (const w of candWords) {
    if (srcWords.has(w)) entityMatches += 0.6;
  }
  score += Math.min(entityMatches * WEIGHTS.SHARED_ENTITY, WEIGHTS.SHARED_ENTITY_CAP);

  // 6. Freshness decay over 30 days
  const pubDate = candidate.publish_date || candidate.createdAt;
  if (pubDate) {
    const ageDays = Math.max(0, (nowMs - new Date(pubDate).getTime()) / (1000 * 60 * 60 * 24));
    const freshness = Math.max(0, WEIGHTS.FRESHNESS_MAX * (1 - ageDays / 30));
    score += freshness;
  }

  return Math.round(score * 100) / 100;
};

/**
 * Fetches and ranks related articles for a given article ID or slug.
 */
const getRelatedArticles = async (newsIdOrSlug, limit = 6) => {
  const isId = mongoose.Types.ObjectId.isValid(newsIdOrSlug);
  const normalizedSlug = String(newsIdOrSlug || '').toLowerCase().trim();
  let source = isId
    ? await News.findById(newsIdOrSlug).lean()
    : await News.findOne({ slug: normalizedSlug }).lean();

  if (!source && !isId && normalizedSlug) {
    const all = await News.find({ status: 'active' }).select('_id name slug').lean();
    const matched = all.find(
      (item) =>
        transliterateSlug(item.name) === normalizedSlug ||
        (item.slug &&
          normalizedSlug.length >= 20 &&
          (item.slug.startsWith(normalizedSlug) || normalizedSlug.startsWith(item.slug)))
    );
    if (matched) {
      source = await News.findById(matched._id).lean();
    }
  }

  if (!source) return [];

  const orFilter = [];
  if (source.category) orFilter.push({ category: source.category });
  if (source.tags?.length) orFilter.push({ tags: { $in: source.tags } });
  if (source.district) orFilter.push({ district: source.district });
  if (source.state) orFilter.push({ state: source.state });
  if (source.relatedArticles?.length) {
    orFilter.push({ _id: { $in: source.relatedArticles } });
  }

  // Also match shared title keywords (e.g., community, scheme, person names)
  const titleKeywords = Array.from(extractKeywords(source.name)).slice(0, 5);
  if (titleKeywords.length > 0) {
    const keywordRegex = titleKeywords.map(escapeRegex).join('|');
    orFilter.push({ name: { $regex: keywordRegex, $options: 'i' } });
    orFilter.push({ short_description: { $regex: keywordRegex, $options: 'i' } });
  }

  const candidateQuery = {
    _id: { $ne: source._id },
    status: 'active',
  };
  if (orFilter.length > 0) {
    candidateQuery.$or = orFilter;
  }

  let candidates = await News.find(candidateQuery)
    .populate('category', 'name')
    .populate('tags', 'name')
    .populate('state', 'name code')
    .populate('district', 'name')
    .populate('subDistrict', 'name')
    .sort({ publish_date: -1, createdAt: -1 })
    .limit(60)
    .lean();

  // Fallback if sparse matches
  if (candidates.length < limit) {
    const existingIds = [source._id, ...candidates.map((c) => c._id)];
    const fallback = await News.find({
      _id: { $nin: existingIds },
      status: 'active',
    })
      .populate('category', 'name')
      .populate('tags', 'name')
      .populate('state', 'name code')
      .populate('district', 'name')
      .populate('subDistrict', 'name')
      .sort({ publish_date: -1, createdAt: -1 })
      .limit(limit - candidates.length)
      .lean();
    candidates = [...candidates, ...fallback];
  }

  const nowMs = Date.now();
  const scored = candidates.map((candidate) => ({
    ...candidate,
    relevanceScore: scoreCandidateArticle(source, candidate, nowMs),
  }));

  scored.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    return new Date(b.publish_date || b.createdAt) - new Date(a.publish_date || a.createdAt);
  });

  return scored.slice(0, limit);
};

module.exports = {
  scoreCandidateArticle,
  getRelatedArticles,
  WEIGHTS,
};
