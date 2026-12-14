const mongoose = require('mongoose');

const BookmarkSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    news: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'News',
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

BookmarkSchema.index({ user: 1, news: 1 }, { unique: true });

module.exports = mongoose.model('Bookmark', BookmarkSchema);
