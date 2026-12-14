const Joi = require('joi');
const PushSubscription = require('../models/pushSubscription.model');
const NotificationLog = require('../models/notificationLog.model');
const User = require('../models/user.model');
const News = require('../models/news.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');
const {
  getVapidPublicKey,
  findMatchingSubscriptions,
  dispatchPushNotifications,
} = require('../services/push.service');

const getPublicKey = async (_request, reply) => {
  return reply.status(200).send({ publicKey: getVapidPublicKey() });
};

const subscribe = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      endpoint: Joi.string().uri().required(),
      keys: Joi.object({
        p256dh: Joi.string().required(),
        auth: Joi.string().required(),
      }).required(),
      preferences: Joi.object().optional(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    let preferences = fields.preferences || {};
    if (request.user?.userId) {
      const user = await User.findById(request.user.userId).lean();
      if (user?.preferences && !fields.preferences) {
        preferences = user.preferences;
      }
    }

    const sub = await PushSubscription.findOneAndUpdate(
      { endpoint: fields.endpoint },
      {
        user: request.user?.userId || undefined,
        endpoint: fields.endpoint,
        keys: fields.keys,
        preferences,
        userAgent: request.headers['user-agent'] || '',
        isActive: true,
      },
      { upsert: true, new: true }
    );

    return reply.status(201).send({
      message: 'Push notification subscription saved.',
      data: sub,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to save push subscription.' });
  }
};

const unsubscribe = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    if (!fields.endpoint) {
      return reply.status(400).send({ message: 'Subscription endpoint is required.' });
    }
    await PushSubscription.findOneAndUpdate(
      { endpoint: fields.endpoint },
      { $set: { isActive: false } }
    );
    return reply.status(200).send({ message: 'Unsubscribed from push notifications.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to unsubscribe.' });
  }
};

const sendAdminNotification = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      title: Joi.string().min(3).max(160).required(),
      body: Joi.string().min(3).max(500).required(),
      url: Joi.string().default('/'),
      type: Joi.string().valid('breaking', 'announcement', 'personalized').default('announcement'),
      newsId: Joi.string().optional().allow('', null),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    let subscriptions = [];
    if (fields.type === 'personalized' && fields.newsId) {
      const news = await News.findById(fields.newsId).lean();
      if (!news) return reply.status(404).send({ message: 'Referenced news article not found.' });
      subscriptions = await findMatchingSubscriptions(news, { includeAllIfEmpty: true });
    } else {
      subscriptions = await PushSubscription.find({ isActive: true });
    }

    const result = await dispatchPushNotifications({
      subscriptions,
      title: fields.title,
      body: fields.body,
      url: fields.url || '/',
      type: fields.type,
      newsId: fields.newsId || null,
      sentBy: request.user?.userId,
    });

    if (result.skipped) {
      return reply.status(409).send({ message: result.reason, data: result.log });
    }

    return reply.status(200).send({
      message: 'Push notification dispatch completed.',
      data: result,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to send push notification.' });
  }
};

const getAdminLogs = async (request, reply) => {
  try {
    const page = Math.max(1, Number(request.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(request.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [logs, total, activeSubscriptions] = await Promise.all([
      NotificationLog.find()
        .populate('sentBy', 'name email')
        .populate('news', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      NotificationLog.countDocuments(),
      PushSubscription.countDocuments({ isActive: true }),
    ]);

    return reply.status(200).send({
      message: 'Notification logs fetched.',
      data: logs,
      activeSubscriptions,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch notification logs.' });
  }
};

module.exports = {
  getPublicKey,
  subscribe,
  unsubscribe,
  sendAdminNotification,
  getAdminLogs,
};
