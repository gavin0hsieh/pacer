import { Track, metres } from './track.js';
import { RunMap } from './map.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const LAG = 2500;       // ms the character trails real time, so it glides between GPS fixes
const REPLAY = 45;      // seconds a replay lasts, whatever the run's length

let screen = 'home', track = null, frame = 0, previous = 0;
let watch = null, lock = null, lastFix = 0, lastSave = 0, clock = 0, playing = false, followed = false;

let map = null;
const mapFailed = () => { $('map-error').hidden = false; };
try { map = new RunMap($('map'), { onDrag: () => { $('recentre').hidden = false; }, onError: mapFailed }); }
catch (e) { console.error(e); mapFailed(); }

const say = (text = '') => { $('status').textContent = text; $('status').hidden = !text; };
const panel = () => $(screen).offsetHeight;

function show(name) {
  screen = name;
  for (const id of ['home', 'live', 'replay']) $(id).hidden = id !== name;
  $('recentre').hidden = true;
  cancelAnimationFrame(frame);
  if (name !== 'home') { previous = performance.now(); frame = requestAnimationFrame(tick); }
}

function tick(now) {
  const dt = Math.min(1, Math.max(0, (now - previous) / 1000));
  previous = now;
  if (screen === 'live') liveFrame(dt); else replayFrame(dt);
  if (screen !== 'home') frame = requestAnimationFrame(tick);
}

/* Home */
function home(message) {
  playing = false; track = null;
  show('home');
  say(message);
  map?.hideRunner();
  map?.setTrail([]);
  const saved = store.runs();
  $('none').hidden = saved.length > 0;
  $('runs').replaceChildren(...saved.map((r) => {
    const li = document.createElement('li'), open = document.createElement('button'), del = document.createElement('button');
    const when = new Date(r.start).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    open.textContent = when;
    open.onclick = () => replay(Track.unpack(r));
    del.textContent = 'Delete';
    del.className = 'quiet';
    del.setAttribute('aria-label', `Delete run from ${when}`);
    twice(del, 'Really?', () => { store.dropRun(r.start); home(); });
    li.append(open, del);
    return li;
  }));
  const lines = saved.length ? Track.unpack(saved[0]).lines() : [];
  map?.setRoute(lines);
  map?.fit(lines, panel());
}

// Buttons that do something final need a second tap within three seconds.
function twice(button, ask, act) {
  const label = button.textContent;
  let armed = 0;
  button.onclick = () => {
    if (armed) { clearTimeout(armed); armed = 0; button.textContent = label; act(); return; }
    button.textContent = ask;
    armed = setTimeout(() => { armed = 0; button.textContent = label; }, 3000);
  };
}

/* Live */
$('start').onclick = () => {
  if (!isSecureContext || !navigator.geolocation) { say('Location needs the secure (https) version of this page.'); return; }
  track = new Track();
  followed = false; lastFix = Date.now(); lastSave = 0;
  map?.setRoute([]);
  show('live');
  say('Finding GPS…');
  stayAwake();
  watch = navigator.geolocation.watchPosition(onFix, onFixError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
};

function onFix({ coords, timestamp }) {
  if (screen !== 'live') return;
  const now = Date.now(), t = Math.abs(now - timestamp) < 10000 ? timestamp : now;
  const result = track.add(t, [coords.longitude, coords.latitude], coords.accuracy);
  if (result === 'weak') return;
  lastFix = now;
  if (now - lastSave > 5000) { lastSave = now; store.keepLive(track); }
}

function onFixError(e) {
  if (e.code !== e.PERMISSION_DENIED) return; // timeouts sort themselves out; liveFrame shows the signal state
  stopLive();
  home('Pacer needs your location. On iPhone: Settings › Privacy & Security › Location Services › Safari Websites › While Using.');
}

function liveFrame(dt) {
  const quiet = Date.now() - lastFix;
  if (!track.points.length) { say('Finding GPS…'); return; }
  const at = track.at(Date.now() - LAG);
  if (map && !followed) { followed = true; map.follow(at.c, panel()); }
  map?.place(track, at, dt);
  say(quiet > 10000 ? 'Weak GPS signal…' : lock ? '' : 'Keep the screen on: Settings › Display & Brightness › Auto-Lock › Never');
}

function stopLive() {
  if (watch != null) navigator.geolocation.clearWatch(watch);
  watch = null;
  lock?.release().catch(() => {});
  lock = null;
}

twice($('finish'), 'Tap again', () => {
  stopLive();
  const done = track, result = done.points.length ? store.saveRun(done) : 'short';
  if (result === 'short') home('That run was too short to save.');
  else { replay(done); if (result === 'full') say('No room to save this run. Delete an old one, then it can be kept next time.'); }
});

async function stayAwake() {
  try {
    const got = await navigator.wakeLock.request('screen');
    if (screen !== 'live') { got.release(); return; }
    lock = got;
    got.addEventListener('release', () => { if (lock === got) lock = null; });
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (screen !== 'live') return;
  if (document.hidden) store.keepLive(track);
  else if (!lock) stayAwake();
});

/* Touch lock: a cover over everything, opened by holding a button */
$('lock').onclick = () => { $('cover').hidden = false; };
let holding = 0;
const release = () => { clearTimeout(holding); $('unlock').classList.remove('held'); };
$('unlock').addEventListener('pointerdown', () => {
  $('unlock').classList.add('held');
  holding = setTimeout(() => { release(); $('cover').hidden = true; }, 1200);
});
for (const e of ['pointerup', 'pointercancel', 'pointerleave']) $('unlock').addEventListener(e, release);
$('cover').addEventListener('contextmenu', (e) => e.preventDefault());

/* Replay */
function replay(run) {
  track = run;
  clock = track.start; playing = true;
  $('play').textContent = 'Pause';
  map?.setRoute(track.lines());
  show('replay');
  say();
  if (map) { map.bearing = 0; map.follow(track.points[0].c, panel()); }
}
function replayFrame(dt) {
  const rate = Math.max(1, (track.end - track.start) / 1000 / REPLAY);
  if (playing) clock = Math.min(track.end, clock + dt * 1000 * rate);
  const at = track.at(clock);
  map?.place(track, at, dt, { ease: Math.min(3, 0.8 * rate), pace: playing ? at.speed : 0 });
  if (playing && clock >= track.end) {
    playing = false;
    $('play').textContent = 'Play again';
    map?.fit(track.lines(), panel());
  }
}
$('play').onclick = () => {
  if (clock >= track.end) { replay(track); return; }
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
};
$('done').onclick = () => home();
$('recentre').onclick = () => {
  $('recentre').hidden = true;
  if (!track?.points.length) return;
  map.follow(track.at(screen === 'live' ? Date.now() - LAG : clock).c, panel());
};

$('demo').onclick = async () => {
  const route = await (await fetch('demo-route.json')).json();
  let t = 0;
  replay(new Track(route.map((c, i) => { if (i) t += (metres(route[i - 1], c) / 3) * 1000; return { t, c }; })));
};

addEventListener('resize', () => { map?.map.resize(); });
store.recover();
home();
navigator.serviceWorker?.register('sw.js').catch(() => {});
