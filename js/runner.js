// The running figure: a side-on skeleton drawn on a small canvas, posed from one phase angle.
export const SIZE = { w: 92, h: 104 };
const deg = Math.PI / 180;
const HIP = [44, 58], THIGH = 17, SHIN = 18, UPPER = 12, FORE = 12;

// Angles are measured from straight down; positive swings forward (to the right).
const end = ([x, y], angle, len) => [x + Math.sin(angle * deg) * len, y + Math.cos(angle * deg) * len];

function leg(hip, p) {
  const thigh = 12 + 38 * Math.sin(p);
  const bend = 14 + 88 * Math.max(0, Math.cos(p + 0.25)) ** 1.3; // knee folds as the leg swings through
  const knee = end(hip, thigh, THIGH), ankle = end(knee, thigh - bend, SHIN);
  return { knee, ankle, toe: end(ankle, thigh - bend + 82, 7) };
}
function arm(shoulder, p) {
  const upper = -8 - 42 * Math.sin(p);
  const elbow = end(shoulder, upper, UPPER);
  return { elbow, hand: end(elbow, upper + 92, FORE) };
}

export function drawRunner(ctx, phase, { flip = false, colors }) {
  const { w, h } = SIZE;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (flip) { ctx.translate(w, 0); ctx.scale(-1, 1); }

  const lift = 2.6 * Math.abs(Math.sin(phase + 0.5));
  ctx.fillStyle = 'rgba(0,0,0,.24)';
  ctx.beginPath();
  ctx.ellipse(46, 97, 17 - lift, 4, 0, 0, 7);
  ctx.fill();

  const hip = [HIP[0], HIP[1] - lift], neck = [hip[0] + 6, hip[1] - 25];
  const head = [neck[0] + 3.5, neck[1] - 10];
  const near = leg(hip, phase), far = leg(hip, phase + Math.PI);
  const nearArm = arm([neck[0], neck[1] + 3], phase), farArm = arm([neck[0], neck[1] + 3], phase + Math.PI);
  const mid = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

  const limbs = (l, a, tone) => [
    [[hip, l.knee, l.ankle], 6, tone.skin],
    [[hip, mid(hip, l.knee, 0.72)], 8.5, tone.shorts],
    [[l.ankle, l.toe], 5.5, tone.shoe],
    [[[neck[0], neck[1] + 3], a.elbow, a.hand], 5, tone.skin],
  ];
  const parts = [
    ...limbs(far, farArm, colors.far),
    [[hip, neck], 12, colors.shirt],
    ...limbs(near, nearArm, colors.near),
  ];
  const line = (pts, width, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p)); ctx.stroke();
  };
  const disc = (r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(...head, r, 0, 7); ctx.fill(); };

  ctx.lineCap = ctx.lineJoin = 'round';
  parts.forEach(([p, width]) => line(p, width + 5, colors.halo)); // outline keeps the figure clear of the map
  disc(9.8, colors.halo);
  parts.forEach(([p, width, c]) => line(p, width, c));
  disc(7.3, colors.near.skin);
  ctx.fillStyle = colors.near.shorts; // cap
  ctx.beginPath(); ctx.arc(head[0], head[1] - 0.8, 7.5, Math.PI, 0); ctx.fill();
  line([[head[0] + 4, head[1] - 1.6], [head[0] + 11, head[1] - 1]], 2.6, colors.near.shorts);
  ctx.restore();
}
