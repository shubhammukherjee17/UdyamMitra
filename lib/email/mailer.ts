import nodemailer from 'nodemailer';
import { isLocalReleaseTest } from '@/lib/firebase/releaseTest';

export interface SendInviteEmailParams {
  to: string;
  roleTitle: string;
  businessName: string;
  inviterName?: string;
}

/**
 * Resolves the canonical base URL for production and development.
 * In production, it guarantees that no 'localhost' URL is ever sent to recipients.
 */
export function resolveBaseUrl(): string {
  const isProd = (process.env.NODE_ENV === 'production' && !isLocalReleaseTest()) || !!process.env.VERCEL;
  const canonicalProdUrl = 'https://udyammitra.vercel.app';

  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  for (const candidate of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL, productionHost && `https://${productionHost}`]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (url.username || url.password || (isProd && local)) continue;
      if (url.protocol === 'https:' || (!isProd && local && url.protocol === 'http:')) return url.origin;
    } catch {
      // Continue to the next trusted configuration value.
    }
  }
  return isProd ? canonicalProdUrl : 'http://localhost:3000';
}

function escapeHtml(text: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

export function isSmtpConfigured(): boolean {
  const user = process.env.SMTP_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  return !!(user && user.trim() && pass && pass.trim());
}

export function createMailerTransport() {
  const rawUser = process.env.SMTP_USER || process.env.EMAIL_USER || '';
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || '';

  const user = rawUser.trim();
  // Strip all whitespaces (crucial for Google 16-character App Passwords copied as 'xxxx xxxx xxxx xxxx')
  const pass = rawPass.trim().replace(/\s+/g, '');

  if (!user || !pass) {
    throw new Error('SMTP credentials are not configured. Please set SMTP_USER and SMTP_PASS in your environment.');
  }

  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const secure = process.env.SMTP_SECURE !== 'false' && (port === 465 || !process.env.SMTP_SECURE);
  const isGmail = host === 'smtp.gmail.com' || user.toLowerCase().endsWith('@gmail.com');

  // When connecting to Gmail, use Nodemailer's built-in 'gmail' service adapter for maximum serverless reliability
  if (isGmail) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user,
        pass,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });
  }

  // Standard Custom SMTP (e.g. AWS SES, SendGrid, Postmark, custom domain)
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: process.env.NODE_ENV === 'production',
      minVersion: 'TLSv1.2',
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

