const categoryController = require('../controllers/category.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function categoryRoutes(fastify) {
  fastify.get('/', categoryController.getAll);
  fastify.get('/:id', categoryController.getSingle);
  fastify.post(
    '/',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    categoryController.create
  );
  fastify.put(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    categoryController.update
  );
  fastify.delete(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    categoryController.destroy
  );
}

module.exports = categoryRoutes;
