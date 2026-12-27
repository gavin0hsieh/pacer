// The map, the running character, and the camera that follows them.
import { drawRunner, SIZE } from './runner.js';

const STYLE = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');
const turn = (from, to) => ((to - from + 540) % 360) - 180; // shortest way round
const shape = (lines) => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } });
const COLORS = {
  halo: '#fff', shirt: '#f0501e',
  near: { skin: '#c98a62', shorts: '#1b2430', shoe: '#f0501e' },
  far: { skin: '#a06a48', shorts: '#0e141c', shoe: '#a83a10' },
};

export class RunMap {
  constructor(el, { onDrag, onError }) {
    this.route = []; this.trail = [];
    this.phase = 0.6; this.flip = false; this.bearing = 0; this.drawnAt = 0; this.following = false;
    this.map = new maplibregl.Map({
      container: el, style: night.matches ? STYLE.dark : STYLE.light,
      center: [0, 25], zoom: 1, attributionControl: false, maxPitch: 60,
    });
    this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
    this.map.on('style.load', () => this.addLines());
    this.map.on('dragstart', () => { if (this.following) { this.following = false; onDrag(); } });
    this.map.on('error', () => { if (!this.map.isStyleLoaded()) onError(); });
    night.addEventListener('change', () => this.map.setStyle(night.matches ? STYLE.dark : STYLE.light, { diff: false }));

    const canvas = document.createElement('canvas'), dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = SIZE.w * dpr; canvas.height = SIZE.h * dpr;
    canvas.style.cssText = `width:${SIZE.w}px;height:${SIZE.h}px;pointer-events:none`;
    canvas.setAttribute('role', 'img');
    this.ctx = canvas.getContext('2d');
    this.ctx.scale(dpr, dpr);
    this.marker = new maplibregl.Marker({ element: canvas, anchor: 'bottom', offset: [0, 7] });
    canvas.setAttribute('aria-label', 'You');
  }

  addLines() {
    const m = this.map, layout = { 'line-cap': 'round', 'line-join': 'round' };
    m.addSource('route', { type: 'geojson', data: shape(this.route) });
    m.addSource('trail', { type: 'geojson', data: shape(this.trail) });
    const add = (id, source, color, width) => m.addLayer({ id, source, type: 'line', layout, paint: { 'line-color': color, 'line-width': width } });
    add('route', 'route', night.matches ? '#64707c' : '#9aa6b2', 4);
    add('trail-case', 'trail', night.matches ? '#10161c' : '#ffffff', 9);
    add('trail', 'trail', COLORS.shirt, 5.5);
  }

  setRoute(lines) { this.route = lines; this.map.getSource('route')?.setData(shape(lines)); }
  setTrail(lines) { this.trail = lines; this.map.getSource('trail')?.setData(shape(lines)); }

  // Put the character at `at` ({ c, i, speed }) on `track`.
  place(track, at, dt, { ease = 0.8, pace = at.speed } = {}) {
    this.marker.setLngLat(at.c).addTo(this.map);
    const dir = track.heading(at.c, at.i);
    if (this.following) {
      // Travel stays towards the upper right, so the side-on character always faces the way it is going.
      if (dir != null && !calm.matches) this.bearing += turn(this.bearing, dir - 55) * (1 - Math.exp(-dt * ease));
      this.map.jumpTo({ center: at.c, bearing: this.bearing });
    }
    if (dir != null) {
      const across = Math.sin(((dir - this.map.getBearing()) * Math.PI) / 180);
      if (Math.abs(across) > 0.2) this.flip = across < 0;
    }
    if (pace > 0.4 && !calm.matches) this.phase += (dt * (100 + Math.min(pace, 6) * 22) * Math.PI) / 60; // two steps a cycle
    drawRunner(this.ctx, this.phase, { flip: this.flip, colors: COLORS });
    const now = performance.now();
    if (now - this.drawnAt > 120) { this.drawnAt = now; this.setTrail(track.lines(at.i, at.c)); }
  }

  hideRunner() { this.marker.remove(); }

  follow(c, bottom) {
    this.map.stop();
    this.map.jumpTo({ center: c, zoom: 16.6, pitch: calm.matches ? 0 : 52, bearing: this.bearing, padding: { top: 60, bottom, left: 0, right: 0 } });
    this.following = true;
  }

  fit(lines, bottom) {
    this.following = false;
    this.map.stop();
    const all = lines.flat();
    if (!all.length) return;
    const b = all.reduce((x, c) => x.extend(c), new maplibregl.LngLatBounds(all[0], all[0]));
    this.map.jumpTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    this.map.fitBounds(b, { padding: { top: 130, bottom: bottom + 24, left: 50, right: 50 }, pitch: 0, bearing: 0, maxZoom: 16, animate: false });
  }
}
