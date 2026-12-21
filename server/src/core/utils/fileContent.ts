import { AppError } from '../errors/AppError.js';

const BINARY_SIGNATURES: readonly (readonly number[])[] = [
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x25, 0x50, 0x44, 0x46], // PDF
  [0x50, 0x4b, 0x03, 0x04], // ZIP/DOCX/JAR
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0x4d, 0x5a], // Windows PE/MZ
  [0x00, 0x61, 0x73, 0x6d], // WASM
  [0x1f, 0x8b] // GZIP
];

export interface ValidatedTextContent {
  content: string;
  sizeBytes: number;
  hadBom: boolean;
}

export function looksBinaryBuffer(buf: Uint8Array): boolean {
  for (const sig of BINARY_SIGNATURES) {
    if (buf.length >= sig.length && sig.every((byte, idx) => buf[idx] === byte)) {
      return true;
    }
  }
  const inspectLen = Math.min(buf.length, 8192);
  for (let i = 0; i < inspectLen; i += 1) {
    if (buf[i] === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Validates raw UTF-8 text content against size cap (LIMIT_MAX_FILE_KB), NUL/binary detection
 * (EC-006), BOM detection (EC-072), while preserving CRLF vs LF line endings (EC-071).
 */
export function validateTextContent(raw: string, maxFileKb: number): ValidatedTextContent {
  const maxBytes = maxFileKb * 1024;
  if (raw.includes('\0')) {
    throw new AppError('UNSUPPORTED_FILE_TYPE', 'Binary or NUL-containing files are not allowed');
  }

  let content = raw;
  let hadBom = false;
  if (content.startsWith('\uFEFF')) {
    hadBom = true;
    content = content.slice(1);
  }

  const buf = Buffer.from(content, 'utf8');
  if (buf.byteLength > maxBytes) {
    throw new AppError('FILE_TOO_LARGE', `File exceeds maximum size of ${maxFileKb} KB`);
  }

  if (looksBinaryBuffer(buf)) {
    throw new AppError('UNSUPPORTED_FILE_TYPE', 'Binary files are not supported');
  }

  return {
    content,
    sizeBytes: buf.byteLength,
    hadBom
  };
}

/**
 * Validates raw uploaded bytes (e.g. from ZIP extraction) as strict UTF-8 text (EC-006 / EC-072).
 */
export function decodeStrictUtf8Text(bytes: Uint8Array, maxFileKb: number): ValidatedTextContent {
  const maxBytes = maxFileKb * 1024;
  if (bytes.byteLength > maxBytes) {
    throw new AppError('FILE_TOO_LARGE', `File exceeds maximum size of ${maxFileKb} KB`);
  }
  if (looksBinaryBuffer(bytes)) {
    throw new AppError('UNSUPPORTED_FILE_TYPE', 'Binary file rejected');
  }
  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new AppError('UNSUPPORTED_FILE_TYPE', 'Non-UTF-8 file encoding is not supported');
  }
  return validateTextContent(decoded, maxFileKb);
}
