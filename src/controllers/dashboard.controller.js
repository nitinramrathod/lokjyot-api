const mongoose = require('mongoose');
const Category = require('../models/category.model');
const User = require('../models/user.model');
const Submission = require('../models/submission.model');
const News = require('../models/news.model');
const Tag = require('../models/tag.model');
const Bookmark = require('../models/bookmark.model');
const PushSubscription = require('../models/pushSubscription.model');
const { normalizeRole } = require('../middleware/rbac.middleware');

const getStats = async (req, res) => {
  try {
    const role = normalizeRole(req.user?.role);
    const isAdmin = role === 'admin';
    const isWriter = role === 'writer';
    const userId = req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : null;
    const ownerFilter = isWriter && userId ? { publisher: userId } : {};

    let writerNewsIds = null;
    if (isWriter && userId) {
      const writerDocs = await News.find({ publisher: userId }).select('_id').lean();
      writerNewsIds = writerDocs.map((d) => d._id);
    }

    const bookmarkMatch = writerNewsIds ? { news: { $in: writerNewsIds } } : {};

    const [
      categoryCount,
      userCount,
      submissionCount,
      tagCount,
      articleCount,
      newsCount,
      activeNews,
      pendingNews,
      breakingNewsCount,
      totalBookmarks,
      totalPushSubscribers,
      mostReadNews,
      mostLikedNews,
      mostSavedAgg,
    ] = await Promise.all([
      Category.countDocuments(),
      isAdmin ? User.countDocuments() : Promise.resolve(0),
      isAdmin ? Submission.countDocuments() : Promise.resolve(0),
      Tag.countDocuments(),
      News.countDocuments({ ...ownerFilter, type: 'article' }),
      News.countDocuments({ ...ownerFilter, type: 'news' }),
      News.countDocuments({ ...ownerFilter, status: 'active' }),
      News.countDocuments({ ...ownerFilter, status: 'pending' }),
      News.countDocuments({ ...ownerFilter, status: 'active', isBreaking: true }),
      Bookmark.countDocuments(bookmarkMatch),
      isAdmin ? PushSubscription.countDocuments({ isActive: true }) : Promise.resolve(0),
      News.find({ ...ownerFilter, status: 'active' })
        .select('name slug type views likesCount publish_date category isBreaking')
        .populate('category', 'name')
        .sort({ views: -1, publish_date: -1 })
        .limit(5)
        .lean(),
      News.find({ ...ownerFilter, status: 'active', likesCount: { $gt: 0 } })
        .select('name slug type views likesCount publish_date category isBreaking')
        .populate('category', 'name')
        .sort({ likesCount: -1, views: -1, publish_date: -1 })
        .limit(5)
        .lean(),
      Bookmark.aggregate([
        ...(writerNewsIds ? [{ $match: { news: { $in: writerNewsIds } } }] : []),
        { $group: { _id: '$news', saveCount: { $sum: 1 } } },
        { $sort: { saveCount: -1 } },
        { $limit: 5 },
      ]),
    ]);

    let mostSavedNews = [];
    if (mostSavedAgg.length > 0) {
      const savedIds = mostSavedAgg.map((item) => item._id);
      const savedDocs = await News.find({ _id: { $in: savedIds }, ...ownerFilter })
        .select('name slug type views likesCount publish_date category')
        .populate('category', 'name')
        .lean();
      const docMap = new Map(savedDocs.map((d) => [String(d._id), d]));
      mostSavedNews = mostSavedAgg
        .map((agg) => {
          const doc = docMap.get(String(agg._id));
          if (!doc) return null;
          return { ...doc, saveCount: agg.saveCount };
        })
        .filter(Boolean);
    }

    return res.status(200).send({
      message: 'Statistics fetched successfully',
      data: {
        totalCategories: categoryCount,
        totalUsers: userCount,
        totalSubmissions: submissionCount,
        totalTags: tagCount,
        totalArticles: articleCount,
        totalNews: newsCount,
        activeNews,
        pendingNews,
        breakingNewsCount,
        totalBookmarks,
        totalPushSubscribers,
        mostReadNews,
        mostLikedNews,
        mostSavedNews,
      },
    });
  } catch (error) {
    req.log.error(error);
    return res.status(500).send({
      message: 'An error occurred while fetching statistics.',
      error: error.message,
    });
  }
};

module.exports = {
  getStats,
};
