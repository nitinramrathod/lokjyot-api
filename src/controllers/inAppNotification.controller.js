const mongoose = require('mongoose');
const InAppNotification = require('../models/inAppNotification.model');

const getMyNotifications = async (request, reply) => {
  try {
    const userId = request.user?.userId;
    const limit = Math.min(50, Math.max(1, Number(request.query.limit) || 25));

    const [items, unreadCount] = await Promise.all([
      InAppNotification.find({ recipient: userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      InAppNotification.countDocuments({ recipient: userId, isRead: false }),
    ]);

    return reply.status(200).send({
      data: items,
      unreadCount,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to load notifications.' });
  }
};

const markAsRead = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid notification ID.' });
    }
    const updated = await InAppNotification.findOneAndUpdate(
      { _id: id, recipient: request.user?.userId },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!updated) {
      return reply.status(404).send({ message: 'Notification not found.' });
    }
    return reply.status(200).send({ data: updated });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update notification.' });
  }
};

const markAllAsRead = async (request, reply) => {
  try {
    await InAppNotification.updateMany(
      { recipient: request.user?.userId, isRead: false },
      { $set: { isRead: true } }
    );
    return reply.status(200).send({ message: 'All notifications marked as read.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update notifications.' });
  }
};

module.exports = {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};
