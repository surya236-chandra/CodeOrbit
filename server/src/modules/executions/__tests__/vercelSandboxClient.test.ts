import type { Sandbox } from '@vercel/sandbox';
import { describe, expect, it, vi } from 'vitest';
import type { VercelSandboxConfig } from '../../../core/sandbox/vercelSandboxBase.js';
import { type VercelSandboxFactory, VercelSandboxRunnerClient } from '../vercelSandboxClient.js';

const MOCK_CONFIG: VercelSandboxConfig = {
  token: 'tok_test',
  teamId: 'team_test',
  projectId: 'prj_test',
  region: 'bom1',
  baseSandboxName: 'codeorbit-base-runtimes'
};

interface FakeRunResponse {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function createFakeSandbox(responses: FakeRunResponse[]) {
  const writtenFiles: Array<{ path: string; content: string }> = [];
  const ranCommands: Array<{ cmd: string; args?: string[]; cwd?: string }> = [];
  const stopSpy = vi.fn(async () => ({}));
  let callIndex = 0;

  const sandbox = {
    writeFiles: vi.fn(async (files: Array<{ path: string; content: Buffer | string }>) => {
      for (const f of files) {
        writtenFiles.push({
          path: f.path,
          content: Buffer.isBuffer(f.content) ? f.content.toString('utf8') : String(f.content)
        });
      }
    }),
    runCommand: vi.fn(async (params: { cmd: string; args?: string[]; cwd?: string }) => {
      ranCommands.push(params);
      const next = responses[Math.min(callIndex, responses.length - 1)] ?? {
        exitCode: 0,
        stdout: '',
        stderr: ''
      };
      callIndex += 1;
      return {
        exitCode: next.exitCode,
        stdout: async () => next.stdout,
        stderr: async () => next.stderr
      };
    }),
    stop: stopSpy
  } as unknown as Sandbox;

  const factory: VercelSandboxFactory = {
    forkForExecution: vi.fn(async () => sandbox),
    ensureBase: vi.fn(async () => undefined)
  };

