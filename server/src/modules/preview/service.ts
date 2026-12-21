import crypto from 'node:crypto';
import { type PreviewTokenDto, pathSafe } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';

export interface PreviewProjectBridge {
  assertReadableProject(userId: string, projectId: string): Promise<void>;
}

export interface PreviewFilesBridge {
  getProjectFilesForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; size: number }>>;
}

interface PreviewTokenPayload {
  uid: string;
  pid: string;
  exp: number;
}

const PREVIEW_TTL_MS = 5 * 60 * 1000;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function getMimeType(filePath: string): string {
  const dot = filePath.lastIndexOf('.');
  if (dot === -1) return 'text/plain; charset=utf-8';
  return CONTENT_TYPES[filePath.slice(dot).toLowerCase()] ?? 'text/plain; charset=utf-8';
}

function buildConsoleBridgeScript(clientOrigin: string): string {
  const safeOrigin = JSON.stringify(clientOrigin);
  return `<script>(function(){var target=${safeOrigin};function send(level,args){try{window.parent.postMessage({type:'codeorbit:preview-console',level:level,args:Array.prototype.slice.call(args).map(String)},target);}catch(_e){}}['log','warn','error','info'].forEach(function(lvl){var orig=console[lvl];console[lvl]=function(){send(lvl,arguments);if(orig)orig.apply(console,arguments);};});window.addEventListener('error',function(e){send('error',[e.message]);});})();</script>`;
}

/**
 * Isolated static Live Preview service (Phase 5.2 / EC-047 / TC-AH-P5-03).
 * Always enforces distinct PREVIEW_ORIGIN != CLIENT_ORIGIN and strict sandbox CSP
 * without `allow-same-origin` so preview JS can never read parent cookies or storage.
 */
export class PreviewService {
  constructor(
    private readonly projectBridge: PreviewProjectBridge,
    private readonly filesBridge: PreviewFilesBridge,
    private readonly signingSecret: string,
    private readonly clientOrigin: string,
    private readonly previewOrigin: string,
    private readonly featurePreviewEnabled: boolean
  ) {}

  private assertOriginIsolated(): void {
    if (!this.featurePreviewEnabled) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Live preview feature is disabled');
    }
    if (this.previewOrigin.replace(/\/+$/, '') === this.clientOrigin.replace(/\/+$/, '')) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'PREVIEW_ORIGIN must be strictly distinct from CLIENT_ORIGIN (EC-047)'
      );
    }
  }

  private signPayload(payload: PreviewTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded, 'utf8')
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyToken(token: string): PreviewTokenPayload {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new AppError('UNAUTHENTICATED', 'Invalid preview token');
    }
    const [encoded, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded, 'utf8')
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new AppError('UNAUTHENTICATED', 'Invalid preview token signature');
    }
    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as PreviewTokenPayload;
      if (!parsed.uid || !parsed.pid || typeof parsed.exp !== 'number') {
        throw new Error('Malformed payload');
      }
      if (Date.now() > parsed.exp) {
        throw new AppError('TOKEN_EXPIRED', 'Preview session token expired');
      }
      return parsed;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('UNAUTHENTICATED', 'Invalid preview token');
    }
  }

  async mintPreviewToken(userId: string, projectId: string): Promise<PreviewTokenDto> {
    this.assertOriginIsolated();
    await this.projectBridge.assertReadableProject(userId, projectId);

    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS);
    const token = this.signPayload({
      uid: userId,
      pid: projectId,
      exp: expiresAt.getTime()
    });
    const base = this.previewOrigin.replace(/\/+$/, '');
    return {
      token,
      previewOrigin: base,
      previewUrl: `${base}/api/v1/preview/render/${token}/index.html`,
      expiresAt: expiresAt.toISOString()
    };
  }

  async renderPreviewAsset(
    token: string,
    rawAssetPath: string
  ): Promise<{ contentType: string; body: string; cspHeader: string }> {
    this.assertOriginIsolated();
    const payload = this.verifyToken(token);
    await this.projectBridge.assertReadableProject(payload.uid, payload.pid);

    const requested = rawAssetPath.trim() || 'index.html';
    const safe = pathSafe(requested);
    if (!safe.ok) {
      throw new AppError('INVALID_PATH', safe.reason);
    }

    const files = await this.filesBridge.getProjectFilesForExportInternal(payload.pid);
    const match = files.find((f) => f.path.toLowerCase() === safe.folded);
    if (!match) {
      if (safe.folded === 'index.html') {
        const missingHtml = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#cbd5e1;padding:2rem;line-height:1.6}code{background:#1e293b;padding:2px 6px;border-radius:4px;color:#38bdf8}</style></head><body><h3>No <code>index.html</code> found in this project</h3><p>Create an <code>index.html</code> file (or start a <strong>Static HTML / CSS / JS</strong> project) to preview web pages here.</p></body></html>`;
        const cspHeader = [
          "default-src 'none'",
          "style-src 'unsafe-inline'",
          `frame-ancestors ${this.clientOrigin}`,
          'sandbox allow-scripts'
        ].join('; ');
        return { contentType: 'text/html; charset=utf-8', body: missingHtml, cspHeader };
      }
      throw new AppError('NOT_FOUND', `Preview asset "${safe.normalized}" not found`);
    }

    const contentType = getMimeType(match.path);
    let body = match.content;

    if (contentType.startsWith('text/html')) {
      const filesByLower = new Map(files.map((f) => [f.path.toLowerCase(), f.content]));
      // Inline project-local CSS/JS so sandbox="allow-scripts" (opaque origin) still loads project styles & scripts safely (EC-047)
      body = body.replace(
        /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
        (fullTag, href: string) => {
          const clean = href.replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
          const css = filesByLower.get(clean);
          return css !== undefined ? `<style>${css}</style>` : fullTag;
        }
      );
      body = body.replace(
        /<script\s+[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
        (fullTag, src: string) => {
          const clean = src.replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
          const js = filesByLower.get(clean);
          return js !== undefined
            ? `<script>${js.replace(/<\/script>/gi, '<\\/script>')}</script>`
            : fullTag;
        }
      );

      const bridge = buildConsoleBridgeScript(this.clientOrigin);
      body = body.includes('</head>')
        ? body.replace('</head>', `${bridge}</head>`)
        : `${bridge}${body}`;
    }

    // Strict sandbox CSP: NO allow-same-origin, blocks parent cookie/storage access (EC-047)
    const cspHeader = [
      "default-src 'self' 'unsafe-inline' data: blob:",
      "connect-src 'none'",
      "object-src 'none'",
      `frame-ancestors ${this.clientOrigin}`,
      'sandbox allow-scripts'
    ].join('; ');

    return { contentType, body, cspHeader };
  }
}
