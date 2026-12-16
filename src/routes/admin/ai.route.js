const aiContentController = require('../../controllers/aiContent.controller');
const { requireRoles } = require('../../middleware/rbac.middleware');

async function adminAiRoutes(fastify) {
  const staffRoles = requireRoles('admin', 'editor', 'writer');

  const rateLimitConfig = {
    max: 20,
    timeWindow: '1 minute',
  };

  fastify.post(
    '/research',
    {
      preHandler: [fastify.authenticate, staffRoles],
      config: { rateLimit: rateLimitConfig },
    },
    aiContentController.research
  );

  fastify.post(
    '/generate',
    {
      preHandler: [fastify.authenticate, staffRoles],
      config: { rateLimit: rateLimitConfig },
    },
    aiContentController.generate
  );

  fastify.post(
    '/validate',
    { preHandler: [fastify.authenticate, staffRoles] },
    aiContentController.validate
  );

  fastify.post(
    '/save',
    { preHandler: [fastify.authenticate, staffRoles] },
    aiContentController.save
  );

  fastify.post(
    '/upload-image',
    { preHandler: [fastify.authenticate, staffRoles] },
    aiContentController.uploadImage
  );
}

module.exports = adminAiRoutes;
