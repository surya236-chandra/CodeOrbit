import type http from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { type JwtKeyRing, verifyAccessToken } from '../core/security/tokens.js';
import { ACCESS_COOKIE_NAME, type AuthStatusChecker } from '../middleware/auth.js';
import type { ExecutionSocketEvent } from '../modules/executions/index.js';

export interface ExecutionSocketOptions {
  httpServer: http.Server;
  clientOrigin: string;
  keyRing: JwtKeyRing;
  authStatusChecker: AuthStatusChecker;
  isJobOwnedByUser: (userId: string, jobId: string) => Promise<boolean>;
}

export interface ExecutionSocketHandle {
  io: SocketIOServer;
  emitJobEvent: (event: ExecutionSocketEvent) => void;
  disconnectUserSockets: (userId: string, reason?: string) => Promise<number>;
  close: () => Promise<void>;
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(eqIdx + 1).trim());
    }
  }
  return '';
}

/**
 * Authenticated Socket.IO /executions namespace (EC-026 & TC-SEC-P3-06).
 * Verifies JWT + active session during handshake and checks job ownership on every join:job.
 */
export function attachExecutionSocket(options: ExecutionSocketOptions): ExecutionSocketHandle {
  const io = new SocketIOServer(options.httpServer, {
    cors: {
      origin: options.clientOrigin,
      credentials: true
    }
  });

  const nsp = io.of('/executions');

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
      socket.data.role = payload.role;
      socket.data.sessionId = payload.sid;
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });

  nsp.on('connection', (socket: Socket) => {
    const userId = String(socket.data.userId ?? '');

    socket.on(
      'join:job',
      async (jobId: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
        if (typeof jobId !== 'string' || jobId.length === 0 || jobId.length > 64) {
          ack?.({ ok: false, error: 'NOT_FOUND' });
          return;
        }
        try {
          const owned = await options.isJobOwnedByUser(userId, jobId);
          if (!owned) {
            ack?.({ ok: false, error: 'NOT_FOUND' });
            socket.emit('job:error', { code: 'NOT_FOUND' });
            return;
          }
          await socket.join(`job:${jobId}`);
          ack?.({ ok: true });
        } catch {
          ack?.({ ok: false, error: 'INTERNAL_ERROR' });
        }
      }
    );

    socket.on('leave:job', async (jobId: unknown) => {
      if (typeof jobId === 'string' && jobId.length > 0 && jobId.length <= 64) {
        await socket.leave(`job:${jobId}`);
      }
    });
  });

  return {
    io,
    emitJobEvent(event: ExecutionSocketEvent): void {
      nsp.to(`job:${event.job.id}`).emit('job:update', event);
    },
    async disconnectUserSockets(userId: string, reason = 'ACCOUNT_SUSPENDED'): Promise<number> {
      let disconnected = 0;
      for (const namespaceName of ['/executions', '/terminal']) {
        const sockets = await io.of(namespaceName).fetchSockets();
        for (const sock of sockets) {
          if (String(sock.data.userId ?? '') === userId) {
            sock.emit('account:force_disconnect', { reason });
            sock.disconnect(true);
            disconnected += 1;
          }
        }
      }
      return disconnected;
    },
    async close(): Promise<void> {
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
    }
  };
}
