import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { userFromToken } from '../services/auth.service.js';
import { logger } from '../utils/logger.js';

let io = null;

function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

/** Socket.IO server sharing the HTTP server and the same cookie-based JWT auth as REST. */
export function initSockets(httpServer) {
  io = new Server(httpServer, {
    path: '/api/socket.io',
    cors: { origin: env.clientOrigins, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const found = await userFromToken(readCookie(socket.handshake.headers.cookie, env.COOKIE_NAME));
      if (!found) return next(new Error('UNAUTHORIZED'));
      socket.data.userId = found.user._id.toString();
      socket.data.sid = found.sid;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    socket.join('market');
    socket.join(`user:${socket.data.userId}`);
    socket.join(`session:${socket.data.sid}`);
  });

  logger.info('Socket.IO ready on /api/socket.io');
  return io;
}

/** Broadcast that new market data is available; clients refetch (no data pushed over the socket). */
export function emitMarketUpdated(payload) {
  io?.to('market').emit('market:updated', payload);
}

/** A logged-out session also loses its open live connections. */
export function closeSessions(ids) {
  for (const id of ids) io?.in(`session:${id}`).disconnectSockets(true);
}

export function closeSockets() {
  return new Promise((resolve) => (io ? io.close(() => resolve()) : resolve()));
}
