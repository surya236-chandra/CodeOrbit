import { pathSafe } from '@codeorbit/shared';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { AppError } from '../errors/AppError.js';
import { decodeStrictUtf8Text } from './fileContent.js';

export interface SafeZipImportOptions {
  maxEntries?: number;
  maxTotalBytes: number;
  maxFileKb: number;
  maxCompressionRatio?: number;
}

export interface SafeZipImportResult {
  files: Array<{ path: string; content: string; sizeBytes: number }>;
  skipped: Array<{ path: string; reason: string }>;
}

const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const UNIX_SYMLINK_MODE = 0o120000;
const UNIX_FILE_TYPE_MASK = 0o170000;

interface CentralDirEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  isSymlink: boolean;
  isDirectory: boolean;
}

/**
 * Scans ZIP Central Directory headers BEFORE decompressing a single byte
 * so zip bombs, symlink entries, entry floods, and path traversal fail closed (EC-048).
 */
function inspectZipCentralDirectory(buf: Uint8Array): CentralDirEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const entries: CentralDirEntry[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let offset = 0;
  while (offset + 46 <= buf.byteLength) {
    if (view.getUint32(offset, true) === CENTRAL_DIR_SIGNATURE) {
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const extAttr = view.getUint32(offset + 38, true);

      const nameStart = offset + 46;
      const nameEnd = nameStart + nameLen;
      if (nameEnd > buf.byteLength) {
        throw new AppError('ARCHIVE_REJECTED', 'Malformed ZIP central directory');
      }

      const name = decoder.decode(buf.subarray(nameStart, nameEnd));
      const unixMode = (extAttr >>> 16) & UNIX_FILE_TYPE_MASK;
      const isSymlink = unixMode === UNIX_SYMLINK_MODE;
      const isDirectory = name.endsWith('/');

      entries.push({
        name,
        compressedSize,
        uncompressedSize,
        isSymlink,
        isDirectory
      });

      offset = nameEnd + extraLen + commentLen;
    } else {
      offset += 1;
    }
  }

  return entries;
}

/**
 * Validates and extracts a ZIP archive strictly enforcing EC-048 & EC-079:
 * - Rejects zip bombs (ratio > 100:1 or total uncompressed > maxTotalBytes)
 * - Rejects symlinks and path traversal entries (422 ARCHIVE_REJECTED)
 * - Skips individual binary or oversized files with a structured skip report (EC-079)
 */
export function extractZipSafely(
  archiveBytes: Uint8Array,
  options: SafeZipImportOptions
): SafeZipImportResult {
  const maxEntries = options.maxEntries ?? 200;
  const maxRatio = options.maxCompressionRatio ?? 100;

  if (archiveBytes.byteLength < 22) {
    throw new AppError('ARCHIVE_REJECTED', 'Invalid or empty ZIP archive');
  }

  const cdEntries = inspectZipCentralDirectory(archiveBytes);
  if (cdEntries.length === 0) {
    throw new AppError('ARCHIVE_REJECTED', 'Archive contains no readable ZIP entries');
  }
  if (cdEntries.length > maxEntries) {
    throw new AppError('ARCHIVE_REJECTED', `Archive exceeds maximum of ${maxEntries} entries`);
  }

  let declaredTotal = 0;
  for (const entry of cdEntries) {
    if (entry.isSymlink) {
      throw new AppError('ARCHIVE_REJECTED', `Symlink entry rejected: ${entry.name}`);
    }
    if (entry.isDirectory) {
      continue;
    }

    const check = pathSafe(entry.name);
    if (!check.ok) {
      throw new AppError(
        'ARCHIVE_REJECTED',
        `Unsafe archive entry path "${entry.name}": ${check.reason}`
      );
    }

    declaredTotal += entry.uncompressedSize;
    if (declaredTotal > options.maxTotalBytes) {
      throw new AppError('ARCHIVE_REJECTED', 'Archive uncompressed size exceeds allowed quota');
    }

    const effectiveCompressed = Math.max(1, entry.compressedSize);
    if (entry.uncompressedSize > 4096 && entry.uncompressedSize / effectiveCompressed > maxRatio) {
      throw new AppError(
        'ARCHIVE_REJECTED',
        'Suspicious compression ratio detected (possible zip bomb)'
      );
    }
  }

  let inflated: Record<string, Uint8Array>;
  try {
    inflated = unzipSync(archiveBytes);
  } catch {
    throw new AppError('ARCHIVE_REJECTED', 'Failed to decompress ZIP archive');
  }

  const files: SafeZipImportResult['files'] = [];
  const skipped: SafeZipImportResult['skipped'] = [];
  const seenFolded = new Set<string>();
  let actualTotal = 0;

  for (const [entryPath, data] of Object.entries(inflated)) {
    if (entryPath.endsWith('/')) continue;

    const safe = pathSafe(entryPath);
    if (!safe.ok) {
      throw new AppError('ARCHIVE_REJECTED', `Unsafe archive path: ${entryPath}`);
    }
    if (seenFolded.has(safe.folded)) {
      skipped.push({ path: safe.normalized, reason: 'Case-insensitive duplicate path' });
      continue;
    }

    actualTotal += data.byteLength;
    if (actualTotal > options.maxTotalBytes) {
      throw new AppError('ARCHIVE_REJECTED', 'Extracted archive exceeded storage quota');
    }

    try {
      const validated = decodeStrictUtf8Text(data, options.maxFileKb);
      seenFolded.add(safe.folded);
      files.push({
        path: safe.normalized,
        content: validated.content,
        sizeBytes: validated.sizeBytes
      });
    } catch (err) {
      const reason = err instanceof AppError ? err.message : 'Unsupported file';
      skipped.push({ path: safe.normalized, reason });
    }
  }

  return { files, skipped };
}

export function buildProjectZip(files: Array<{ path: string; content: string }>): Uint8Array {
  const input: Record<string, Uint8Array> = {};
  for (const file of files) {
    input[file.path] = strToU8(file.content);
  }
  return zipSync(input, { level: 6 });
}
