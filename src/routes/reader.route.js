const readerController = require('../controllers/reader.controller');

async function readerRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/profile', readerController.getProfile);
  fastify.put('/profile', readerController.updateProfile);
  fastify.put('/preferences', readerController.updatePreferences);
  fastify.put('/change-password', readerController.changePassword);
  fastify.delete('/account', readerController.deleteAccount);
}

module.exports = readerRoutes;