  return { sandbox, factory, writtenFiles, ranCommands, stopSpy };
}

describe('VercelSandboxRunnerClient (Firecracker ADR-008 Execution Backend)', () => {
  it('executes JavaScript/TypeScript safely via stdin file, returns ACCEPTED, and always stops the VM', async () => {
    const { factory, writtenFiles, ranCommands, stopSpy } = createFakeSandbox([
      { exitCode: 0, stdout: 'hello world\n', stderr: '' }
    ]);
    const client = new VercelSandboxRunnerClient(MOCK_CONFIG, factory);

    const res = await client.execute({
      jobId: 'job-js-1',
      language: 'javascript',
      entryFile: 'src/index.ts',
      files: [{ path: 'src/index.ts', content: 'console.log("hello world");\n' }],
      stdin: '$(rm -rf /) ; `whoami`',
      limits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });

    expect(res.status).toBe('succeeded');
    expect(res.verdict).toBe('ACCEPTED');
    expect(res.stdout).toBe('hello world\n');
    expect(res.exitCode).toBe(0);
    // Stdin is written to /tmp/codeorbit_stdin as raw bytes (EC-107), never interpolated into bash args
    const stdinWrite = writtenFiles.find((f) => f.path === '/tmp/codeorbit_stdin');
    expect(stdinWrite?.content).toBe('$(rm -rf /) ; `whoami`');
    expect(ranCommands[0]?.args?.[1]).toContain('tsx');
    expect(ranCommands[0]?.args?.[1]).not.toContain('whoami');
    expect(stopSpy).toHaveBeenCalledTimes(1);
  });

  it('reports COMPILATION_ERROR with Java public-class mismatch hint (EC-096)', async () => {
    const { factory, stopSpy } = createFakeSandbox([
      { exitCode: 1, stdout: '', stderr: 'Main.java:1: error: class Foo is public' }
    ]);
    const client = new VercelSandboxRunnerClient(MOCK_CONFIG, factory);

    const res = await client.execute({
      jobId: 'job-java-err',
      language: 'java',
      entryFile: 'Main.java',
      files: [
        { path: 'Main.java', content: 'public class Foo { public static void main(String[] a){} }' }
      ],
      stdin: '',
      limits: { timeoutSec: 10, memoryMb: 512, outputKb: 64, pidsLimit: 96, cpus: 1 }
    });

    expect(res.status).toBe('failed');
    expect(res.verdict).toBe('COMPILATION_ERROR');
    expect(res.stderr).toContain('Foo.java');
    expect(stopSpy).toHaveBeenCalledTimes(1);
  });

  it('maps exit 124 to TIME_LIMIT, exit 137 to MEMORY_LIMIT, and >64KB output to OUTPUT_LIMIT', async () => {
    const tle = createFakeSandbox([{ exitCode: 124, stdout: '', stderr: '' }]);
    const tleRes = await new VercelSandboxRunnerClient(MOCK_CONFIG, tle.factory).execute({
      jobId: 'job-tle',
      language: 'python',
      entryFile: 'main.py',
      files: [{ path: 'main.py', content: 'while True: pass\n' }],
      stdin: '',
      limits: { timeoutSec: 2, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(tleRes.status).toBe('timeout');
    expect(tleRes.verdict).toBe('TIME_LIMIT');

    const oom = createFakeSandbox([{ exitCode: 137, stdout: '', stderr: '' }]);
    const oomRes = await new VercelSandboxRunnerClient(MOCK_CONFIG, oom.factory).execute({
      jobId: 'job-oom',
      language: 'cpp',
      entryFile: 'main.cpp',
      files: [{ path: 'main.cpp', content: 'int main(){return 0;}' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    // C++ runs compile first (exit 137 fails compile unless compile succeeds first) -> test with 2 steps
    expect(oomRes.status).toBe('failed');

    const oomTwoStep = createFakeSandbox([
      { exitCode: 0, stdout: '', stderr: '' },
      { exitCode: 137, stdout: '', stderr: '' }
    ]);
    const oomTwoRes = await new VercelSandboxRunnerClient(MOCK_CONFIG, oomTwoStep.factory).execute({
      jobId: 'job-oom-2',
      language: 'cpp',
      entryFile: 'main.cpp',
      files: [{ path: 'main.cpp', content: 'int main(){return 0;}' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(oomTwoRes.status).toBe('memory');
    expect(oomTwoRes.verdict).toBe('MEMORY_LIMIT');

    const ole = createFakeSandbox([{ exitCode: 0, stdout: 'A'.repeat(70_000), stderr: '' }]);
    const oleRes = await new VercelSandboxRunnerClient(MOCK_CONFIG, ole.factory).execute({
      jobId: 'job-ole',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: 'console.log("A".repeat(70000));' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(oleRes.verdict).toBe('OUTPUT_LIMIT');
    expect(oleRes.outputTruncated).toBe(true);
    expect(oleRes.stdout).toContain('[output truncated]');
  });

  it('verifies languages honestly via live arithmetic smoke test (AH-04)', async () => {
    const passing = createFakeSandbox([{ exitCode: 0, stdout: '20\n', stderr: '' }]);
    const passCheck = await new VercelSandboxRunnerClient(
      MOCK_CONFIG,
      passing.factory
    ).verifyLanguage('python');
    expect(passCheck.verified).toBe(true);

    const failing = createFakeSandbox([
      { exitCode: 127, stdout: '', stderr: 'python3: not found' }
    ]);
    const failCheck = await new VercelSandboxRunnerClient(
      MOCK_CONFIG,
      failing.factory
    ).verifyLanguage('python');
    expect(failCheck.verified).toBe(false);
    expect(failCheck.reason).toContain('not found');
  });
});
