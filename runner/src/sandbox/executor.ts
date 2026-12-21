import { type ChildProcess, execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  type MvpLanguageId,
  type RunnerExecuteRequest,
  type RunnerExecuteResult,
  pathSafe,
  sanitizeExecutionOutput
} from '@codeorbit/shared';
import { LANGUAGE_SPECS, detectJavaMainClass, toPosixWorkspacePath } from '../languages/specs.js';
import { buildHardenedDockerArgs, getContainerName } from './dockerFlags.js';

const execFileAsync = promisify(execFile);

export interface SandboxExecutor {
  execute(req: RunnerExecuteRequest): Promise<RunnerExecuteResult>;
  cancel(jobId: string): Promise<boolean>;
  verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }>;
  reapOrphanContainers(activeJobIds: ReadonlySet<string>): Promise<string[]>;
  checkDiskCapacity(): Promise<{ ok: boolean; freeBytes: number }>;
}

export interface DockerExecutorOptions {
  minFreeDiskBytes?: number;
  dockerBin?: string;
  checkFreeBytesFn?: () => Promise<number>;
  spawnProcess?: (bin: string, args: string[]) => ChildProcess;
  execDocker?: (bin: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;
}

const DEFAULT_MIN_FREE_DISK_BYTES = 256 * 1024 * 1024; // 256 MB pre-job safety floor (EC-100)

export class DockerSandboxExecutor implements SandboxExecutor {
  private readonly runningJobs = new Map<
    string,
    { child: ChildProcess; containerName: string; cancelled: boolean }
  >();
  private readonly dockerBin: string;
  private readonly minFreeDiskBytes: number;
  private readonly checkFreeBytesFn: () => Promise<number>;
  private readonly spawnProcess: (bin: string, args: string[]) => ChildProcess;
  private readonly execDocker: (
    bin: string,
    args: string[]
  ) => Promise<{ stdout: string; stderr: string }>;

  constructor(options: DockerExecutorOptions = {}) {
    this.dockerBin = options.dockerBin ?? 'docker';
    this.minFreeDiskBytes = options.minFreeDiskBytes ?? DEFAULT_MIN_FREE_DISK_BYTES;
    this.checkFreeBytesFn = options.checkFreeBytesFn ?? this.defaultFreeBytesCheck;
    this.spawnProcess =
      options.spawnProcess ??
      ((bin, args) =>
        spawn(bin, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true
        }));
    this.execDocker = options.execDocker ?? (async (bin, args) => execFileAsync(bin, args));
  }

  private async defaultFreeBytesCheck(): Promise<number> {
    try {
      const stats = await fs.statfs(os.tmpdir());
      return Number(stats.bavail) * Number(stats.bsize);
    } catch {
      return Number.MAX_SAFE_INTEGER;
    }
  }

  async checkDiskCapacity(): Promise<{ ok: boolean; freeBytes: number }> {
    const freeBytes = await this.checkFreeBytesFn();
    return {
      ok: freeBytes >= this.minFreeDiskBytes,
      freeBytes
    };
  }

