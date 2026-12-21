import {
  type PackageManagerId,
  type TerminalExecResultDto,
  type TerminalPreviewUrlDto,
  pathSafe,
  sanitizeExecutionOutput
} from '@codeorbit/shared';
import type { Sandbox } from '@vercel/sandbox';
import {
  SANDBOX_WORKSPACE_DIR,
  type VercelSandboxConfig,
  forkFromCodeOrbitBase
} from '../../core/sandbox/vercelSandboxBase.js';

const EXPOSED_DEV_PORTS = [3000, 5173, 8000] as const;
const TERMINAL_VM_TIMEOUT_MS = 30 * 60 * 1000; // 30 min (safely below Vercel Hobby 45m ceiling)
const COMMAND_TIMEOUT_MS = 90_000; // 90s for npm install / pip install / builds
const MAX_TERMINAL_OUTPUT_BYTES = 64 * 1024;
const CWD_MARKER = '__CODEORBIT_CWD__:';

export interface TerminalWorkspaceFile {
  path: string;
  content: string;
}

export interface TerminalSandboxHandle {
  cwd: string;
  previewUrls: TerminalPreviewUrlDto[];
}

export interface TerminalSandboxProvider {
  readonly mode: 'firecracker';
  readonly networkPolicy: 'package-registries';
  createWorkspaceSandbox(
    sessionId: string,
    files: TerminalWorkspaceFile[]
  ): Promise<TerminalSandboxHandle>;
  execCommand(
    sessionId: string,
    input: { command: string; cwd?: string; detached?: boolean }
  ): Promise<TerminalExecResultDto>;
  readWorkspaceFiles(sessionId: string, maxFileKb: number): Promise<TerminalWorkspaceFile[]>;
  writeWorkspaceFiles(
    sessionId: string,
    files: TerminalWorkspaceFile[]
  ): Promise<{ writtenCount: number }>;
  installPackages(
    sessionId: string,
    input: { manager: PackageManagerId; packages: string[]; dev: boolean }
  ): Promise<{ stdout: string; stderr: string; exitCode: number | null; durationMs: number }>;
  getSessionMeta(sessionId: string): TerminalSandboxHandle | null;
  destroyWorkspaceSandbox(sessionId: string): Promise<void>;
}

function toPosixPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '');
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function clampWorkspaceCwd(rawCwd: string | undefined): string {
  if (!rawCwd) return SANDBOX_WORKSPACE_DIR;
  const cleaned = rawCwd.replace(/\/+$/, '');
  if (cleaned === SANDBOX_WORKSPACE_DIR || cleaned.startsWith(`${SANDBOX_WORKSPACE_DIR}/`)) {
    return cleaned;
  }
  return SANDBOX_WORKSPACE_DIR;
}

function extractCwdFromOutput(
  rawStdout: string,
  fallbackCwd: string
): { stdout: string; nextCwd: string } {
  const idx = rawStdout.lastIndexOf(CWD_MARKER);
  if (idx === -1) {
    return { stdout: rawStdout, nextCwd: fallbackCwd };
  }
  const before = rawStdout.slice(0, idx).replace(/\r?\n$/, '');
  const afterLine = rawStdout
    .slice(idx + CWD_MARKER.length)
    .split(/\r?\n/)[0]
    ?.trim();
  const nextCwd = clampWorkspaceCwd(afterLine || fallbackCwd);
  return { stdout: before, nextCwd };
}

/**
 * Node.js walker executed INSIDE the Firecracker microVM to safely collect editable source files
 * while skipping dependency/build caches (`node_modules`, `.git`, `__pycache__`, `.venv`, `dist`).
 */
