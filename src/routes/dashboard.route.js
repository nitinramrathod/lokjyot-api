const dashboardController = require('../controllers/dashboard.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function routes(fastify) {
  fastify.get(
    '/stats',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor', 'writer')] },
    dashboardController.getStats
  );
}

module.exports = routes;
