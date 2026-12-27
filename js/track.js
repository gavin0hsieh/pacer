// Turns raw GPS fixes into a clean path, and says where the runner is at any moment.
// A point is { t: ms, c: [lon, lat], gap?: true, until?: ms }.
//   gap:   nothing is known between the previous point and this one (phone locked, tunnel)
//   until: the runner stood here until this time

const R = 6371008.8, RAD = Math.PI / 180;
export function metres(a, b) {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD), y = (b[1] - a[1]) * RAD;
  return Math.hypot(x, y) * R;
}

const MAX_ERROR = 35;   // metres; worse fixes are ignored
const MAX_SPEED = 12;   // metres per second; faster is a GPS jump
const MIN_MOVE = 2.5;   // metres; less is jitter
const GAP = 20000;      // ms without a fix

export class Track {
  constructor(points = []) { this.points = points; this.jumps = 0; }

  // Returns what became of the fix: 'moved', 'still', 'gap', 'weak' or 'ignored'.
  add(t, c, error) {
    if (!(error <= MAX_ERROR)) return 'weak';
    const last = this.points.at(-1);
    if (!last) { this.points.push({ t, c }); return 'moved'; }
    const since = t - (last.until ?? last.t);
    if (since <= 0) return 'ignored';
    if (since > GAP) return this.jump(t, c);
    const d = metres(last.c, c);
    if (d < MIN_MOVE) {
      if (t - last.t > 4000) last.until = t - 1000;
      return 'still';
    }
    if (d / (since / 1000) > MAX_SPEED) {
      // One wild fix is noise. Several in a row mean the earlier position was the wrong one.
      return ++this.jumps >= 5 ? this.jump(t, c) : 'ignored';
    }
    this.jumps = 0;
    this.points.push({ t, c });
    return 'moved';
  }

  jump(t, c) {
    this.jumps = 0;
    if (this.points.length === 1) this.points = [{ t, c }]; // a lone first fix with nothing after it is no use
    else this.points.push({ t, c, gap: true });
    return 'gap';
  }

  get start() { return this.points[0].t; }
  get end() { return this.points.at(-1).t; }

  // { c, i, speed }: position, index of the last point passed, metres per second.
  at(t) {
    const p = this.points;
    let lo = 0, hi = p.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (p[m].t <= t) lo = m; else hi = m - 1; }
    const a = p[lo], b = p[lo + 1], from = a.until ?? a.t;
    if (!b || b.gap || t <= from) return { c: a.c, i: lo, speed: 0 };
    const f = Math.min(1, (t - from) / (b.t - from));
    return {
      c: [a.c[0] + (b.c[0] - a.c[0]) * f, a.c[1] + (b.c[1] - a.c[1]) * f],
      i: lo, speed: metres(a.c, b.c) / ((b.t - from) / 1000),
    };
  }

  // Degrees from north, measured over the last dozen metres so it does not twitch. Null if unknown.
  heading(c, i) {
    for (let k = i; k >= 0; k--) {
      const from = this.points[k].c;
      if (metres(from, c) >= 12 || (k === 0 && metres(from, c) > 3)) {
        return Math.atan2((c[0] - from[0]) * Math.cos(c[1] * RAD), c[1] - from[1]) / RAD;
      }
      if (this.points[k].gap) return null;
    }
    return null;
  }

  // The path as separate lines, broken at gaps, up to position c after point i.
  lines(i = this.points.length - 1, c = null) {
    const out = [[]];
    for (let k = 0; k <= i; k++) {
      if (this.points[k].gap) out.push([]);
      out.at(-1).push(this.points[k].c);
    }
    if (c) out.at(-1).push(c);
    return out.filter((l) => l.length > 1);
  }

  length() {
    return this.points.reduce((n, p, i) => n + (i && !p.gap ? metres(this.points[i - 1].c, p.c) : 0), 0);
  }

  pack() {
    const s = this.points[0]?.t ?? 0;
    return {
      start: s,
      points: this.points.map((p) => [Math.round((p.t - s) / 100), +p.c[0].toFixed(6), +p.c[1].toFixed(6),
        p.gap ? 1 : 0, p.until ? Math.round((p.until - s) / 100) : 0]),
    };
  }
  static unpack({ start, points }) {
    return new Track(points.map(([t, lon, lat, gap, until]) => ({
      t: start + t * 100, c: [lon, lat], ...(gap && { gap: true }), ...(until && { until: start + until * 100 }),
    })));
  }
}
