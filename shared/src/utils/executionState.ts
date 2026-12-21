import type { ExecutionJobStatus } from '../constants/platform.js';

const TERMINAL_STATUSES = new Set<ExecutionJobStatus>([
  'succeeded',
  'failed',
  'timeout',
  'memory',
  'cancelled',
  'error'
]);

const ALLOWED_TRANSITIONS: Record<ExecutionJobStatus, readonly ExecutionJobStatus[]> = {
  queued: ['running', 'cancelled', 'error'],
  running: ['succeeded', 'failed', 'timeout', 'memory', 'cancelled', 'error'],
  succeeded: [],
  failed: [],
  timeout: [],
  memory: [],
  cancelled: [],
  error: []
};

export function isTerminalExecutionStatus(status: ExecutionJobStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function canTransitionExecutionStatus(
  from: ExecutionJobStatus,
  to: ExecutionJobStatus
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Strips ANSI escape codes and control sequences in non-terminal output (EC-094),
 * removes leaked host filesystem paths from compiler diagnostics (EC-017),
 * and enforces the configured byte output cap with an explicit truncation marker (EC-012).
 */
export function stripAnsiEscapes(text: string): string {
  // Match CSI (\x1b[...letter) and OSC (\x1b]...BEL/ST) sequences without triggering no-control-regex
  const ESC = String.fromCharCode(27);
  const BEL = String.fromCharCode(7);
  const csi = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, 'g');
  const osc = new RegExp(`${ESC}\\][^${BEL}]*(?:${BEL}|${ESC}\\\\)`, 'g');
  return text.replace(osc, '').replace(csi, '');
}

export function stripHostPaths(text: string): string {
  return text
    .replace(/[A-Za-z]:\\[^\s:'"]+/g, '<workspace>')
    .replace(/\/tmp\/codeorbit-[a-zA-Z0-9_-]+\//g, '/workspace/')
    .replace(/\/var\/tmp\/codeorbit-[a-zA-Z0-9_-]+\//g, '/workspace/');
}

export function sanitizeExecutionOutput(
  raw: string,
  maxBytes: number
): { text: string; truncated: boolean } {
  const cleaned = stripHostPaths(stripAnsiEscapes(raw));
  const encoder = new TextEncoder();
  const bytes = encoder.encode(cleaned);
  if (bytes.byteLength <= maxBytes) {
    return { text: cleaned, truncated: false };
  }

  const marker = '\n[output truncated]';
  const markerBytes = encoder.encode(marker).byteLength;
  const sliceLen = Math.max(0, maxBytes - markerBytes);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const prefix = decoder.decode(bytes.subarray(0, sliceLen));
  return {
    text: `${prefix}${marker}`,
    truncated: true
  };
}