function buildWorkspaceSyncScript(maxFileBytes: number): string {
  return [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    `const ROOT = ${JSON.stringify(SANDBOX_WORKSPACE_DIR)};`,
    `const MAX_BYTES = ${maxFileBytes};`,
    'const MAX_FILES = 100;',
    'const SKIP = new Set(["node_modules",".git","__pycache__",".venv","venv","dist","build",".next",".cache","target",".vite",".pytest_cache"]);',
    'const out = [];',
    'function walk(dir, rel) {',
    '  if (out.length >= MAX_FILES) return;',
    '  let entries = [];',
    '  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }',
    '  for (const e of entries) {',
    '    if (out.length >= MAX_FILES) break;',
    '    if (SKIP.has(e.name)) continue;',
    '    const full = path.join(dir, e.name);',
    '    const nextRel = rel ? `${rel}/${e.name}` : e.name;',
    '    if (e.isDirectory()) { walk(full, nextRel); continue; }',
    '    if (!e.isFile()) continue;',
    '    try {',
    '      const st = fs.statSync(full);',
    '      if (st.size > MAX_BYTES) continue;',
    '      const buf = fs.readFileSync(full);',
    '      if (buf.includes(0)) continue;',
    '      out.push({ path: nextRel, content: buf.toString("utf8") });',
    '    } catch { continue; }',
    '  }',
    '}',
    'walk(ROOT, "");',
    'process.stdout.write(JSON.stringify(out));'
  ].join('\n');
}

interface ActiveTerminalVm {
  sandbox: Sandbox;
  cwd: string;
  previewUrls: TerminalPreviewUrlDto[];
}

/**
 * Live Firecracker microVM provider for CodeOrbit's Workspace Terminal.
 * Gives every user session a full Ubuntu 26.04 VM with Node 24, npm, pnpm, Bun, Python 3.14,
 * pip, uv, Java 21, GCC/G++, tsx, and Git — plus exposed dev-server ports (3000, 5173, 8000)
 * and SSRF-blocked outbound network policy so private VPC/metadata IPs remain unreachable.
 */
export class VercelTerminalSandboxProvider implements TerminalSandboxProvider {
  readonly mode = 'firecracker' as const;
  readonly networkPolicy = 'package-registries' as const;
  private readonly sessions = new Map<string, ActiveTerminalVm>();

  constructor(private readonly config: VercelSandboxConfig) {}

  async createWorkspaceSandbox(
    sessionId: string,
    files: TerminalWorkspaceFile[]
  ): Promise<TerminalSandboxHandle> {
    const sandbox = await forkFromCodeOrbitBase(this.config, {
      timeoutMs: TERMINAL_VM_TIMEOUT_MS,
      vcpus: 2,
      ports: [...EXPOSED_DEV_PORTS],
      // Allow public package registries & dev tools while denying SSRF to RFC1918 & cloud metadata subnets
      networkPolicy: {
        allow: ['*'],
        subnets: {
          deny: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16']
        }
      },
      tags: { app: 'codeorbit', role: 'terminal' }
    });

    try {
      const writes: Array<{ path: string; content: Buffer }> = [];
      for (const file of files) {
        const posix = toPosixPath(file.path);
        const safe = pathSafe(posix);
        if (!safe.ok) continue;
        writes.push({
          path: `${SANDBOX_WORKSPACE_DIR}/${safe.normalized}`,
          content: Buffer.from(file.content, 'utf8')
        });
      }
      if (writes.length > 0) {
        await sandbox.writeFiles(writes);
      }

      const previewUrls: TerminalPreviewUrlDto[] = [];
      for (const port of EXPOSED_DEV_PORTS) {
        try {
          previewUrls.push({ port, url: sandbox.domain(port) });
        } catch {
          // Port route unavailable
        }
      }

      const entry: ActiveTerminalVm = {
        sandbox,
        cwd: SANDBOX_WORKSPACE_DIR,
        previewUrls
      };
      this.sessions.set(sessionId, entry);
      return { cwd: entry.cwd, previewUrls: entry.previewUrls };
    } catch (err) {
      await sandbox.stop().catch(() => undefined);
      throw err;
    }
  }

  getSessionMeta(sessionId: string): TerminalSandboxHandle | null {
    const vm = this.sessions.get(sessionId);
    if (!vm) return null;
    return { cwd: vm.cwd, previewUrls: vm.previewUrls };
  }

