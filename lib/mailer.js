'use strict';

const nodemailer = require('nodemailer');

/**
 * إرسال البريد عبر SMTP محلي/خارجي بالإعدادات اللي في .env.
 * لو مفيش SMTP متظبط، الرسالة بتتطبع في التيرمنال (وضع تطوير) — مفيش أي API خارجي.
 */
let transporter = null;

function configured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

async function send({ to, subject, text, html }) {
  if (!configured()) {
    console.log('\n[mail:dev] لم يتم ضبط SMTP — الرسالة مطبوعة هنا فقط');
    console.log('[mail:dev] إلى:', to);
    console.log('[mail:dev] الموضوع:', subject);
    console.log('[mail:dev] النص:\n' + text + '\n');
    return { delivered: false, mode: 'console' };
  }
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || 'حَيدرة <no-reply@localhost>',
    to,
    subject,
    text,
    html,
  });
  return { delivered: true, mode: 'smtp' };
}

module.exports = { send, configured };
