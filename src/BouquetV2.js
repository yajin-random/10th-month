// bouquet.js — procedural point-cloud bouquet (no dependencies).
//
// Layout follows lily_bouquet.py: every flower grows out of ONE shared "dome"
// centre just under the wrap opening, so the heads sit low and tight in the
// paper instead of floating on tall stems:
//   - 9 stargazer lilies on two rings (3 steep + 6 shallow) at radius 1.8
//   - ~25 roses packed into the gaps between lilies at radius 1.6
//   - a leaf shell (radius 1.56) + 26 outward blades closing the remaining holes
//   - a two-layer crumpled paper cone, ribbon band and bow
// Stems are short and hidden inside the cone.

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const rad = (d) => (d * Math.PI) / 180;

export const DOME = [0, -0.45, 0];

// ---- tunables ------------------------------------------------------------
const LILY_RINGS = [
  [3, 27, 30], // count, polar angle from vertical (deg), twist (deg)
  [6, 70, 0],
];
const LILY_LENGTH = 1.22;
const PETAL_WIDTH = 0.33;
const SEPAL_WIDTH = 0.22;
const ROSE_SIZE = 0.40;
const ROSE_CREAM_RATIO = 0.4;
const LEAF_COUNT = 26;
const PAPER_GRAIN = 1.5;

// ---- palette (0-255) -----------------------------------------------------
const LILY_WHITE = [255, 242, 248], LILY_PINK = [250, 98, 168], LILY_DEEP = [214, 14, 100];
const LILY_SPOT = [122, 0, 44], LILY_THROAT = [190, 216, 84];
const FILAMENT = [224, 226, 172], ANTHER = [190, 78, 20], STIGMA = [170, 84, 124];
const ROSE_PINK = [244, 150, 150], ROSE_PINK_DARK = [168, 56, 84];
const ROSE_CREAM = [250, 230, 188], ROSE_CREAM_DARK = [190, 140, 96];
const LEAF_LIGHT = [112, 170, 80], LEAF_DARK = [16, 50, 28];
const PAPER_LIGHT = [246, 164, 184], PAPER_DARK = [150, 62, 92];
const RIBBON_LIGHT = [255, 236, 226], RIBBON_DARK = [176, 120, 124];

// ---- tiny math kit ---------------------------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / Math.max(len(a), 1e-9));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}

function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.normal = () => {
    let u = 0;
    while (u === 0) u = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * next());
  };
  return next;
}

const direction = (polar, az) => [Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az)];

function flowerFrame(axis, spin) {
  const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const side = norm(cross(ref, axis));
  const other = cross(side, axis);
  const c = Math.cos(spin), s = Math.sin(spin);
  return [add(mul(side, c), mul(other, s)), axis, sub(mul(other, c), mul(side, s))];
}
// local (x,y,z) -> world direction, rows of frame are basis vectors
const toWorld = (l, F) => [
  l[0] * F[0][0] + l[1] * F[1][0] + l[2] * F[2][0],
  l[0] * F[0][1] + l[1] * F[1][1] + l[2] * F[2][1],
  l[0] * F[0][2] + l[1] * F[1][2] + l[2] * F[2][2],
];

