const News = require('../models/news.model');
const mongoose = require('mongoose');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { validateNews } = require('../schema-validation/news.validation');
const { validateGeographicHierarchy } = require('./location.controller');
const { getRelatedArticles } = require('../services/recommendation.service');
const {
  findMatchingSubscriptions,
  dispatchPushNotifications,
} = require('../services/push.service');
const { normalizeRole } = require('../middleware/rbac.middleware');

const POPULATE_FIELDS = [
  { path: 'category', select: 'name' },
  { path: 'tags', select: 'name' },
  { path: 'publisher', select: 'name image role' },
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
      publisher,
      author_name,
      start_date,
      end_date,
      isBreaking,
      isFeatured,
      sort,
      page = 1,
      limit = 50,
    } = request.query;

    const query = { status: 'active' };

    if (type) query.type = type;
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
      query.$or = [
        { name: { $regex: name, $options: 'i' } },
        { short_description: { $regex: name, $options: 'i' } },
      ];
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

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
    const skip = (pageNum - 1) * limitNum;

    const sortObj =
      sort === 'popular'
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
      query.$or = [
        { name: { $regex: name, $options: 'i' } },
        { short_description: { $regex: name, $options: 'i' } },
      ];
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

    return reply.status(200).send({
      message: 'News fetched successfully',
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

const getSingle = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }

    const news = await News.findById(id)
      .populate(POPULATE_FIELDS)
      .populate('relatedArticles', 'name image publish_date short_description category');

    if (!news) {
      return reply.status(404).send({ message: 'News not found' });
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
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }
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
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid news ID format' });
    }
    const updated = await News.findByIdAndUpdate(
      id,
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
      state: fields.state || undefined,
      district: fields.district || undefined,
      subDistrict: fields.subDistrict || undefined,
      image: fields.image,
      videoUrl: fields.videoUrl || '',
      type: fields.type || 'news',
      status: finalStatus,
      isBreaking: fields.isBreaking === true || fields.isBreaking === 'true',
      isFeatured: fields.isFeatured === true || fields.isFeatured === 'true',
      category: fields.category,
      publisher: request.user.userId,
      tags: fields.tags,
      entities: fields.entities,
      relatedArticles: fields.relatedArticles,
      long_description: fields.long_description,
      publish_date: fields.publish_date,
      author_name: fields.author_name,
    });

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

    const updatedNews = await News.findByIdAndUpdate(id, fields, {
      new: true,
      runValidators: true,
    }).populate(POPULATE_FIELDS);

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
    });

    if (!updatedNews) {
      return reply.status(404).send({ message: 'News not found' });
    }

    // Trigger personalized push notifications when article is approved/published
    if (status === 'active') {
      setImmediate(async () => {
        try {
          const subs = await findMatchingSubscriptions(updatedNews, {
            includeAllIfEmpty: updatedNews.isBreaking,
          });
          if (subs.length > 0) {
            await dispatchPushNotifications({
              subscriptions: subs,
              title: updatedNews.isBreaking
                ? `BREAKING: ${updatedNews.name}`
                : updatedNews.name,
              body:
                updatedNews.short_description?.slice(0, 140) ||
                'Tap to read the full story on Lokjyot News.',
              url: `/news/latest/${updatedNews._id}`,
              type: updatedNews.isBreaking ? 'breaking' : 'personalized',
              newsId: updatedNews._id,
              sentBy: request.user?.userId,
            });
          }
        } catch (pushErr) {
          request.log.error(pushErr, 'Failed to dispatch article push notification');
        }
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

module.exports = {
  getAll,
  getSingle,
  getRelated,
  incrementView,
  create,
  update,
  destroy,
  changeStatus,
  adminGetAll,
};
