import { useSyncExternalStore } from 'react';

/**
 * "Beginner explanations" preference. ON by default so newcomers see every explanation; stored in
 * localStorage (a display preference only — nothing sensitive) and shared live across components
 * and browser tabs.
 */
const KEY = 'econex:beginner-mode';
const listeners = new Set();

function read() {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true; // storage blocked (private mode etc.) → default on
  }
}

function subscribe(cb) {
  listeners.add(cb);
  const onStorage = (e) => e.key === KEY && cb();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function setBeginnerMode(on) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* ignore: preference just won't persist */
  }
  listeners.forEach((cb) => cb());
}

export function useBeginnerMode() {
  const on = useSyncExternalStore(subscribe, read, () => true);
  return [on, setBeginnerMode];
}
