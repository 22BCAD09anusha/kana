const nodemailer = require('nodemailer');

let cachedTransporter;

function getTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    throw new Error('SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.');
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return cachedTransporter;
}

async function sendEmail({ to, subject, text, html }) {
  if (!to) throw new Error('Email recipient is not configured.');
  return getTransporter().sendMail({
    from: process.env.MAIL_FROM || `KANA Admin <${process.env.SMTP_USER}>`,
    replyTo: process.env.ADMIN_NOTIFICATION_EMAIL || process.env.SMTP_USER,
    to,
    subject,
    text,
    ...(html ? { html } : {}),
  });
}

module.exports = { sendEmail };
