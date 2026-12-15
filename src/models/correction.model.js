const mongoose = require('mongoose');

const CorrectionSchema = new mongoose.Schema(
  {
    news: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'News',
      required: true,
      index: true,
    },
    reporterName: { type: String, trim: true, default: 'Reader' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    issueType: {
      type: String,
      enum: ['factual_error', 'typo', 'broken_link', 'attribution', 'other'],
      default: 'factual_error',
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'reviewed', 'resolved', 'dismissed'],
      default: 'pending',
      index: true,
    },
    adminNote: { type: String, trim: true, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Correction', CorrectionSchema);
