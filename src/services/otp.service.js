const crypto = require('crypto');
const OtpToken = require('../models/otpToken.model');

const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

const hashOtp = (email, otp) => {
  const secret = process.env.JWT_SECRET_KEY || 'lokjyot-otp-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${String(email).toLowerCase().trim()}:${String(otp).trim()}`)
    .digest('hex');
};

const generateNumericOtp = () => {
  return String(crypto.randomInt(100000, 1000000));
};

const createOtpForEmail = async (email, purpose = 'login') => {
  const normalizedEmail = String(email).toLowerCase().trim();

  // Check cooldown on most recent unused OTP
  const recent = await OtpToken.findOne({
    email: normalizedEmail,
    purpose,
    used: false,
  }).sort({ createdAt: -1 });

  if (recent) {
    const elapsedSeconds = (Date.now() - recent.createdAt.getTime()) / 1000;
    if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
      const waitSeconds = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds);
      const err = new Error(`Please wait ${waitSeconds} seconds before requesting a new OTP.`);
      err.statusCode = 429;
      throw err;
    }
  }

  // Invalidate previous unused OTPs for the same email & purpose
  await OtpToken.updateMany(
    { email: normalizedEmail, purpose, used: false },
    { $set: { used: true } }
  );

  const otp = generateNumericOtp();
  const otpHash = hashOtp(normalizedEmail, otp);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await OtpToken.create({
    email: normalizedEmail,
    otpHash,
    purpose,
    expiresAt,
  });

  return { otp, expiresAt };
};

const verifyOtpForEmail = async (email, otp, purpose = 'login') => {
  const normalizedEmail = String(email).toLowerCase().trim();
  const tokenDoc = await OtpToken.findOne({
    email: normalizedEmail,
    purpose,
    used: false,
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  if (!tokenDoc) {
    return { valid: false, reason: 'OTP expired or not found. Please request a new one.' };
  }

  if (tokenDoc.attempts >= MAX_OTP_ATTEMPTS) {
    tokenDoc.used = true;
    await tokenDoc.save();
    return { valid: false, reason: 'Maximum verification attempts exceeded. Please request a new OTP.' };
  }

  const candidateHash = hashOtp(normalizedEmail, otp);
  const isMatch = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(tokenDoc.otpHash, 'hex')
  );

  if (!isMatch) {
    tokenDoc.attempts += 1;
    await tokenDoc.save();
    return { valid: false, reason: 'Invalid OTP code.' };
  }

  tokenDoc.used = true;
  await tokenDoc.save();
  return { valid: true };
};

module.exports = {
  hashOtp,
  generateNumericOtp,
  createOtpForEmail,
  verifyOtpForEmail,
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
};
