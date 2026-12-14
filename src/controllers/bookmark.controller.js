const mongoose = require('mongoose');
const Bookmark = require('../models/bookmark.model');
const News = require('../models/news.model');

const getBookmarks = async (request, reply) => {
  try {
    const page = Math.max(1, Number(request.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(request.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [bookmarks, total] = await Promise.all([
      Bookmark.find({ user: request.user.userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'news',
          populate: [
            { path: 'category', select: 'name' },
            { path: 'state', select: 'name code' },
            { path: 'district', select: 'name' },
            { path: 'publisher', select: 'name' },
          ],
        })
        .lean(),
      Bookmark.countDocuments({ user: request.user.userId }),
    ]);

    const items = bookmarks.filter((b) => b.news).map((b) => ({
      bookmarkId: b._id,
      savedAt: b.createdAt,
      ...b.news,
    }));

    return reply.status(200).send({
      message: 'Saved articles fetched successfully',
      data: items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch saved articles.' });
  }
};

const addBookmark = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ message: 'Invalid article ID.' });
    }

    const newsExists = await News.exists({ _id: newsId });
    if (!newsExists) {
      return reply.status(404).send({ message: 'Article not found.' });
    }

    const bookmark = await Bookmark.findOneAndUpdate(
      { user: request.user.userId, news: newsId },
      { user: request.user.userId, news: newsId },
      { upsert: true, new: true }
    );

    return reply.status(201).send({
      message: 'Article saved to bookmarks.',
      data: bookmark,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to save article.' });
  }
};

const removeBookmark = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ message: 'Invalid article ID.' });
    }

    await Bookmark.findOneAndDelete({ user: request.user.userId, news: newsId });
    return reply.status(200).send({ message: 'Article removed from bookmarks.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to remove bookmark.' });
  }
};

const checkBookmark = async (request, reply) => {
  try {
    const { newsId } = request.params;
    if (!mongoose.Types.ObjectId.isValid(newsId)) {
      return reply.status(400).send({ saved: false });
    }
    const exists = await Bookmark.exists({ user: request.user.userId, news: newsId });
    return reply.status(200).send({ saved: Boolean(exists) });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ saved: false });
  }
};

module.exports = {
  getBookmarks,
  addBookmark,
  removeBookmark,
  checkBookmark,
};
