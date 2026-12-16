const InAppNotification = require('../models/inAppNotification.model');
const User = require('../models/user.model');

const notifyUser = async (recipientId, payload) => {
  try {
    if (!recipientId) return;
    await InAppNotification.create({
      recipient: recipientId,
      type: payload.type || 'general',
      title: String(payload.title || '').slice(0, 200),
      message: String(payload.message || '').slice(0, 600),
      link: payload.link || '',
      actorName: payload.actorName || '',
      metadata: payload.metadata || {},
    });
  } catch {
    // Non-blocking in-app notification
  }
};

const notifyRoles = async (roles = [], payload) => {
  try {
    if (!Array.isArray(roles) || roles.length === 0) return;
    const users = await User.find({
      role: { $in: roles },
      isActive: { $ne: false },
    })
      .select('_id')
      .lean();

    if (users.length === 0) return;

    const docs = users.map((u) => ({
      recipient: u._id,
      type: payload.type || 'general',
      title: String(payload.title || '').slice(0, 200),
      message: String(payload.message || '').slice(0, 600),
      link: payload.link || '',
      actorName: payload.actorName || '',
      metadata: payload.metadata || {},
    }));

    await InAppNotification.insertMany(docs, { ordered: false });
  } catch {
    // Non-blocking in-app notification
  }
};

module.exports = {
  notifyUser,
  notifyRoles,
};
