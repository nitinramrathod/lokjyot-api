const submissionController = require('../controllers/submission.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function routes(fastify) {
  const adminOnly = [fastify.authenticate, requireRoles('admin')];

  fastify.get('/', { preHandler: adminOnly }, submissionController.getAll);
  fastify.get('/:id', { preHandler: adminOnly }, submissionController.getSingle);
  fastify.post('/', submissionController.create);
  fastify.put('/:id', { preHandler: adminOnly }, submissionController.update);
  fastify.delete('/:id', { preHandler: adminOnly }, submissionController.destroy);
}

module.exports = routes;
