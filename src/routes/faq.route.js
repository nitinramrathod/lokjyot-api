const faqController = require('../controllers/faq.controller');
const { requireRoles } = require('../middleware/rbac.middleware');

async function faqRoutes(fastify) {
  // Public
  fastify.get('/', faqController.getPublished);

  // Admin only
  fastify.get(
    '/admin',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    faqController.getAllAdmin
  );
  fastify.post(
    '/',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    faqController.create
  );
  fastify.put(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    faqController.update
  );
  fastify.delete(
    '/:id',
    { preHandler: [fastify.authenticate, requireRoles('admin')] },
    faqController.destroy
  );
}

module.exports = faqRoutes;
