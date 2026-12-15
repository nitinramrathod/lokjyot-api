const locationController = require('../controllers/location.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function locationRoutes(fastify) {
  fastify.get('/states', locationController.getStates);
  fastify.get('/districts', locationController.getDistricts);
  fastify.get('/sub-districts', locationController.getSubDistricts);
  fastify.get('/news-area', locationController.getNewsArea);
  fastify.put(
    '/news-area',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.updateNewsArea
  );

  fastify.post(
    '/states',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.createState
  );
  fastify.post(
    '/districts',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.createDistrict
  );
  fastify.post(
    '/sub-districts',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.createSubDistrict
  );

  fastify.delete(
    '/states/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.deleteState
  );
  fastify.delete(
    '/districts/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.deleteDistrict
  );
  fastify.delete(
    '/sub-districts/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    locationController.deleteSubDistrict
  );
}

module.exports = locationRoutes;
