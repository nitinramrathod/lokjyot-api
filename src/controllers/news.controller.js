const News = require('../models/news.model');
const Bookmark = require('../models/bookmark.model');
const mongoose = require('mongoose');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { validateNews } = require('../schema-validation/news.validation');
const { validateGeographicHierarchy } = require('./location.controller');
const { getRelatedArticles } = require('../services/recommendation.service');
const {
  notifySubscribersForPublishedNews,
} = require('../services/push.service');
const { normalizeRole } = require('../middleware/rbac.middleware');
const { transliterateSlug } = require('../utils/helper/slugify');
const { logActivity } = require('../utils/helper/activityLogger');
const { notifyRoles, notifyUser } = require('../services/inAppNotification.service');

const buildIdOrSlugQuery = (idOrSlug) => {
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    return { _id: idOrSlug };
  }
  return { slug: String(idOrSlug).toLowerCase().trim() };
};

const resolveNewsByIdOrSlug = async (idOrSlug, populate = []) => {
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    let q = News.findById(idOrSlug);
    if (populate.length) q = q.populate(populate);
    return q;
  }

  const normalizedSlug = String(idOrSlug).toLowerCase().trim();
  let q = News.findOne({ slug: normalizedSlug });
  if (populate.length) q = q.populate(populate);
  let doc = await q;

  if (!doc) {
    // Fallback for legacy records without persisted slug, truncated slugs, or stale slugs
    const candidates = await News.find({})
      .select('_id name slug')
      .lean();
    const matched = candidates.find(
      (item) =>
        transliterateSlug(item.name) === normalizedSlug ||
        (item.slug &&
          normalizedSlug.length >= 20 &&
          (item.slug.startsWith(normalizedSlug) || normalizedSlug.startsWith(item.slug)))
    );
    if (matched) {
      if (!matched.slug) {
        await News.updateOne({ _id: matched._id }, { $set: { slug: normalizedSlug } }).catch(
          () => {}
        );
      }
      let q2 = News.findById(matched._id);
      if (populate.length) q2 = q2.populate(populate);
      doc = await q2;
    }
  }
  return doc;
};

const POPULATE_FIELDS = [
  { path: 'category', select: 'name' },
  { path: 'tags', select: 'name' },
  { path: 'publisher', select: 'name image role bio' },
  { path: 'state', select: 'name code' },
  { path: 'district', select: 'name' },
  { path: 'subDistrict', select: 'name' },
];