function bezier(p, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t;
    const w = [u * u * u, 3 * t * u * u, 3 * t * t * u, t * t * t];
    out.push([0, 1, 2].map((k) => w[0] * p[0][k] + w[1] * p[1][k] + w[2] * p[2][k] + w[3] * p[3][k]));
  }
  return out;
}
const pathLength = (p) => p.slice(1).reduce((s, q, i) => s + len(sub(q, p[i])), 0);
function resample(path, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (path.length - 1);
    const i0 = Math.floor(f), i1 = Math.min(path.length - 1, i0 + 1), t = f - i0;
    out.push(add(mul(path[i0], 1 - t), mul(path[i1], t)));
  }
  return out;
}
function gradient1(arr) {
  const n = arr.length;
  return arr.map((_, i) =>
    i === 0 ? sub(arr[1], arr[0]) : i === n - 1 ? sub(arr[n - 1], arr[n - 2]) : mul(sub(arr[i + 1], arr[i - 1]), 0.5)
  );
}
function sheetNormals(grid) {
  const R = grid.length, C = grid[0].length;
  const gi = grid.map((_, i) =>
    grid[i].map((_, j) =>
      i === 0 ? sub(grid[1][j], grid[0][j]) : i === R - 1 ? sub(grid[R - 1][j], grid[R - 2][j]) : mul(sub(grid[i + 1][j], grid[i - 1][j]), 0.5)
    )
  );
  return grid.map((row, i) =>
    row.map((_, j) => {
      const a = gi[i][j];
      const b = j === 0 ? sub(row[1], row[0]) : j === C - 1 ? sub(row[C - 1], row[C - 2]) : mul(sub(row[j + 1], row[j - 1]), 0.5);
      return norm(cross(a, b));
    })
  );
}
const spreadOrder = (i, j) => (i * 0.7548776662 + j * 0.569840291) % 1;
const hash2 = (i, j) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(j + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- point store ------------------------------------------------------------
class Cloud {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.s = []; this.d = [];
    this.stage = 0;
  }
  setStage(stage) { this.stage = stage; }
  add(pos, nrm, col, size = 1) {
    this.p.push(pos[0], pos[1], pos[2]);
    this.n.push(nrm[0], nrm[1], nrm[2]);
    this.c.push(col[0] / 255, col[1] / 255, col[2] / 255);
    this.s.push(size);
    const local = clamp((pos[1] + 5.4) / 7.9, 0, 1);
    this.d.push(clamp(this.stage + local * 0.12, 0, 1));
  }
  sheet(grid, colors, size, keep) {
    const N = sheetNormals(grid);
    for (let i = 0; i < grid.length; i++)
      for (let j = 0; j < grid[i].length; j++) if (!keep || keep(i, j)) this.add(grid[i][j], N[i][j], colors[i][j], size);
  }
  tube(path, radius, spacing, color, size = 1) {
    const n = Math.max(3, Math.floor(pathLength(path) / spacing));
    const center = resample(path, n);
    const prof = Array.isArray(radius) ? radius : [radius];
    const rmax = Math.max(...prof);
    const m = Math.max(6, Math.floor((TAU * rmax) / spacing));
    const tan = gradient1(center).map(norm);
    for (let i = 0; i < n; i++) {
      const r = interp(i / (n - 1), prof.map((_, k) => k / Math.max(1, prof.length - 1)), prof);
      const side = norm(cross(tan[i], [0.31, 0.22, 0.92]));
      const up = cross(side, tan[i]);
      for (let j = 0; j < m; j++) {
        const a = (TAU * j) / m;
        const nr = add(mul(side, Math.cos(a)), mul(up, Math.sin(a)));
        this.add(add(center[i], mul(nr, r)), nr, color, size);
      }
    }
  }
}

// ---- layout -------------------------------------------------------------------
function arrange(rand) {
  const lilies = [];
  for (const [count, polar, turn] of LILY_RINGS)
    for (let k = 0; k < count; k++)
      lilies.push(direction(rad(polar + rand.range(-3, 3)), (TAU * k) / count + rad(turn + rand.range(-4, 4))));

  const roses = [];
  const floor = Math.cos(rad(93));
  const spots = [];
  while (spots.length < 9000) {
    const v = norm([rand.normal(), rand.normal(), rand.normal()]);
    if (v[1] > floor) spots.push(v);
  }
  for (const spot of spots) {
    if (lilies.some((l) => dot(spot, l) >= Math.cos(0.33))) continue;
    if (roses.every((o) => dot(spot, o) < Math.cos(0.44))) roses.push(spot);
  }
  return { lilies, roses };
}

