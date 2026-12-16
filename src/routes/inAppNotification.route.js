const controller = require('../controllers/inAppNotification.controller');

async function inAppNotificationRoutes(fastify) {
  fastify.get('/', { preHandler: [fastify.authenticate] }, controller.getMyNotifications);
  fastify.patch('/read-all', { preHandler: [fastify.authenticate] }, controller.markAllAsRead);
  fastify.patch('/:id/read', { preHandler: [fastify.authenticate] }, controller.markAsRead);
}

module.exports = inAppNotificationRoutes;
