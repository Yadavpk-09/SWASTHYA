// server/services/emailService.js
import nodemailer from 'nodemailer';

let cachedSmtpTransporter = null;
let cachedSmtpKey = '';
let cachedEtherealTransporter = null;
let cachedEtherealAccount = null;

export function isSmtpConfigured() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  return Boolean(user && pass);
}

export function getEmailDeliveryMode() {
  return isSmtpConfigured() ? 'smtp' : 'ethereal';
}

async function getTransporter() {
  if (isSmtpConfigured()) {
    const user = process.env.SMTP_USER.trim();
    const pass = process.env.SMTP_PASS.trim();
    const host = (process.env.SMTP_HOST || (user.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '')).trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE !== undefined
      ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
      : port === 465;

    const key = `${host}:${port}:${secure}:${user}`;
    if (!cachedSmtpTransporter || cachedSmtpKey !== key) {
      if (!host) {
        throw new Error('SMTP_HOST is missing in server/.env.');
      }
      cachedSmtpTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass }
      });
      cachedSmtpKey = key;
    }

    return {
      transporter: cachedSmtpTransporter,
      deliveryMode: 'smtp',
      from: (process.env.SMTP_FROM || `SWASTHYA Platform <${user}>`).trim()
    };
  }

  // Fallback: real SMTP delivery via Ethereal test inbox (no fake success; returns live email preview URL)
  if (!cachedEtherealTransporter) {
    cachedEtherealAccount = await nodemailer.createTestAccount();
    cachedEtherealTransporter = nodemailer.createTransport({
      host: cachedEtherealAccount.smtp.host,
      port: cachedEtherealAccount.smtp.port,
      secure: cachedEtherealAccount.smtp.secure,
      auth: {
        user: cachedEtherealAccount.user,
        pass: cachedEtherealAccount.pass
      }
    });
    console.log(`[EMAIL] Ethereal test SMTP account ready: ${cachedEtherealAccount.user}`);
  }

  return {
    transporter: cachedEtherealTransporter,
    deliveryMode: 'ethereal',
    from: (process.env.SMTP_FROM || `SWASTHYA Platform <${cachedEtherealAccount.user}>`).trim()
  };
}

function buildCodeEmailHtml({ heading, greeting, intro, code, expiresInMinutes, footerNote }) {
  return `
  <!DOCTYPE html>
  <html lang="en">
    <body style="margin:0;padding:24px;background:#0b1120;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fafc;">
      <div style="max-width:520px;margin:0 auto;background:#131c31;border:1px solid rgba(16,185,129,0.3);border-radius:16px;padding:32px;">
        <div style="display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(16,185,129,0.15);color:#34d399;font-size:12px;font-weight:700;letter-spacing:0.05em;margin-bottom:16px;">
          SWASTHYA SECURITY
        </div>
        <h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">${heading}</h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#cbd5e1;">${greeting}</p>
        <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#cbd5e1;">${intro}</p>
        <div style="text-align:center;background:#0b1120;border:1px solid rgba(16,185,129,0.45);border-radius:12px;padding:18px;margin-bottom:24px;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:#94a3b8;margin-bottom:8px;">Verification Code</div>
          <div style="font-size:32px;font-weight:800;letter-spacing:0.28em;color:#34d399;">${code}</div>
          <div style="font-size:12px;color:#94a3b8;margin-top:8px;">Expires in ${expiresInMinutes} minutes</div>
        </div>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;">${footerNote}</p>
      </div>
    </body>
  </html>`;
}

export async function sendPasswordResetEmail({ to, name, code, expiresInMinutes = 15 }) {
  const { transporter, deliveryMode, from } = await getTransporter();
  const displayName = name || 'Athlete';

  const info = await transporter.sendMail({
    from,
    to,
    subject: `${code} is your SWASTHYA password reset code`,
    text: `Hello ${displayName},\n\nYour SWASTHYA password reset verification code is: ${code}\n\nThis code expires in ${expiresInMinutes} minutes. If you did not request a password reset, you can safely ignore this email.`,
    html: buildCodeEmailHtml({
      heading: 'Reset Your Password',
      greeting: `Hello ${displayName},`,
      intro: 'We received a request to reset your SWASTHYA account password. Enter the verification code below in the app to verify your email and set a new password.',
      code,
      expiresInMinutes,
      footerNote: 'If you did not request this password reset, please ignore this email — your account remains secure.'
    })
  });

  const previewUrl = deliveryMode === 'ethereal' ? nodemailer.getTestMessageUrl(info) : null;
  console.log(`[EMAIL] Password reset email dispatched (${deliveryMode}) to ${to}${previewUrl ? ` | Preview: ${previewUrl}` : ''}`);

  return {
    sent: true,
    deliveryMode,
    messageId: info.messageId,
    previewUrl
  };
}

export async function sendRegistrationOtpEmail({ to, name, code, expiresInMinutes = 10 }) {
  const { transporter, deliveryMode, from } = await getTransporter();
  const displayName = name || 'there';

  const info = await transporter.sendMail({
    from,
    to,
    subject: `${code} is your SWASTHYA verification OTP`,
    text: `Hello ${displayName},\n\nYour SWASTHYA email verification OTP is: ${code}\n\nThis code expires in ${expiresInMinutes} minutes. If you did not create an account on SWASTHYA, please ignore this email.`,
    html: buildCodeEmailHtml({
      heading: 'Verify Your Email Address',
      greeting: `Hello ${displayName},`,
      intro: 'Welcome to SWASTHYA! Enter the 6-digit verification OTP below to confirm your email address and finish creating your account.',
      code,
      expiresInMinutes,
      footerNote: 'If you did not attempt to register on SWASTHYA, you can safely ignore this message.'
    })
  });

  const previewUrl = deliveryMode === 'ethereal' ? nodemailer.getTestMessageUrl(info) : null;
  console.log(`[EMAIL] Registration OTP email dispatched (${deliveryMode}) to ${to}${previewUrl ? ` | Preview: ${previewUrl}` : ''}`);

  return {
    sent: true,
    deliveryMode,
    messageId: info.messageId,
    previewUrl
  };
}
