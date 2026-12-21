import {
  type MvpLanguageId,
  type RunnerExecuteRequest,
  type RunnerExecuteResult,
  pathSafe,
  sanitizeExecutionOutput
} from '@codeorbit/shared';
import type { Sandbox } from '@vercel/sandbox';
import {
  SANDBOX_WORKSPACE_DIR,
  type VercelSandboxConfig,
  ensureCodeOrbitBaseSandbox,
  forkFromCodeOrbitBase
} from '../../core/sandbox/vercelSandboxBase.js';
import type { RunnerClient } from './runnerClient.js';

const STDIN_FILE_PATH = '/tmp/codeorbit_stdin';

const SMOKE_SPECS: Record<
  MvpLanguageId,
  { entryFile: string; code: string; expectedStdout: string }
> = {
  javascript: {
    entryFile: 'index.js',
    code: 'console.log(10 + 10);\n',
    expectedStdout: '20'
  },
  python: {
    entryFile: 'main.py',
    code: 'print(10 + 10)\n',
    expectedStdout: '20'
  },
  java: {
    entryFile: 'Main.java',
    code: 'public class Main { public static void main(String[] a) { System.out.println(10 + 10); } }\n',
    expectedStdout: '20'
  },
  cpp: {
    entryFile: 'main.cpp',
    code: '#include <iostream>\nint main(){ std::cout << (10 + 10) << "\\n"; return 0; }\n',
    expectedStdout: '20'
  }
};

function toPosixWorkspacePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function detectJavaMainClass(
  files: Array<{ path: string; content: string }>,
  entryFilePosix: string
): { mainClass: string; mismatchHint: string | null } {
  const entryDoc = files.find((f) => toPosixWorkspacePath(f.path) === entryFilePosix);
  const baseName =
    entryFilePosix
      .split('/')
      .pop()
      ?.replace(/\.java$/i, '') ?? 'Main';

  if (!entryDoc) {
    return { mainClass: baseName, mismatchHint: null };
  }

  const publicClassMatch = entryDoc.content.match(/\bpublic\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (publicClassMatch?.[1]) {
    const declared = publicClassMatch[1];
    if (declared !== baseName) {
      return {
        mainClass: declared,
        mismatchHint: `Java public class "${declared}" must be declared in "${declared}.java" (currently in "${entryFilePosix}").`
      };
    }
    return { mainClass: declared, mismatchHint: null };
  }

  const anyClassMatch = entryDoc.content.match(/\bclass\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  return { mainClass: anyClassMatch?.[1] ?? baseName, mismatchHint: null };
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = `${err.name} ${err.message}`.toLowerCase();
  return msg.includes('abort') || msg.includes('timeout') || msg.includes('timed out');
}

export interface VercelSandboxFactory {
  forkForExecution(
    config: VercelSandboxConfig,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<Sandbox>;
  ensureBase(config: VercelSandboxConfig): Promise<void>;
}

const defaultFactory: VercelSandboxFactory = {
  forkForExecution: (config, timeoutMs, signal) =>
    forkFromCodeOrbitBase(config, {
      timeoutMs,
      vcpus: 1,
      networkPolicy: 'deny-all',
      tags: { app: 'codeorbit', role: 'execution' },
      signal
    }),
  ensureBase: (config) => ensureCodeOrbitBaseSandbox(config, false)
};

/**
 * Isolated Firecracker microVM execution runner backed by Vercel Sandbox SDK (ADR-008 upgrade).
 * Strictly enforces networkPolicy='deny-all', per-command timeoutMs, 64 KB output cap,
 * safe stdin file delivery (EC-093/EC-107), and deterministic cleanup in `finally`.
 */
export class VercelSandboxRunnerClient implements RunnerClient {
  private readonly activeJobs = new Map<
    string,
    { sandbox: Sandbox | null; controller: AbortController; cancelled: boolean }
  >();

  constructor(
    private readonly config: VercelSandboxConfig,
    private readonly factory: VercelSandboxFactory = defaultFactory
  ) {}

  async execute(request: RunnerExecuteRequest, signal?: AbortSignal): Promise<RunnerExecuteResult> {
    const maxOutputBytes = request.limits.outputKb * 1024;
    const totalStart = Date.now();
    const controller = new AbortController();
    const tracked: { sandbox: Sandbox | null; controller: AbortController; cancelled: boolean } = {
      sandbox: null,
      controller,
      cancelled: false
    };
    this.activeJobs.set(request.jobId, tracked);

    const onExternalAbort = (): void => {
      tracked.cancelled = true;
      controller.abort();
    };
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    let sandbox: Sandbox | null = null;

    try {
      const posixEntry = toPosixWorkspacePath(request.entryFile);
      const safeEntry = pathSafe(posixEntry);
      if (!safeEntry.ok) {
        return {
          jobId: request.jobId,
          status: 'failed',
          verdict: 'RUNTIME_ERROR',
          stdout: '',
          stderr: `Invalid entry path: ${safeEntry.reason}`,
          outputTruncated: false,
          exitCode: 1,
          metrics: { compileMs: 0, runMs: 0, containerStartMs: 0, memoryKb: 0 }
        };
      }

      let javaMainClass = 'Main';
      let javaMismatchHint: string | null = null;
      if (request.language === 'java') {
        const detected = detectJavaMainClass(request.files, safeEntry.normalized);
        javaMainClass = detected.mainClass;
        javaMismatchHint = detected.mismatchHint;
      }

      const vmStart = Date.now();
      const vmTimeoutMs = Math.max(60_000, (request.limits.timeoutSec + 30) * 1000);
      sandbox = await this.factory.forkForExecution(this.config, vmTimeoutMs, controller.signal);
      tracked.sandbox = sandbox;
      const containerStartMs = Math.max(0, Date.now() - vmStart);

      if (tracked.cancelled) {
        return {
          jobId: request.jobId,
          status: 'cancelled',
          verdict: 'RUNTIME_ERROR',
          stdout: '',
          stderr: 'Execution cancelled before start.',
          outputTruncated: false,
          exitCode: null,
          metrics: { compileMs: 0, runMs: 0, containerStartMs, memoryKb: 0 }
        };
      }

      // Materialize workspace files + stdin file cleanly (zero shell injection risk for stdin — EC-107)
      const fileWrites: Array<{ path: string; content: Buffer }> = [];
      for (const file of request.files) {
        const posixPath = toPosixWorkspacePath(file.path);
        const safe = pathSafe(posixPath);
        if (!safe.ok) {
          throw new Error(`Unsafe file path in job payload: ${file.path}`);
        }
        fileWrites.push({
          path: `${SANDBOX_WORKSPACE_DIR}/${safe.normalized}`,
          content: Buffer.from(file.content, 'utf8')
        });
      }
      fileWrites.push({
        path: STDIN_FILE_PATH,
        content: Buffer.from(request.stdin ?? '', 'utf8')
      });
      await sandbox.writeFiles(fileWrites, { signal: controller.signal });

      const entryFullPath = `${SANDBOX_WORKSPACE_DIR}/${safeEntry.normalized}`;
      let compileMs = 0;

      // Separate compile phase for Java & C++ so compile errors & compileMs are reported accurately
      if (request.language === 'java' || request.language === 'cpp') {
        const compileStart = Date.now();
        const compileCmd =
          request.language === 'java'
            ? `mkdir -p /tmp/out && javac -d /tmp/out ${shellQuote(entryFullPath)}`
            : `g++ -std=c++17 -O2 -pipe ${shellQuote(entryFullPath)} -o /tmp/a.out`;

        const compResult = await sandbox.runCommand({
          cmd: 'bash',
          args: ['-c', compileCmd],
          cwd: SANDBOX_WORKSPACE_DIR,
          timeoutMs: Math.max(15_000, request.limits.timeoutSec * 1000),
          signal: controller.signal
        });
        compileMs = Math.max(0, Date.now() - compileStart);

        if (compResult.exitCode !== 0) {
          const [compOut, compErr] = await Promise.all([
            compResult.stdout().catch(() => ''),
            compResult.stderr().catch(() => '')
          ]);
          const combinedErr = javaMismatchHint
            ? `${compErr || compOut}\nHint: ${javaMismatchHint}`
            : compErr || compOut || 'Compilation failed.';
          const cleanOut = sanitizeExecutionOutput(compOut, maxOutputBytes);
          const cleanErr = sanitizeExecutionOutput(combinedErr, maxOutputBytes);
          return {
            jobId: request.jobId,
            status: 'failed',
            verdict: 'COMPILATION_ERROR',
            stdout: cleanOut.text,
            stderr: cleanErr.text,
            outputTruncated: cleanOut.truncated || cleanErr.truncated,
            exitCode: compResult.exitCode,
            metrics: { compileMs, runMs: 0, containerStartMs, memoryKb: 0 }
          };
        }
      }

      // Build runtime command with stdin redirected from /tmp/codeorbit_stdin (EOF guaranteed — EC-093)
      const timeoutSec = Math.max(1, request.limits.timeoutSec);
      const innerRunCmd = (() => {
        if (request.language === 'javascript') {
          const isTs = /\.(ts|tsx|mts|cts)$/i.test(safeEntry.normalized);
          const bin = isTs ? 'tsx' : 'node';
          return `${bin} ${shellQuote(entryFullPath)} < ${STDIN_FILE_PATH}`;
        }
        if (request.language === 'python') {
          return `python3 -I ${shellQuote(entryFullPath)} < ${STDIN_FILE_PATH}`;
        }
        if (request.language === 'java') {
          return `java -Xmx384m -cp /tmp/out ${shellQuote(javaMainClass)} < ${STDIN_FILE_PATH}`;
        }
        return `/tmp/a.out < ${STDIN_FILE_PATH}`;
      })();

      // Wrap with Linux `timeout` so exact TLE exit code 124 is reliably reported
      const wrappedCmd = `timeout -k 1s ${timeoutSec}s bash -c ${shellQuote(innerRunCmd)}`;
      const runStart = Date.now();
      const runResult = await sandbox.runCommand({
        cmd: 'bash',
        args: ['-c', wrappedCmd],
        cwd: SANDBOX_WORKSPACE_DIR,
        timeoutMs: (timeoutSec + 4) * 1000,
        signal: controller.signal
      });
      const runMs = Math.max(0, Date.now() - runStart);

      const [rawOut, rawErr] = await Promise.all([
        runResult.stdout().catch(() => ''),
        runResult.stderr().catch(() => '')
      ]);

      const rawCombinedBytes =
        Buffer.byteLength(rawOut, 'utf8') + Buffer.byteLength(rawErr, 'utf8');
      const outputExceeded = rawCombinedBytes > maxOutputBytes;
      const cleanOut = sanitizeExecutionOutput(rawOut, maxOutputBytes);
      const errWithHint = javaMismatchHint ? `${rawErr}\nHint: ${javaMismatchHint}` : rawErr;
      const cleanErr = sanitizeExecutionOutput(errWithHint, maxOutputBytes);
      const truncated = outputExceeded || cleanOut.truncated || cleanErr.truncated;

      if (tracked.cancelled) {
        return {
          jobId: request.jobId,
          status: 'cancelled',
          verdict: 'RUNTIME_ERROR',
          stdout: cleanOut.text,
          stderr: cleanErr.text,
          outputTruncated: truncated,
          exitCode: runResult.exitCode,
          metrics: { compileMs, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (runResult.exitCode === 124) {
        return {
          jobId: request.jobId,
          status: 'timeout',
          verdict: 'TIME_LIMIT',
          stdout: cleanOut.text,
          stderr: cleanErr.text || `Time limit exceeded (${timeoutSec}s)`,
          outputTruncated: truncated,
          exitCode: 124,
          metrics: { compileMs, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (outputExceeded) {
        return {
          jobId: request.jobId,
          status: 'failed',
          verdict: 'OUTPUT_LIMIT',
          stdout: cleanOut.text.endsWith('[output truncated]')
            ? cleanOut.text
            : `${cleanOut.text}\n[output truncated]`,
          stderr: cleanErr.text,
          outputTruncated: true,
          exitCode: runResult.exitCode,
          metrics: { compileMs, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (runResult.exitCode === 137) {
        return {
          jobId: request.jobId,
          status: 'memory',
          verdict: 'MEMORY_LIMIT',
          stdout: cleanOut.text,
          stderr: cleanErr.text || `Memory limit exceeded (${request.limits.memoryMb} MB)`,
          outputTruncated: truncated,
          exitCode: 137,
          metrics: {
            compileMs,
            runMs,
            containerStartMs,
            memoryKb: request.limits.memoryMb * 1024
          }
        };
      }

      if (runResult.exitCode === 0) {
        return {
          jobId: request.jobId,
          status: 'succeeded',
          verdict: 'ACCEPTED',
          stdout: cleanOut.text,
          stderr: cleanErr.text,
          outputTruncated: truncated,
          exitCode: 0,
          metrics: { compileMs, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      return {
        jobId: request.jobId,
        status: 'failed',
        verdict: 'RUNTIME_ERROR',
        stdout: cleanOut.text,
        stderr: cleanErr.text,
        outputTruncated: truncated,
        exitCode: runResult.exitCode,
        metrics: { compileMs, runMs, containerStartMs, memoryKb: 0 }
      };
    } catch (err) {
      const elapsed = Math.max(0, Date.now() - totalStart);
      if (tracked.cancelled) {
        return {
          jobId: request.jobId,
          status: 'cancelled',
          verdict: 'RUNTIME_ERROR',
          stdout: '',
          stderr: 'Execution cancelled.',
          outputTruncated: false,
          exitCode: null,
          metrics: { compileMs: 0, runMs: elapsed, containerStartMs: 0, memoryKb: 0 }
        };
      }
      if (isAbortOrTimeoutError(err)) {
        return {
          jobId: request.jobId,
          status: 'timeout',
          verdict: 'TIME_LIMIT',
          stdout: '',
          stderr: `Time limit exceeded (${request.limits.timeoutSec}s)`,
          outputTruncated: false,
          exitCode: 124,
          metrics: { compileMs: 0, runMs: elapsed, containerStartMs: 0, memoryKb: 0 }
        };
      }
      const msg = err instanceof Error ? err.message : 'Firecracker sandbox execution error';
      return {
        jobId: request.jobId,
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stdout: '',
        stderr: msg,
        outputTruncated: false,
        exitCode: null,
        metrics: { compileMs: 0, runMs: elapsed, containerStartMs: 0, memoryKb: 0 }
      };
    } finally {
      signal?.removeEventListener('abort', onExternalAbort);
      this.activeJobs.delete(request.jobId);
      if (sandbox) {
        await sandbox.stop().catch(() => undefined);
      }
    }
  }

  async cancel(jobId: string): Promise<boolean> {
    const tracked = this.activeJobs.get(jobId);
    if (!tracked) return false;
    tracked.cancelled = true;
    tracked.controller.abort();
    if (tracked.sandbox) {
      await tracked.sandbox.stop().catch(() => undefined);
    }
    return true;
  }

  /**
   * Runs a real arithmetic smoke test inside an isolated Firecracker VM (AH-04).
   * Never marks a runtime verified without live execution passing.
   */
  async verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }> {
    const spec = SMOKE_SPECS[language];
    const res = await this.execute({
      jobId: `verify-${language}-${Date.now()}`,
      language,
      entryFile: spec.entryFile,
      files: [{ path: spec.entryFile, content: spec.code }],
      stdin: '',
      limits: {
        timeoutSec: 15,
        memoryMb: language === 'java' ? 512 : 256,
        outputKb: 64,
        pidsLimit: 64,
        cpus: 1
      }
    });
    if (res.status === 'succeeded' && res.stdout.trim() === spec.expectedStdout) {
      return { verified: true };
    }
    return {
      verified: false,
      reason: res.stderr || `Smoke test failed (status=${res.status}, stdout=${res.stdout.trim()})`
    };
  }

  async health(): Promise<boolean> {
    try {
      await this.factory.ensureBase(this.config);
      return true;
    } catch {
      return false;
    }
  }
}
