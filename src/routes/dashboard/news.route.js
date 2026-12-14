const newsController = require('../../controllers/news.controller');
const { requireRoles } = require('../../middleware/rbac.middleware');

async function adminNewsRoutes(fastify) {
  const staffRoles = requireRoles('admin', 'editor', 'writer');
  const editorialRoles = requireRoles('admin', 'editor');

  fastify.get(
    '/',
    { preHandler: [fastify.authenticate, staffRoles] },
    newsController.adminGetAll
  );
  fastify.get(
    '/:id',
    { preHandler: [fastify.authenticate, staffRoles] },
    newsController.getSingle
  );
  fastify.post(
    '/',
    { preHandler: [fastify.authenticate, staffRoles] },
    newsController.create
  );
  fastify.put(
    '/:id',
    { preHandler: [fastify.authenticate, staffRoles] },
    newsController.update
  );
  fastify.delete(
    '/:id',
    { preHandler: [fastify.authenticate, editorialRoles] },
    newsController.destroy
  );
  fastify.post(
    '/change-status/:id',
    { preHandler: [fastify.authenticate, editorialRoles] },
    newsController.changeStatus
  );
  fastify.patch(
    '/:id/flags',
    { preHandler: [fastify.authenticate, editorialRoles] },
    newsController.toggleFlags
  );
}

module.exports = adminNewsRoutes;
