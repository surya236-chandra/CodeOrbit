/**
 * Email normalization, homoglyph detection (EC-054), and disposable-domain policy (EC-055).
 */

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'sharklasers.com',
  'throwawaymail.com',
  'trashmail.com',
  'fakeinbox.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc'
]);

const LATIN_RE = /[A-Za-z]/;
const CYRILLIC_RE = /[\u0400-\u04FF]/;
const GREEK_RE = /[\u0370-\u03FF]/;

/**
 * Rejects mixed-script homoglyph spoofing (e.g. mixing Latin + Cyrillic or Greek characters).
 */
export function hasMixedScriptHomoglyph(input: string): boolean {
  const scriptsPresent = [
    LATIN_RE.test(input),
    CYRILLIC_RE.test(input),
    GREEK_RE.test(input)
  ].filter(Boolean).length;
  return scriptsPresent > 1;
}

export function isDisposableEmailDomain(email: string): boolean {
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = email
    .slice(atIndex + 1)
    .toLowerCase()
    .trim();
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

/**
 * Normalizes an email address (trim + lowercase + NFC) and computes a canonical
 * key (strips Gmail/plus subaddressing tags for abuse/duplicate awareness).
 */
export function normalizeEmail(raw: string): { email: string; emailCanonical: string } {
  const email = raw.normalize('NFC').trim().toLowerCase();
  const atIdx = email.lastIndexOf('@');
  if (atIdx === -1) {
    return { email, emailCanonical: email };
  }
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  const baseLocal = local.split('+')[0] ?? local;
  return {
    email,
    emailCanonical: `${baseLocal}@${domain}`
  };
}
