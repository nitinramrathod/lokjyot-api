const Category = require('../models/category.model');
const User = require('../models/user.model');
const Submission = require('../models/submission.model');
const News = require('../models/news.model');
const Tag = require('../models/tag.model');
const Bookmark = require('../models/bookmark.model');
const PushSubscription = require('../models/pushSubscription.model');

const getStats = async (req, res) => {
  try {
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
      mostSavedAgg,
    ] = await Promise.all([
      Category.countDocuments(),
      User.countDocuments(),
      Submission.countDocuments(),
      Tag.countDocuments(),
      News.countDocuments({ type: 'article' }),
      News.countDocuments({ type: 'news' }),
      News.countDocuments({ status: 'active' }),
      News.countDocuments({ status: 'pending' }),
      News.countDocuments({ status: 'active', isBreaking: true }),
      Bookmark.countDocuments(),
      PushSubscription.countDocuments({ isActive: true }),
      News.find({ status: 'active' })
        .select('name slug type views publish_date category isBreaking')
        .populate('category', 'name')
        .sort({ views: -1, publish_date: -1 })
        .limit(5)
        .lean(),
      Bookmark.aggregate([
        { $group: { _id: '$news', saveCount: { $sum: 1 } } },
        { $sort: { saveCount: -1 } },
        { $limit: 5 },
      ]),
    ]);

    let mostSavedNews = [];
    if (mostSavedAgg.length > 0) {
      const savedIds = mostSavedAgg.map((item) => item._id);
      const savedDocs = await News.find({ _id: { $in: savedIds } })
        .select('name slug type views publish_date category')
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
