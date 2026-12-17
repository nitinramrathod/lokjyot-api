const { OAuth2Client } = require('google-auth-library');
const Joi = require('joi');
const User = require('../models/user.model');
const parseRequestBody = require('../utils/helper/parseRequestBody');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');
const { createOtpForEmail, verifyOtpForEmail } = require('../services/otp.service');
const { isSmtpConfigured, sendOtpEmail } = require('../services/email.service');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID || undefined);

const COOKIE_NAME = 'lokjyot_token';

const getCookieOptions = () => ({
  path: '/',
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: 48 * 60 * 60, // 48 hours in seconds
});

const serializeUser = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.name,
  email: user.email,
  mobile: user.mobile || '',
  bio: user.bio || '',
  image: user.image || '',
  role: user.role === 'publisher' ? 'writer' : user.role,
  authProvider: user.authProvider || 'local',
  emailVerified: Boolean(user.emailVerified),
  preferences: user.preferences || {
    states: [],
    districts: [],
    subDistricts: [],
    categories: [],
    tags: [],
  },
});

const issueSession = async (reply, user) => {
  const normalizedRole = user.role === 'publisher' ? 'writer' : user.role;
  const token = await reply.jwtSign(
    { userId: String(user._id), email: user.email, role: normalizedRole },
    { expiresIn: '48h' }
  );
  reply.setCookie(COOKIE_NAME, token, getCookieOptions());
  return token;
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const login = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      email: Joi.string().email({ tlds: { allow: false } }).required(),
      password: Joi.string().required(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const rawEmail = String(fields.email).trim();
    const email = rawEmail.toLowerCase();
    const user =
      (await User.findOne({ email })) ||
      (await User.findOne({ email: { $regex: new RegExp(`^${escapeRegex(rawEmail)}$`, 'i') } }));

    if (!user) {
      return reply.status(401).send({ message: 'Invalid email or password.' });
    }

    if (!user.password && user.authProvider === 'google') {
      return reply.status(400).send({
        message:
          'This account was created with Google Sign-In. Please use "Continue with Google" or reset your password via Forgot Password.',
      });
    }

    if (!user.password || !(await user.comparePassword(fields.password))) {
      return reply.status(401).send({ message: 'Invalid email or password.' });
    }

    if (user.isActive === false) {
      return reply.status(403).send({ message: 'Your account has been deactivated.' });
    }

    const token = await issueSession(reply, user);
    return reply.status(200).send({
      message: 'Login successful.',
      user: serializeUser(user),
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'An error occurred while logging in.' });
  }
};

const signup = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      name: Joi.string().min(2).max(120).required(),
      email: Joi.string().email({ tlds: { allow: false } }).required(),
      password: Joi.string().min(8).max(100).required(),
      confirm_password: Joi.string().valid(Joi.ref('password')).optional().messages({
        'any.only': 'Passwords must match.',
      }),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const email = String(fields.email).toLowerCase().trim();
    const existing = await User.findOne({ email });
    if (existing && existing.emailVerified) {
      return reply.status(409).send({ message: 'An account with this email already exists.' });
    }

    if (existing && !existing.emailVerified) {
      existing.name = fields.name.trim();
      existing.password = fields.password;
      await existing.save();
    } else {
      // Public registration ALWAYS creates a reader account
      await User.create({
        name: fields.name.trim(),
        email,
        password: fields.password,
        role: 'reader',
        authProvider: 'local',
        emailVerified: false,
        mobile: fields.mobile || '',
        bio: '',
        image: '',
      });
    }

    const { otp } = await createOtpForEmail(email, 'signup');
    const mailResult = await sendOtpEmail({ to: email, otp, purpose: 'signup' });

    return reply.status(201).send({
      requiresOtp: true,
      email,
      message: 'Verification code sent to your email to complete registration.',
      ...(process.env.NODE_ENV !== 'production' && (!isSmtpConfigured() || mailResult?.mocked)
        ? { devOtp: otp }
        : {}),
    });
  } catch (error) {
    if (error.statusCode === 429) {
      return reply.status(429).send({ message: error.message });
    }
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to create account.' });
  }
};

const googleAuth = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      idToken: Joi.string().required(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    if (!process.env.GOOGLE_CLIENT_ID) {
      return reply.status(503).send({
        message: 'Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID).',
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: fields.idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return reply.status(401).send({ message: 'Invalid Google token payload.' });
    }

    const email = payload.email.toLowerCase().trim();
    let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email }] });

    if (!user) {
      user = await User.create({
        name: payload.name || email.split('@')[0],
        email,
        googleId: payload.sub,
        image: payload.picture || '',
        role: 'reader',
        authProvider: 'google',
        emailVerified: Boolean(payload.email_verified),
      });
    } else {
      if (user.isActive === false) {
        return reply.status(403).send({ message: 'Your account has been deactivated.' });
      }
      let dirty = false;
      if (!user.googleId) {
        user.googleId = payload.sub;
        dirty = true;
      }
      if (!user.image && payload.picture) {
        user.image = payload.picture;
        dirty = true;
      }
      if (!user.emailVerified && payload.email_verified) {
        user.emailVerified = true;
        dirty = true;
      }
      if (dirty) await user.save();
    }

    const token = await issueSession(reply, user);
    return reply.status(200).send({
      message: 'Google authentication successful.',
      user: serializeUser(user),
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(401).send({ message: 'Google authentication failed.' });
  }
};

