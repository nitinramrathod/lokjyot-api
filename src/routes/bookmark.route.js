const bookmarkController = require('../controllers/bookmark.controller');

async function bookmarkRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', bookmarkController.getBookmarks);
  fastify.get('/check/:newsId', bookmarkController.checkBookmark);
  fastify.post('/:newsId', bookmarkController.addBookmark);
  fastify.delete('/:newsId', bookmarkController.removeBookmark);
}

module.exports = bookmarkRoutes;
