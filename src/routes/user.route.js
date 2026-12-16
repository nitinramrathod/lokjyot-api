const userController = require('../controllers/user.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function userRoutes(fastify) {
  // Public writers endpoint for /our-writers page (no sensitive fields)
  fastify.get('/writers', userController.getPublicWriters);

  // Admin & Editor can list/view users; only Admin can create/edit/delete
  const editorial = [fastify.authenticate, requireRoles('admin', 'editor')];
  const adminOnly = [fastify.authenticate, requireRoles('admin')];
  fastify.get('/', { preHandler: editorial }, userController.getAll);
  fastify.get('/:id', { preHandler: editorial }, userController.getSingle);
  fastify.post('/', { preHandler: adminOnly }, userController.create);
  fastify.put('/:id', { preHandler: adminOnly }, userController.update);
  fastify.delete('/:id', { preHandler: adminOnly }, userController.destroy);
}

module.exports = userRoutes;
