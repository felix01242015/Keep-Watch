// ---------------------------------------------------------------------------
// Math + geometry helpers
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function angleLerp(a, b, t) {
  let diff = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + diff * t;
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  let t = abLenSq > 0 ? (apx * abx + apy * aby) / abLenSq : 0;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return dist(px, py, cx, cy);
}

function distanceToPath(path, x, y) {
  let min = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = pointSegmentDistance(x, y, path[i].x, path[i].y, path[i + 1].x, path[i + 1].y);
    if (d < min) min = d;
  }
  return min;
}

function pathTotalLength(path) {
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    total += dist(path[i].x, path[i].y, path[i + 1].x, path[i + 1].y);
  }
  return total;
}

// Returns {x, y, angle} for a distance `d` travelled along the polyline path.
function pointAtDistance(path, d) {
  let remaining = d;
  for (let i = 0; i < path.length - 1; i++) {
    const segLen = dist(path[i].x, path[i].y, path[i + 1].x, path[i + 1].y);
    if (remaining <= segLen || i === path.length - 2) {
      const t = segLen === 0 ? 0 : clamp(remaining / segLen, 0, 1);
      const x = lerp(path[i].x, path[i + 1].x, t);
      const y = lerp(path[i].y, path[i + 1].y, t);
      const angle = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
      return { x, y, angle };
    }
    remaining -= segLen;
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y, angle: 0 };
}

function roundRect(ctx, x, y, w, h, r) {
  if (typeof r === "number") r = { tl: r, tr: r, br: r, bl: r };
  ctx.beginPath();
  ctx.moveTo(x + r.tl, y);
  ctx.lineTo(x + w - r.tr, y);
  ctx.arcTo(x + w, y, x + w, y + r.tr, r.tr);
  ctx.lineTo(x + w, y + h - r.br);
  ctx.arcTo(x + w, y + h, x + w - r.br, y + h, r.br);
  ctx.lineTo(x + r.bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - r.bl, r.bl);
  ctx.lineTo(x, y + r.tl);
  ctx.arcTo(x, y, x + r.tl, y, r.tl);
  ctx.closePath();
}

function pointInRect(px, py, rx, ry, rw, rh) {
  return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
}

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const bigint = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

let __idCounter = 1;
function nextId() {
  return __idCounter++;
}
