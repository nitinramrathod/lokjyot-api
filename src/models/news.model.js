const mongoose = require('mongoose');
const { transliterateSlug } = require('../utils/helper/slugify');

const NewsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      index: true,
    },
    short_description: {
      type: String,
      trim: true,
    },
    location: {
      type: String,
      trim: true,
    },
    country: {
      type: String,
      default: 'India',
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
    contentLabel: {
      type: String,
      enum: ['news', 'opinion', 'sponsored', 'press_release', 'fact_check'],
      default: 'news',
    },
    photoCredit: {
      type: String,
      trim: true,
      default: '',
    },
    sourceInfo: {
      type: String,
      trim: true,
      default: '',
    },
    researchNotes: {
      type: String,
      trim: true,
      default: '',
    },
    sourceUrls: [
      {
        title: { type: String, trim: true, default: '' },
        url: { type: String, trim: true, default: '' },
        publisher: { type: String, trim: true, default: '' },
        publishedAt: { type: String, trim: true, default: '' },
      },
    ],
    isAiGenerated: {
      type: Boolean,
      default: false,
      index: true,
    },
    taluka: {
      type: String,
      trim: true,
      index: true,
    },
    village: {
      type: String,
      trim: true,
    },
    scheduledAt: {
      type: Date,
      index: true,
    },
    seoTitle: {
      type: String,
      trim: true,
    },
    seoDescription: {
      type: String,
      trim: true,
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
    placements: [
      {
        type: String,
        enum: [
          'hero',
          'trending',
          'latest',
          'regional',
          'category_showcase',
          'local_news',
          'world_news',
        ],
      },
    ],
    views: {
      type: Number,
      default: 0,
      index: true,
    },
    likesCount: {
      type: Number,
      default: 0,
    },
    bookmarksCount: {
      type: Number,
      default: 0,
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
NewsSchema.index({ status: 1, placements: 1, publish_date: -1 });

NewsSchema.pre('save', async function (next) {
  if (!this.slug || this.isModified('name')) {
    const base = transliterateSlug(this.name) || String(this._id);
    let candidate = base;
    let counter = 2;
    while (
      await mongoose.models.News.exists({
        slug: candidate,
        _id: { $ne: this._id },
      })
    ) {
      candidate = `${base}-${counter}`;
      counter += 1;
    }
    this.slug = candidate;
  }
  next();
});

const News = mongoose.model('News', NewsSchema);

module.exports = News;
