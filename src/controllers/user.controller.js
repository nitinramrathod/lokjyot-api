const User = require('../models/user.model');
const mongoose = require('mongoose');
const { validateUser } = require('../schema-validation/user.validation');
const parseRequestBody = require('../utils/helper/parseRequestBody');

const STAFF_AND_USER_ROLES = ['admin', 'writer', 'editor', 'reader', 'publisher'];

const getAll = async (request, reply) => {
  try {
    const { role, search, page = 1, limit = 20 } = request.query;
    const query = {};
    if (role) query.role = role;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { mobile: { $regex: search, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [users, total] = await Promise.all([
      User.find(query).select('-password').sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      User.countDocuments(query),
    ]);

    return reply.status(200).send({
      message: users.length ? 'Users fetched successfully' : 'No users found',
      data: users,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while fetching users.',
      error: error.message,
    });
  }
};

const getPublicWriters = async (_request, reply) => {
  try {
    const writers = await User.find({
      role: { $in: ['admin', 'writer', 'editor', 'publisher'] },
      isActive: { $ne: false },
    })
      .select('name bio image role')
      .sort({ createdAt: -1 })
      .lean();

    return reply.status(200).send({
      message: 'Writers fetched successfully',
      data: writers,
    });
  } catch (error) {
    return reply.status(500).send({ message: 'Failed to fetch writers.' });
  }
};

const getSingle = async (request, reply) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(request.params.id)) {
      return reply.status(400).send({ message: 'Invalid User ID format' });
    }

    const user = await User.findById(request.params.id).select('-password');
    if (!user) {
      return reply.status(404).send({ message: 'User not found' });
    }

    return reply.status(200).send({ data: user });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while fetching the user.',
      error: error.message,
    });
  }
};

const create = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const validationResponse = await validateUser(fields, reply);
    if (validationResponse) return;

    const { name, email, password, role, image, bio, mobile } = fields;

    if (!STAFF_AND_USER_ROLES.includes(role)) {
      return reply.status(422).send({
        message: 'Invalid role. Allowed roles are: ' + STAFF_AND_USER_ROLES.join(', '),
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return reply.status(409).send({ message: 'A user with this email already exists.' });
    }

    const user = await User.create({
      name,
      email: normalizedEmail,
      password,
      role: role === 'publisher' ? 'writer' : role,
      image: image || '',
      mobile: mobile || '',
      bio: bio || '',
      emailVerified: true,
    });

    return reply.status(201).send({
      data: user,
      message: 'User created successfully.',
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'Failed to create user.',
      error: error.message,
    });
  }
};

const update = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid User ID format' });
    }

    const fields = await parseRequestBody(request);
    const validationResponse = await validateUser(fields, reply, true);
    if (validationResponse) return;

    const user = await User.findById(id);
    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    if (fields.role && !STAFF_AND_USER_ROLES.includes(fields.role)) {
      return reply.status(422).send({ message: 'Invalid role.' });
    }

    if (fields.name !== undefined) user.name = fields.name;
    if (fields.email !== undefined) user.email = String(fields.email).toLowerCase().trim();
    if (fields.role !== undefined) user.role = fields.role === 'publisher' ? 'writer' : fields.role;
    if (fields.bio !== undefined) user.bio = fields.bio;
    if (fields.mobile !== undefined) user.mobile = fields.mobile;
    if (fields.image !== undefined) user.image = fields.image;
    if (fields.isActive !== undefined) user.isActive = fields.isActive === true || fields.isActive === 'true';
    if (fields.password) user.password = fields.password; // Triggers pre-save bcrypt hash!

    await user.save();

    return reply.status(200).send({
      data: user,
      message: 'User updated successfully.',
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while updating the user.',
      error: error.message,
    });
  }
};

const destroy = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid User ID format' });
    }

    if (String(request.user?.userId) === String(id)) {
      return reply.status(400).send({ message: 'You cannot delete your own active admin account.' });
    }

    const user = await User.findByIdAndDelete(id);
    if (!user) {
      return reply.status(404).send({ message: 'User not found' });
    }

    return reply.status(200).send({ message: 'Record deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      message: 'An error occurred while deleting the user.',
      error: error.message,
    });
  }
};

module.exports = {
  getAll,
  getPublicWriters,
  getSingle,
  create,
  update,
  destroy,
};
