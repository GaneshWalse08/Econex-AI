import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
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
      const token = readCookie(socket.handshake.headers.cookie, env.COOKIE_NAME);
      if (!token) return next(new Error('UNAUTHORIZED'));
      const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
      const user = await User.findById(payload.sub).lean();
      if (!user || !user.isActive || user.tokenVersion !== payload.tv) return next(new Error('UNAUTHORIZED'));
      socket.data.userId = user._id.toString();
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    socket.join('market');
    socket.join(`user:${socket.data.userId}`);
  });

  logger.info('Socket.IO ready on /api/socket.io');
  return io;
}

/** Broadcast that new market data is available; clients refetch (no data pushed over the socket). */
export function emitMarketUpdated(payload) {
  io?.to('market').emit('market:updated', payload);
}

export function closeSockets() {
  return new Promise((resolve) => (io ? io.close(() => resolve()) : resolve()));
}
