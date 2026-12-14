const bookmarkController = require('../controllers/bookmark.controller');

async function bookmarkRoutes(fastify) {
  fastify.get(
    '/check/:newsId',
    { preHandler: [fastify.optionalAuthenticate] },
    bookmarkController.checkBookmark
  );

  fastify.get('/', { preHandler: [fastify.authenticate] }, bookmarkController.getBookmarks);
  fastify.post('/:newsId', { preHandler: [fastify.authenticate] }, bookmarkController.addBookmark);
  fastify.delete('/:newsId', { preHandler: [fastify.authenticate] }, bookmarkController.removeBookmark);
}

module.exports = bookmarkRoutes;
