const submissionController = require('../controllers/submission.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function routes(fastify) {
  const editorial = [fastify.authenticate, requireRoles('admin', 'editor')];

  fastify.get('/', { preHandler: editorial }, submissionController.getAll);
  fastify.get('/:id', { preHandler: editorial }, submissionController.getSingle);
  fastify.post('/', submissionController.create);
  fastify.put('/:id', { preHandler: editorial }, submissionController.update);
  fastify.delete('/:id', { preHandler: editorial }, submissionController.destroy);
}

module.exports = routes;
