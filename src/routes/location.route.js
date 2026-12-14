const locationController = require('../controllers/location.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function locationRoutes(fastify) {
  fastify.get('/states', locationController.getStates);
  fastify.get('/districts', locationController.getDistricts);
  fastify.get('/sub-districts', locationController.getSubDistricts);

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
}

module.exports = locationRoutes;
