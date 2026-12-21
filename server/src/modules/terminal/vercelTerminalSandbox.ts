import {
  type PackageManagerId,
  type TerminalDevServerResultDto,
  type TerminalExecResultDto,
  type TerminalPortStatusDto,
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
const COMMAND_TIMEOUT_MS = 120_000; // 120s for React/Next.js/Python dependency installs
const MAX_TERMINAL_OUTPUT_BYTES = 64 * 1024;
const CWD_MARKER = '__CODEORBIT_CWD__:';

const SANDBOX_DEFAULT_ENV: Record<string, string> = {
  // Allow pip3 installs cleanly inside ephemeral Ubuntu 26.04 Firecracker VMs (PEP 668)
  PIP_BREAK_SYSTEM_PACKAGES: '1',
  PYTHONUNBUFFERED: '1',
  FORCE_COLOR: '0',
  CI: 'false'
};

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
  uninstallPackages(
    sessionId: string,
    input: { manager: PackageManagerId; packages: string[] }
  ): Promise<{ stdout: string; stderr: string; exitCode: number | null; durationMs: number }>;
  checkListeningPorts(sessionId: string): Promise<TerminalPortStatusDto[]>;
  startDevServer(
    sessionId: string,
    options?: { port?: number; forceInstall?: boolean }
  ): Promise<TerminalDevServerResultDto>;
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
 * while skipping dependency/build caches & massive lockfiles (preserves 25 MB user source quota C2).
 */
function buildWorkspaceSyncScript(maxFileBytes: number): string {
  return [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    `const ROOT = ${JSON.stringify(SANDBOX_WORKSPACE_DIR)};`,
    `const MAX_BYTES = ${maxFileBytes};`,
    'const MAX_FILES = 100;',
    'const SKIP_DIRS = new Set(["node_modules",".git","__pycache__",".venv","venv","dist","build",".next",".cache","target",".vite",".pytest_cache",".svelte-kit"]);',
    'const SKIP_FILES = new Set(["package-lock.json","pnpm-lock.yaml","yarn.lock","bun.lock","bun.lockb"]);',
    'const out = [];',
    'function walk(dir, rel) {',
    '  if (out.length >= MAX_FILES) return;',
    '  let entries = [];',
    '  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }',
    '  for (const e of entries) {',
    '    if (out.length >= MAX_FILES) break;',
    '    const full = path.join(dir, e.name);',
    '    const nextRel = rel ? `${rel}/${e.name}` : e.name;',
    '    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, nextRel); continue; }',
    '    if (!e.isFile() || SKIP_FILES.has(e.name)) continue;',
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

function buildPortProbeScript(ports: readonly number[]): string {
  return [
    'const net = require("node:net");',
    `const ports = ${JSON.stringify(ports)};`,
    'Promise.all(ports.map((port) => new Promise((resolve) => {',
    '  const sock = net.createConnection({ host: "127.0.0.1", port });',
    '  const done = (listening) => { try { sock.destroy(); } catch {} resolve({ port, listening }); };',
    '  sock.setTimeout(350);',
    '  sock.once("connect", () => done(true));',
    '  sock.once("timeout", () => done(false));',
    '  sock.once("error", () => done(false));',
    '}))).then((rows) => process.stdout.write(JSON.stringify(rows)));'
  ].join('\n');
}

function buildStopWorkspaceServersScript(): string {
  return [
    'const fs = require("node:fs");',
    `const ROOT = ${JSON.stringify(SANDBOX_WORKSPACE_DIR)};`,
    'for (const entry of fs.readdirSync("/proc")) {',
    '  if (!/^\\d+$/.test(entry)) continue;',
    '  const pid = Number(entry);',
    '  if (pid <= 1 || pid === process.pid || pid === process.ppid) continue;',
    '  try {',
    '    const cwd = fs.readlinkSync(`/proc/${pid}/cwd`);',
    '    if (cwd === ROOT || cwd.startsWith(`${ROOT}/`)) {',
    '      process.kill(pid, "SIGTERM");',
    '    }',
    '  } catch {}',
    '}'
  ].join('\n');
}

function detectDevServerRecipe(
  pkgJsonRaw: string | null,
  reqTxtRaw: string | null,
  fileNames: string[],
  requestedPort?: number
): {
  kind: 'node' | 'python' | 'static';
  needsNpmInstall: boolean;
  needsPipInstall: boolean;
  command: string;
  port: number;
} {
  const lowerNames = new Set(fileNames.map((n) => n.toLowerCase()));

  if (pkgJsonRaw) {
    try {
      const pkg = JSON.parse(pkgJsonRaw) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const scripts = pkg.scripts ?? {};
      const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      const devScript = scripts.dev ?? '';
      const startScript = scripts.start ?? '';

      let port = requestedPort ?? 3000;
      if (!requestedPort) {
        if ('vite' in allDeps || devScript.includes('vite') || devScript.includes('5173')) {
          port = 5173;
        } else if ('next' in allDeps || devScript.includes('next') || devScript.includes('3000')) {
          port = 3000;
        } else if (startScript.includes('8000') || devScript.includes('8000')) {
          port = 8000;
        }
      }

      const command = scripts.dev
        ? 'npm run dev'
        : scripts.start
          ? 'npm start'
          : lowerNames.has('server.js')
            ? 'node server.js'
            : lowerNames.has('index.js')
              ? 'node index.js'
              : 'npx vite --host 0.0.0.0 --port 5173';

      return {
        kind: 'node',
        needsNpmInstall: Object.keys(allDeps).length > 0,
        needsPipInstall: false,
        command,
        port
      };
    } catch {
      // Fall through if package.json is malformed
    }
  }

  if (lowerNames.has('requirements.txt') || lowerNames.has('main.py') || lowerNames.has('app.py')) {
    const port = requestedPort ?? 8000;
    const isFastApi =
      lowerNames.has('main.py') && Boolean(reqTxtRaw && /(fastapi|uvicorn)/i.test(reqTxtRaw));
    const command = isFastApi
      ? `python3 -m uvicorn main:app --host 0.0.0.0 --port ${port} --reload`
      : lowerNames.has('app.py')
        ? 'python3 app.py'
        : `python3 -m http.server ${port} --bind 0.0.0.0`;
    return {
      kind: 'python',
      needsNpmInstall: false,
      needsPipInstall: lowerNames.has('requirements.txt'),
      command,
      port
    };
  }

  const staticPort = requestedPort ?? 3000;
  return {
    kind: 'static',
    needsNpmInstall: false,
    needsPipInstall: false,
    command: `python3 -m http.server ${staticPort} --bind 0.0.0.0`,
    port: staticPort
  };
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

    void vm.sandbox.extendTimeout(10 * 60 * 1000).catch(() => undefined);

    if (input.detached) {
      const detachedCmd = await vm.sandbox.runCommand({
        cmd: 'bash',
        args: ['-lc', `cd ${shellQuote(workDir)} && ${input.command}`],
        cwd: workDir,
        env: SANDBOX_DEFAULT_ENV,
        detached: true,
        timeoutMs: 25 * 60 * 1000
      });

      let startupOut = '';
      let startupErr = '';
      const collectAbort = new AbortController();
      const collectTimer = setTimeout(() => collectAbort.abort(), 3000);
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
        // Expected when the initial log peek finishes while dev server keeps running
      } finally {
        clearTimeout(collectTimer);
      }

      const cleanOut = sanitizeExecutionOutput(
        startupOut ||
          'Background process started. Open Live Preview once the port finishes binding.',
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

    // Prevent bare interactive prompts from hanging until timeout by attaching /dev/null to stdin
    const normalizedCmd = input.command.trim() === 'npm init' ? 'npm init -y' : input.command;

    const wrapped = [
      `cd ${shellQuote(workDir)} || exit 1`,
      '{',
      normalizedCmd,
      '} < /dev/null',
      '__co_ec=$?',
      `printf "\\n${CWD_MARKER}%s\\n" "$(pwd)"`,
      'exit $__co_ec'
    ].join('\n');

    const result = await vm.sandbox.runCommand({
      cmd: 'bash',
      args: ['-lc', wrapped],
      cwd: workDir,
      env: SANDBOX_DEFAULT_ENV,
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
        args: [
          'install',
          '--no-audit',
          '--no-fund',
          ...(input.dev ? ['--save-dev'] : []),
          ...input.packages
        ]
      };
    })();

    const res = await vm.sandbox.runCommand({
      cmd: cmdSpec.cmd,
      args: cmdSpec.args,
      cwd: SANDBOX_WORKSPACE_DIR,
      env: SANDBOX_DEFAULT_ENV,
      timeoutMs: COMMAND_TIMEOUT_MS
    });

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

  async uninstallPackages(
    sessionId: string,
    input: { manager: PackageManagerId; packages: string[] }
  ): Promise<{ stdout: string; stderr: string; exitCode: number | null; durationMs: number }> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running.');
    }
    const startMs = Date.now();
    void vm.sandbox.extendTimeout(10 * 60 * 1000).catch(() => undefined);

    const cmdSpec = (() => {
      if (input.manager === 'pnpm') {
        return { cmd: 'pnpm', args: ['remove', ...input.packages] };
      }
      if (input.manager === 'pip') {
        return {
          cmd: 'pip3',
          args: ['uninstall', '-y', '--break-system-packages', ...input.packages]
        };
      }
      return { cmd: 'npm', args: ['uninstall', '--no-audit', '--no-fund', ...input.packages] };
    })();

    const res = await vm.sandbox.runCommand({
      cmd: cmdSpec.cmd,
      args: cmdSpec.args,
      cwd: SANDBOX_WORKSPACE_DIR,
      env: SANDBOX_DEFAULT_ENV,
      timeoutMs: COMMAND_TIMEOUT_MS
    });

    if (input.manager === 'pip' && res.exitCode === 0) {
      try {
        const existingBuf = await vm.sandbox.readFileToBuffer({
          path: `${SANDBOX_WORKSPACE_DIR}/requirements.txt`
        });
        if (existingBuf) {
          const removeLower = new Set(input.packages.map((p) => p.toLowerCase()));
          const kept = existingBuf
            .toString('utf8')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((line) => {
              if (!line) return false;
              const pkgBase = line.split(/[=<>~![\s]/)[0]?.toLowerCase() ?? '';
              return !removeLower.has(line.toLowerCase()) && !removeLower.has(pkgBase);
            });
          await vm.sandbox.writeFiles([
            {
              path: `${SANDBOX_WORKSPACE_DIR}/requirements.txt`,
              content: Buffer.from(kept.length > 0 ? `${kept.join('\n')}\n` : '', 'utf8')
            }
          ]);
        }
      } catch {
        // Non-fatal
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

  async checkListeningPorts(sessionId: string): Promise<TerminalPortStatusDto[]> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      return [];
    }

    const res = await vm.sandbox.runCommand({
      cmd: 'node',
      args: ['-e', buildPortProbeScript(EXPOSED_DEV_PORTS)],
      cwd: SANDBOX_WORKSPACE_DIR,
      timeoutMs: 8_000
    });

    const listeningMap = new Map<number, boolean>();
    if (res.exitCode === 0) {
      try {
        const rows = JSON.parse((await res.stdout()) || '[]') as Array<{
          port: number;
          listening: boolean;
        }>;
        for (const r of rows) {
          listeningMap.set(r.port, Boolean(r.listening));
        }
      } catch {
        // Fallback false
      }
    }

    return vm.previewUrls.map((p) => ({
      port: p.port,
      url: p.url,
      listening: listeningMap.get(p.port) ?? false
    }));
  }

  /**
   * One-click framework dev server bootstrap:
   * 1) Detects framework recipe (Vite/React/Vue/Svelte :5173, Next/Express :3000, FastAPI/Flask :8000)
   * 2) Installs missing npm/pip dependencies automatically
   * 3) Starts the dev server detached and waits until 127.0.0.1:<port> is ACTUALLY listening (prevents 502)
   */
  async startDevServer(
    sessionId: string,
    options: { port?: number; forceInstall?: boolean } = {}
  ): Promise<TerminalDevServerResultDto> {
    const vm = this.sessions.get(sessionId);
    if (!vm) {
      throw new Error('Terminal sandbox session is no longer running.');
    }

    void vm.sandbox.extendTimeout(20 * 60 * 1000).catch(() => undefined);

    const lsRes = await vm.sandbox.runCommand({
      cmd: 'bash',
      args: ['-c', `ls -A ${shellQuote(SANDBOX_WORKSPACE_DIR)}`],
      cwd: SANDBOX_WORKSPACE_DIR,
      timeoutMs: 8_000
    });
    const fileNames = (await lsRes.stdout().catch(() => ''))
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const [pkgBuf, reqBuf] = await Promise.all([
      fileNames.includes('package.json')
        ? vm.sandbox
            .readFileToBuffer({ path: `${SANDBOX_WORKSPACE_DIR}/package.json` })
            .catch(() => null)
        : Promise.resolve(null),
      fileNames.includes('requirements.txt')
        ? vm.sandbox
            .readFileToBuffer({ path: `${SANDBOX_WORKSPACE_DIR}/requirements.txt` })
            .catch(() => null)
        : Promise.resolve(null)
    ]);

    const recipe = detectDevServerRecipe(
      pkgBuf ? pkgBuf.toString('utf8') : null,
      reqBuf ? reqBuf.toString('utf8') : null,
      fileNames,
      options.port
    );

    // Check if the target port is already listening — avoid spawning duplicate dev servers
    const beforePorts = await this.checkListeningPorts(sessionId);
    const alreadyUp = beforePorts.find((p) => p.port === recipe.port && p.listening);
    if (alreadyUp && !options.forceInstall) {
      return {
        ready: true,
        port: recipe.port,
        url: alreadyUp.url,
        installedDeps: false,
        command: recipe.command,
        logs: `Dev server is already listening on port ${recipe.port}.`,
        ports: beforePorts
      };
    }

    // Stop any previous user dev server running inside /vercel/workspace before force-restarting
    if (options.forceInstall && beforePorts.some((p) => p.listening)) {
      await vm.sandbox
        .runCommand({
          cmd: 'node',
          args: ['-e', buildStopWorkspaceServersScript()],
          cwd: '/vercel',
          timeoutMs: 5_000
        })
        .catch(() => undefined);
      await new Promise((r) => setTimeout(r, 600));
    }

    const logChunks: string[] = [];
    let installedDeps = false;

    if (recipe.needsNpmInstall && (options.forceInstall || !fileNames.includes('node_modules'))) {
      const installRes = await vm.sandbox.runCommand({
        cmd: 'npm',
        args: ['install', '--no-audit', '--no-fund'],
        cwd: SANDBOX_WORKSPACE_DIR,
        env: SANDBOX_DEFAULT_ENV,
        timeoutMs: COMMAND_TIMEOUT_MS
      });
      const [iOut, iErr] = await Promise.all([
        installRes.stdout().catch(() => ''),
        installRes.stderr().catch(() => '')
      ]);
      logChunks.push(`$ npm install\n${iOut}${iErr}`.trim());
      if (installRes.exitCode !== 0) {
        const ports = await this.checkListeningPorts(sessionId);
        return {
          ready: false,
          port: recipe.port,
          url: null,
          installedDeps: false,
          command: 'npm install',
          logs: sanitizeExecutionOutput(logChunks.join('\n\n'), MAX_TERMINAL_OUTPUT_BYTES).text,
          ports
        };
      }
      installedDeps = true;
    } else if (recipe.needsPipInstall) {
      const pipRes = await vm.sandbox.runCommand({
        cmd: 'pip3',
        args: ['install', '--break-system-packages', '-q', '-r', 'requirements.txt'],
        cwd: SANDBOX_WORKSPACE_DIR,
        env: SANDBOX_DEFAULT_ENV,
        timeoutMs: COMMAND_TIMEOUT_MS
      });
      const [pOut, pErr] = await Promise.all([
        pipRes.stdout().catch(() => ''),
        pipRes.stderr().catch(() => '')
      ]);
      logChunks.push(`$ pip3 install -r requirements.txt\n${pOut}${pErr}`.trim());
      if (pipRes.exitCode !== 0) {
        const ports = await this.checkListeningPorts(sessionId);
        return {
          ready: false,
          port: recipe.port,
          url: null,
          installedDeps: false,
          command: 'pip3 install -r requirements.txt',
          logs: sanitizeExecutionOutput(logChunks.join('\n\n'), MAX_TERMINAL_OUTPUT_BYTES).text,
          ports
        };
      }
      installedDeps = true;
    }

    const devCmd = await vm.sandbox.runCommand({
      cmd: 'bash',
      args: ['-lc', `cd ${shellQuote(SANDBOX_WORKSPACE_DIR)} && ${recipe.command}`],
      cwd: SANDBOX_WORKSPACE_DIR,
      env: { ...SANDBOX_DEFAULT_ENV, PORT: String(recipe.port) },
      detached: true,
      timeoutMs: 25 * 60 * 1000
    });

    // Wait up to 30 seconds for 127.0.0.1:<port> to bind cleanly (prevents 502 SANDBOX_NOT_LISTENING)
    let ports: TerminalPortStatusDto[] = [];
    let readyEntry: TerminalPortStatusDto | undefined;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 800));
      ports = await this.checkListeningPorts(sessionId);
      readyEntry = ports.find((p) => p.port === recipe.port && p.listening);
      if (readyEntry) break;
      // Also check if server bound one of the other exposed ports
      const alt = ports.find((p) => p.listening);
      if (alt) {
        readyEntry = alt;
        break;
      }
    }

    // Grab a brief snapshot of dev server logs
    let startupLogs = '';
    const peekAbort = new AbortController();
    const peekTimer = setTimeout(() => peekAbort.abort(), 1200);
    try {
      for await (const log of devCmd.logs({ signal: peekAbort.signal })) {
        startupLogs += log.data;
        if (startupLogs.length >= 4096) break;
      }
    } catch {
      // Expected on abort
    } finally {
      clearTimeout(peekTimer);
    }

    logChunks.push(`$ ${recipe.command}\n${startupLogs}`.trim());

    return {
      ready: Boolean(readyEntry),
      port: readyEntry?.port ?? recipe.port,
      url: readyEntry?.url ?? vm.previewUrls.find((p) => p.port === recipe.port)?.url ?? null,
      installedDeps,
      command: recipe.command,
      logs: sanitizeExecutionOutput(logChunks.join('\n\n'), MAX_TERMINAL_OUTPUT_BYTES).text,
      ports: ports.length > 0 ? ports : await this.checkListeningPorts(sessionId)
    };
  }

  async destroyWorkspaceSandbox(sessionId: string): Promise<void> {
    const vm = this.sessions.get(sessionId);
    if (!vm) return;
    this.sessions.delete(sessionId);
    await vm.sandbox.stop().catch(() => undefined);
  }
}
