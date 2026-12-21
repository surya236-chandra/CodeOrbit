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

export class MemoryMailer implements Mailer {
  public readonly sent: OutgoingEmail[] = [];

  async send(message: OutgoingEmail): Promise<void> {
    this.sent.push(message);
  }

  clear(): void {
    this.sent.length = 0;
  }
}
