const Joi = require('joi');
const mongoose = require('mongoose');
const User = require('../models/user.model');
const Bookmark = require('../models/bookmark.model');
const PushSubscription = require('../models/pushSubscription.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');
const { serializeUser, COOKIE_NAME } = require('./auth.controller');

const getProfile = async (request, reply) => {
  try {
    const user = await User.findById(request.user.userId)
      .populate('preferences.states', 'name code')
      .populate('preferences.districts', 'name state')
      .populate('preferences.subDistricts', 'name district')
      .populate('preferences.categories', 'name')
      .populate('preferences.tags', 'name');

    if (!user) return reply.status(404).send({ message: 'User not found.' });
    return reply.status(200).send({ data: serializeUser(user) });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to load profile.' });
  }
};

const updateProfile = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      name: Joi.string().min(2).max(120).optional(),
      bio: Joi.string().max(500).allow('').optional(),
      mobile: Joi.string().max(20).allow('').optional(),
      image: Joi.string().uri().allow('').optional(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const user = await User.findById(request.user.userId);
    if (!user) return reply.status(404).send({ message: 'User not found.' });

    if (fields.name !== undefined) user.name = fields.name.trim();
    if (fields.bio !== undefined) user.bio = fields.bio.trim();
    if (fields.mobile !== undefined) user.mobile = fields.mobile.trim();
    if (fields.image !== undefined) user.image = fields.image;

    await user.save();
    return reply.status(200).send({
      message: 'Profile updated successfully.',
      data: serializeUser(user),
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update profile.' });
  }
};

const updatePreferences = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const objectIdArray = Joi.array()
      .items(
        Joi.string().custom((val, helpers) =>
          mongoose.Types.ObjectId.isValid(val) ? val : helpers.error('any.invalid')
        )
      )
      .default([]);

    const schema = Joi.object({
      states: objectIdArray,
      districts: objectIdArray.max(3).messages({
        'array.max': 'You can select a maximum of 3 preferred districts.',
      }),
      subDistricts: objectIdArray,
      categories: objectIdArray,
      tags: objectIdArray,
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const user = await User.findByIdAndUpdate(
      request.user.userId,
      {
        $set: {
          preferences: {
            states: fields.states || [],
            districts: fields.districts || [],
            subDistricts: fields.subDistricts || [],
            categories: fields.categories || [],
            tags: fields.tags || [],
          },
        },
      },
      { new: true }
    )
      .populate('preferences.states', 'name code')
      .populate('preferences.districts', 'name state')
      .populate('preferences.subDistricts', 'name district')
      .populate('preferences.categories', 'name')
      .populate('preferences.tags', 'name');

    if (!user) return reply.status(404).send({ message: 'User not found.' });

    // Sync preferences to any active push subscriptions owned by this user
    await PushSubscription.updateMany(
      { user: user._id, isActive: true },
      {
        $set: {
          preferences: {
            states: fields.states || [],
            districts: fields.districts || [],
            subDistricts: fields.subDistricts || [],
            categories: fields.categories || [],
            tags: fields.tags || [],
          },
        },
      }
    );

    return reply.status(200).send({
      message: 'Preferences saved successfully.',
      data: serializeUser(user),
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update preferences.' });
  }
};

const changePassword = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      currentPassword: Joi.string().optional().allow(''),
      newPassword: Joi.string().min(8).max(100).required(),
      confirmPassword: Joi.string().valid(Joi.ref('newPassword')).required().messages({
        'any.only': 'Passwords must match.',
      }),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const user = await User.findById(request.user.userId);
    if (!user) return reply.status(404).send({ message: 'User not found.' });

    if (user.password) {
      if (!fields.currentPassword || !(await user.comparePassword(fields.currentPassword))) {
        return reply.status(400).send({ message: 'Current password is incorrect.' });
      }
    }

    user.password = fields.newPassword;
    await user.save();

    return reply.status(200).send({ message: 'Password updated successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to change password.' });
  }
};

const deleteAccount = async (request, reply) => {
  try {
    const userId = request.user.userId;
    await Bookmark.deleteMany({ user: userId });
    await PushSubscription.deleteMany({ user: userId });
    await User.findByIdAndDelete(userId);
    reply.clearCookie(COOKIE_NAME, { path: '/' });
    return reply.status(200).send({ message: 'Account and associated data deleted.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to delete account.' });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updatePreferences,
  changePassword,
  deleteAccount,
};
