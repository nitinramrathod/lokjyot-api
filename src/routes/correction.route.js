const correctionController = require('../controllers/correction.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function correctionRoutes(fastify) {
  fastify.post(
    '/',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    correctionController.create
  );

  const adminOnly = [fastify.authenticate, requireRoles('admin')];
  fastify.get('/admin', { preHandler: adminOnly }, correctionController.getAllAdmin);
  fastify.patch('/admin/:id', { preHandler: adminOnly }, correctionController.updateStatus);
}

module.exports = correctionRoutes;