  async execute(req: RunnerExecuteRequest): Promise<RunnerExecuteResult> {
    const disk = await this.checkDiskCapacity();
    if (!disk.ok) {
      return {
        jobId: req.jobId,
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stdout: '',
        stderr: 'Runner host disk threshold reached (EC-100); refusing new job.',
        outputTruncated: false,
        exitCode: null,
        metrics: { compileMs: 0, runMs: 0, containerStartMs: 0, memoryKb: 0 }
      };
    }

    const spec = LANGUAGE_SPECS[req.language];
    const posixEntry = toPosixWorkspacePath(req.entryFile);

    let javaMainClass: string | undefined;
    let javaMismatchHint: string | null = null;
    if (req.language === 'java') {
      const detected = detectJavaMainClass(req.files, posixEntry);
      javaMainClass = detected.mainClass;
      javaMismatchHint = detected.mismatchHint;
    }

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), `codeorbit-${req.jobId.slice(0, 12)}-`)
    );
    const containerName = getContainerName(req.jobId);
    const maxOutputBytes = req.limits.outputKb * 1024;
    const totalStart = Date.now();

    try {
      // Materialize files safely using POSIX-normalized relative paths
      for (const file of req.files) {
        const posixPath = toPosixWorkspacePath(file.path);
        const safe = pathSafe(posixPath);
        if (!safe.ok) {
          throw new Error(`Unsafe file path in job payload: ${file.path}`);
        }
        const target = path.join(tempDir, ...safe.normalized.split('/'));
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, file.content, { encoding: 'utf8', mode: 0o644 });
      }

      const shellCommand = spec.buildShellCommand(posixEntry, javaMainClass);
      const args = buildHardenedDockerArgs({
        jobId: req.jobId,
        image: spec.image,
        hostWorkspaceDir: tempDir,
        shellCommand,
        limits: req.limits
      });

      const containerSpawnStart = Date.now();
      const child = this.spawnProcess(this.dockerBin, args);
      const containerStartMs = Math.max(0, Date.now() - containerSpawnStart);
      const runStart = Date.now();

      const tracked = { child, containerName, cancelled: false };
      this.runningJobs.set(req.jobId, tracked);

      let stdoutBuf = Buffer.alloc(0);
      let stderrBuf = Buffer.alloc(0);
      let outputExceeded = false;
      let timedOut = false;

      const forceKillContainer = () => {
        child.kill('SIGKILL');
        void this.execDocker(this.dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
      };

      const appendChunk = (chunk: Buffer, target: 'stdout' | 'stderr') => {
        const currentTotal = stdoutBuf.byteLength + stderrBuf.byteLength;
        const remaining = maxOutputBytes - currentTotal;
        if (remaining <= 0) {
          if (!outputExceeded) {
            outputExceeded = true;
            forceKillContainer();
          }
          return;
        }
        const slice = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
        if (target === 'stdout') {
          stdoutBuf = Buffer.concat([stdoutBuf, slice]);
        } else {
          stderrBuf = Buffer.concat([stderrBuf, slice]);
        }
        if (chunk.byteLength > remaining && !outputExceeded) {
          outputExceeded = true;
          forceKillContainer();
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => appendChunk(chunk, 'stdout'));
      child.stderr?.on('data', (chunk: Buffer) => appendChunk(chunk, 'stderr'));

      // EC-093: Write stdin (or empty string) and immediately close stdin so programs get EOF instead of hanging
      child.stdin?.end(req.stdin ?? '', 'utf8');

      const watchdog = setTimeout(() => {
        timedOut = true;
        forceKillContainer();
      }, req.limits.timeoutSec * 1000);
      watchdog.unref();

      const exitCode = await new Promise<number | null>((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code) => resolve(code));
      });

      clearTimeout(watchdog);
      const runMs = Math.max(0, Date.now() - runStart);

      const cleanOut = sanitizeExecutionOutput(stdoutBuf.toString('utf8'), maxOutputBytes);
      const rawErr = javaMismatchHint
        ? `${stderrBuf.toString('utf8')}\nHint: ${javaMismatchHint}`
        : stderrBuf.toString('utf8');
      const cleanErr = sanitizeExecutionOutput(rawErr, maxOutputBytes);
      const truncated = outputExceeded || cleanOut.truncated || cleanErr.truncated;

      if (tracked.cancelled) {
        return {
          jobId: req.jobId,
          status: 'cancelled',
          verdict: 'RUNTIME_ERROR',
          stdout: cleanOut.text,
          stderr: cleanErr.text,
          outputTruncated: truncated,
          exitCode,
          metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (timedOut) {
        return {
          jobId: req.jobId,
          status: 'timeout',
          verdict: 'TIME_LIMIT',
          stdout: cleanOut.text,
          stderr: cleanErr.text || `Time limit exceeded (${req.limits.timeoutSec}s)`,
          outputTruncated: truncated,
          exitCode,
          metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (outputExceeded) {
        return {
          jobId: req.jobId,
          status: 'failed',
          verdict: 'OUTPUT_LIMIT',
          stdout: cleanOut.text.endsWith('[output truncated]')
            ? cleanOut.text
            : `${cleanOut.text}\n[output truncated]`,
          stderr: cleanErr.text,
          outputTruncated: true,
          exitCode,
          metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      if (exitCode === 137) {
        return {
          jobId: req.jobId,
          status: 'memory',
          verdict: 'MEMORY_LIMIT',
          stdout: cleanOut.text,
          stderr: cleanErr.text || `Memory limit exceeded (${req.limits.memoryMb} MB)`,
          outputTruncated: truncated,
          exitCode,
          metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: req.limits.memoryMb * 1024 }
        };
      }

      if (exitCode === 0) {
        return {
          jobId: req.jobId,
          status: 'succeeded',
          verdict: 'ACCEPTED',
          stdout: cleanOut.text,
          stderr: cleanErr.text,
          outputTruncated: truncated,
          exitCode: 0,
          metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: 0 }
        };
      }

      const looksLikeCompileError =
        (req.language === 'java' || req.language === 'cpp') &&
        /error:|javac|g\+\+/i.test(cleanErr.text);

      return {
        jobId: req.jobId,
        status: 'failed',
        verdict: looksLikeCompileError ? 'COMPILATION_ERROR' : 'RUNTIME_ERROR',
        stdout: cleanOut.text,
        stderr: cleanErr.text,
        outputTruncated: truncated,
        exitCode,
        metrics: { compileMs: 0, runMs, containerStartMs, memoryKb: 0 }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Docker execution error';
      return {
        jobId: req.jobId,
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stdout: '',
        stderr: msg,
        outputTruncated: false,
        exitCode: null,
        metrics: {
          compileMs: 0,
          runMs: Math.max(0, Date.now() - totalStart),
          containerStartMs: 0,
          memoryKb: 0
        }
      };
    } finally {
      this.runningJobs.delete(req.jobId);
      await this.execDocker(this.dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async cancel(jobId: string): Promise<boolean> {
    const tracked = this.runningJobs.get(jobId);
    if (!tracked) return false;
    tracked.cancelled = true;
    tracked.child.kill('SIGKILL');
    await this.execDocker(this.dockerBin, ['rm', '-f', tracked.containerName]).catch(
      () => undefined
    );
    return true;
  }

  /**
   * Smoke-tests a runtime image with hello-world arithmetic before enabling it (Phase 3.1 / AH-04).
   */
  async verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }> {
    const spec = LANGUAGE_SPECS[language];
    const res = await this.execute({
      jobId: `verify-${language}-${Date.now()}`,
      language,
      entryFile: spec.defaultEntryFile,
      files: [{ path: spec.defaultEntryFile, content: spec.smokeCode }],
      stdin: '',
      limits: spec.defaultLimits
    });
    if (res.status === 'succeeded' && res.stdout.trim() === spec.expectedSmokeOutput) {
      return { verified: true };
    }
    return {
      verified: false,
      reason: res.stderr || `Smoke test failed (status=${res.status}, stdout=${res.stdout.trim()})`
    };
  }

  /**
   * Startup / periodic orphan container reaper (EC-158).
   */
  async reapOrphanContainers(activeJobIds: ReadonlySet<string>): Promise<string[]> {
    try {
      const { stdout } = await this.execDocker(this.dockerBin, [
        'ps',
        '-a',
        '--filter',
        'label=codeorbit.managed=true',
        '--format',
        '{{.Names}}|{{.Label "codeorbit.jobId"}}'
      ]);
      const removed: string[] = [];
      for (const line of stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const [name, jobId] = trimmed.split('|');
        if (name && (!jobId || !activeJobIds.has(jobId))) {
          await this.execDocker(this.dockerBin, ['rm', '-f', name]).catch(() => undefined);
          removed.push(name);
        }
      }
      return removed;
    } catch {
      return [];
    }
  }
}
