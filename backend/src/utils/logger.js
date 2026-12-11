/* Minimal structured logger (JSON in production, readable in development). */
const isProd = process.env.NODE_ENV === 'production';
const silent = process.env.NODE_ENV === 'test';

function write(level, msg, meta) {
  if (silent && level !== 'error') return;
  if (isProd) {
    // eslint-disable-next-line no-console
    console[level === 'error' ? 'error' : 'log'](JSON.stringify({ level, msg, ...meta, ts: new Date().toISOString() }));
  } else {
    // eslint-disable-next-line no-console
    console[level === 'error' ? 'error' : 'log'](`[${level}] ${msg}`, meta ?? '');
  }
}

export const logger = {
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
