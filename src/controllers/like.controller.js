const mongoose = require('mongoose');
const Like = require('../models/like.model');
const News = require('../models/news.model');

const getLikeStatus = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ liked: false, count: 0 });
    }

    const [count, userLike] = await Promise.all([
      Like.countDocuments({ news: newsId }),
      request.user?.userId
        ? Like.exists({ user: request.user.userId, news: newsId })
        : Promise.resolve(false),
    ]);

    return reply.status(200).send({ liked: Boolean(userLike), count });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ liked: false, count: 0 });
  }
};

const addLike = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ message: 'Invalid article ID.' });
    }

    const newsExists = await News.exists({ _id: newsId });
    if (!newsExists) {
      return reply.status(404).send({ message: 'Article not found.' });
    }

    await Like.findOneAndUpdate(
      { user: request.user.userId, news: newsId },
      { user: request.user.userId, news: newsId },
      { upsert: true, new: true }
    );

    const count = await Like.countDocuments({ news: newsId });
    await News.findByIdAndUpdate(newsId, { $set: { likesCount: count } });

    return reply.status(200).send({
      message: 'Article liked.',
      liked: true,
      count,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to like article.' });
  }
};

const removeLike = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ message: 'Invalid article ID.' });
    }

    await Like.findOneAndDelete({ user: request.user.userId, news: newsId });
    const count = await Like.countDocuments({ news: newsId });
    await News.findByIdAndUpdate(newsId, { $set: { likesCount: count } });

    return reply.status(200).send({
      message: 'Like removed.',
      liked: false,
      count,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to remove like.' });
  }
};

module.exports = {
  getLikeStatus,
  addLike,
  removeLike,
};
