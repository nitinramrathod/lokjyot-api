const tagController = require('../controllers/tag.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function tagRoutes(fastify) {
  fastify.get('/', tagController.getAll);
  fastify.get('/:id', tagController.getSingle);
  fastify.post(
    '/',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    tagController.create
  );
  fastify.put(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    tagController.update
  );
  fastify.delete(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    tagController.destroy
  );
}

module.exports = tagRoutes;
