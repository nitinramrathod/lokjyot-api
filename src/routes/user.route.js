const userController = require('../controllers/user.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function userRoutes(fastify) {
  // Public writers endpoint for /our-writers page (no sensitive fields)
  fastify.get('/writers', userController.getPublicWriters);

  // Only Admin has full access to User management
  const adminOnly = [fastify.authenticate, requireRoles('admin')];
  fastify.get('/', { preHandler: adminOnly }, userController.getAll);
  fastify.get('/:id', { preHandler: adminOnly }, userController.getSingle);
  fastify.post('/', { preHandler: adminOnly }, userController.create);
  fastify.put('/:id', { preHandler: adminOnly }, userController.update);
  fastify.delete('/:id', { preHandler: adminOnly }, userController.destroy);
}

module.exports = userRoutes;
