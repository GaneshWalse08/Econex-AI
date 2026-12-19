import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

let socket = null;
let subscribers = 0;

/**
 * Subscribes to 'market:updated' (emitted by the backend after each ingestion job) and calls
 * `onUpdate`. The socket only signals; components refetch over REST, so cached/validated API
 * responses stay the single source of truth. One shared connection for the whole app.
 */
export function useMarketUpdates(onUpdate) {
  const cb = useRef(onUpdate);
  cb.current = onUpdate;

  useEffect(() => {
    // The public website has no live connection: prices change there once a day.
    if (import.meta.env.MODE === 'test' || import.meta.env.VITE_LIVE_SOCKET === 'off') return undefined;
    if (!socket) socket = io({ path: '/api/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
    subscribers += 1;
    const handler = (payload) => cb.current?.(payload);
    socket.on('market:updated', handler);
    return () => {
      socket.off('market:updated', handler);
      subscribers -= 1;
      if (subscribers === 0) {
        socket.disconnect();
        socket = null;
      }
    };
  }, []);
}