export async function sendTeamInviteEmail(params: SendInviteEmailParams) {
  const { to, roleTitle, businessName, inviterName } = params;

  if (!isSmtpConfigured()) {
    return {
      success: false,
      configured: false,
      error: 'SMTP credentials missing in environment (SMTP_USER / SMTP_PASS)',
    };
  }

  const transporter = createMailerTransport();
  const baseUrl = resolveBaseUrl();
  const loginUrl = `${baseUrl}/login?team=1`;
  const senderEmail = (process.env.SMTP_USER || process.env.EMAIL_USER || 'no-reply@udyammitra.app').trim();
  const fromHeader = process.env.SMTP_FROM || `"UdyamMitra" <${senderEmail}>`;

  const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Invitation to join ${escapeHtml(businessName)} on UdyamMitra</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d0f0d; color: #f4f4f5; margin: 0; padding: 24px; }
    .container { max-width: 580px; margin: 0 auto; background-color: #141714; border: 1px solid #27272a; border-radius: 16px; overflow: hidden; }
    .header { padding: 32px 32px 24px 32px; background: linear-gradient(180deg, rgba(16,185,129,0.12) 0%, rgba(16,185,129,0) 100%); border-bottom: 1px solid #27272a; }
    .brand { font-size: 20px; font-weight: 800; color: #10b981; letter-spacing: -0.5px; }
    .badge { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; background: rgba(16,185,129,0.15); color: #34d399; border: 1px solid rgba(16,185,129,0.3); border-radius: 9999px; padding: 3px 10px; margin-left: 8px; }
    .content { padding: 32px; }
    h1 { font-size: 22px; font-weight: 700; color: #ffffff; margin-top: 0; margin-bottom: 12px; }
    p { font-size: 14px; line-height: 1.6; color: #a1a1aa; margin: 0 0 16px 0; }
    .card { background-color: #1a1e1a; border: 1px solid #2e342e; border-radius: 12px; padding: 20px; margin: 24px 0; }
    .btn-container { text-align: center; margin: 32px 0 24px 0; }
    .btn { display: inline-block; background-color: #10b981; color: #09090b !important; text-decoration: none; font-weight: 700; font-size: 14px; padding: 14px 32px; border-radius: 12px; box-shadow: 0 4px 14px rgba(16,185,129,0.3); }
    .instructions { background-color: rgba(255,255,255,0.02); border-left: 3px solid #10b981; padding: 14px 16px; margin: 20px 0; font-size: 13px; color: #d4d4d8; }
    .footer { padding: 24px 32px; border-top: 1px solid #27272a; text-align: center; font-size: 11px; color: #71717a; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div style="display: flex; align-items: center;">
        <span class="brand">UdyamMitra</span>
        <span class="badge">Enterprise Team</span>
      </div>
    </div>
    <div class="content">
      <h1>Team Invitation</h1>
      <p>
        Hello, <strong>${escapeHtml(inviterName || 'The business administrator')}</strong> has invited you to join
        <strong style="color: #ffffff;">${escapeHtml(businessName)}</strong> on UdyamMitra with dedicated team access.
      </p>

      <div class="card">
        <div style="margin-bottom: 8px;">
          <span style="color: #a1a1aa; font-size: 12px;">Business Vault:</span>
          <div style="color: #ffffff; font-size: 16px; font-weight: 700; margin-top: 2px;">${escapeHtml(businessName)}</div>
        </div>
        <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #2e342e;">
          <span style="color: #a1a1aa; font-size: 12px;">Assigned Role:</span>
          <div style="color: #34d399; font-size: 15px; font-weight: 700; margin-top: 2px;">${escapeHtml(roleTitle)}</div>
        </div>
      </div>

      <div class="instructions">
        <strong>Important:</strong> Verify your invited email address (<strong>${escapeHtml(to)}</strong>) and sign in to accept the invitation.
      </div>

      <div class="btn-container">
        <a href="${loginUrl}" class="btn" target="_blank">Open invitation sign-in</a>
      </div>

      <p style="font-size: 13px; color: #a1a1aa; text-align: center; margin: 16px 0 8px 0;">
        Or open the website directly in your browser:<br>
        <a href="${baseUrl}" target="_blank" style="color: #10b981; font-weight: 700; text-decoration: underline; word-break: break-all;">${baseUrl}</a>
      </p>

      <p style="font-size: 11px; color: #71717a; text-align: center; margin-top: 12px;">
        Direct Sign-In: <a href="${loginUrl}" target="_blank" style="color: #34d399; text-decoration: underline;">${loginUrl}</a>
      </p>
    </div>
    <div class="footer">
      <p style="margin: 0;">Sent via UdyamMitra Business Suite &bull; Secure Multi-User Enterprise RBAC</p>
      <p style="margin: 4px 0 0 0;">If you were not expecting this invitation, you can safely ignore this email.</p>
    </div>
  </div>
</body>
</html>
  `.trim();

  const textContent = `
You've been invited to join ${businessName} on UdyamMitra!

Role: ${roleTitle}
Invited By: ${inviterName || 'Business Owner'}

Open the website directly to accept and access your team workspace:
${baseUrl}

Verify your invited email address (${to}) and sign in to accept.
Direct sign-in link: ${loginUrl}
`.trim();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: { address: to, name: '' },
      subject: `Invitation: Join ${businessName} as ${roleTitle} on UdyamMitra`,
      text: textContent,
      html: htmlContent,
    });

    return {
      success: true,
      configured: true,
      messageId: info.messageId,
      loginUrl,
    };
  } catch (error: unknown) {
    console.error('Failed to send invite email via SMTP:', (error as { code?: string })?.code);
    return {
      success: false,
      configured: true,
      error: 'SMTP delivery failed',
      loginUrl,
    };
  }
}