  async execCommand(
    sessionId: string,
    input: { command: string; cwd?: string; detached?: boolean }
  ): Promise<TerminalExecResultDto> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running. Restart the terminal.');
    }

    const workDir = clampWorkspaceCwd(input.cwd ?? vm.cwd);
    const startMs = Date.now();

    // Refresh VM idle deadline on active command (best-effort)
    void vm.sandbox.extendTimeout(10 * 60 * 1000).catch(() => undefined);

    if (input.detached) {
      const detachedCmd = await vm.sandbox.runCommand({
        cmd: 'bash',
        args: ['-lc', `cd ${shellQuote(workDir)} && ${input.command}`],
        cwd: workDir,
        detached: true,
        timeoutMs: 25 * 60 * 1000
      });

      // Wait briefly to collect immediate startup banner (e.g. Vite / Express / Uvicorn ready URL)
      let startupOut = '';
      let startupErr = '';
      const collectAbort = new AbortController();
      const collectTimer = setTimeout(() => collectAbort.abort(), 2500);
      try {
        for await (const log of detachedCmd.logs({ signal: collectAbort.signal })) {
          if (log.stream === 'stdout') {
            startupOut += log.data;
          } else {
            startupErr += log.data;
          }
          if (startupOut.length + startupErr.length >= 8192) {
            break;
          }
        }
      } catch {
        // Expected when the 2.5s initial log peek completes while dev server keeps running
      } finally {
        clearTimeout(collectTimer);
      }

      const cleanOut = sanitizeExecutionOutput(
        startupOut ||
          'Background process started. Open one of the live preview port links above once listening.',
        MAX_TERMINAL_OUTPUT_BYTES
      );
      const cleanErr = sanitizeExecutionOutput(startupErr, MAX_TERMINAL_OUTPUT_BYTES);
      return {
        stdout: cleanOut.text,
        stderr: cleanErr.text,
        exitCode: detachedCmd.exitCode,
        cwd: workDir,
        durationMs: Math.max(0, Date.now() - startMs),
        truncated: cleanOut.truncated || cleanErr.truncated,
        detached: true,
        previewUrls: vm.previewUrls
      };
    }

    const wrapped = [
      `cd ${shellQuote(workDir)} || exit 1`,
      input.command,
      '__co_ec=$?',
      `printf "\\n${CWD_MARKER}%s\\n" "$(pwd)"`,
      'exit $__co_ec'
    ].join('\n');

    const result = await vm.sandbox.runCommand({
      cmd: 'bash',
      args: ['-lc', wrapped],
      cwd: workDir,
      timeoutMs: COMMAND_TIMEOUT_MS
    });

    const [rawStdout, rawStderr] = await Promise.all([
      result.stdout().catch(() => ''),
      result.stderr().catch(() => '')
    ]);

    const extracted = extractCwdFromOutput(rawStdout, workDir);
    vm.cwd = extracted.nextCwd;

    const cleanOut = sanitizeExecutionOutput(extracted.stdout, MAX_TERMINAL_OUTPUT_BYTES);
    const cleanErr = sanitizeExecutionOutput(rawStderr, MAX_TERMINAL_OUTPUT_BYTES);

    return {
      stdout: cleanOut.text,
      stderr: cleanErr.text,
      exitCode: result.exitCode,
      cwd: vm.cwd,
      durationMs: Math.max(0, Date.now() - startMs),
      truncated: cleanOut.truncated || cleanErr.truncated,
      detached: false,
      previewUrls: vm.previewUrls
    };
  }

  async readWorkspaceFiles(sessionId: string, maxFileKb: number): Promise<TerminalWorkspaceFile[]> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running.');
    }
    const script = buildWorkspaceSyncScript(maxFileKb * 1024);
    const res = await vm.sandbox.runCommand({
      cmd: 'node',
      args: ['-e', script],
      cwd: SANDBOX_WORKSPACE_DIR,
      timeoutMs: 15_000
    });
    if (res.exitCode !== 0) {
      const errText = await res.stderr().catch(() => '');
      throw new Error(`Failed to scan sandbox workspace: ${errText.slice(0, 300)}`);
    }
    const rawJson = await res.stdout();
    const parsed = JSON.parse(rawJson || '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    const files: TerminalWorkspaceFile[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { path?: unknown }).path === 'string' &&
        typeof (item as { content?: unknown }).content === 'string'
      ) {
        files.push({
          path: (item as { path: string }).path,
          content: (item as { content: string }).content
        });
      }
    }
    return files;
  }

  async writeWorkspaceFiles(
    sessionId: string,
    files: TerminalWorkspaceFile[]
  ): Promise<{ writtenCount: number }> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running.');
    }
    const writes: Array<{ path: string; content: Buffer }> = [];
    for (const file of files) {
      const safe = pathSafe(toPosixPath(file.path));
      if (!safe.ok) continue;
      writes.push({
        path: `${SANDBOX_WORKSPACE_DIR}/${safe.normalized}`,
        content: Buffer.from(file.content, 'utf8')
      });
    }
    if (writes.length > 0) {
      await vm.sandbox.writeFiles(writes);
    }
    void vm.sandbox.extendTimeout(10 * 60 * 1000).catch(() => undefined);
    return { writtenCount: writes.length };
  }

  /**
   * Executes package installation strictly via direct argv arrays (NO shell interpolation — TC-SEC-P9-01).
   */
  async installPackages(
    sessionId: string,
    input: { manager: PackageManagerId; packages: string[]; dev: boolean }
  ): Promise<{ stdout: string; stderr: string; exitCode: number | null; durationMs: number }> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running.');
    }
    const startMs = Date.now();
    void vm.sandbox.extendTimeout(10 * 60 * 1000).catch(() => undefined);

    const cmdSpec = (() => {
      if (input.manager === 'pnpm') {
        return {
          cmd: 'pnpm',
          args: ['add', ...(input.dev ? ['-D'] : []), ...input.packages]
        };
      }
      if (input.manager === 'pip') {
        return {
          cmd: 'pip3',
          args: ['install', '--break-system-packages', ...input.packages]
        };
      }
      return {
        cmd: 'npm',
        args: ['install', ...(input.dev ? ['--save-dev'] : []), ...input.packages]
      };
    })();

    const res = await vm.sandbox.runCommand({
      cmd: cmdSpec.cmd,
      args: cmdSpec.args,
      cwd: SANDBOX_WORKSPACE_DIR,
      timeoutMs: COMMAND_TIMEOUT_MS
    });

    // For pip installs, persist newly installed specs cleanly into requirements.txt
    if (input.manager === 'pip' && res.exitCode === 0) {
      try {
        const existingBuf = await vm.sandbox.readFileToBuffer({
          path: `${SANDBOX_WORKSPACE_DIR}/requirements.txt`
        });
        const existingLines = existingBuf
          ? existingBuf
              .toString('utf8')
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
          : [];
        const lineSet = new Set(existingLines.map((l) => l.toLowerCase()));
        for (const pkg of input.packages) {
          if (!lineSet.has(pkg.toLowerCase())) {
            existingLines.push(pkg);
            lineSet.add(pkg.toLowerCase());
          }
        }
        await vm.sandbox.writeFiles([
          {
            path: `${SANDBOX_WORKSPACE_DIR}/requirements.txt`,
            content: Buffer.from(`${existingLines.join('\n')}\n`, 'utf8')
          }
        ]);
      } catch {
        // Non-fatal if requirements.txt update skipped
      }
    }

    const [rawOut, rawErr] = await Promise.all([
      res.stdout().catch(() => ''),
      res.stderr().catch(() => '')
    ]);

    return {
      stdout: sanitizeExecutionOutput(rawOut, MAX_TERMINAL_OUTPUT_BYTES).text,
      stderr: sanitizeExecutionOutput(rawErr, MAX_TERMINAL_OUTPUT_BYTES).text,
      exitCode: res.exitCode,
      durationMs: Math.max(0, Date.now() - startMs)
    };
  }

  async destroyWorkspaceSandbox(sessionId: string): Promise<void> {
    const vm = this.sessions.get(sessionId);
    if (!vm) return;
    this.sessions.delete(sessionId);
    await vm.sandbox.stop().catch(() => undefined);
  }
}