// ---- wrap -------------------------------------------------------------------------
function buildPaper(cloud, sp) {
  const stops = [0, 0.1, 0.16, 0.5, 0.78, 1.0, 1.2];
  const radii = [0.95, 0.42, 0.36, 1.34, 2.16, 2.76, 3.18];
  const heights = [-5.15, -4.42, -4.1, -2.1, -0.8, 0.02, 0.52];
  const g = sp * PAPER_GRAIN;
  [[5, 0.2, 0], [6, 0.75, 0.09]].forEach(([corners, turn, gap], layer) => {
    const na = Math.floor((TAU * 2.5) / g), ns = Math.floor(6.4 / g);
    const grid = [], colors = [], radiusAt = [];
    for (let i = 0; i < ns; i++) {
      const s = i / (ns - 1);
      const row = [], crow = [], rrow = [];
      for (let j = 0; j < na; j++) {
        const a = (TAU * j) / na;
        const wedge = Math.abs(((((a / TAU) * corners + turn) % 1) * 2) - 1);
        const q = s * (0.84 + (0.25 - 0.05 * layer) * Math.pow(wedge, 1.2));
        const fold = Math.sin(a * corners * 3 + 1.4 * layer) + 0.5 * Math.sin(a * corners * 5 + 2.0);
        let r = interp(q, stops, radii) + gap * smooth(0.2, 0.8, q);
        r *= 1 + 0.04 * fold * smooth(0.02, 0.35, q) * (1 - 0.45 * q) + 0.05 * fold * smooth(0.12, 0.0, q);
        const y = interp(q, stops, heights) - 0.1 * layer * smooth(0.3, 0.9, q);
        row.push([r * Math.sin(a), y, r * Math.cos(a)]);
        const tone = 0.62 + 0.1 * fold + 0.22 * smooth(0.35, 1, s) - 0.45 * Math.exp(-(((q - 0.14) / 0.06) ** 2));
        let col = mixc(PAPER_DARK, PAPER_LIGHT, clamp(tone, 0, 1));
        col = mixc(col, [255, 226, 232], 0.75 * smooth(0.975, 0.99, s));
        crow.push(col);
        rrow.push(r);
      }
      grid.push(row); colors.push(crow); radiusAt.push(rrow);
    }
    cloud.sheet(grid, colors, 1.1, (i, j) => hash2(i + layer * 977, j) < (1.15 * radiusAt[i][j]) / 2.9);
  });
}

function buildRibbon(cloud, sp) {
  const na = Math.floor((TAU * 0.5) / sp), nh = Math.max(6, Math.floor(0.34 / sp));
  const grid = [], colors = [];
  for (let i = 0; i < nh; i++) {
    const h = -1 + (2 * i) / (nh - 1);
    const row = [], crow = [];
    for (let j = 0; j < na; j++) {
      const a = (TAU * j) / na, r = 0.44 + 0.03 * Math.cos(h * 2.5);
      row.push([r * Math.sin(a), -4.22 + 0.17 * h, r * Math.cos(a)]);
      crow.push(mixc(RIBBON_DARK, RIBBON_LIGHT, 0.8 + 0.2 * Math.sin(h * 9)));
    }
    grid.push(row); colors.push(crow);
  }
  cloud.sheet(grid, colors, 1.0);

  const front = [0, -4.2, 0.52];
  for (const sign of [-1, 1]) {
    const loop = bezier([[0, 0, 0], [sign * 0.85, 0.8, 0.16], [sign * 1.45, -0.25, 0.2], [0, 0, 0.1]], 60);
    const tail = bezier([[0, 0, 0.05], [sign * 0.2, -0.35, 0.22], [sign * 0.28, -0.75, 0.2], [sign * 0.62, -1.22, 0.3]], 40);
    for (const [path, width, isLoop] of [[loop, 0.17, true], [tail, 0.13, false]]) {
      const n = Math.max(4, Math.floor(pathLength(path) / sp));
      const center = resample(path, n);
      const tan = gradient1(center);
      const nv = Math.max(6, Math.floor((2 * width) / sp));
      const g2 = [], c2 = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const flat = norm(cross(tan[i], [0, 0, 1]));
        const across = norm(add(mul(flat, 0.75), [0, 0, 0.66]));
        const pinch = isLoop ? smooth(1.0, 0.7, t) : 1;
        const w = width * (0.35 + 0.65 * smooth(0, 0.3, t) * pinch);
        const row = [], crow = [];
        for (let j = 0; j < nv; j++) {
          const v = -1 + (2 * j) / (nv - 1);
          row.push(add(add(front, center[i]), mul(across, w * v)));
          crow.push(mixc(RIBBON_DARK, RIBBON_LIGHT, clamp(0.55 + 0.45 * Math.abs(v) + 0.2 * Math.sin(5 * t), 0, 1)));
        }
        g2.push(row); c2.push(crow);
      }
      cloud.sheet(g2, c2, 1.0);
    }
  }
  const rand = makeRng(1);
  for (let i = 0; i < 260; i++) {
    const b = norm([rand.normal(), rand.normal(), rand.normal()]);
    cloud.add([front[0] + b[0] * 0.13, front[1] + b[1] * 0.15, front[2] + 0.08 + b[2] * 0.11], b, RIBBON_LIGHT, 1.0);
  }
}