const parseArrayField = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return [];
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const getAll = async (request, reply) => {
  try {
    const {
      category,
      tags,
      name,
      type,
      location,
      state,
      district,
      subDistrict,
      taluka,
      publisher,
      author_name,
      start_date,
      end_date,
      isBreaking,
      isFeatured,
      placement,
      minLikes,
      sort,
      page = 1,
      limit = 50,
    } = request.query;

    const query = {
      status: 'active',
      $and: [
        { $or: [{ scheduledAt: null }, { scheduledAt: { $lte: new Date() } }] },
      ],
    };

    if (type) query.type = type;
    if (placement) query.placements = placement;
    if (taluka) {
      query.$and.push({
        $or: [
          { taluka: { $regex: taluka, $options: 'i' } },
          { location: { $regex: taluka, $options: 'i' } },
        ],
      });
    }
    if (category && mongoose.Types.ObjectId.isValid(category)) {
      query.category = category;
    }
    if (state && mongoose.Types.ObjectId.isValid(state)) {
      query.state = state;
    }
    if (district && mongoose.Types.ObjectId.isValid(district)) {
      query.district = district;
    }
    if (subDistrict && mongoose.Types.ObjectId.isValid(subDistrict)) {
      query.subDistrict = subDistrict;
    }
    if (isBreaking === 'true') query.isBreaking = true;
    if (isFeatured === 'true') query.isFeatured = true;

    if (tags) {
      const tagArray = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => mongoose.Types.ObjectId.isValid(tag))
        .map((tag) => new mongoose.Types.ObjectId(tag));
      if (tagArray.length > 0) {
        query.tags = { $in: tagArray };
      }
    }

    if (name) {
      query.$and.push({
        $or: [
          { name: { $regex: name, $options: 'i' } },
          { short_description: { $regex: name, $options: 'i' } },
        ],
      });
    }

    if (location) {
      query.location = { $regex: location, $options: 'i' };
    }

    if (publisher && mongoose.Types.ObjectId.isValid(publisher)) {
      query.publisher = publisher;
    }

    if (author_name) {
      query.author_name = { $regex: author_name, $options: 'i' };
    }

    if (start_date || end_date) {
      query.publish_date = {};
      if (start_date) query.publish_date.$gte = new Date(start_date);
      if (end_date) query.publish_date.$lte = new Date(end_date);
    }

    if (minLikes !== undefined && !Number.isNaN(Number(minLikes))) {
      query.likesCount = { $gte: Math.max(0, Number(minLikes)) };
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    const sortObj =
      sort === 'most_liked'
        ? { likesCount: -1, views: -1, publish_date: -1, createdAt: -1 }
        : sort === 'popular'
        ? { views: -1, publish_date: -1, createdAt: -1 }
        : { publish_date: -1, createdAt: -1 };

    const [news, total] = await Promise.all([
      News.find(query)
        .populate(POPULATE_FIELDS)
        .sort(sortObj)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      News.countDocuments(query),
    ]);

    return reply.status(200).send({
      message: news.length ? 'News fetched successfully' : 'No news found',
      data: news,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while fetching the news.',
      error: error.message,
    });
  }
};

