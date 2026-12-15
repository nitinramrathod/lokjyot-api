const mongoose = require('mongoose');

const CitizenSubmissionSchema = new mongoose.Schema(
  {
    submissionType: {
      type: String,
      enum: ['reporter_application', 'citizen_story', 'public_issue'],
      required: true,
      index: true,
    },
    referenceNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    // Submitter details (phone/email never exposed on public endpoints)
    fullName: { type: String, required: true, trim: true, maxlength: 150 },
    mobile: { type: String, required: true, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 180, default: '' },
    isAnonymous: { type: Boolean, default: false },

    // Geographic location (Jalna-first)
    district: { type: String, trim: true, default: 'Jalna' },
    taluka: { type: String, trim: true, default: '' },
    village: { type: String, trim: true, default: '' },

    // Reporter application fields
    languagesKnown: [{ type: String, trim: true }],
    experience: { type: String, trim: true, maxlength: 2000, default: '' },
    areasOfInterest: [{ type: String, trim: true }],
    bio: { type: String, trim: true, maxlength: 2000, default: '' },
    profilePhotoUrl: { type: String, trim: true, default: '' },

    // Citizen story & public issue fields
    headline: { type: String, trim: true, maxlength: 300, default: '' },
    description: { type: String, trim: true, maxlength: 8000, default: '' },
    category: { type: String, trim: true, default: '' },
    issueCategory: { type: String, trim: true, default: '' },
    incidentDate: { type: Date, default: null },
    sourceInfo: { type: String, trim: true, maxlength: 1000, default: '' },
    mediaUrls: [{ type: String, trim: true }],

    // Consent & Moderation
    consentAccepted: { type: Boolean, required: true, default: false },
    adminNote: { type: String, trim: true, maxlength: 1000, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

CitizenSubmissionSchema.index({ submissionType: 1, status: 1, createdAt: -1 });

module.exports =
  mongoose.models.CitizenSubmission ||
  mongoose.model('CitizenSubmission', CitizenSubmissionSchema);