// ---- foliage ----------------------------------------------------------------------
function buildLeaves(cloud, rand, sp, roseDirs, lilyDirs) {
  const count = Math.floor((TAU * 2 * 1.56 * 1.56) / Math.pow(1.1 * sp, 2));
  for (let idx = 0; idx < count; idx++) {
    const h = 1 - (2 * (idx + 0.5)) / count;
    const ring = Math.sqrt(1 - h * h), turn = GOLDEN * idx;
    const az = Math.atan2(Math.sin(turn), Math.cos(turn));
    const lowerEdge = -0.58 + 0.11 * Math.sin(az * 3.0 + 0.7) + 0.055 * Math.sin(az * 7.0 - 1.2);
    if (h <= lowerEdge) continue;
    const edgeFade = smooth(lowerEdge, lowerEdge + 0.2, h);
    if (hash2(idx, 181) > edgeFade) continue;
    const d = [ring * Math.sin(turn), h, ring * Math.cos(turn)];
    if (roseDirs.some((r) => dot(d, r) > Math.cos(0.2))) continue;
    const polar = Math.acos(h), leafAz = Math.atan2(d[0], d[2]);
    const tone = 0.28 + 0.22 * Math.sin(9 * leafAz + 14 * polar) * Math.sin(17 * polar - 4 * leafAz);
    cloud.add(add(DOME, mul(d, 1.56)), d, shade(mixc(LEAF_DARK, LEAF_LIGHT, tone), 0.8), 1.1);
  }
  for (let k = 0; k < LEAF_COUNT; k++) {
    const az = (TAU * (k + rand.range(-0.3, 0.3))) / LEAF_COUNT;
    const axis = direction(rad(rand.range(58, 86)), az);
    if (lilyDirs.some((l) => dot(l, axis) > Math.cos(0.36))) continue;
    let side = norm(cross(axis, [0, 1, 0]));
    side = norm(add(side, mul(cross(axis, side), rand.range(-0.5, 0.5))));
    const back = cross(side, axis);
    const length = rand.range(0.95, 1.25), width = rand.range(0.13, 0.19);
    const ns = Math.max(8, Math.floor(length / sp)), nv = Math.max(5, Math.floor((2 * width) / sp));
    const jitter = rand.range(-0.1, 0.1);
    const grid = [], colors = [];
    for (let i = 0; i < ns; i++) {
      const s = i / (ns - 1), w = width * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 0.8)), 0), 0.8);
      const row = [], crow = [];
      for (let j = 0; j < nv; j++) {
        const v = -1 + (2 * j) / (nv - 1);
        row.push(add(add(add(DOME, mul(axis, 1.45 + length * s)), mul(side, w * v)), mul(back, 0.22 * s * s + 0.05 * Math.abs(v))));
        const tone = clamp(0.35 + 0.45 * s - 0.35 * Math.exp(-((v / 0.22) ** 2)) + jitter, 0, 1);
        crow.push(mixc(LEAF_DARK, LEAF_LIGHT, tone));
      }
      grid.push(row); colors.push(crow);
    }
    cloud.sheet(grid, colors, 1.0);
  }
}

