const activityLogController = require('../controllers/activityLog.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function activityLogRoutes(fastify) {
  const adminOnly = [fastify.authenticate, requireRoles('admin')];
  fastify.get('/', { preHandler: adminOnly }, activityLogController.getActivityLogs);
}

module.exports = activityLogRoutes;
