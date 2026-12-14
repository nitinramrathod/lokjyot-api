const nodemailer = require('nodemailer');

let cachedTransporter = null;

const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (!isSmtpConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  return cachedTransporter;
};

const sendEmail = async ({ to, subject, text, html }) => {
  const from = process.env.SMTP_FROM || 'Lokjyot News <noreply@lokjyot.example>';
  const transporter = getTransporter();

  if (!transporter) {
    console.info(`[Email Service] SMTP not configured. Would send to ${to}: ${subject}`);
    return { accepted: [to], mocked: true };
  }

  return transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });
};

const sendOtpEmail = async ({ to, otp, purpose = 'login' }) => {
  const purposeLabel =
    purpose === 'reset_password'
      ? 'Password Reset'
      : purpose === 'signup'
      ? 'Account Verification'
      : 'Sign-In';

  const subject = `Your Lokjyot News ${purposeLabel} OTP: ${otp}`;
  const text = `Your one-time verification code is ${otp}. It expires in 10 minutes. If you did not request this, please ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;">
      <h2 style="color: #b91c1c; margin-top: 0;">Lokjyot News</h2>
      <p style="color: #374151; font-size: 15px;">Use the verification code below for <strong>${purposeLabel}</strong>:</p>
      <div style="background: #f9fafb; border: 1px dashed #d1d5db; padding: 16px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #111827; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">This code is valid for 10 minutes. Never share this code with anyone.</p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
};

module.exports = {
  isSmtpConfigured,
  sendEmail,
  sendOtpEmail,
};
