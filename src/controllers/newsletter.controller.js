const Joi = require('joi');
const Newsletter = require('../models/newsletter.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');

const subscribe = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      email: Joi.string().email({ tlds: { allow: false } }).required(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const email = String(fields.email).toLowerCase().trim();
    await Newsletter.findOneAndUpdate(
      { email },
      { email, isActive: true },
      { upsert: true, new: true }
    );

    return reply.status(201).send({ message: 'Subscribed to Lokjyot News updates.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to subscribe.' });
  }
};

module.exports = { subscribe };
