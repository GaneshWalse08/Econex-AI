import dns from 'node:dns';
import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

mongoose.set('strictQuery', true);

const FALLBACK_DNS = ['8.8.8.8', '1.1.1.1'];
const isLoopback = (ip) => ip === '127.0.0.1' || ip === '::1';

/**
 * Decides which DNS servers Node should use before a MongoDB connection.
 * `mongodb+srv://` URIs (MongoDB Atlas) need an SRV DNS lookup. On some Windows setups Node's
 * resolver only sees 127.0.0.1 (nothing listens there) → "querySrv ECONNREFUSED".
 * Returns the servers to apply, or null to leave the system configuration alone.
 */
export function resolveDnsOverride({ uri, configured, current }) {
  if (configured) return configured.split(',').map((s) => s.trim()).filter(Boolean);
  if (uri.startsWith('mongodb+srv://') && current.length > 0 && current.every(isLoopback)) return FALLBACK_DNS;
  return null;
}

export async function connectDB(uri, { dnsServers, maxPoolSize } = {}) {
  const override = resolveDnsOverride({ uri, configured: dnsServers, current: dns.getServers() });
  if (override) {
    dns.setServers(override);
    if (!dnsServers) logger.warn(`Node DNS resolver only sees loopback; using public resolvers ${override.join(', ')} (set DNS_SERVERS to override)`);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, ...(maxPoolSize ? { maxPoolSize } : {}) });
  logger.info(`MongoDB connected (${mongoose.connection.host}/${mongoose.connection.name})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

/** Readable connection state for the health endpoint. */
export function dbStatus() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] ?? 'unknown';
}
