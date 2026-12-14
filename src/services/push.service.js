const webpush = require('web-push');
const PushSubscription = require('../models/pushSubscription.model');
const NotificationLog = require('../models/notificationLog.model');

let vapidConfigured = false;

const configureVapid = () => {
  if (vapidConfigured) return true;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:editorial@lokjyot.example';

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
};

const getVapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || '';

/**
 * Finds active push subscriptions matching a news article's location, category, or tags.
 * Subscriptions with empty preferences receive general/breaking updates if requested.
 */
const findMatchingSubscriptions = async (news, { includeAllIfEmpty = false } = {}) => {
  const orConditions = [];

  if (news.state) orConditions.push({ 'preferences.states': news.state });
  if (news.district) orConditions.push({ 'preferences.districts': news.district });
  if (news.subDistrict) orConditions.push({ 'preferences.subDistricts': news.subDistrict });
  if (news.category) orConditions.push({ 'preferences.categories': news.category });
  if (Array.isArray(news.tags) && news.tags.length > 0) {
    orConditions.push({ 'preferences.tags': { $in: news.tags } });
  }

  if (includeAllIfEmpty) {
    orConditions.push({
      'preferences.states': { $size: 0 },
      'preferences.districts': { $size: 0 },
      'preferences.subDistricts': { $size: 0 },
      'preferences.categories': { $size: 0 },
      'preferences.tags': { $size: 0 },
    });
  }

  if (orConditions.length === 0) {
    return includeAllIfEmpty ? PushSubscription.find({ isActive: true }) : [];
  }

  return PushSubscription.find({
    isActive: true,
    $or: orConditions,
  });
};

const dispatchPushNotifications = async ({
  subscriptions,
  title,
  body,
  url = '/',
  icon = '/images/jalnalokjyot.png',
  type = 'announcement',
  newsId = null,
  sentBy = null,
}) => {
  const isReady = configureVapid();

  // Deduplicate personalized/breaking notifications for the same news item
  if (newsId) {
    const existingLog = await NotificationLog.findOne({ news: newsId, type });
    if (existingLog) {
      return {
        skipped: true,
        reason: 'Notification already sent for this article.',
        log: existingLog,
      };
    }
  }

  const payload = JSON.stringify({
    title,
    body,
    url,
    icon,
    badge: icon,
    type,
    timestamp: Date.now(),
  });

  let successCount = 0;
  let failureCount = 0;
  const expiredEndpoints = [];

  if (isReady) {
    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            payload
          );
          successCount += 1;
        } catch (err) {
          failureCount += 1;
          if (err.statusCode === 404 || err.statusCode === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );
  } else {
    // VAPID keys not configured yet: log intent cleanly
    failureCount = subscriptions.length;
  }

  if (expiredEndpoints.length > 0) {
    await PushSubscription.updateMany(
      { endpoint: { $in: expiredEndpoints } },
      { $set: { isActive: false } }
    );
  }

  const status =
    successCount === 0 && subscriptions.length > 0
      ? 'failed'
      : failureCount > 0
      ? 'partial'
      : 'sent';

  const log = await NotificationLog.create({
    title,
    body,
    url,
    type,
    news: newsId || undefined,
    sentBy: sentBy || undefined,
    targetCount: subscriptions.length,
    successCount,
    failureCount,
    status,
  });

  return {
    skipped: false,
    vapidConfigured: isReady,
    targetCount: subscriptions.length,
    successCount,
    failureCount,
    prunedCount: expiredEndpoints.length,
    log,
  };
};

module.exports = {
  configureVapid,
  getVapidPublicKey,
  findMatchingSubscriptions,
  dispatchPushNotifications,
};
