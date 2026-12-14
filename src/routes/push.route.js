const pushController = require('../controllers/push.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function pushRoutes(fastify) {
  fastify.get('/vapid-public-key', pushController.getPublicKey);
  fastify.post(
    '/subscribe',
    { preHandler: [fastify.optionalAuthenticate] },
    pushController.subscribe
  );
  fastify.post('/unsubscribe', pushController.unsubscribe);

  fastify.post(
    '/admin/send',
    {
      preHandler: [fastify.authenticate, requireRoles('admin', 'editor')],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    pushController.sendAdminNotification
  );
  fastify.get(
    '/admin/logs',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    pushController.getAdminLogs
  );
}

module.exports = pushRoutes;
