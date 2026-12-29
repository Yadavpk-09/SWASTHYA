// server/services/emailService.js
import nodemailer from 'nodemailer';

let cachedSmtpTransporter = null;
let cachedSmtpKey = '';
let cachedEtherealTransporter = null;
let cachedEtherealAccount = null;

function getEnv(name) {
  return (process.env[name] || '').trim().replace(/^["']|["']$/g, '').trim();
}

export function isResendConfigured() {
  return Boolean(getEnv('RESEND_API_KEY'));
}

export function isBrevoConfigured() {
  return Boolean(getEnv('BREVO_API_KEY'));
}

export function isSmtpConfigured() {
  return Boolean(getEnv('SMTP_USER') && getEnv('SMTP_PASS'));
}

export function getEmailDeliveryMode() {
  if (isBrevoConfigured()) return 'brevo';
  if (isResendConfigured()) return 'resend';
  if (isSmtpConfigured()) return 'smtp';
  return 'ethereal';
}

async function fetchWithTimeout(url, options, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaBrevo({ to, subject, text, html }) {
  const apiKey = getEnv('BREVO_API_KEY');
  const senderEmail = getEnv('BREVO_SENDER_EMAIL') || getEnv('SMTP_USER');
  const senderName = getEnv('BREVO_SENDER_NAME') || 'SWASTHYA Platform';

  if (!senderEmail) {
    throw new Error('BREVO_SENDER_EMAIL is required when using BREVO_API_KEY.');
  }

  const resp = await fetchWithTimeout('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error(`[BREVO ERROR] HTTP ${resp.status}:`, JSON.stringify(data));
    throw new Error(data?.message || `Brevo API failed with status ${resp.status}`);
  }

  return {
    sent: true,
    deliveryMode: 'smtp', // real inbox delivery (frontend shows standard inbox message)
    provider: 'brevo',
    messageId: data?.messageId || null,
    previewUrl: null
  };
}

async function sendViaResend({ to, subject, text, html }) {
  const apiKey = getEnv('RESEND_API_KEY');
  const from = getEnv('RESEND_FROM') || getEnv('SMTP_FROM') || 'SWASTHYA <onboarding@resend.dev>';

  const resp = await fetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error(`[RESEND ERROR] HTTP ${resp.status}:`, JSON.stringify(data));
    throw new Error(data?.message || data?.name || `Resend API failed with status ${resp.status}`);
  }

  return {
    sent: true,
    deliveryMode: 'smtp', // real inbox delivery
    provider: 'resend',
    messageId: data?.id || null,
    previewUrl: null
  };
}

async function getTransporter() {
  if (isSmtpConfigured()) {
    const user = getEnv('SMTP_USER');
    const pass = getEnv('SMTP_PASS');
    const host = getEnv('SMTP_HOST') || (user.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
    const port = Number(getEnv('SMTP_PORT') || 465);
    const secure = process.env.SMTP_SECURE !== undefined
      ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
      : port === 465;

    const key = `${host}:${port}:${secure}:${user}`;
    if (!cachedSmtpTransporter || cachedSmtpKey !== key) {
      if (!host) {
        throw new Error('SMTP_HOST is missing.');
      }
      cachedSmtpTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: { user, pass }
      });
      cachedSmtpKey = key;
    }

    return {
      transporter: cachedSmtpTransporter,
      deliveryMode: 'smtp',
      from: getEnv('SMTP_FROM') || `SWASTHYA Platform <${user}>`
    };
  }

  // Fallback: real SMTP delivery via Ethereal test inbox (works locally; note Render free tier blocks outbound SMTP ports)
  if (!cachedEtherealTransporter) {
    cachedEtherealAccount = await nodemailer.createTestAccount();
    cachedEtherealTransporter = nodemailer.createTransport({
      host: cachedEtherealAccount.smtp.host,
      port: cachedEtherealAccount.smtp.port,
      secure: cachedEtherealAccount.smtp.secure,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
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
    from: getEnv('SMTP_FROM') || `SWASTHYA Platform <${cachedEtherealAccount.user}>`
  };
}

async function dispatchEmail({ to, subject, text, html, label }) {
  // Prefer HTTPS email APIs (port 443) — works on Render free tier where SMTP ports 25/465/587 are blocked
  if (isBrevoConfigured()) {
    const result = await sendViaBrevo({ to, subject, text, html });
    console.log(`[EMAIL] ${label} dispatched via Brevo HTTPS API to ${to}`);
    return result;
  }

  if (isResendConfigured()) {
    const result = await sendViaResend({ to, subject, text, html });
    console.log(`[EMAIL] ${label} dispatched via Resend HTTPS API to ${to}`);
    return result;
  }

  const { transporter, deliveryMode, from } = await getTransporter();
  const info = await transporter.sendMail({ from, to, subject, text, html });
  const previewUrl = deliveryMode === 'ethereal' ? nodemailer.getTestMessageUrl(info) : null;
  console.log(`[EMAIL] ${label} dispatched (${deliveryMode}) to ${to}${previewUrl ? ` | Preview: ${previewUrl}` : ''}`);

  return {
    sent: true,
    deliveryMode,
    provider: deliveryMode,
    messageId: info.messageId,
    previewUrl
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
  const displayName = name || 'Athlete';
  return dispatchEmail({
    to,
    label: 'Password reset email',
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
}

export async function sendRegistrationOtpEmail({ to, name, code, expiresInMinutes = 10 }) {
  const displayName = name || 'there';
  return dispatchEmail({
    to,
    label: 'Registration OTP email',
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
}