const sendOtp = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      email: Joi.string().email({ tlds: { allow: false } }).required(),
      purpose: Joi.string().valid('login', 'signup', 'reset_password', 'verify_email').default('login'),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const email = String(fields.email).toLowerCase().trim();
    const purpose = fields.purpose || 'login';

    if (purpose === 'reset_password') {
      const existing = await User.findOne({ email });
      if (!existing) {
        // Avoid user enumeration: return generic success
        return reply.status(200).send({
          message: 'If an account exists for this email, a verification code has been sent.',
        });
      }
    }

    const { otp } = await createOtpForEmail(email, purpose);
    const mailResult = await sendOtpEmail({ to: email, otp, purpose });

    return reply.status(200).send({
      message: 'Verification code sent to your email.',
      ...(process.env.NODE_ENV !== 'production' && (!isSmtpConfigured() || mailResult?.mocked)
        ? { devOtp: otp }
        : {}),
    });
  } catch (error) {
    if (error.statusCode === 429) {
      return reply.status(429).send({ message: error.message });
    }
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to send verification code.' });
  }
};

const verifyOtp = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      email: Joi.string().email({ tlds: { allow: false } }).required(),
      otp: Joi.string().length(6).pattern(/^\d+$/).required().messages({
        'string.length': 'OTP must be 6 digits.',
        'string.pattern.base': 'OTP must contain only digits.',
      }),
      purpose: Joi.string().valid('login', 'signup', 'verify_email').default('login'),
      name: Joi.string().min(2).max(120).optional(),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const email = String(fields.email).toLowerCase().trim();
    const purpose = fields.purpose || 'login';

    const result = await verifyOtpForEmail(email, fields.otp, purpose);
    if (!result.valid) {
      return reply.status(400).send({ message: result.reason });
    }

    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name: fields.name?.trim() || email.split('@')[0],
        email,
        role: 'reader',
        authProvider: 'otp',
        emailVerified: true,
      });
    } else {
      if (user.isActive === false) {
        return reply.status(403).send({ message: 'Your account has been deactivated.' });
      }
      if (!user.emailVerified) {
        user.emailVerified = true;
        await user.save();
      }
    }

    const token = await issueSession(reply, user);
    return reply.status(200).send({
      message: 'Email verified successfully.',
      user: serializeUser(user),
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'OTP verification failed.' });
  }
};

const forgotPassword = async (request, reply) => {
  request.body = { ...(request.body || {}), purpose: 'reset_password' };
  return sendOtp(request, reply);
};

const resetPassword = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      email: Joi.string().email({ tlds: { allow: false } }).required(),
      otp: Joi.string().length(6).pattern(/^\d+$/).required(),
      password: Joi.string().min(8).max(100).required(),
      confirm_password: Joi.string().valid(Joi.ref('password')).required().messages({
        'any.only': 'Passwords must match.',
      }),
    }).unknown(true);

    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const email = String(fields.email).toLowerCase().trim();
    const result = await verifyOtpForEmail(email, fields.otp, 'reset_password');
    if (!result.valid) {
      return reply.status(400).send({ message: result.reason });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return reply.status(404).send({ message: 'Account not found.' });
    }

    user.password = fields.password;
    user.emailVerified = true;
    await user.save();

    return reply.status(200).send({ message: 'Password reset successfully. You can now log in.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to reset password.' });
  }
};

const logout = async (_request, reply) => {
  reply.clearCookie(COOKIE_NAME, { path: '/' });
  return reply.status(200).send({ message: 'Logged out successfully.' });
};

const me = async (request, reply) => {
  try {
    const user = await User.findById(request.user.userId)
      .populate('preferences.states', 'name code')
      .populate('preferences.districts', 'name state')
      .populate('preferences.subDistricts', 'name district')
      .populate('preferences.categories', 'name')
      .populate('preferences.tags', 'name');

    if (!user || user.isActive === false) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.status(200).send({ user: serializeUser(user) });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch current user.' });
  }
};

module.exports = {
  login,
  signup,
  googleAuth,
  sendOtp,
  verifyOtp,
  forgotPassword,
  resetPassword,
  logout,
  me,
  serializeUser,
  COOKIE_NAME,
};
