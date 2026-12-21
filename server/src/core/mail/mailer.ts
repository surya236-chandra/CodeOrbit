import nodemailer, { type Transporter } from 'nodemailer';
import type { AppEnv } from '../../config/env.js';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  metadata?: {
    kind: 'verify' | 'already_registered' | 'reset';
    token?: string;
  };
}

export interface Mailer {
  send(message: OutgoingEmail): Promise<void>;
}

export type MailTransportKind = 'memory' | 'brevo-https' | 'resend-https' | 'smtp';

export class SmtpMailer implements Mailer {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(env: AppEnv) {
    this.from = env.EMAIL_FROM;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      ...(env.SMTP_USER && env.SMTP_PASS
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000
    });
  }

  async send(message: OutgoingEmail): Promise<void> {
    await this.transporter.sendMail({
      from: `CodeOrbit IDE <${this.from}>`,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html
    });
  }
}

/**
 * Official Brevo Transactional Email REST API (HTTPS port 443 — works on Railway Free/Hobby
 * where raw outbound SMTP ports 25/465/587 are firewalled, per PROJECT_PLAN.md Gap G1).
 */
export class BrevoApiMailer implements Mailer {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly fetchFn: typeof fetch;

  constructor(env: Pick<AppEnv, 'BREVO_API_KEY' | 'EMAIL_FROM'>, fetchFn: typeof fetch = fetch) {
    this.apiKey = env.BREVO_API_KEY.trim();
    this.from = env.EMAIL_FROM;
    this.fetchFn = fetchFn;
  }

  async send(message: OutgoingEmail): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await this.fetchFn('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          sender: { name: 'CodeOrbit IDE', email: this.from },
          to: [{ email: message.to }],
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Brevo API error (${res.status}): ${errBody.slice(0, 300)}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Official Resend REST API (HTTPS port 443 — works on Railway Free/Hobby).
 */
export class ResendApiMailer implements Mailer {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly fetchFn: typeof fetch;

  constructor(env: Pick<AppEnv, 'RESEND_API_KEY' | 'EMAIL_FROM'>, fetchFn: typeof fetch = fetch) {
    this.apiKey = env.RESEND_API_KEY.trim();
    this.from = env.EMAIL_FROM;
    this.fetchFn = fetchFn;
  }

  async send(message: OutgoingEmail): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await this.fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: `CodeOrbit IDE <${this.from}>`,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Resend API error (${res.status}): ${errBody.slice(0, 300)}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

export class MemoryMailer implements Mailer {
  public readonly sent: OutgoingEmail[] = [];

  async send(message: OutgoingEmail): Promise<void> {
    this.sent.push(message);
  }

  clear(): void {
    this.sent.length = 0;
  }
}

/**
 * Resolves the active outbound email transport:
 * 1) Test env -> MemoryMailer
 * 2) BREVO_API_KEY -> BrevoApiMailer (HTTPS port 443, Railway-safe)
 * 3) RESEND_API_KEY -> ResendApiMailer (HTTPS port 443, Railway-safe)
 * 4) Default -> SmtpMailer (local dev Mailpit/Gmail SMTP or Railway Pro)
 */
export function createMailer(env: AppEnv): { mailer: Mailer; transport: MailTransportKind } {
  if (env.NODE_ENV === 'test') {
    return { mailer: new MemoryMailer(), transport: 'memory' };
  }
  if (env.BREVO_API_KEY.trim().length > 0) {
    return { mailer: new BrevoApiMailer(env), transport: 'brevo-https' };
  }
  if (env.RESEND_API_KEY.trim().length > 0) {
    return { mailer: new ResendApiMailer(env), transport: 'resend-https' };
  }
  return { mailer: new SmtpMailer(env), transport: 'smtp' };
}
