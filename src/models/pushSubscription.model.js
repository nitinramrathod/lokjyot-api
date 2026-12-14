const mongoose = require('mongoose');

const PushSubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    preferences: {
      states: [{ type: mongoose.Schema.Types.ObjectId, ref: 'State' }],
      districts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'District' }],
      subDistricts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SubDistrict' }],
      categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
      tags: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag' }],
    },
    userAgent: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PushSubscription', PushSubscriptionSchema);
