const Submission = require('../models/submission.model');
const mongoose = require('mongoose');
const bodyParser = require('../utils/helper/bodyParser');
const { validateNews } = require('../schema-validation/news.validation');
const { validateSubmission } = require('../schema-validation/submission.validation');
const { notifyRoles } = require('../services/inAppNotification.service');

const getAll = async (request, reply) => {
    try {
        const { message, mobile, name, email, title, search, start_date, end_date, page = 1, limit = 20 } = request.query;

        const query = {};

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { title: { $regex: search, $options: 'i' } },
                { message: { $regex: search, $options: 'i' } },
            ];
        }
        if (name) query.name = { $regex: name, $options: 'i' };
        if (message) query.message = { $regex: message, $options: 'i' };
        if (mobile) query.mobile = { $regex: mobile, $options: 'i' };
        if (email) query.email = { $regex: email, $options: 'i' };
        if (title) query.title = { $regex: title, $options: 'i' };
        if (start_date || end_date) {
            query.createdAt = {};
            if (start_date) query.createdAt.$gte = new Date(start_date);
            if (end_date) query.createdAt.$lte = new Date(end_date);
        }

        const pageNum = Math.max(1, Number(page) || 1);
        const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
        const skip = (pageNum - 1) * limitNum;

        const [submissions, total] = await Promise.all([
            Submission.find(query).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
            Submission.countDocuments(query),
        ]);

        reply.status(200).send({
            message: submissions.length ? 'Submissions fetched successfully' : 'No Submissions found',
            data: submissions,
            pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
        });

    } catch (error) {
        console.error(error);
        reply.status(500).send({
            message: 'An error occurred while fetching the Submissions.',
            error: error.message
        });
    }
};

const getSingle = async (request, reply) => {
    try {
        const { id } = request.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return reply.status(400).send({
                message: 'Invalid submission ID format'
            });
        }

        const submission = await Submission.findById(id);

        if (!submission) {
            return reply.status(404).send({
                message: 'Submission not found'
            });
        }

        reply.status(200).send({
            message: 'Submission fetched successfully',
            data: submission
        });

    } catch (error) {
        console.error(error);
        reply.status(500).send({
            message: 'An error occurred while fetching the submission.',
            error: error.message
        });
    }
};

const create = async (request, reply) => {
    try {
        if (!request.isMultipart()) {
            return reply.status(422).send({ error: "Request must be multipart/form-data" });
        }

        let fields = await bodyParser(request);

        const validationResponse = await validateSubmission(fields, reply);
        if (validationResponse) return;

        const {
            name,
            mobile,
            email,
            title,
            message
        } = fields;

        const submission = await Submission.create({
            name,
            mobile,
            email,
            title,
            message
        });

        await notifyRoles(['admin', 'editor'], {
            type: 'citizen_submission',
            title: 'New Reader Submission',
            message: `${name || 'Reader'} submitted "${title || 'Enquiry'}".`,
            link: '/dashboard/submissions',
            actorName: name || 'Reader',
            metadata: { submissionId: submission._id },
        });

        reply.status(201).send({
            message: 'Submission created successfully',
            data: submission
        });

    } catch (error) {
        console.error(error);
        reply.status(500).send({
            message: 'Failed to create submission',
            error: error.message
        });
    }
};

const update = async (request, reply) => {
    try {

        if (!request.isMultipart()) {
            return reply
                .status(422)
                .send({ error: "Request must be multipart/form-data" });
        }

        let fields = await bodyParser(request, '/public/storage/news');

        let extracted_tags = Object.keys(fields)
            .filter((key) => key.startsWith("tags["))
            .sort((a, b) => {
                const indexA = parseInt(a.match(/\[(\d+)\]/)[1], 10);
                const indexB = parseInt(b.match(/\[(\d+)\]/)[1], 10);
                return indexA - indexB;
            })
            .map((key) => fields[key]);

        //Map keys

        fields.tags = extracted_tags;

        if (fields?.image) {
            fields.image = fields?.image;
        }

        const validationResponse = await validateNews(fields, reply);
        if (validationResponse) return;

        const { id } = request.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return reply.status(400).send({
                message: 'Invalid News ID format'
            });
        }

        // Validate category and tags if provided
        if (fields.category && !mongoose.Types.ObjectId.isValid(fields.category)) {
            return reply.status(400).send({
                message: 'Invalid category ID'
            });
        }
        if (fields.tags && (!Array.isArray(fields.tags) || !fields.tags.every(tag => mongoose.Types.ObjectId.isValid(tag)))) {
            return reply.status(400).send({
                message: 'Invalid tag IDs'
            });
        }

        const updatedNews = await News.findByIdAndUpdate(id, fields, {
            new: true,
            runValidators: true
        }).populate('category', 'name').populate('tags', 'name'); // Populate updated tag names

        if (!updatedNews) {
            return reply.status(404).send({
                message: 'News not found'
            });
        }

        reply.status(200).send({
            message: 'News updated successfully',
            data: updatedNews
        });

    } catch (error) {
        console.error(error);
        reply.status(500).send({
            message: 'An error occurred while updating the news.',
            error: error.message
        });
    }
};

const destroy = async (request, reply) => {
    try {
        const { id } = request.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return reply.status(400).send({
                message: 'Invalid submssion ID format'
            });
        }

        const submission = await Submission.findByIdAndDelete(id);

        if (!submission) {
            return reply.status(404).send({
                message: 'Submission not found'
            });
        }

        reply.status(200).send({
            message: 'Submission deleted successfully'
        });

    } catch (error) {
        console.error(error);
        reply.status(500).send({
            message: 'An error occurred while deleting the submission.',
            error: error.message
        });
    }
};

module.exports = {
    getAll,
    getSingle,
    create,
    update,
    destroy
};
