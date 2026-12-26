import { useSyncExternalStore } from 'react';
import { logTx } from './engine.js';
import { migrate, sampleState } from './seed.js';

// The only module that knows where data lives. Swap read/write for API calls to go multi-user.
const KEY = 'skm_pallet_wms_v2';
const subs = new Set();
let saveError = '';
const ping = () => subs.forEach((f) => f());
function write(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); saveError = ''; }
  catch { saveError = 'Changes are not being saved: browser storage is full or disabled. Download a backup now.'; }
}
function read() {
  const raw = localStorage.getItem(KEY);
  if (raw) try { return migrate(JSON.parse(raw)); } catch { localStorage.setItem(`${KEY}_unreadable`, raw); }
  const s = sampleState();
  write(s);
  return s;
}
let state = read();
window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { state = migrate(JSON.parse(e.newValue)); ping(); } });

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const useSaveError = () => useSyncExternalStore(subscribe, () => saveError);
export const getState = () => state;
/** Saves `next`; returns an undo that only works until something else changes. */
export function commit(next, label = 'Last action') {
  const prev = state;
  state = next; write(next); ping();
  return () => {
    if (state !== next) return false;
    state = logTx({ ...prev, tx: next.tx }, 'UNDO', label); write(state); ping();
    return true;
  };
}
