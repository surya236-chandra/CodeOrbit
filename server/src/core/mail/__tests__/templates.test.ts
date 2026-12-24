import { describe, expect, it } from 'vitest';
import {
  buildAlreadyRegisteredEmailTemplate,
  buildPasswordResetEmailTemplate,
  buildVerifyEmailTemplate
} from '../templates.js';

describe('Branded CodeArena Email Templates', () => {
  it('renders branded HTML emails and escapes untrusted HTML in user names', () => {
    const verify = buildVerifyEmailTemplate({
      name: '<script>alert(1)</script>Surya',
      email: 'surya@example.com',
      verifyUrl: 'http://localhost:5173/verify-email?token=abc123'
    });
    expect(verify.html).toContain('CodeArena IDE');
    expect(verify.html).toContain('Verify Email Address');
    expect(verify.html).not.toContain('<script>alert(1)</script>');
    expect(verify.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;Surya');

    const dup = buildAlreadyRegisteredEmailTemplate({
      email: 'surya@example.com',
      loginUrl: 'http://localhost:5173/login',
      forgotUrl: 'http://localhost:5173/forgot-password'
    });
    expect(dup.html).toContain('Sign in to CodeArena');
    expect(dup.html).toContain('Reset Password');

    const reset = buildPasswordResetEmailTemplate({
      email: 'surya@example.com',
      resetUrl: 'http://localhost:5173/reset-password?token=xyz789'
    });
    expect(reset.html).toContain('PASSWORD RESET');
    expect(reset.html).toContain('30 minutes');
  });
});
