/**
 * Custom branded HTML & plain-text transactional email templates for CodeOrbit IDE.
 * All dynamic strings are HTML-escaped to prevent injection; uses table-based inline CSS
 * for broad Gmail, Outlook, and Apple Mail rendering reliability.
 */

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface EmailShellOptions {
  preheader: string;
  badgeText: string;
  badgeColor: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
  fallbackUrl?: string;
  securityNote: string;
}

function renderEmailShell(opts: EmailShellOptions): string {
  const safePreheader = escapeHtml(opts.preheader);
  const safeBadge = escapeHtml(opts.badgeText);
  const safeHeading = escapeHtml(opts.heading);
  const safeSecurity = escapeHtml(opts.securityNote);

  const primaryBtn =
    opts.ctaLabel && opts.ctaUrl
      ? `<a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#38bdf8;color:#0b1020;font-weight:700;font-size:14px;text-decoration:none;padding:12px 24px;border-radius:8px;margin-right:10px;">${escapeHtml(opts.ctaLabel)}</a>`
      : '';

  const secondaryBtn =
    opts.secondaryLabel && opts.secondaryUrl
      ? `<a href="${escapeHtml(opts.secondaryUrl)}" style="display:inline-block;background:#1e293b;color:#e2e8f0;font-weight:600;font-size:14px;text-decoration:none;padding:12px 20px;border-radius:8px;border:1px solid #334155;">${escapeHtml(opts.secondaryLabel)}</a>`
      : '';

  const fallbackBlock = opts.fallbackUrl
    ? `<tr>
        <td style="padding:18px 32px 0 32px;">
          <div style="background:#0b1020;border:1px solid #1e293b;border-radius:8px;padding:12px 14px;">
            <p style="margin:0 0 6px 0;font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.6px;">Or paste this link into your browser</p>
            <p style="margin:0;font-size:12px;color:#7dd3fc;word-break:break-all;font-family:Consolas,'Courier New',monospace;">${escapeHtml(opts.fallbackUrl)}</p>
          </div>
        </td>
      </tr>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b1020;font-family:'Segoe UI',Inter,Arial,sans-serif;color:#f8fafc;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b1020;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#111827;border:1px solid #1e293b;border-radius:14px;overflow:hidden;">
          <!-- Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#38bdf8,#6366f1,#22c55e);"></td>
          </tr>
          <!-- Brand Header -->
          <tr>
            <td style="padding:26px 32px 16px 32px;border-bottom:1px solid #1e293b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size:20px;font-weight:800;color:#f8fafc;letter-spacing:-0.3px;">
                    <span style="color:#38bdf8;font-family:Consolas,monospace;">&lt;/&gt;</span> CodeOrbit IDE
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:${opts.badgeColor};color:#0b1020;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:28px 32px 8px 32px;">
              <h1 style="margin:0 0 14px 0;font-size:22px;line-height:1.3;color:#ffffff;">${safeHeading}</h1>
              <div style="font-size:14px;line-height:1.65;color:#cbd5e1;">
                ${opts.bodyHtml}
              </div>
            </td>
          </tr>
          <!-- Action Buttons -->
          ${
            primaryBtn || secondaryBtn
              ? `<tr><td style="padding:20px 32px 4px 32px;">${primaryBtn}${secondaryBtn}</td></tr>`
              : ''
          }
          ${fallbackBlock}
          <!-- Security Notice -->
          <tr>
            <td style="padding:24px 32px 24px 32px;">
              <div style="border-top:1px solid #1e293b;padding-top:16px;font-size:12px;line-height:1.5;color:#94a3b8;">
                <strong style="color:#e2e8f0;">Security Notice:</strong> ${safeSecurity}
              </div>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#0f172a;padding:16px 32px;border-top:1px solid #1e293b;font-size:11px;color:#64748b;text-align:center;">
              CodeOrbit IDE · Secure Browser Coding Workspace · Automated security notification
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildVerifyEmailTemplate(params: {
  name: string;
  email: string;
  verifyUrl: string;
}): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(params.name);
  const safeEmail = escapeHtml(params.email);

  return {
    subject: 'Verify your CodeOrbit IDE email',
    text: `Hi ${params.name},\n\nWelcome to CodeOrbit IDE! Verify your email (${params.email}) using this single-use link (valid for 24 hours):\n${params.verifyUrl}\n\nIf you did not create a CodeOrbit account, you can safely ignore this email.`,
    html: renderEmailShell({
      preheader: 'Confirm your email address to activate your CodeOrbit IDE account.',
      badgeText: 'VERIFY EMAIL · 24H',
      badgeColor: '#38bdf8',
      heading: `Welcome to CodeOrbit, ${params.name}!`,
      bodyHtml: `<p style="margin:0 0 12px 0;">Hi <strong>${safeName}</strong>, thanks for signing up with <strong>${safeEmail}</strong>.</p>
        <p style="margin:0;">Click the button below to verify your email address and unlock your secure CodeOrbit workspace. This verification link is single-use and expires in <strong>24 hours</strong>.</p>`,
      ctaLabel: 'Verify Email Address',
      ctaUrl: params.verifyUrl,
      fallbackUrl: params.verifyUrl,
      securityNote:
        'If you did not register for CodeOrbit IDE, no action is required—you can safely ignore this message.'
    })
  };
}

export function buildAlreadyRegisteredEmailTemplate(params: {
  email: string;
  loginUrl: string;
  forgotUrl: string;
}): { subject: string; text: string; html: string } {
  const safeEmail = escapeHtml(params.email);

  return {
    subject: 'CodeOrbit IDE — Account already exists',
    text: `Someone attempted to create a new CodeOrbit IDE account using ${params.email}, which is already registered.\n\nSign in: ${params.loginUrl}\nReset password: ${params.forgotUrl}\n\nNo changes were made to your account.`,
    html: renderEmailShell({
      preheader: 'A signup attempt used your already-registered CodeOrbit email address.',
      badgeText: 'ACCOUNT NOTICE',
      badgeColor: '#fbbf24',
      heading: 'You already have a CodeOrbit account',
      bodyHtml: `<p style="margin:0 0 12px 0;">A registration attempt was just made using <strong>${safeEmail}</strong>, which is already registered on CodeOrbit IDE.</p>
        <p style="margin:0;">If this was you, sign in directly or reset your password below. No changes were made to your account.</p>`,
      ctaLabel: 'Sign in to CodeOrbit',
      ctaUrl: params.loginUrl,
      secondaryLabel: 'Reset Password',
      secondaryUrl: params.forgotUrl,
      securityNote:
        'If you did not try to register, your account remains protected and you can safely ignore this alert.'
    })
  };
}

export function buildPasswordResetEmailTemplate(params: { email: string; resetUrl: string }): {
  subject: string;
  text: string;
  html: string;
} {
  const safeEmail = escapeHtml(params.email);

  return {
    subject: 'Reset your CodeOrbit IDE password',
    text: `We received a request to reset the password for ${params.email}.\n\nUse this single-use link (expires in 30 minutes):\n${params.resetUrl}\n\nCompleting a password reset will sign out all active sessions across your devices.`,
    html: renderEmailShell({
      preheader:
        'Single-use password reset link for your CodeOrbit IDE account (expires in 30 min).',
      badgeText: 'PASSWORD RESET · 30M',
      badgeColor: '#f87171',
      heading: 'Reset your CodeOrbit password',
      bodyHtml: `<p style="margin:0 0 12px 0;">We received a password reset request for <strong>${safeEmail}</strong>.</p>
        <p style="margin:0;">Click below to choose a new password. For your protection, this link is single-use, expires in <strong>30 minutes</strong>, and completing a reset immediately signs out all active sessions across your devices.</p>`,
      ctaLabel: 'Reset Password',
      ctaUrl: params.resetUrl,
      fallbackUrl: params.resetUrl,
      securityNote:
        'If you did not request a password reset, ignore this email—your current password and active sessions remain unchanged.'
    })
  };
}