// ---- roses ------------------------------------------------------------------------
function buildRose(cloud, axis, light, dark, spin, sp, lilyDirs) {
  const F = flowerFrame(axis, spin);
  const origin = add(DOME, mul(axis, 1.6));
  const petals = 16;
  for (let k = 0; k < petals; k++) {
    const q = k / (petals - 1);
    const reach = ROSE_SIZE * (0.95 + 0.22 * q);
    const span = 1.35 - 0.5 * q;
    const ns = Math.max(6, Math.floor((0.75 * reach) / sp));
    const nu = Math.max(6, Math.floor((2 * span * ROSE_SIZE * (0.25 + 0.75 * q)) / sp));
    const lean = rad(3 + 62 * Math.pow(q, 1.15));
    const grid = [], colors = [];
    for (let i = 0; i < ns; i++) {
      const s = 0.25 + (0.75 * i) / (ns - 1);
      const curl = 0.55 * q * smooth(0.62, 1.0, s);
      const row = [], crow = [];
      for (let j = 0; j < nu; j++) {
        const u = -1 + (2 * j) / (nu - 1);
        const edge = 1 - 0.2 * Math.pow(Math.abs(u), 2.6);
        let radius = 0.035 + 0.11 * q + reach * s * edge * Math.sin(lean) * 0.8 + 0.11 * curl;
        radius += 0.03 * u * (1 - 0.4 * q);
        const height = reach * s * edge * Math.cos(lean) * (1 - 0.12 * q) - 0.09 * curl + 0.06 * (1 - q);
        const angle = GOLDEN * k + u * span;
        const pos = add(origin, toWorld([radius * Math.cos(angle), height, radius * Math.sin(angle)], F));
        const tone = smooth(0.62, 1.0, s) * (0.85 + 0.15 * q) + 0.08 * Math.sin(k * 2.1);
        let col = mixc(dark, light, clamp(tone, 0, 1));
        let cover = -1;
        const dir = norm(sub(pos, DOME));
        for (const l of lilyDirs) cover = Math.max(cover, dot(dir, l));
        col = shade(col, 1 - 0.18 * smooth(Math.cos(0.5), Math.cos(0.18), cover));
        col = shade(col, 1 - 0.30 * smooth(0.7, 1.22, radius / ROSE_SIZE));
        row.push(pos); crow.push(col);
      }
      grid.push(row); colors.push(crow);
    }
    cloud.sheet(grid, colors, 1.0);
  }
}

// ---- lilies -----------------------------------------------------------------------
function makeCurves() {
  const STEPS = 320;
  const knots = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
  const opened = [[22, 38, 56, 76, 108, 158], [26, 43, 64, 88, 124, 176]]; // petals, sepals (fully bloomed)
  const step = LILY_LENGTH / STEPS;
  return opened.map((angles) => {
    const sin = new Float32Array(STEPS + 1), cos = new Float32Array(STEPS + 1);
    const r = new Float32Array(STEPS + 1), h = new Float32Array(STEPS + 1);
    let cr = 0.05, ch = 0;
    for (let i = 0; i <= STEPS; i++) {
      const th = rad(interp(i / STEPS, knots, angles));
      sin[i] = Math.sin(th); cos[i] = Math.cos(th);
      cr += sin[i] * step; ch += cos[i] * step;
      r[i] = Math.max(cr, 0.01); h[i] = ch;
    }
    return { STEPS, sin, cos, r, h };
  });
}

function petalColor(s, v) {
  const edge = 0.8 + 0.06 * Math.sin(23 * s + 2.0 * Math.sign(v)) - 0.22 * smooth(0.55, 1.0, s);
  const blush = smooth(edge + 0.14, edge - 0.4, Math.abs(v)) * (0.25 + 0.75 * smooth(1.04, 0.62, s));
  let c = mixc(LILY_WHITE, LILY_PINK, blush);
  const heart = Math.exp(-Math.pow(v / (0.46 - 0.22 * s), 2)) * smooth(1.02, 0.5, s);
  c = mixc(c, LILY_DEEP, 0.8 * heart);
  const vein = 0.5 + 0.5 * Math.cos(v * 30 * (1 - 0.15 * s));
  c = mixc(c, LILY_DEEP, 0.2 * Math.pow(vein, 3) * blush);
  c = mixc(c, LILY_WHITE, 0.28 * Math.exp(-Math.pow(v / 0.055, 2)) * smooth(0.95, 0.6, s));
  const nectar = smooth(0.3, 0.12, s) * Math.exp(-Math.pow(v / 0.3, 2));
  c = mixc(c, LILY_WHITE, 0.55 * smooth(0.26, 0.1, s));
  c = mixc(c, LILY_THROAT, nectar);
  return shade(c, 0.6 + 0.4 * smooth(0, 0.2, s));
}

