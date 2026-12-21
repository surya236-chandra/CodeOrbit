import { spawn } from 'node:child_process';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRunnerApp } from '../../api/app.js';
import {
  LANGUAGE_SPECS,
  detectJavaMainClass,
  toPosixWorkspacePath
} from '../../languages/specs.js';
import { buildHardenedDockerArgs, getContainerName } from '../dockerFlags.js';
import { DockerSandboxExecutor, type SandboxExecutor } from '../executor.js';

describe('Phase 3.2 Runner Sandbox Hardening, Abuse Suite & Internal Auth', () => {
  it('includes every mandatory Docker isolation flag and C10 Java 512MB headroom (TC-SEC-P3-01..05)', () => {
    const javaArgs = buildHardenedDockerArgs({
      jobId: 'job-java-01',
      image: LANGUAGE_SPECS.java.image,
      hostWorkspaceDir: '/tmp/ws',
      shellCommand: LANGUAGE_SPECS.java.buildShellCommand('Main.java', 'Main'),
      limits: LANGUAGE_SPECS.java.defaultLimits
    });

    expect(javaArgs).toContain('--network');
    expect(javaArgs[javaArgs.indexOf('--network') + 1]).toBe('none');
    expect(javaArgs).toContain('--read-only');
    expect(javaArgs).toContain('--cap-drop=ALL');
    expect(javaArgs).toContain('--security-opt=no-new-privileges:true');
    expect(javaArgs).toContain('--security-opt=seccomp=default');
    expect(javaArgs).toContain('--user');
    expect(javaArgs[javaArgs.indexOf('--user') + 1]).toBe('10001:10001');
    expect(javaArgs).toContain('--pids-limit');
    expect(javaArgs[javaArgs.indexOf('--memory') + 1]).toBe('512m');
    expect(javaArgs[javaArgs.indexOf('--memory-swap') + 1]).toBe('512m');
    expect(javaArgs).toContain('/tmp/ws:/workspace:ro');
    expect(javaArgs).toContain('codeorbit.managed=true');
    expect(javaArgs).toContain('codeorbit.jobId=job-java-01');
    expect(getContainerName('job-java-01')).toBe('codeorbit-job-job-java-01');

    // Java command uses -Xmx384m inside 512m container (C10)
    expect(LANGUAGE_SPECS.java.buildShellCommand('Main.java', 'Main')).toContain('-Xmx384m');
  });

  it('normalizes Windows paths to POSIX (EC-160) and detects Java public class mismatch (EC-096)', () => {
    expect(toPosixWorkspacePath('src\\utils\\Main.java')).toBe('src/utils/Main.java');

    const mismatch = detectJavaMainClass(
      [
        {
          path: 'Solution.java',
          content: 'public class Main { public static void main(String[] a){} }'
        }
      ],
      'Solution.java'
    );
    expect(mismatch.mainClass).toBe('Main');
    expect(mismatch.mismatchHint).toContain('Main.java');

    const match = detectJavaMainClass(
      [{ path: 'Main.java', content: 'public class Main {}' }],
      'Main.java'
    );
    expect(match.mainClass).toBe('Main');
    expect(match.mismatchHint).toBeNull();
  });

  it('rejects unauthenticated requests and user JWTs on internal runner API (TC-SEC-P3-07) and fails closed on low disk (EC-100)', async () => {
    let diskOk = true;
    const fakeExecutor: SandboxExecutor = {
      execute: async (req) => ({
        jobId: req.jobId,
        status: 'succeeded',
        verdict: 'ACCEPTED',
        stdout: 'ok\n',
        stderr: '',
        outputTruncated: false,
        exitCode: 0,
        metrics: { compileMs: 0, runMs: 5, containerStartMs: 2, memoryKb: 1024 }
      }),
      cancel: async () => true,
      verifyLanguage: async () => ({ verified: true }),
      reapOrphanContainers: async () => [],
      checkDiskCapacity: async () => ({ ok: diskOk, freeBytes: diskOk ? 1_000_000_000 : 1024 })
    };

    const app = createRunnerApp({
      serviceToken: 'super-secret-runner-service-token-123456',
      executor: fakeExecutor
    });

    // Missing token -> 401
    const noToken = await request(app).get('/internal/health');
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe('UNAUTHENTICATED');

    // User JWT in Authorization header (wrong auth mechanism) -> 401
    const userJwt = await request(app)
      .post('/internal/execute')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.sig')
      .send({});
    expect(userJwt.status).toBe(401);

    // Valid service token -> 200
    const okHealth = await request(app)
      .get('/internal/health')
      .set('X-Runner-Token', 'super-secret-runner-service-token-123456');
    expect(okHealth.status).toBe(200);

    // Disk capacity below floor -> 503 RUNNER_UNAVAILABLE (EC-100)
    diskOk = false;
    const lowDiskExec = await request(app)
      .post('/internal/execute')
      .set('X-Runner-Token', 'super-secret-runner-service-token-123456')
      .send({
        jobId: 'job-disk-1',
        language: 'javascript',
        entryFile: 'index.js',
        files: [{ path: 'index.js', content: 'console.log(1)' }],
        stdin: '',
        limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
      });
    expect(lowDiskExec.status).toBe(503);
    expect(lowDiskExec.body.error.code).toBe('RUNNER_UNAVAILABLE');
  });

  it('enforces watchdog timeout (EC-010), output flood kill (EC-012), OOM exit 137 (EC-011), empty stdin EOF (EC-093), cancel, and orphan reaping (EC-158)', async () => {
    const dockerRmCalls: string[] = [];

    const makeExecutorForNodeScript = (script: string) =>
      new DockerSandboxExecutor({
        checkFreeBytesFn: async () => 2 * 1024 * 1024 * 1024,
        spawnProcess: () =>
          spawn(process.execPath, ['-e', script], {
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true
          }),
        execDocker: async (_bin, args) => {
          if (args[0] === 'rm') {
            dockerRmCalls.push(args[2] ?? '');
            return { stdout: '', stderr: '' };
          }
          if (args[0] === 'ps') {
            return {
              stdout: 'codeorbit-job-orphan1|orphan1\ncodeorbit-job-active1|active1\n',
              stderr: ''
            };
          }
          return { stdout: '', stderr: '' };
        }
      });

    // 1. Infinite loop -> TIME_LIMIT (EC-010)
    const timeoutExec = makeExecutorForNodeScript('setInterval(() => {}, 5000);');
    const timeoutRes = await timeoutExec.execute({
      jobId: 'abuse-timeout',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: 'while(true){}' }],
      stdin: '',
      limits: { timeoutSec: 1, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(timeoutRes.status).toBe('timeout');
    expect(timeoutRes.verdict).toBe('TIME_LIMIT');
    expect(timeoutRes.metrics.containerStartMs).toBeGreaterThanOrEqual(0);
    expect(timeoutRes.metrics.runMs).toBeGreaterThanOrEqual(800);

    // 2. Output flood -> OUTPUT_LIMIT + [output truncated] (EC-012)
    const floodExec = makeExecutorForNodeScript(
      'const chunk = "X".repeat(16384); for (let i = 0; i < 64; i++) process.stdout.write(chunk);'
    );
    const floodRes = await floodExec.execute({
      jobId: 'abuse-flood',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: '' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 4, pidsLimit: 64, cpus: 1 }
    });
    expect(floodRes.verdict).toBe('OUTPUT_LIMIT');
    expect(floodRes.outputTruncated).toBe(true);
    expect(floodRes.stdout).toContain('[output truncated]');

    // 3. OOM exit 137 -> MEMORY_LIMIT (EC-011)
    const oomExec = makeExecutorForNodeScript('process.exit(137);');
    const oomRes = await oomExec.execute({
      jobId: 'abuse-oom',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: '' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(oomRes.status).toBe('memory');
    expect(oomRes.verdict).toBe('MEMORY_LIMIT');

    // 4. Empty stdin closes with EOF immediately (EC-093)
    const stdinExec = makeExecutorForNodeScript(
      'let data = ""; process.stdin.on("data", c => data += c); process.stdin.on("end", () => console.log("EOF:" + data.length));'
    );
    const stdinRes = await stdinExec.execute({
      jobId: 'stdin-eof',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: '' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(stdinRes.status).toBe('succeeded');
    expect(stdinRes.verdict).toBe('ACCEPTED');
    expect(stdinRes.stdout.trim()).toBe('EOF:0');

    // 5. Orphan container reaper removes only non-active managed containers (EC-158)
    const reaped = await stdinExec.reapOrphanContainers(new Set(['active1']));
    expect(reaped).toEqual(['codeorbit-job-orphan1']);
    expect(dockerRmCalls).toContain('codeorbit-job-orphan1');
    expect(dockerRmCalls).not.toContain('codeorbit-job-active1');

    // 6. Pre-job disk guard rejects low free disk inside executor (EC-100)
    const lowDiskExec = new DockerSandboxExecutor({
      minFreeDiskBytes: 256 * 1024 * 1024,
      checkFreeBytesFn: async () => 1024
    });
    const lowDiskRes = await lowDiskExec.execute({
      jobId: 'low-disk',
      language: 'javascript',
      entryFile: 'index.js',
      files: [{ path: 'index.js', content: '' }],
      stdin: '',
      limits: { timeoutSec: 5, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
    });
    expect(lowDiskRes.status).toBe('error');
    expect(lowDiskRes.verdict).toBe('INTERNAL_EXECUTION_ERROR');
  });
});
