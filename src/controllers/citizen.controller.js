const crypto = require('crypto');
const mongoose = require('mongoose');
const CitizenSubmission = require('../models/citizenSubmission.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { logActivity } = require('../utils/helper/activityLogger');
const { notifyRoles } = require('../services/inAppNotification.service');

const VALID_TYPES = ['reporter_application', 'citizen_story', 'public_issue'];
const VALID_STATUSES = ['pending', 'approved', 'rejected'];

const PREFIX_MAP = {
  reporter_application: 'JL-REP',
  citizen_story: 'JL-STR',
  public_issue: 'JL-ISS',
};

const generateReferenceNumber = (submissionType) => {
  const prefix = PREFIX_MAP[submissionType] || 'JL-SUB';
  const year = new Date().getFullYear();
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${code}`;
};

const parseStringArray = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed.map((v) => String(v).trim()).filter(Boolean) : [];
      } catch {
        return [];
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const createSubmission = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const submissionType = String(fields.submissionType || '').trim();

    if (!VALID_TYPES.includes(submissionType)) {
      return reply.status(400).send({ message: 'Invalid submission type.' });
    }

    const fullName = String(fields.fullName || '').trim();
    const mobile = String(fields.mobile || '').trim();
    const email = String(fields.email || '').trim().toLowerCase();
    const consentAccepted =
      fields.consentAccepted === true || fields.consentAccepted === 'true';

    if (!fullName || fullName.length < 2) {
      return reply.status(400).send({ message: 'Full name is required.' });
    }
    if (!/^[6-9]\d{9}$/.test(mobile.replace(/[\s\-+]/g, '').slice(-10))) {
      return reply
        .status(400)
        .send({ message: 'Please enter a valid 10-digit Indian mobile number.' });
    }
    if (!consentAccepted) {
      return reply
        .status(400)
        .send({ message: 'You must agree to the accuracy and editorial guidelines.' });
    }

    const taluka = String(fields.taluka || '').trim();
    if (!taluka) {
      return reply.status(400).send({ message: 'Taluka selection is required.' });
    }

    if (submissionType === 'citizen_story' || submissionType === 'public_issue') {
      if (!fields.headline || String(fields.headline).trim().length < 5) {
        return reply
          .status(400)
          .send({ message: 'Headline or issue title (min 5 characters) is required.' });
      }
      if (!fields.description || String(fields.description).trim().length < 20) {
        return reply
          .status(400)
          .send({ message: 'Detailed description (min 20 characters) is required.' });
      }
    }

    const uploadedMedia = [];
    if (fields.image) uploadedMedia.push(fields.image);
    if (Array.isArray(fields.mediaUrls)) {
      uploadedMedia.push(...fields.mediaUrls.filter(Boolean));
    } else if (typeof fields.mediaUrls === 'string' && fields.mediaUrls.trim()) {
      uploadedMedia.push(...parseStringArray(fields.mediaUrls));
    }

    const referenceNumber = generateReferenceNumber(submissionType);

    const doc = await CitizenSubmission.create({
      submissionType,
      referenceNumber,
      status: 'pending',
      fullName,
      mobile,
      email,
      isAnonymous: fields.isAnonymous === true || fields.isAnonymous === 'true',
      district: String(fields.district || 'Jalna').trim(),
      taluka,
      village: String(fields.village || '').trim(),
      languagesKnown: parseStringArray(fields.languagesKnown),
      experience: String(fields.experience || '').trim(),
      areasOfInterest: parseStringArray(fields.areasOfInterest),
      bio: String(fields.bio || '').trim(),
      profilePhotoUrl:
        submissionType === 'reporter_application' ? fields.image || fields.profilePhotoUrl || '' : '',
      headline: String(fields.headline || '').trim(),
      description: String(fields.description || '').trim(),
      category: String(fields.category || '').trim(),
      issueCategory: String(fields.issueCategory || '').trim(),
      incidentDate: fields.incidentDate ? new Date(fields.incidentDate) : null,
      sourceInfo: String(fields.sourceInfo || '').trim(),
      mediaUrls: uploadedMedia,
      consentAccepted: true,
    });

    await notifyRoles(['admin', 'editor'], {
      type: 'citizen_submission',
      title: `New ${submissionType.replace(/_/g, ' ')}`,
      message: `${fullName} submitted a ${submissionType.replace(/_/g, ' ')} (${referenceNumber}) from ${taluka}.`,
      link: '/dashboard/citizen',
      actorName: fullName,
      metadata: { submissionId: doc._id, submissionType, referenceNumber },
    });

    return reply.status(201).send({
      message:
        'Your submission has been received and is pending editorial verification.',
      data: {
        referenceNumber: doc.referenceNumber,
        submissionType: doc.submissionType,
        status: doc.status,
        createdAt: doc.createdAt,
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: error.message || 'Failed to submit. Please try again.',
    });
  }
};

const getAllAdmin = async (request, reply) => {
  try {
    const { submissionType, status, taluka, page = 1, limit = 20 } = request.query;
    const query = {};
    if (submissionType && VALID_TYPES.includes(submissionType)) {
      query.submissionType = submissionType;
    }
    if (status && VALID_STATUSES.includes(status)) {
      query.status = status;
    }
    if (taluka) {
      query.taluka = { $regex: taluka, $options: 'i' };
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      CitizenSubmission.find(query)
        .populate('reviewedBy', 'name role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      CitizenSubmission.countDocuments(query),
    ]);

    return reply.status(200).send({
      data: items,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to load citizen submissions.' });
  }
};

const updateStatusAdmin = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid submission ID.' });
    }
    const { status, adminNote } = request.body || {};
    if (!VALID_STATUSES.includes(status)) {
      return reply.status(400).send({ message: 'Invalid status value.' });
    }

    const updated = await CitizenSubmission.findByIdAndUpdate(
      id,
      {
        status,
        adminNote: adminNote ? String(adminNote).trim() : '',
        reviewedBy: request.user?.userId,
        reviewedAt: new Date(),
      },
      { new: true }
    );

    if (!updated) {
      return reply.status(404).send({ message: 'Submission not found.' });
    }

    await logActivity({
      user: request.user,
      action: status === 'approved' ? 'approve' : status === 'rejected' ? 'reject' : 'update',
      entityType: 'citizen_submission',
      entityId: updated._id,
      summary: `${updated.submissionType} (${updated.referenceNumber}) marked ${status}`,
    });

    return reply.status(200).send({
      message: 'Submission status updated.',
      data: updated,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update submission.' });
  }
};

module.exports = {
  createSubmission,
  getAllAdmin,
  updateStatusAdmin,
};
