const newsController = require('../controllers/news.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function newsRoutes(fastify) {
  fastify.get('/', newsController.getAll);
  fastify.get('/by-districts', newsController.getByDistricts);
  fastify.get(
    '/:id',
    { preHandler: [fastify.optionalAuthenticate] },
    newsController.getSingle
  );
  fastify.get('/:id/related', newsController.getRelated);
  fastify.post('/:id/view', newsController.incrementView);
  fastify.patch(
    '/:id/status',
    { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] },
    newsController.changeStatus
  );
}

module.exports = newsRoutes;
