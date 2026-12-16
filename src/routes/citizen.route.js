const citizenController = require('../controllers/citizen.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function citizenRoutes(fastify) {
  fastify.post(
    '/',
    { config: { rateLimit: { max: 8, timeWindow: '10 minutes' } } },
    citizenController.createSubmission
  );

  const adminOnly = [fastify.authenticate, requireRoles('admin')];
  fastify.get('/admin', { preHandler: adminOnly }, citizenController.getAllAdmin);
  fastify.patch('/admin/:id', { preHandler: adminOnly }, citizenController.updateStatusAdmin);
}

module.exports = citizenRoutes;
