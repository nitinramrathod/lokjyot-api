const likeController = require('../controllers/like.controller');

async function likeRoutes(fastify) {
  fastify.get(
    '/:newsId',
    { preHandler: [fastify.optionalAuthenticate] },
    likeController.getLikeStatus
  );
  fastify.post(
    '/:newsId',
    { preHandler: [fastify.authenticate] },
    likeController.addLike
  );
  fastify.delete(
    '/:newsId',
    { preHandler: [fastify.authenticate] },
    likeController.removeLike
  );
}

module.exports = likeRoutes;