function buildStamenKit(sp) {
  const kit = new Cloud();
  const up = [0, 1, 0];
  for (let k = 0; k < 7; k++) {
    const angle = (TAU * (k + 0.5)) / 6, pistil = k === 6;
    const out = [Math.cos(angle), 0, Math.sin(angle)];
    const reach = pistil ? 0.9 : 0.72, spread = pistil ? 0.14 : 0.46;
    const P = (a, b) => add(mul(up, reach * a), mul(out, b * spread));
    const path = bezier([mul(up, 0.05), P(0.4, 0.17), P(0.8, 0.38), P(1, 1)], 24);
    kit.tube(path, pistil ? [0.022, 0.018, 0.02] : [0.018, 0.013, 0.009], sp * 0.8, FILAMENT, 0.9);
    const tip = path[path.length - 1];
    if (pistil) {
      const rand = makeRng(2);
      for (let i = 0; i < 160; i++) {
        const b = norm([rand.normal(), rand.normal(), rand.normal()]);
        const lobe = 1 + 0.22 * Math.cos(3 * Math.atan2(b[2], b[0]));
        kit.add(add(tip, [b[0] * 0.058 * lobe, b[1] * 0.035 * lobe, b[2] * 0.058 * lobe]), b, STIGMA, 0.9);
      }
    } else {
      const tangent = cross(up, out);
      const bar = [];
      for (let i = 0; i < 14; i++) {
        const a = -1 + (2 * i) / 13;
        bar.push(sub(add(tip, mul(tangent, 0.1 * a)), mul(up, 0.03 * a * a)));
      }
      kit.tube(bar, [0.016, 0.036, 0.04, 0.036, 0.016], sp * 0.7, ANTHER, 0.95);
    }
  }
  return kit;
}

