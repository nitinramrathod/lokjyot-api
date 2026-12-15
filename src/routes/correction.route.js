const correctionController = require('../controllers/correction.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function correctionRoutes(fastify) {
  fastify.post(
    '/',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    correctionController.create
  );

  const editorial = [fastify.authenticate, requireRoles('admin', 'editor')];
  fastify.get('/admin', { preHandler: editorial }, correctionController.getAllAdmin);
  fastify.patch('/admin/:id', { preHandler: editorial }, correctionController.updateStatus);
}

module.exports = correctionRoutes;