const adminGetAll = async (request, reply) => {
  try {
    const user = request.user;
    const role = normalizeRole(user?.role);

    const {
      category,
      tags,
      name,
      type,
      status,
      state,
      district,
      subDistrict,
      location,
      publisher,
      author_name,
      start_date,
      end_date,
      page = 1,
      limit = 50,
    } = request.query;

    const query = {};

    if (role === 'writer') {
      query.publisher = user.userId;
    } else if (publisher && mongoose.Types.ObjectId.isValid(publisher)) {
      query.publisher = publisher;
    }

    if (type) query.type = type;
    if (status) query.status = status;
    if (category && mongoose.Types.ObjectId.isValid(category)) query.category = category;
    if (state && mongoose.Types.ObjectId.isValid(state)) query.state = state;
    if (district && mongoose.Types.ObjectId.isValid(district)) query.district = district;
    if (subDistrict && mongoose.Types.ObjectId.isValid(subDistrict)) query.subDistrict = subDistrict;

    if (tags) {
      const tagArray = tags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => mongoose.Types.ObjectId.isValid(t))
        .map((t) => new mongoose.Types.ObjectId(t));
      if (tagArray.length > 0) query.tags = { $in: tagArray };
    }

    if (name) {
      query.$and.push({
        $or: [
          { name: { $regex: name, $options: 'i' } },
          { short_description: { $regex: name, $options: 'i' } },
        ],
      });
    }

    if (location) query.location = { $regex: location, $options: 'i' };
    if (author_name) query.author_name = { $regex: author_name, $options: 'i' };

    if (start_date || end_date) {
      query.publish_date = {};
      if (start_date) query.publish_date.$gte = new Date(start_date);
      if (end_date) query.publish_date.$lte = new Date(end_date);
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [news, total] = await Promise.all([
      News.find(query)
        .populate(POPULATE_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      News.countDocuments(query),
    ]);

    let enrichedNews = news;
    if (news.length > 0) {
      const ids = news.map((n) => n._id);
      const savedAgg = await Bookmark.aggregate([
        { $match: { news: { $in: ids } } },
        { $group: { _id: '$news', count: { $sum: 1 } } },
      ]);
      const saveMap = new Map(savedAgg.map((s) => [String(s._id), s.count]));
      enrichedNews = news.map((n) => ({
        ...n,
        saveCount: saveMap.get(String(n._id)) || 0,
      }));
    }

    return reply.status(200).send({
      message: 'News fetched successfully',
      data: enrichedNews,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while fetching the news.',
      error: error.message,
    });
  }
};

const getSingle = async (request, reply) => {
  try {
    const { id } = request.params;
    const news = await resolveNewsByIdOrSlug(id, [
      ...POPULATE_FIELDS,
      { path: 'relatedArticles', select: 'name slug image publish_date short_description category' },
    ]);

    if (!news) {
      return reply.status(404).send({ message: 'News not found' });
    }

    const isScheduledFuture = news.scheduledAt && new Date(news.scheduledAt) > new Date();
    if (news.status !== 'active' || isScheduledFuture) {
      const reqRole = normalizeRole(request.user?.role);
      const isEditorial = ['admin', 'editor'].includes(reqRole);
      const isOwningWriter =
        reqRole === 'writer' &&
        String(news.publisher?._id || news.publisher) === String(request.user?.userId);

      if (!isEditorial && !isOwningWriter) {
        return reply.status(404).send({ message: 'News not found' });
      }
    }

    return reply.status(200).send({
      message: 'News fetched successfully',
      data: news,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while fetching the news.',
      error: error.message,
    });
  }
};

const getRelated = async (request, reply) => {
  try {
    const { id } = request.params;
    const limit = Math.min(12, Math.max(1, Number(request.query.limit) || 6));
    const related = await getRelatedArticles(id, limit);

    return reply.status(200).send({
      message: 'Related articles fetched successfully',
      data: related,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch related articles.' });
  }
};

const incrementView = async (request, reply) => {
  try {
    const { id } = request.params;
    const updated = await News.findOneAndUpdate(
      buildIdOrSlugQuery(id),
      { $inc: { views: 1 } },
      { new: true, select: 'views' }
    );
    if (!updated) return reply.status(404).send({ message: 'News not found' });
    return reply.status(200).send({ views: updated.views });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update view count.' });
  }
};

const create = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    fields.tags = parseArrayField(fields.tags);
    fields.entities = parseArrayField(fields.entities);
    fields.relatedArticles = parseArrayField(fields.relatedArticles);
    fields.placements = parseArrayField(fields.placements);

    const validationResponse = await validateNews(fields, reply);
    if (validationResponse) return;

    const geoCheck = await validateGeographicHierarchy({
      stateId: fields.state || null,
      districtId: fields.district || null,
      subDistrictId: fields.subDistrict || null,
    });
    if (!geoCheck.valid) {
      return reply.status(422).send({ message: geoCheck.message });
    }

    // Build readable location string if structured geo is provided
    let locationText = fields.location || '';
    if (!locationText && (geoCheck.subDistrictDoc || geoCheck.districtDoc || geoCheck.stateDoc)) {
      locationText = [
        geoCheck.subDistrictDoc?.name,
        geoCheck.districtDoc?.name,
        geoCheck.stateDoc?.name,
      ]
        .filter(Boolean)
        .join(', ');
    }

    const role = normalizeRole(request.user?.role);
    // Writers always submit as pending unless admin/editor explicitly sets status
    const requestedStatus = fields.status || 'pending';
    const finalStatus = role === 'writer' ? 'pending' : requestedStatus;

    const news = await News.create({
      name: fields.name,
      short_description: fields.short_description,
      location: locationText,
      country: fields.country || 'India',
      state: fields.state || undefined,
      district: fields.district || undefined,
      subDistrict: fields.subDistrict || undefined,
      image: fields.image,
      videoUrl: fields.videoUrl || '',
      type: fields.type || 'news',
      status: finalStatus,
      isBreaking: fields.isBreaking === true || fields.isBreaking === 'true',
      isFeatured: fields.isFeatured === true || fields.isFeatured === 'true',
      placements: fields.placements,
      category: fields.category,
      publisher: request.user.userId,
      tags: fields.tags,
      entities: fields.entities,
      relatedArticles: fields.relatedArticles,
      long_description: fields.long_description,
      publish_date: fields.publish_date,
      author_name: fields.author_name,
      contentLabel: fields.contentLabel || 'news',
      photoCredit: fields.photoCredit || '',
      sourceInfo: fields.sourceInfo || '',
      taluka: fields.taluka || '',
      village: fields.village || '',
      scheduledAt: fields.scheduledAt ? new Date(fields.scheduledAt) : null,
      seoTitle: fields.seoTitle || '',
      seoDescription: fields.seoDescription || '',
    });

    await logActivity({
      user: request.user,
      action: 'create',
      entityType: 'news',
      entityId: news._id,
      summary: `Created ${news.type}: ${news.name}`,
    });

    if (finalStatus === 'pending') {
      const writerName = request.user?.name || fields.author_name || 'Writer';
      await notifyRoles(['admin', 'editor'], {
        type: 'writer_submission',
        title: `New Pending ${news.type === 'article' ? 'Article' : 'News'}`,
        message: `${writerName} submitted "${news.name}" for editorial approval.`,
        link: `/dashboard/${news.type === 'article' ? 'articles' : 'news'}`,
        actorName: writerName,
        metadata: { newsId: news._id, type: news.type },
      });
    }

    if (news.status === 'active') {
      try {
        await notifySubscribersForPublishedNews(news, request.user?.userId, request.log);
      } catch (pushErr) {
        request.log?.error?.(pushErr, 'Non-blocking push notification error on create');
      }
    }

    return reply.status(201).send({
      data: news,
      message: 'News created successfully.',
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'Failed to create news.',
      error: error.message,
    });
  }
};

const update = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }

    const existing = await News.findById(id);
    if (!existing) {
      return reply.status(404).send({ message: 'News not found.' });
    }

    const role = normalizeRole(request.user?.role);
    if (role === 'writer' && String(existing.publisher) !== String(request.user.userId)) {
      return reply.status(403).send({ message: 'You can only edit your own articles.' });
    }

    const fields = await parseRequestBody(request);
    if (fields.tags !== undefined) fields.tags = parseArrayField(fields.tags);
    if (fields.entities !== undefined) fields.entities = parseArrayField(fields.entities);
    if (fields.relatedArticles !== undefined) {
      fields.relatedArticles = parseArrayField(fields.relatedArticles);
    }
    if (fields.placements !== undefined) {
      fields.placements = parseArrayField(fields.placements);
    }
    if (fields.sourceUrls !== undefined) {
      if (typeof fields.sourceUrls === 'string') {
        const trimmed = fields.sourceUrls.trim();
        if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            fields.sourceUrls = Array.isArray(parsed) ? parsed : undefined;
          } catch {
            delete fields.sourceUrls;
          }
        } else {
          delete fields.sourceUrls;
        }
      } else if (!Array.isArray(fields.sourceUrls)) {
        delete fields.sourceUrls;
      }
    }
    if (Array.isArray(fields.relatedArticles)) {
      fields.relatedArticles = fields.relatedArticles.filter((rid) =>
        mongoose.Types.ObjectId.isValid(rid)
      );
    }

    const validationResponse = await validateNews(fields, reply);
    if (validationResponse) return;

    const geoCheck = await validateGeographicHierarchy({
      stateId: fields.state || null,
      districtId: fields.district || null,
      subDistrictId: fields.subDistrict || null,
    });
    if (!geoCheck.valid) {
      return reply.status(422).send({ message: geoCheck.message });
    }

    if (role === 'writer') {
      delete fields.status;
    }
    if (fields.isBreaking !== undefined) {
      fields.isBreaking = fields.isBreaking === true || fields.isBreaking === 'true';
    }
    if (fields.isFeatured !== undefined) {
      fields.isFeatured = fields.isFeatured === true || fields.isFeatured === 'true';
    }

    if (!fields.state) fields.state = undefined;
    if (!fields.district) fields.district = undefined;
    if (!fields.subDistrict) fields.subDistrict = undefined;

    if (fields.name && fields.name !== existing.name && !fields.slug) {
      const base = transliterateSlug(fields.name) || String(existing._id);
      let candidate = base;
      let counter = 2;
      while (await News.exists({ slug: candidate, _id: { $ne: existing._id } })) {
        candidate = `${base}-${counter}`;
        counter += 1;
      }
      fields.slug = candidate;
    }

    const updatedNews = await News.findByIdAndUpdate(id, fields, {
      new: true,
      runValidators: true,
    }).populate(POPULATE_FIELDS);

    await logActivity({
      user: request.user,
      action: 'update',
      entityType: 'news',
      entityId: updatedNews?._id,
      summary: `Updated ${updatedNews?.type || 'news'}: ${updatedNews?.name || id}`,
    });

    if (updatedNews?.status === 'active') {
      try {
        await notifySubscribersForPublishedNews(updatedNews, request.user?.userId, request.log);
      } catch (pushErr) {
        request.log?.error?.(pushErr, 'Non-blocking push notification error on update');
      }
    }

    return reply.status(200).send({
      data: updatedNews,
      message: 'News updated successfully.',
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while updating the news.',
      error: error.message,
    });
  }
};

