import { describe, expect, it } from 'vitest';
import {
  canTransitionExecutionStatus,
  isTerminalExecutionStatus,
  sanitizeExecutionOutput,
  stripAnsiEscapes,
  stripHostPaths
} from '../executionState.js';

describe('executionState state machine & output sanitizer', () => {
  it('enforces valid state transitions and terminal lockouts (EC-018)', () => {
    expect(canTransitionExecutionStatus('queued', 'running')).toBe(true);
    expect(canTransitionExecutionStatus('queued', 'cancelled')).toBe(true);
    expect(canTransitionExecutionStatus('running', 'succeeded')).toBe(true);
    expect(canTransitionExecutionStatus('running', 'timeout')).toBe(true);
    expect(canTransitionExecutionStatus('running', 'memory')).toBe(true);

    // Terminal states cannot transition
    expect(isTerminalExecutionStatus('queued')).toBe(false);
    expect(isTerminalExecutionStatus('running')).toBe(false);
    for (const status of [
      'succeeded',
      'failed',
      'timeout',
      'memory',
      'cancelled',
      'error'
    ] as const) {
      expect(isTerminalExecutionStatus(status)).toBe(true);
      expect(canTransitionExecutionStatus(status, 'cancelled')).toBe(false);
      expect(canTransitionExecutionStatus(status, 'running')).toBe(false);
    }
  });

  it('strips ANSI CSI and OSC escape codes cleanly (EC-094)', () => {
    const esc = String.fromCharCode(27);
    const bel = String.fromCharCode(7);
    const input = `${esc}[31mError:${esc}[0m hello ${esc}]0;WindowTitle${bel}world`;
    expect(stripAnsiEscapes(input)).toBe('Error: hello world');
  });

  it('strips host filesystem paths from diagnostics (EC-017)', () => {
    const raw =
      'Error in /tmp/codeorbit-abc123/main.cpp:4:2 and C:\\Users\\runner\\AppData\\main.js';
    const cleaned = stripHostPaths(raw);
    expect(cleaned).not.toContain('/tmp/codeorbit-abc123/');
    expect(cleaned).not.toContain('C:\\Users\\runner');
    expect(cleaned).toContain('/workspace/main.cpp');
    expect(cleaned).toContain('<workspace>');
  });

  it('caps output bytes and appends explicit truncation marker (EC-012)', () => {
    const big = 'A'.repeat(1024);
    const res = sanitizeExecutionOutput(big, 128);
    expect(res.truncated).toBe(true);
    expect(res.text.endsWith('\n[output truncated]')).toBe(true);
    expect(Buffer.byteLength(res.text, 'utf8')).toBeLessThanOrEqual(128);

    const small = sanitizeExecutionOutput('hello\n', 128);
    expect(small.truncated).toBe(false);
    expect(small.text).toBe('hello\n');
  });
});
