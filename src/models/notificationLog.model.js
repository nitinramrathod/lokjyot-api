const mongoose = require('mongoose');

const NotificationLogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    url: { type: String, default: '/' },
    type: {
      type: String,
      enum: ['breaking', 'announcement', 'personalized'],
      default: 'announcement',
      index: true,
    },
    news: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'News',
      index: true,
    },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    targetCount: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    failureCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['queued', 'sent', 'partial', 'failed'],
      default: 'sent',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('NotificationLog', NotificationLogSchema);