const destroy = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }

    const news = await News.findByIdAndDelete(id);
    if (!news) {
      return reply.status(404).send({ message: 'News not found' });
    }

    await logActivity({
      user: request.user,
      action: 'delete',
      entityType: 'news',
      entityId: news._id,
      summary: `Deleted ${news.type}: ${news.name}`,
    });

    return reply.status(200).send({ message: 'Record deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while deleting the news.',
      error: error.message,
    });
  }
};

const changeStatus = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }

    const fields = await parseRequestBody(request);
    const { status, rejectionReason } = fields;

    const allowedStatuses = ['active', 'inactive', 'pending', 'rejected'];
    if (!allowedStatuses.includes(status)) {
      return reply.status(400).send({
        message: `Invalid status. Allowed values are: ${allowedStatuses.join(', ')}`,
      });
    }

    const updatePayload = {
      status,
      reviewedBy: request.user?.userId,
    };
    if (status === 'rejected' && rejectionReason) {
      updatePayload.rejectionReason = rejectionReason;
    }

    const updatedNews = await News.findByIdAndUpdate(id, updatePayload, {
      new: true,
      runValidators: true,
    }).populate('category', 'name slug');

    if (!updatedNews) {
      return reply.status(404).send({ message: 'News not found' });
    }

    await logActivity({
      user: request.user,
      action: status === 'active' ? 'approve' : status === 'rejected' ? 'reject' : 'status_change',
      entityType: 'news',
      entityId: updatedNews._id,
      summary: `Status changed to ${status} for ${updatedNews.name}`,
    });

    // Trigger personalized push notifications & writer in-app approval notification
    if (status === 'active') {
      await notifySubscribersForPublishedNews(updatedNews, request.user?.userId, request.log);
    }

    if (
      updatedNews.publisher &&
      String(updatedNews.publisher) !== String(request.user?.userId) &&
      (status === 'active' || status === 'rejected')
    ) {
      const approverName = request.user?.name || request.user?.email || 'Editorial Desk';
      const approvedAt = new Date().toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      });
      await notifyUser(updatedNews.publisher, {
        type: status === 'active' ? 'article_approved' : 'article_rejected',
        title:
          status === 'active'
            ? `Your ${updatedNews.type === 'article' ? 'article' : 'news'} was approved!`
            : `Your ${updatedNews.type === 'article' ? 'article' : 'news'} needs revision`,
        message:
          status === 'active'
            ? `"${updatedNews.name}" was approved by ${approverName} on ${approvedAt}.`
            : `"${updatedNews.name}" was marked ${status} by ${approverName} on ${approvedAt}.`,
        link: `/dashboard/${updatedNews.type === 'article' ? 'articles' : 'news'}`,
        actorName: approverName,
        metadata: {
          newsId: updatedNews._id,
          approvedBy: approverName,
          approvedAt,
          status,
        },
      });
    }

    return reply.status(200).send({
      message: 'News status updated successfully.',
      data: updatedNews,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while updating the news status.',
      error: error.message,
    });
  }
};

