const mongoose = require('mongoose');

const InAppNotificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'writer_submission',
        'citizen_submission',
        'article_approved',
        'article_rejected',
        'general',
      ],
      default: 'general',
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    link: { type: String, trim: true, default: '' },
    actorName: { type: String, trim: true, default: '' },
    isRead: { type: Boolean, default: false, index: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

InAppNotificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports =
  mongoose.models.InAppNotification ||
  mongoose.model('InAppNotification', InAppNotificationSchema);
