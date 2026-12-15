const Joi = require('joi');
const mongoose = require('mongoose');
const Correction = require('../models/correction.model');
const News = require('../models/news.model');
const ActivityLog = require('../models/activityLog.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');

const create = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      newsId: Joi.string().required(),
      reporterName: Joi.string().max(100).allow('').optional(),
      email: Joi.string().email({ tlds: { allow: false } }).allow('').optional(),
      issueType: Joi.string()
        .valid('factual_error', 'typo', 'broken_link', 'attribution', 'other')
        .default('factual_error'),
      description: Joi.string().min(10).max(2000).required(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    if (!mongoose.Types.ObjectId.isValid(fields.newsId)) {
      return reply.status(400).send({ message: 'Invalid article ID.' });
    }
    const exists = await News.exists({ _id: fields.newsId });
    if (!exists) {
      return reply.status(404).send({ message: 'Article not found.' });
    }

    const correction = await Correction.create({
      news: fields.newsId,
      reporterName: fields.reporterName?.trim() || 'Reader',
      email: fields.email?.trim() || '',
      issueType: fields.issueType || 'factual_error',
      description: fields.description.trim(),
      status: 'pending',
    });

    return reply.status(201).send({
      message: 'Correction request submitted. Our editorial desk will review it.',
      data: correction,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to submit correction.' });
  }
};

const getAllAdmin = async (request, reply) => {
  try {
    const { status, page = 1, limit = 15 } = request.query;
    const query = {};
    if (status) query.status = status;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 15));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      Correction.find(query)
        .populate('news', 'name slug')
        .populate('reviewedBy', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Correction.countDocuments(query),
    ]);

    return reply.status(200).send({
      message: 'Corrections fetched successfully',
      data: items,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch corrections.' });
  }
};

const updateStatus = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid correction ID.' });
    }
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      status: Joi.string().valid('pending', 'reviewed', 'resolved', 'dismissed').required(),
      adminNote: Joi.string().max(1000).allow('').optional(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const updated = await Correction.findByIdAndUpdate(
      id,
      {
        $set: {
          status: fields.status,
          adminNote: fields.adminNote || '',
          reviewedBy: request.user?.userId,
        },
      },
      { new: true }
    );

    if (!updated) return reply.status(404).send({ message: 'Correction not found.' });

    await ActivityLog.create({
      actor: request.user?.userId,
      actorRole: request.user?.role,
      action: `correction_${fields.status}`,
      entityType: 'Correction',
      entityId: String(updated._id),
      summary: `Marked correction #${updated._id} as ${fields.status}`,
    }).catch(() => {});

    return reply.status(200).send({ message: 'Correction updated.', data: updated });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update correction.' });
  }
};

module.exports = {
  create,
  getAllAdmin,
  updateStatus,
};