function buildLilies(cloud, rand, axes, sp) {
  const curves = makeCurves();
  const kit = buildStamenKit(sp * 1.35);
  const sizes = [];
  axes.forEach((axis) => {
    const F = flowerFrame(axis, rand.range(0, TAU));
    const origin = add(DOME, mul(axis, 1.8));
    const size = rand.range(1.12, 1.24);
    sizes.push(size);

    for (let k = 0; k < 6; k++) {
      const kind = k % 2, width = kind ? SEPAL_WIDTH : PETAL_WIDTH;
      const curve = curves[kind];
      const wp = rand.range(0, TAU);
      const phi = (TAU * k) / 6, cp = Math.cos(phi), sph = Math.sin(phi);
      const ns = Math.floor(LILY_LENGTH / sp), nv = Math.max(7, Math.floor((2 * width) / sp));
      const nf = kind ? 30 : 46;
      const fs = [], fv = [], fz = [];
      for (let f = 0; f < nf; f++) {
        fs.push(0.16 + 0.48 * Math.pow(rand(), 0.9));
        fv.push(rand.range(-0.7, 0.7));
        fz.push(rand.range(0.01, 0.018));
      }
      for (let i = 0; i < ns; i++) {
        const s = i / (ns - 1);
        const shape = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * s, 0.95)), 0), 0.8);
        const idx = Math.round(s * curve.STEPS);
        const sn = curve.sin[idx], cs = curve.cos[idx];
        for (let j = 0; j < nv; j++) {
          const v = -1 + (2 * j) / (nv - 1);
          const wave = 17 * s + wp + 1.2 * Math.sign(v);
          let lift = (0.17 * v * v - 0.055 * Math.exp(-Math.pow(v / 0.16, 2))) * shape * (width / 0.29);
          lift += 0.05 * Math.sin(wave) * Math.pow(Math.abs(v), 2.5) * shape;
          let tiltV = -(0.8 * v + 0.55 * Math.sign(v) * Math.exp(-Math.pow((Math.abs(v) - 0.12) / 0.14, 2)) + 0.1 * Math.sin(v * 30) * (1 - v * v));
          let tiltS = -0.48 * Math.cos(wave) * Math.pow(Math.abs(v), 2.5);
          let col = petalColor(s, v);
          // freckles: raised dark dots
          let peak = 0, bi = 0, bds = 0, bdv = 0;
          for (let f = 0; f < nf; f++) {
            const ds = ((s - fs[f]) * LILY_LENGTH) / 1.5, dv = (v - fv[f]) * width;
            const bump = Math.exp(-(ds * ds + dv * dv) / (fz[f] * fz[f]));
            if (bump > peak) { peak = bump; bi = f; bds = ds; bdv = dv; }
          }
          if (peak > 0.002) {
            lift += 0.014 * peak;
            tiltV += (0.9 * peak * bdv) / fz[bi];
            tiltS += (0.9 * peak * bds) / fz[bi];
            col = mixc(col, LILY_SPOT, 0.92 * Math.min(1.25 * peak, 1));
          }
          const across = v * shape * width;
          const radial = curve.r[idx] - lift * cs, height = curve.h[idx] + lift * sn;
          const local = [radial * cp - across * sph, height, radial * sph + across * cp];
          const pos = add(origin, toWorld(mul(local, size), F));
          const nr = tiltS * sn - cs, nh = sn + tiltS * cs;
          const nrm = norm(toWorld([nr * cp - tiltV * sph, nh, nr * sph + tiltV * cp], F));
          cloud.add(pos, nrm, col, 1.0);
        }
      }
    }
    // stamens + pistil
    for (let i = 0; i < kit.s.length; i++) {
      const lp = [kit.p[i * 3], kit.p[i * 3 + 1], kit.p[i * 3 + 2]];
      const ln = [kit.n[i * 3], kit.n[i * 3 + 1], kit.n[i * 3 + 2]];
      cloud.add(add(origin, toWorld(mul(lp, size), F)), toWorld(ln, F), [kit.c[i * 3] * 255, kit.c[i * 3 + 1] * 255, kit.c[i * 3 + 2] * 255], kit.s[i]);
    }
    // short stem, tucked inside the wrap
    const stem = bezier([add(origin, mul(axis, -0.1)), add(DOME, mul(axis, 0.9)), [axis[0] * 0.3, -2.6, axis[2] * 0.3], [0, -4.0, 0]], 60);
    cloud.tube(stem, 0.035, sp * 1.4, shade(LEAF_LIGHT, 0.6), 0.9);
  });
  return sizes;
}

// ---- public -----------------------------------------------------------------------
export function buildBouquet({ spacing, tier = 'medium', seed = 4 } = {}) {
  spacing ??= tier === 'low' ? 0.052 : tier === 'high' ? 0.032 : 0.040;
  const rand = makeRng(seed);
  const { lilies, roses } = arrange(rand);
  const cloud = new Cloud();

  // Reveal order is independent of draw order, so the bouquet's appearance
  // stays identical while the animation builds inward flowers outward.
  cloud.setStage(0.80); buildPaper(cloud, spacing);
  cloud.setStage(0.64); buildRibbon(cloud, spacing * 0.9);
  cloud.setStage(0.45); buildLeaves(cloud, rand, spacing, roses, lilies);
  cloud.setStage(0.25);
  for (const axis of roses) {
    const cream = rand() < ROSE_CREAM_RATIO;
    buildRose(cloud, axis, cream ? ROSE_CREAM : ROSE_PINK, cream ? ROSE_CREAM_DARK : ROSE_PINK_DARK, rand.range(0, TAU), spacing * 1.1, lilies);
  }
  cloud.setStage(0.04); buildLilies(cloud, rand, lilies, spacing);

  const count = cloud.s.length;
  const seeds = new Float32Array(count * 3);
  const sr = makeRng(77);
  for (let i = 0; i < seeds.length; i++) seeds[i] = sr();
  return {
    count,
    roseCount: roses.length,
    lilyCount: lilies.length,
    position: new Float32Array(cloud.p),
    normal: new Float32Array(cloud.n),
    color: new Float32Array(cloud.c),
    size: new Float32Array(cloud.s),
    delay: new Float32Array(cloud.d),
    seed: seeds,
  };
}