const toggleFlags = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }

    const fields = await parseRequestBody(request);
    const updateData = {};

    if (fields.isBreaking !== undefined) {
      updateData.isBreaking = fields.isBreaking === true || fields.isBreaking === 'true';
    }
    if (fields.isFeatured !== undefined) {
      updateData.isFeatured = fields.isFeatured === true || fields.isFeatured === 'true';
    }
    if (fields.placements !== undefined) {
      updateData.placements = parseArrayField(fields.placements);
    }

    const updated = await News.findByIdAndUpdate(id, { $set: updateData }, { new: true });
    if (!updated) {
      return reply.status(404).send({ message: 'News not found' });
    }

    return reply.status(200).send({
      message: 'Visibility flags updated successfully.',
      data: updated,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update visibility flags.' });
  }
};

const getByDistricts = async (request, reply) => {
  try {
    const { districts = '', perDistrict = 3, equalize = 'true' } = request.query;
    const districtIds = String(districts)
      .split(',')
      .map((s) => s.trim())
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .slice(0, 3);

    if (districtIds.length === 0) {
      return reply.status(200).send({ message: 'No districts provided', data: { groups: [], items: [] } });
    }

    const limitPer = Math.min(6, Math.max(1, Number(perDistrict) || 3));
    const baseQuery = {
      status: 'active',
      $or: [{ scheduledAt: null }, { scheduledAt: { $lte: new Date() } }],
    };

    const { District } = require('../models/location.model');
    const districtDocs = await District.find({ _id: { $in: districtIds } })
      .populate('state', 'name code')
      .lean();
    const distMap = new Map(districtDocs.map((d) => [String(d._id), d]));

    const rawGroups = await Promise.all(
      districtIds.map(async (dId) => {
        const distDoc = distMap.get(String(dId));
        const distName = distDoc?.name || '';
        const q = {
          ...baseQuery,
          $and: [
            distName
              ? {
                  $or: [
                    { district: dId },
                    { location: { $regex: distName, $options: 'i' } },
                  ],
                }
              : { district: dId },
          ],
        };
        const items = await News.find(q)
          .populate(POPULATE_FIELDS)
          .sort({ publish_date: -1, createdAt: -1 })
          .limit(limitPer)
          .lean();
        return {
          district: distDoc || { _id: dId, name: 'District' },
          items,
        };
      })
    );

    let groups = rawGroups;
    if (equalize === 'true' && rawGroups.length > 1) {
      const counts = rawGroups.map((g) => g.items.length);
      const minCount = Math.min(...counts);
      if (minCount > 0) {
        groups = rawGroups.map((g) => ({
          ...g,
          items: g.items.slice(0, minCount),
        }));
      }
    }

    const items = groups.flatMap((g) => g.items);

    return reply.status(200).send({
      message: 'District news fetched successfully',
      data: {
        groups,
        items,
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch district news.' });
  }
};

module.exports = {
  getAll,
  getByDistricts,
  getSingle,
  getRelated,
  incrementView,
  create,
  update,
  destroy,
  changeStatus,
  toggleFlags,
  adminGetAll,
};
