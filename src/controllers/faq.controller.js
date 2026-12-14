const Joi = require('joi');
const mongoose = require('mongoose');
const Faq = require('../models/faq.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');

const faqSchema = Joi.object({
  question: Joi.string().min(5).max(500).required(),
  answer: Joi.string().min(5).max(5000).required(),
  category: Joi.string().min(2).max(100).default('General'),
  displayOrder: Joi.number().integer().min(0).default(0),
  status: Joi.string().valid('published', 'draft').default('published'),
}).unknown(true);

const getPublished = async (request, reply) => {
  try {
    const { category, search } = request.query;
    const query = { status: 'published' };
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { question: { $regex: search, $options: 'i' } },
        { answer: { $regex: search, $options: 'i' } },
      ];
    }

    const faqs = await Faq.find(query)
      .sort({ category: 1, displayOrder: 1, createdAt: 1 })
      .lean();

    return reply.status(200).send({ message: 'FAQs fetched successfully', data: faqs });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch FAQs.' });
  }
};

const getAllAdmin = async (request, reply) => {
  try {
    const { category, status, search, page = 1, limit = 20 } = request.query;
    const query = {};
    if (category) query.category = category;
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { question: { $regex: search, $options: 'i' } },
        { answer: { $regex: search, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [faqs, total] = await Promise.all([
      Faq.find(query).sort({ displayOrder: 1, createdAt: -1 }).skip(skip).limit(limitNum).lean(),
      Faq.countDocuments(query),
    ]);

    return reply.status(200).send({
      message: 'All FAQs fetched successfully',
      data: faqs,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch FAQs.' });
  }
};

const create = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const invalid = await handleValidationError(fields, reply, faqSchema);
    if (invalid) return;

    const faq = await Faq.create({
      question: fields.question.trim(),
      answer: fields.answer.trim(),
      category: (fields.category || 'General').trim(),
      displayOrder: Number(fields.displayOrder) || 0,
      status: fields.status || 'published',
      createdBy: request.user?.userId,
    });

    return reply.status(201).send({ message: 'FAQ created successfully', data: faq });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to create FAQ.' });
  }
};

const update = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid FAQ ID.' });
    }

    const fields = await parseRequestBody(request);
    const invalid = await handleValidationError(fields, reply, faqSchema);
    if (invalid) return;

    const faq = await Faq.findByIdAndUpdate(
      id,
      {
        question: fields.question.trim(),
        answer: fields.answer.trim(),
        category: (fields.category || 'General').trim(),
        displayOrder: Number(fields.displayOrder) || 0,
        status: fields.status || 'published',
      },
      { new: true, runValidators: true }
    );

    if (!faq) {
      return reply.status(404).send({ message: 'FAQ not found.' });
    }

    return reply.status(200).send({ message: 'FAQ updated successfully', data: faq });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update FAQ.' });
  }
};

const destroy = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid FAQ ID.' });
    }

    const faq = await Faq.findByIdAndDelete(id);
    if (!faq) {
      return reply.status(404).send({ message: 'FAQ not found.' });
    }

    return reply.status(200).send({ message: 'FAQ deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to delete FAQ.' });
  }
};

module.exports = {
  getPublished,
  getAllAdmin,
  create,
  update,
  destroy,
};
