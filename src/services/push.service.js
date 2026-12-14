const webpush = require('web-push');
const PushSubscription = require('../models/pushSubscription.model');
const NotificationLog = require('../models/notificationLog.model');
const User = require('../models/user.model');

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

const extractId = (val) => (val && typeof val === 'object' && val._id ? val._id : val);

const extractIds = (arr) =>
  Array.isArray(arr) ? arr.map(extractId).filter(Boolean) : [];

/**
 * Finds active push subscriptions matching a news article's location, category, or tags.
 * Checks both PushSubscription.preferences and linked User.preferences.
 * Subscriptions with empty preferences receive general/breaking updates if requested.
 */
const findMatchingSubscriptions = async (news, { includeAllIfEmpty = false } = {}) => {
  const orConditions = [];

  const stateId = extractId(news.state);
  const districtId = extractId(news.district);
  const subDistrictId = extractId(news.subDistrict);
  const categoryId = extractId(news.category);
  const tagIds = extractIds(news.tags);

  if (stateId) orConditions.push({ 'preferences.states': stateId });
  if (districtId) orConditions.push({ 'preferences.districts': districtId });
  if (subDistrictId) orConditions.push({ 'preferences.subDistricts': subDistrictId });
  if (categoryId) orConditions.push({ 'preferences.categories': categoryId });
  if (tagIds.length > 0) {
    orConditions.push({ 'preferences.tags': { $in: tagIds } });
  }

  // Also match users whose reader-mode User.preferences match this article
  if (orConditions.length > 0) {
    const matchingUsers = await User.find({
      isActive: true,
      $or: orConditions,
    })
      .select('_id')
      .lean();

    if (matchingUsers.length > 0) {
      orConditions.push({
        user: { $in: matchingUsers.map((u) => u._id) },
      });
    }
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
  image = '',
  icon = '/images/jalnalokjyot.png',
  type = 'announcement',
  newsId = null,
  sentBy = null,
}) => {
  const isReady = configureVapid();

  // Deduplicate personalized/breaking notifications for the same news item
  // (only skip if a previous dispatch actually succeeded or partially succeeded)
  if (newsId) {
    const existingLog = await NotificationLog.findOne({
      news: newsId,
      type,
      status: { $in: ['sent', 'partial'] },
    });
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
    ...(image ? { image } : {}),
    icon,
    badge: icon,
    type,
    ...(newsId ? { newsId: String(newsId) } : {}),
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

/**
 * Dispatches personalized (or breaking) push notifications
 * whenever a news article becomes active/published.
 */
const notifySubscribersForPublishedNews = async (news, sentBy = null, logger = console) => {
  if (!news || news.status !== 'active') return null;

  try {
    const subs = await findMatchingSubscriptions(news, {
      includeAllIfEmpty: Boolean(news.isBreaking),
    });
    if (subs.length === 0) return { skipped: true, reason: 'No matching active subscriptions.' };

    const categorySlug =
      (news.category && typeof news.category === 'object' && news.category.slug) || 'latest';
    const articleSlug = news.slug || String(news._id);

    return await dispatchPushNotifications({
      subscriptions: subs,
      title: news.isBreaking ? `BREAKING: ${news.name}` : news.name,
      body:
        news.short_description?.slice(0, 140) ||
        'Tap to read the full story on Lokjyot News.',
      url: `/news/${encodeURIComponent(categorySlug)}/${encodeURIComponent(articleSlug)}`,
      image: news.image || '',
      type: news.isBreaking ? 'breaking' : 'personalized',
      newsId: news._id,
      sentBy,
    });
  } catch (pushErr) {
    if (logger && typeof logger.error === 'function') {
      logger.error(pushErr, 'Failed to dispatch article push notification');
    }
    return null;
  }
};

module.exports = {
  configureVapid,
  getVapidPublicKey,
  findMatchingSubscriptions,
  dispatchPushNotifications,
  notifySubscribersForPublishedNews,
};
