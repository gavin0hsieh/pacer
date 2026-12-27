// Runs are kept on this phone only, in the browser's storage.
import { Track } from './track.js';
const RUNS = 'pacer.runs', LIVE = 'pacer.live';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const runs = () => read(RUNS) ?? [];
export const keepLive = (track) => write(LIVE, track.pack());
export const dropRun = (start) => write(RUNS, runs().filter((r) => r.start !== start));

// 'saved', 'short' (nothing worth keeping) or 'full' (storage has no room).
export function saveRun(track) {
  const ok = track.length() >= 20;
  if (ok && !write(RUNS, [track.pack(), ...runs().filter((r) => r.start !== track.start)])) return 'full';
  localStorage.removeItem(LIVE);
  return ok ? 'saved' : 'short';
}

// If the app was closed mid-run, keep what was recorded.
export function recover() {
  const live = read(LIVE);
  if (live?.points?.length) saveRun(Track.unpack(live));
}
