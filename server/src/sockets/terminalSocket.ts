import type { Server as SocketIOServer, Socket } from 'socket.io';
import { type JwtKeyRing, verifyAccessToken } from '../core/security/tokens.js';
import { ACCESS_COOKIE_NAME, type AuthStatusChecker } from '../middleware/auth.js';

export interface AttachTerminalSocketOptions {
  io: SocketIOServer;
  keyRing: JwtKeyRing;
  authStatusChecker: AuthStatusChecker;
  isSessionOwnedByUser: (userId: string, sessionId: string) => Promise<boolean>;
  onDisconnectSession?: (userId: string, sessionId: string) => Promise<void>;
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    if (pair.slice(0, idx).trim() === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return '';
}

/**
 * Authenticated Socket.IO /terminal namespace (TC-SEC-P7-01 / EC-026).
 * Enforces JWT + active session at handshake AND strict session ownership on attach:session.
 */
export function attachTerminalNamespace(options: AttachTerminalSocketOptions): void {
  const nsp = options.io.of('/terminal');

  nsp.use(async (socket: Socket, next) => {
    try {
      const cookieToken = parseCookieHeader(socket.handshake.headers.cookie, ACCESS_COOKIE_NAME);
      const authToken =
        typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token.trim() : '';
      const rawToken = cookieToken || authToken;
      if (!rawToken) {
        next(new Error('UNAUTHENTICATED'));
        return;
      }

      const payload = verifyAccessToken(rawToken, options.keyRing);
      const [userStatus, sessionActive] = await Promise.all([
        options.authStatusChecker.getUserStatus(payload.sub),
        options.authStatusChecker.isSessionActive(payload.sid)
      ]);
      if (userStatus !== 'active' || !sessionActive) {
        next(new Error('UNAUTHENTICATED'));
        return;
      }

      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });

  nsp.on('connection', (socket: Socket) => {
    const userId = String(socket.data.userId ?? '');
    let attachedSessionId: string | null = null;

    socket.on(
      'attach:session',
      async (sessionId: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
        if (typeof sessionId !== 'string' || sessionId.length < 16 || sessionId.length > 128) {
          ack?.({ ok: false, error: 'NOT_FOUND' });
          return;
        }
        const owned = await options.isSessionOwnedByUser(userId, sessionId);
        if (!owned) {
          ack?.({ ok: false, error: 'NOT_FOUND' });
          socket.emit('terminal:error', { code: 'NOT_FOUND' });
          return;
        }
        attachedSessionId = sessionId;
        await socket.join(`term:${sessionId}`);
        ack?.({ ok: true });
      }
    );

    socket.on('disconnect', () => {
      if (attachedSessionId && options.onDisconnectSession) {
        void options.onDisconnectSession(userId, attachedSessionId);
      }
    });
  });
}
