const mongoose = require('mongoose');
const News = require('../models/news.model');

const WEIGHTS = {
  EDITORIAL_LINK: 40,
  SHARED_TAG: 30,
  SHARED_TAG_CAP: 60,
  SAME_CATEGORY: 25,
  SAME_SUB_DISTRICT: 25,
  SAME_DISTRICT: 18,
  SAME_STATE: 10,
  SHARED_ENTITY: 12,
  SHARED_ENTITY_CAP: 36,
  FRESHNESS_MAX: 15,
};

const extractKeywords = (text = '') => {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4)
  );
};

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

  // 5. Entities / Keyword overlap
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
  if (entityMatches === 0) {
    const srcWords = extractKeywords(source.name);
    const candWords = extractKeywords(candidate.name);
    for (const w of candWords) {
      if (srcWords.has(w)) entityMatches += 0.5;
    }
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
 * Fetches and ranks related articles for a given article ID.
 */
const getRelatedArticles = async (newsIdOrSlug, limit = 6) => {
  const query = mongoose.Types.ObjectId.isValid(newsIdOrSlug)
    ? { _id: newsIdOrSlug }
    : { slug: String(newsIdOrSlug).toLowerCase().trim() };
  const source = await News.findOne(query).lean();
  if (!source) return [];

  const orFilter = [];
  if (source.category) orFilter.push({ category: source.category });
  if (source.tags?.length) orFilter.push({ tags: { $in: source.tags } });
  if (source.district) orFilter.push({ district: source.district });
  if (source.state) orFilter.push({ state: source.state });
  if (source.relatedArticles?.length) {
    orFilter.push({ _id: { $in: source.relatedArticles } });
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
    .limit(50)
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
