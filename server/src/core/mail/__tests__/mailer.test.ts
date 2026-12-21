import { describe, expect, it } from 'vitest';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { parseEnv } from '../../../config/env.js';
import { BrevoApiMailer, ResendApiMailer, createMailer } from '../mailer.js';

describe('Outbound Mailer Transport Selection & HTTPS Delivery (Gap G1)', () => {
  it('selects Brevo HTTPS > Resend HTTPS > SMTP outside test env and MemoryMailer in test env', () => {
    const testEnv = parseEnv(makeValidRawEnv({ NODE_ENV: 'test' }));
    expect(createMailer(testEnv).transport).toBe('memory');

    const brevoEnv = parseEnv(
      makeValidRawEnv({
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://codeorbit-ide.vercel.app',
        API_BASE_URL: 'https://codeorbit-api-production.up.railway.app',
        PREVIEW_ORIGIN: 'https://codeorbit-api-production.up.railway.app',
        BREVO_API_KEY: 'xkeysib-test-key',
        RESEND_API_KEY: 're_test_key'
      })
    );
    expect(createMailer(brevoEnv).transport).toBe('brevo-https');

    const resendEnv = parseEnv(
      makeValidRawEnv({
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://codeorbit-ide.vercel.app',
        API_BASE_URL: 'https://codeorbit-api-production.up.railway.app',
        PREVIEW_ORIGIN: 'https://codeorbit-api-production.up.railway.app',
        BREVO_API_KEY: '',
        RESEND_API_KEY: 're_test_key'
      })
    );
    expect(createMailer(resendEnv).transport).toBe('resend-https');

    const smtpEnv = parseEnv(
      makeValidRawEnv({
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://codeorbit-ide.vercel.app',
        API_BASE_URL: 'https://codeorbit-api-production.up.railway.app',
        PREVIEW_ORIGIN: 'https://codeorbit-api-production.up.railway.app',
        BREVO_API_KEY: '',
        RESEND_API_KEY: ''
      })
    );
    expect(createMailer(smtpEnv).transport).toBe('smtp');
  });

  it('sends properly formatted Brevo and Resend HTTPS payloads over port 443 and surfaces errors', async () => {
    let lastUrl = '';
    let lastInit: RequestInit | undefined;

    const mockOkFetch: typeof fetch = async (input, init) => {
      lastUrl = String(input);
      lastInit = init;
      return new Response(JSON.stringify({ messageId: 'ok-1' }), { status: 201 });
    };

    const brevo = new BrevoApiMailer(
      { BREVO_API_KEY: 'xkeysib-123', EMAIL_FROM: 'sender@example.com' },
      mockOkFetch
    );
    await brevo.send({
      to: 'user@example.com',
      subject: 'Verify email',
      text: 'Click link',
      html: '<p>Click link</p>'
    });
    expect(lastUrl).toBe('https://api.brevo.com/v3/smtp/email');
    expect((lastInit?.headers as Record<string, string>)['api-key']).toBe('xkeysib-123');
    const brevoBody = JSON.parse(String(lastInit?.body)) as {
      sender: { email: string };
      to: Array<{ email: string }>;
    };
    expect(brevoBody.sender.email).toBe('sender@example.com');
    expect(brevoBody.to[0]?.email).toBe('user@example.com');

    const resend = new ResendApiMailer(
      { RESEND_API_KEY: 're_abc', EMAIL_FROM: 'sender@example.com' },
      async () => new Response('Forbidden', { status: 403 })
    );
    await expect(
      resend.send({
        to: 'user@example.com',
        subject: 'Verify email',
        text: 'Click link',
        html: '<p>Click link</p>'
      })
    ).rejects.toThrow(/Resend API error \(403\)/);
  });
});
