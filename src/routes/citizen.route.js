const citizenController = require('../controllers/citizen.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function citizenRoutes(fastify) {
  fastify.post(
    '/',
    { config: { rateLimit: { max: 8, timeWindow: '10 minutes' } } },
    citizenController.createSubmission
  );

  const editorial = [fastify.authenticate, requireRoles('admin', 'editor')];
  fastify.get('/admin', { preHandler: editorial }, citizenController.getAllAdmin);
  fastify.patch('/admin/:id', { preHandler: editorial }, citizenController.updateStatusAdmin);
}

module.exports = citizenRoutes;
