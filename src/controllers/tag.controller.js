const Tag = require('../models/tag.model');
const mongoose = require('mongoose');
const isValidObjectId = require('../utils/helper/validateObjectId');
const News = require('../models/news.model');
const { validateTag } = require('../schema-validation/tag.validation');
const bodyParser = require('../utils/helper/bodyParser');

// Get all tags
const getAll = async (req, res) => {
    try {
        const { search, page, limit } = req.query;
        const query = {};
        if (search) query.name = { $regex: search, $options: 'i' };

        if (page || limit) {
            const pageNum = Math.max(1, Number(page) || 1);
            const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
            const skip = (pageNum - 1) * limitNum;
            const [tags, total] = await Promise.all([
                Tag.find(query).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
                Tag.countDocuments(query),
            ]);
            return res.status(200).send({
                message: tags.length ? 'Tags fetched successfully' : 'No tags found',
                data: tags,
                pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
            });
        }

        const tags = await Tag.find(query).sort({ createdAt: -1 });
        res.status(200).send({
            message: tags.length ? 'Tags fetched successfully' : 'No tags found',
            data: tags,
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while fetching tags.',
            error: error.message,
        });
    }
};

// Get a single tag by ID
const getSingle = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Tag ID format',
            });
        }

        const tag = await Tag.findById(id);

        if (!tag) {
            return res.status(404).send({
                message: 'Tag not found',
            });
        }

        res.status(200).send({
            message: 'Tag fetched successfully',
            data: tag,
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while fetching the tag.',
            error: error.message,
        });
    }
};

// Create a new tag
const create = async (request, reply) => {
    try {
        if (!request.isMultipart()) {
            return reply
                .status(422)
                .send({ error: "Request must be multipart/form-data" });
        }

        let fields = await bodyParser(request, '/public/storage/news');
        
        const validationResponse = await validateTag(fields, reply);
        if (validationResponse) return;
        
        const { name } = fields;
        const tag = await Tag.create({ name });

        reply.status(201).send({
            message: 'Tag created successfully.',
            data: tag,
        });
    } catch (error) {
        console.error(error);

        if (error.name === 'ValidationError') {
            const validationErrors = Object.fromEntries(
                Object.values(error.errors).map(err => [err.path, err.message])
            );

            return reply.status(400).send({
                message: 'Validation failed',
                errors: validationErrors,
            });
        }

        reply.status(500).send({
            message: 'An error occurred while creating the tag.',
            error: error.message,
        });
    }
};

// Update a tag by ID
const update = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Tag ID format',
            });
        }

        const tag = await Tag.findByIdAndUpdate(id, req.body, {
            new: true,
            runValidators: true,
        });

        if (!tag) {
            return res.status(404).send({
                message: 'Tag not found.',
            });
        }

        res.status(200).send({
            message: 'Tag updated successfully.',
            data: tag,
        });
    } catch (error) {
        console.error(error);

        if (error.name === 'ValidationError') {
            const validationErrors = Object.fromEntries(
                Object.values(error.errors).map(err => [err.path, err.message])
            );

            return res.status(400).send({
                message: 'Validation failed',
                errors: validationErrors,
            });
        }

        res.status(500).send({
            message: 'An error occurred while updating the tag.',
            error: error.message,
        });
    }
};

// Delete a tag by ID
const destroy = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Tag ID format',
            });
        }

        const mappedWithNews = await News.findOne({ tags: { $in: [id] } });

        if (mappedWithNews) {
            return res.status(400).send({
                message: 'Tag is associated with news articles. Cannot delete.',
            });
        }

        const tag = await Tag.findByIdAndDelete(id);

        if (!tag) {
            return res.status(404).send({
                message: 'Tag not found.',
            });
        }

        res.status(200).send({
            message: 'Tag deleted successfully.',
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while deleting the tag.',
            error: error.message,
        });
    }
};

module.exports = {
    getAll,
    getSingle,
    create,
    update,
    destroy,
};