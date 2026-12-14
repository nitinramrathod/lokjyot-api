const mongoose = require('mongoose');

const NewsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    short_description: {
      type: String,
      trim: true,
    },
    location: {
      type: String,
      trim: true,
    },
    state: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'State',
      index: true,
    },
    district: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'District',
      index: true,
    },
    subDistrict: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubDistrict',
      index: true,
    },
    image: {
      type: String,
      trim: true,
    },
    videoUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      required: [true, 'Status is required'],
      trim: true,
      default: 'pending',
      enum: ['active', 'inactive', 'pending', 'rejected'],
      index: true,
    },
    type: {
      type: String,
      required: [true, 'Type is required'],
      trim: true,
      default: 'news',
      enum: ['news', 'article'],
      index: true,
    },
    isBreaking: {
      type: Boolean,
      default: false,
      index: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },
    views: {
      type: Number,
      default: 0,
      index: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category is required'],
      index: true,
    },
    publisher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User is required'],
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    tags: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tag',
      },
    ],
    entities: [
      {
        type: String,
        trim: true,
      },
    ],
    relatedArticles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'News',
      },
    ],
    long_description: {
      type: String,
      required: [true, 'Long description is required'],
      trim: true,
    },
    publish_date: {
      type: Date,
      trim: true,
      index: true,
    },
    author_name: {
      type: String,
      required: [true, 'Author is required'],
      trim: true,
    },
  },
  { timestamps: true }
);

NewsSchema.index({ status: 1, publish_date: -1, createdAt: -1 });
NewsSchema.index({ status: 1, category: 1, publish_date: -1 });
NewsSchema.index({ status: 1, state: 1, district: 1, subDistrict: 1 });
NewsSchema.index({ status: 1, views: -1 });
NewsSchema.index({ status: 1, isBreaking: 1, createdAt: -1 });

const News = mongoose.model('News', NewsSchema);

module.exports = News;
