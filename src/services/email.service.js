const nodemailer = require('nodemailer');

let cachedTransporter = null;

const PLACEHOLDER_HOSTS = new Set(['smtp.example.com', 'example.com', '']);
const PLACEHOLDER_USERS = new Set(['your-smtp-username', '']);

const isSmtpConfigured = () => {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  return (
    Boolean(host && user && pass) &&
    !PLACEHOLDER_HOSTS.has(host) &&
    !PLACEHOLDER_USERS.has(user)
  );
};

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

  try {
    return await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[Email Service] SMTP send failed in dev (${err.message}). Falling back to devOtp.`);
      return { accepted: [to], mocked: true, error: err.message };
    }
    throw err;
  }
};

const PURPOSE_COPY = {
  signup: {
    badge: 'Account Verification',
    heading: 'Verify your email to complete registration',
    intro:
      'Welcome to जालना लोकज्योत (Jalna Lokjyot)! Enter the verification code below on the signup screen to activate your reader account.',
    subjectPrefix: 'Verify Your Email',
  },
  reset_password: {
    badge: 'Password Reset',
    heading: 'Reset your account password',
    intro:
      'We received a request to reset the password for your Lokjyot News account. Use the one-time code below to set a new password.',
    subjectPrefix: 'Password Reset Code',
  },
  verify_email: {
    badge: 'Email Verification',
    heading: 'Confirm your email address',
    intro:
      'Please enter the verification code below to confirm your email address on Lokjyot News.',
    subjectPrefix: 'Email Verification Code',
  },
  login: {
    badge: 'Sign-In Verification',
    heading: 'Your one-time sign-in code',
    intro:
      'Use the verification code below to securely sign in to your Lokjyot News account.',
    subjectPrefix: 'Sign-In Verification Code',
  },
};

const buildOtpEmailHtml = ({ otp, purpose = 'login' }) => {
  const copy = PURPOSE_COPY[purpose] || PURPOSE_COPY.login;
  const siteUrl = (
    process.env.SITE_URL ||
    (process.env.FRONTEND_URL || '').split(',')[0] ||
    'https://jalnalokjyot.vercel.app'
  ).trim().replace(/\/$/, '');
  const logoUrl = `${siteUrl}/images/jalna-lokjyot.png`;
  const year = new Date().getFullYear();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${copy.subjectPrefix} - Lokjyot News</title>
</head>
<body style="margin:0;padding:0;background-color:#eceef2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eceef2;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 12px 32px rgba(15,23,42,0.08);">
          <!-- Top Brand Header -->
          <tr>
            <td style="background-color:#14161b;padding:24px 28px;border-bottom:3px solid #b91c1c;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${siteUrl}" target="_blank" style="text-decoration:none;color:#ffffff;display:inline-block;">
                      <img src="${logoUrl}" alt="जालना लोकज्योत (Jalna Lokjyot)" height="38" style="height:38px;width:auto;display:block;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:#b91c1c;color:#ffffff;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;padding:5px 10px;border-radius:999px;">
                      ${copy.badge}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px 28px 24px 28px;">
              <h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;font-weight:700;color:#111827;">
                ${copy.heading}
              </h1>
              <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#4b5563;">
                ${copy.intro}
              </p>

              <!-- OTP Code Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center" style="background-color:#f9fafb;border:1.5px dashed #b91c1c;border-radius:12px;padding:20px 16px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:#6b7280;margin-bottom:8px;">
                      One-Time Verification Code
                    </div>
                    <div style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#b91c1c;line-height:1.2;">
                      ${otp}
                    </div>
                    <div style="font-size:12px;color:#6b7280;margin-top:10px;">
                      Valid for <strong>10 minutes</strong> &middot; Do not share this code with anyone
                    </div>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 16px 0;font-size:13px;line-height:1.6;color:#6b7280;">
                If you did not request this verification code, you can safely ignore this email—your account remains secure.
              </p>

              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <a href="${siteUrl}" target="_blank" style="display:inline-block;background-color:#b91c1c;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 20px;border-radius:8px;">
                      Visit Lokjyot News &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer with Social Media Links & Website Links -->
          <tr>
            <td style="background-color:#14161b;padding:24px 28px;color:#9ca3af;border-top:1px solid #27272a;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding-bottom:14px;">
                    <a href="${siteUrl}" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background-color:#1f2937;color:#f3f4f6;text-decoration:none;font-size:12px;font-weight:600;">
                      &#127760; Website
                    </a>
                    <a href="https://x.com" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background-color:#1f2937;color:#f3f4f6;text-decoration:none;font-size:12px;font-weight:600;">
                      &#120143; X
                    </a>
                    <a href="https://facebook.com" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background-color:#1f2937;color:#f3f4f6;text-decoration:none;font-size:12px;font-weight:600;">
                      &#102; Facebook
                    </a>
                    <a href="https://instagram.com" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background-color:#1f2937;color:#f3f4f6;text-decoration:none;font-size:12px;font-weight:600;">
                      &#128247; Instagram
                    </a>
                    <a href="https://whatsapp.com" target="_blank" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background-color:#1f2937;color:#f3f4f6;text-decoration:none;font-size:12px;font-weight:600;">
                      &#128172; WhatsApp
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size:12px;padding-bottom:10px;">
                    <a href="${siteUrl}/faq" target="_blank" style="color:#d1d5db;text-decoration:none;margin:0 8px;">FAQ</a>
                    &middot;
                    <a href="${siteUrl}/privacy-policy" target="_blank" style="color:#d1d5db;text-decoration:none;margin:0 8px;">Privacy Policy</a>
                    &middot;
                    <a href="${siteUrl}/terms-and-conditions" target="_blank" style="color:#d1d5db;text-decoration:none;margin:0 8px;">Terms &amp; Conditions</a>
                    &middot;
                    <a href="${siteUrl}/contact-us" target="_blank" style="color:#d1d5db;text-decoration:none;margin:0 8px;">Contact</a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size:11px;color:#6b7280;">
                    &copy; ${year} जालना लोकज्योत (Jalna Lokjyot) &middot; सत्याची ज्योत, जालन्याचा आवाज!
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
};

const sendOtpEmail = async ({ to, otp, purpose = 'login' }) => {
  const copy = PURPOSE_COPY[purpose] || PURPOSE_COPY.login;
  const subject = `${copy.subjectPrefix}: ${otp} | Lokjyot News`;
  const text = `${copy.heading}\n\nYour one-time verification code is: ${otp}\nThis code expires in 10 minutes. Never share this code with anyone.\n\nLokjyot News`;
  const html = buildOtpEmailHtml({ otp, purpose });

  return sendEmail({ to, subject, text, html });
};

module.exports = {
  isSmtpConfigured,
  sendEmail,
  sendOtpEmail,
  buildOtpEmailHtml,
};
