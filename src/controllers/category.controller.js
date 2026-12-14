const Category = require('../models/category.model');
const mongoose = require('mongoose');
const isValidObjectId = require('../utils/helper/validateObjectId');
const News = require('../models/news.model');
const { validateTag } = require('../schema-validation/tag.validation');
const bodyParser = require('../utils/helper/bodyParser');



// Get all categories
const getAll = async (req, res) => {
    try {
        const { search, page, limit } = req.query;
        const query = {};
        if (search) query.name = { $regex: search, $options: 'i' };

        if (page || limit) {
            const pageNum = Math.max(1, Number(page) || 1);
            const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
            const skip = (pageNum - 1) * limitNum;
            const [categories, total] = await Promise.all([
                Category.find(query).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
                Category.countDocuments(query),
            ]);
            return res.status(200).send({
                message: categories.length ? 'Categories fetched successfully' : 'No categories found',
                data: categories,
                pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
            });
        }

        const categories = await Category.find(query).sort({ createdAt: -1 });
        res.status(200).send({
            message: categories.length ? 'Categories fetched successfully' : 'No categories found',
            data: categories,
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while fetching categories.',
            error: error.message,
        });
    }
};

// Get a single category by ID
const getSingle = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Category ID format',
            });
        }

        const category = await Category.findById(id);

        if (!category) {
            return res.status(404).send({
                message: 'Category not found',
            });
        }

        res.status(200).send({
            message: 'Category fetched successfully',
            data: category,
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while fetching the category.',
            error: error.message,
        });
    }
};

// Create a new category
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

        const category = await Category.create({ name });

        reply.status(201).send({
            message: 'Category created successfully.',
            data: category,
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

        if (error.code === 11000) {
            return reply.status(400).send({
                message: 'Category name must be unique.',
            });
        }

        reply.status(500).send({
            message: 'An error occurred while creating the category.',
            error: error.message,
        });
    }
};

// Update a category by ID
const update = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Category ID format',
            });
        }

        const category = await Category.findByIdAndUpdate(id, req.body, {
            new: true,
            runValidators: true,
        });

        if (!category) {
            return res.status(404).send({
                message: 'Category not found.',
            });
        }

        res.status(200).send({
            message: 'Category updated successfully.',
            data: category,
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
            message: 'An error occurred while updating the category.',
            error: error.message,
        });
    }
};

// Delete a category by ID
const destroy = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).send({
                message: 'Invalid Category ID format',
            });
        }

        const category = await Category.findByIdAndDelete(id);

        if (!category) {
            return res.status(404).send({
                message: 'Category not found.',
            });
        }

        res.status(200).send({
            message: 'Category deleted successfully.',
        });
    } catch (error) {
        console.error(error);
        res.status(500).send({
            message: 'An error occurred while deleting the category.',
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