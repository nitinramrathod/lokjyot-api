const mongoose = require('mongoose');
const { transliterateSlug } = require('../utils/helper/slugify');

const TagSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      unique: true,
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
  },
  { timestamps: true }
);

TagSchema.pre('save', async function (next) {
  if (!this.slug || this.isModified('name')) {
    const base = transliterateSlug(this.name) || String(this._id);
    let candidate = base;
    let counter = 2;
    while (
      await mongoose.models.Tag.exists({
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

module.exports = mongoose.model('Tag', TagSchema);