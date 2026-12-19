// Bouquet.js — builds the whole hand-tied bouquet as particles (pure JS, no THREE).
//
// Composition (modelled on the reference bouquet script):
//   * lilies sit on a dome, each facing OUTWARD along its own axis, at different
//     sizes and bloom stages (one crown, a ring of open flowers, two half-open ones)
//   * stems converge on a single neck point and vanish into the wrapping
//   * a shell of dark greenery plus lance leaves fills the gaps behind the flowers
//   * a two-layer dusty-pink paper funnel with folded, flared rims
//   * a champagne ribbon band with a bow
//
// Each lily is its own LilyFlower (own seed, so no two are identical) because its
// bloom is animated on the CPU; everything else is one static particle set.

import {
  LilyFlower, ROLE as LILY_ROLE, PALETTE, makeRng, gaussFrom, bezier, tube,
  clamp, lerp, smooth, vsub, vadd, vmul, vlen, vnorm, vcross,
} from './LilyFlower.js';

const TAU = Math.PI * 2;
export const ROLE = { ...LILY_ROLE, LEAF: 8, PAPER: 9, RIBBON: 10, SHELL: 11 };

export const PIVOT = [0, -1.4, 0];             // bouquet rotates around this point
export const EXTENT = { halfW: 3.5, top: 2.5, bottom: -5.3 };
export const TIERS = {
  low: { lily: 3800, stat: 14000, pixelRatio: 1 },
  medium: { lily: 7600, stat: 30000, pixelRatio: 1.5 },
  high: { lily: 11500, stat: 46000, pixelRatio: 2 },
};

const DOME = [0, -0.45, 0];
const R = 1.58;                                // tighter dome radius keeps the crown compact
const NECK = [0, -4.2, 0];
const WRAP_CLEARANCE = 0.60;                   // small but visible clearance above the paper rim

// polar/azimuth in degrees; bloom = final bloom stage
const LAYOUT = [
  { polar: 0, az: 0, scale: 1.0, bloom: 1.0, baseY: 1.12, clearance: 0.88 },
  { polar: 50, az: 20, scale: 0.97, bloom: 1.0, baseY: 0.88, clearance: 0.74 },
  { polar: 54, az: 110, scale: 1.0, bloom: 0.95, baseY: 0.80, clearance: 0.69 },
  { polar: 48, az: 200, scale: 0.95, bloom: 1.0, baseY: 0.84, clearance: 0.76 },
  { polar: 56, az: 290, scale: 0.98, bloom: 0.9, baseY: 0.82, clearance: 0.70 },
  { polar: 84, az: 65, scale: 0.88, bloom: 0.55, baseY: 0.72, clearance: 0.63 },
  { polar: 86, az: 245, scale: 0.84, bloom: 0.3, baseY: 0.66, clearance: 0.60 },
  // Compact lower-bloom filler heads keep the center reading as tulip buds.
  { polar: 68, az: 330, scale: 0.62, bloom: 0.34, baseY: 0.75, clearance: 0.65 },
  { polar: 72, az: 145, scale: 0.58, bloom: 0.30, baseY: 0.68, clearance: 0.62 },
  { polar: 70, az: 225, scale: 0.60, bloom: 0.38, baseY: 0.72, clearance: 0.64 },
];

const C = {
  leafDark: [0.07, 0.20, 0.13], leafLight: [0.46, 0.66, 0.42],
  paperDark: [0.55, 0.26, 0.37], paperLight: [0.91, 0.64, 0.70], paperRim: [1.0, 0.90, 0.92],
  ribLight: [1.0, 0.90, 0.76], ribDark: [0.68, 0.50, 0.42],
};

const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const dir = (polar, az) => [Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az)];
function interpK(stops, vals, x) {
  if (x <= stops[0]) return vals[0];
  for (let i = 1; i < stops.length; i++) if (x <= stops[i]) return lerp(vals[i - 1], vals[i], (x - stops[i - 1]) / (stops[i] - stops[i - 1]));
  return vals[vals.length - 1];
}

// column-major 4x4: local +Y -> axis, uniform scale, translation
function frameMatrix(axis, spin, scale, pos) {
  const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const side = vnorm(vcross(ref, axis)), other = vcross(side, axis);
  const c = Math.cos(spin), s = Math.sin(spin);
  const x = vadd(vmul(side, c), vmul(other, s)), z = vadd(vmul(other, c), vmul(side, -s));
  return Float32Array.from([
    x[0] * scale, x[1] * scale, x[2] * scale, 0,
    axis[0] * scale, axis[1] * scale, axis[2] * scale, 0,
    z[0] * scale, z[1] * scale, z[2] * scale, 0,
    pos[0], pos[1], pos[2], 1,
  ]);
}

function liftFlowerAboveWrap(flower, matrix, clearance = WRAP_CLEARANCE) {
  let minY = Infinity;
  for (let i = 1; i < flower.pos.length; i += 3) {
    const x = flower.pos[i - 1], y = flower.pos[i], z = flower.pos[i + 1];
    minY = Math.min(minY, matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]);
  }
  if (minY < clearance) matrix[13] += clearance - minY;
}

class StaticSet {
  constructor() { this.pos = []; this.nrm = []; this.col = []; this.size = []; this.role = []; this.delay = []; this.seed = []; }
  add(role, p, n, c, size, delay, seed) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]);
    this.size.push(size); this.role.push(role); this.delay.push(delay); this.seed.push(seed);
  }
  get count() { return this.size.length; }
}

// Generic parametric sheet sampler: fn(s,v) with s in 0..1, v in -1..1
function sheet(S, rng, o) {
  for (let i = 0; i < o.ns; i++) for (let j = 0; j < o.nv; j++) {
    const s = (i + rng()) / o.ns, v = -1 + (2 * (j + rng())) / o.nv;
    const p = o.fn(s, v);
    const a = o.fn(Math.min(1, s + 0.01), v), b = o.fn(Math.max(0, s - 0.01), v);
    const c = o.fn(s, Math.min(1, v + 0.02)), d = o.fn(s, Math.max(-1, v - 0.02));
    const n = vnorm(vcross(vsub(a, b), vsub(c, d)));
    S.add(o.role, p, n, o.color(s, v), o.size * (0.85 + 0.4 * rng()), o.delay(s, v), rng());
  }
}

// Re-generate with a corrected spacing until the particle count is near the target.
function fit(target, guess, gen) {
  let sp = guess, S = gen(sp);
  for (let k = 0; k < 2 && Math.abs(S.count / target - 1) > 0.1; k++) { sp *= Math.sqrt(Math.max(S.count, 1) / target); S = gen(sp); }
  return S;
}

// ------------------------------- paper ---------------------------------------
const P_STOPS = [0, 0.10, 0.16, 0.50, 0.78, 1.0, 1.2];
const P_RADII = [0.95, 0.42, 0.36, 1.34, 2.16, 2.76, 3.18];
const P_HEIGHTS = [-5.15, -4.42, -4.10, -2.10, -0.80, 0.02, 0.52];
const P_LAYERS = [{ corners: 5, turn: 0.2, gap: 0 }, { corners: 6, turn: 0.75, gap: 0.09 }];

function paperAt(layer, a, s) {
  const { corners, turn, gap } = P_LAYERS[layer];
  const wedge = Math.abs((((a / TAU) * corners + turn) % 1) * 2 - 1);
  const q = s * (0.84 + (0.25 - 0.05 * layer) * Math.pow(wedge, 1.2));
  const fold = Math.sin(a * corners * 3 + 1.4 * layer) + 0.5 * Math.sin(a * corners * 5 + 2.0);
  let r = interpK(P_STOPS, P_RADII, q) + gap * smooth(0.2, 0.8, q);
  r *= 1 + 0.040 * fold * smooth(0.02, 0.35, q) * (1 - 0.45 * q) + 0.05 * fold * smooth(0.12, 0.0, q);
  const y = interpK(P_STOPS, P_HEIGHTS, q) - 0.10 * layer * smooth(0.3, 0.9, q);
  return { p: [r * Math.sin(a), y, r * Math.cos(a)], q, fold };
}

function buildPaper(spacing, seed) {
  const rng = makeRng(seed), S = new StaticSet();
  for (let layer = 0; layer < 2; layer++) {
    const rows = Math.ceil(6.6 / spacing);
    for (let i = 0; i < rows; i++) {
      const s = (i + rng()) / rows;
      const rMean = interpK(P_STOPS, P_RADII, s);
      const n = Math.floor((TAU * rMean) / spacing + rng());
      for (let j = 0; j < n; j++) {
        const a = ((j + rng()) / n) * TAU;
        const { p, q, fold } = paperAt(layer, a, s);
        const pa = paperAt(layer, a + 0.01, s).p, pb = paperAt(layer, a - 0.01, s).p;
        const ps = paperAt(layer, a, Math.min(1, s + 0.01)).p, pm = paperAt(layer, a, Math.max(0, s - 0.01)).p;
        const nrm = vnorm(vcross(vsub(pa, pb), vsub(ps, pm)));
        const tone = clamp(0.62 + 0.10 * fold + 0.22 * smooth(0.35, 1.0, s) - 0.45 * Math.exp(-(((q - 0.14) / 0.06) ** 2)), 0, 1);
        let col = mixc(C.paperDark, C.paperLight, tone);
        col = mixc(col, C.paperRim, 0.7 * smooth(0.96, 0.99, s));
        const j2 = 0.9 + 0.2 * rng();
        S.add(ROLE.PAPER, p, nrm, [col[0] * j2, col[1] * j2, col[2] * j2], spacing * 1.25 * (0.85 + 0.4 * rng()), 0.04 + 0.40 * s, rng());
      }
    }
    // luminous lip: a dense line of pale particles along the rim
    const nrim = Math.ceil((TAU * 3.0) / (spacing * 0.55));
    for (let j = 0; j < nrim; j++) {
      const a = ((j + rng()) / nrim) * TAU, { p } = paperAt(layer, a, 1 - 0.01 * rng());
      const out = vnorm([p[0], 0.3, p[2]]);
      S.add(ROLE.PAPER, p, out, mixc(C.paperRim, C.paperLight, 0.25 * rng()), spacing * 0.8, 0.44 + 0.04 * rng(), rng());
    }
  }
  return S;
}

// ------------------------------- leaves & shell ------------------------------
function buildLeaves(spacing, seed, axes) {
  const rng = makeRng(seed), S = new StaticSet(), N = 48;
  for (let k = 0; k < N; k++) {
    const az = (TAU * (k + (rng() - 0.5) * 0.6)) / N, polar = ((58 + 28 * rng()) * Math.PI) / 180;
    const axis = dir(polar, az);
    if (axes.some((a) => a[0] * axis[0] + a[1] * axis[1] + a[2] * axis[2] > Math.cos(0.40))) continue;
    let side = vnorm(vcross(axis, [0, 1, 0]));
    side = vnorm(vadd(side, vmul(vcross(axis, side), (rng() - 0.5))));
    const back = vcross(side, axis);
    const len = 0.95 + 0.72 * rng(), width = 0.18 + 0.09 * rng(), jit = (rng() - 0.5) * 0.2;
    const base = [axis[0] * (0.22 + 0.16 * rng()), 0.46 + 0.42 * rng(), axis[2] * (0.22 + 0.16 * rng())];
    const fn = (s, v) => {
      const w = width * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 0.8)), 0), 0.8);
      return vadd(vadd(vadd(base, vmul(axis, 0.16 + len * s)), vmul(side, w * v)), vmul(back, -0.35 * s * s + 0.06 * Math.abs(v)));
    };
    for (const { p, n, t } of tube([base, vadd(base, vmul(axis, 0.20))], () => 0.035, spacing, rng)) {
      const j = 0.82 + 0.28 * rng();
      S.add(ROLE.STEM, p, n, [PALETTE.stem[0] * j, PALETTE.stem[1] * j, PALETTE.stem[2] * j], spacing * 1.1, 0.34 + 0.16 * t, rng());
    }
    sheet(S, rng, {
      ns: Math.max(8, Math.ceil(len / spacing)), nv: Math.max(4, Math.ceil((2 * width) / spacing)), fn, role: ROLE.LEAF, size: spacing * 1.4,
      color: (s, v) => {
        const t = clamp(0.35 + 0.45 * s - 0.35 * Math.exp(-((v / 0.22) ** 2)) + 0.25 * Math.exp(-((v / 0.06) ** 2)) + jit, 0, 1);
        return mixc(C.leafDark, C.leafLight, t);
      },
      delay: (s) => 0.40 + 0.25 * s,
    });
  }
  return S;
}

function buildShell(spacing, seed, axes) {
  const rng = makeRng(seed), S = new StaticSet();
  const n = Math.floor((TAU * 2 * 1.5 * 1.5) / (spacing * spacing));
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    if (y < -0.37) continue;
    const rr = Math.sqrt(1 - y * y), a = i * golden;
    const d = [rr * Math.sin(a), y, rr * Math.cos(a)];
    if (axes.some((ax) => ax[0] * d[0] + ax[1] * d[1] + ax[2] * d[2] > Math.cos(0.34))) continue;
    const t = clamp(0.28 + 0.22 * Math.sin(9 * a + 14 * Math.acos(y)) * Math.sin(17 * Math.acos(y) - 4 * a), 0, 1);
    const c = mixc(C.leafDark, C.leafLight, t);
    S.add(ROLE.SHELL, vadd(DOME, vmul(d, 1.5)), d, [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], spacing * 1.2, 0.45 + 0.25 * rng(), rng());
  }
  return S;
}

// ------------------------ accent flowers & stems -----------------------------
const ACCENTS = [
  { polar: 62, az: 342, scale: 0.68, color: [0.92, 0.25, 0.38], light: [1.0, 0.64, 0.56] },
  { polar: 70, az: 28, scale: 0.58, color: [0.95, 0.46, 0.28], light: [1.0, 0.78, 0.48] },
  { polar: 73, az: 92, scale: 0.62, color: [0.65, 0.27, 0.66], light: [0.92, 0.63, 0.84] },
  { polar: 68, az: 166, scale: 0.60, color: [0.88, 0.31, 0.54], light: [1.0, 0.70, 0.66] },
  { polar: 76, az: 250, scale: 0.56, color: [0.95, 0.55, 0.27], light: [1.0, 0.82, 0.54] },
  { polar: 58, az: 18, scale: 0.48, color: [0.72, 0.22, 0.42], light: [1.0, 0.58, 0.68] },
  { polar: 64, az: 58, scale: 0.44, color: [0.90, 0.30, 0.34], light: [1.0, 0.70, 0.48] },
  { polar: 78, az: 132, scale: 0.46, color: [0.55, 0.23, 0.66], light: [0.88, 0.58, 0.90] },
  { polar: 60, az: 190, scale: 0.50, color: [0.95, 0.33, 0.48], light: [1.0, 0.72, 0.70] },
  { polar: 78, az: 214, scale: 0.43, color: [0.82, 0.25, 0.55], light: [1.0, 0.60, 0.78] },
  { polar: 63, az: 276, scale: 0.47, color: [0.96, 0.42, 0.24], light: [1.0, 0.80, 0.45] },
  { polar: 75, az: 304, scale: 0.45, color: [0.68, 0.24, 0.62], light: [0.94, 0.66, 0.88] },
  { polar: 54, az: 112, scale: 0.42, color: [0.93, 0.28, 0.43], light: [1.0, 0.66, 0.57] },
  { polar: 58, az: 232, scale: 0.44, color: [0.95, 0.48, 0.25], light: [1.0, 0.82, 0.52] },
  { polar: 72, az: 350, scale: 0.42, color: [0.78, 0.25, 0.57], light: [1.0, 0.62, 0.78] },
  // Edge accents widen the bouquet without making the crown too tall.
  { polar: 52, az: 2, scale: 0.46, color: [0.92, 0.28, 0.42], light: [1.0, 0.68, 0.60] },
  { polar: 57, az: 42, scale: 0.40, color: [0.96, 0.48, 0.25], light: [1.0, 0.82, 0.50] },
  { polar: 61, az: 78, scale: 0.43, color: [0.67, 0.24, 0.62], light: [0.94, 0.64, 0.88] },
  { polar: 55, az: 145, scale: 0.45, color: [0.88, 0.24, 0.42], light: [1.0, 0.64, 0.62] },
  { polar: 58, az: 180, scale: 0.41, color: [0.95, 0.43, 0.26], light: [1.0, 0.80, 0.50] },
  { polar: 62, az: 218, scale: 0.44, color: [0.66, 0.25, 0.64], light: [0.94, 0.66, 0.90] },
  { polar: 54, az: 285, scale: 0.42, color: [0.92, 0.27, 0.48], light: [1.0, 0.68, 0.74] },
  { polar: 58, az: 320, scale: 0.45, color: [0.96, 0.50, 0.24], light: [1.0, 0.84, 0.48] },
];

function buildTulipAccents(spacing, seed) {
  const rng = makeRng(seed), S = new StaticSet(), stems = [];
  for (let i = 0; i < ACCENTS.length; i++) {
    const a = ACCENTS[i], axis = dir((a.polar * Math.PI) / 180, (a.az * Math.PI) / 180);
    const center = vadd(DOME, vmul(axis, 1.40));
    center[1] = Math.max(center[1], WRAP_CLEARANCE + 0.02);
    const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const side = vnorm(vcross(ref, axis)), other = vcross(axis, side), scale = a.scale * 0.86;
    for (let petal = 0; petal < 6; petal++) {
      const angle = (TAU * petal) / 6 + (rng() - 0.5) * 0.08;
      const radial = vnorm(vadd(vmul(side, Math.cos(angle)), vmul(other, Math.sin(angle))));
      const tangent = vnorm(vcross(axis, radial));
      const fn = (s, v) => {
        const h = scale * (0.08 + 0.48 * s);
        const spread = scale * (0.08 + 0.28 * Math.pow(s, 0.82));
        const width = scale * (0.13 + 0.10 * s);
        const curl = scale * (0.035 + 0.07 * s) * (1 - v * v);
        return vadd(
          vadd(vadd(vadd(center, vmul(axis, h)), vmul(radial, spread + curl)), vmul(tangent, width * v)),
          vmul(axis, -scale * 0.08 * (1 - s) - scale * 0.025 * v * v),
        );
      };
      sheet(S, rng, {
        ns: Math.max(8, Math.ceil((scale * 0.62) / spacing)), nv: Math.max(5, Math.ceil((scale * 0.30) / spacing)), fn,
        role: ROLE.PETAL, size: spacing * 1.55,
        color: (s, v) => {
          const edge = 0.18 * Math.abs(v) + 0.18 * smooth(0.65, 1, s);
          return mixc(a.color, a.light, clamp(0.18 + 0.55 * s + edge, 0, 1));
        },
        delay: (s) => 0.34 + 0.22 * s,
      });
    }
    const rim = vadd(center, vmul(axis, scale * 0.52));
    for (let j = 0; j < Math.max(14, Math.floor(28 * scale)); j++) {
      const angle = (j / 28) * TAU, rr = scale * (0.10 + 0.12 * rng());
      const p = vadd(rim, vadd(vmul(side, Math.cos(angle) * rr), vmul(other, Math.sin(angle) * rr)));
      S.add(ROLE.POLLEN, p, axis, [1.0, 0.76 + 0.14 * rng(), 0.28], spacing * 1.05, 0.52 + 0.14 * rng(), rng());
    }
    stems.push({ axis, origin: center });
  }
  return { set: S, stems };
}

// ------------------------------- stems ---------------------------------------
function buildStems(spacing, seed, stemSpecs) {
  const rng = makeRng(seed), S = new StaticSet();
  stemSpecs.forEach(({ axis, origin }, i) => {
    const full = bezier([
      origin,
      vsub(origin, vmul(axis, 0.9)),
      [NECK[0] + (rng() - 0.5) * 0.5, -2.4, NECK[2] + (rng() - 0.5) * 0.5],
      NECK,
    ], 48);
    for (const { p, n, t } of tube(full, () => 0.031, spacing, rng)) {
      const j = 0.78 + 0.4 * rng();
      S.add(ROLE.STEM, p, n, [PALETTE.stem[0] * j, PALETTE.stem[1] * j, PALETTE.stem[2] * j], spacing * 1.25, 0.12 + 0.25 * t, rng());
    }
  });
  return S;
}

// ------------------------------- ribbon --------------------------------------
function buildRibbon(spacing, seed) {
  const rng = makeRng(seed), S = new StaticSet();
  const rib = (t) => mixc(C.ribDark, C.ribLight, clamp(t, 0, 1));
  const delay = () => 0.55 + 0.15 * rng();
  // band around the neck
  sheet(S, rng, {
    ns: Math.max(8, Math.ceil((TAU * 0.44) / spacing)), nv: Math.max(4, Math.ceil(0.34 / spacing)), role: ROLE.RIBBON, size: spacing * 1.4,
    fn: (s, v) => { const a = s * TAU, r = 0.44 + 0.03 * Math.cos(v * 2.5); return [r * Math.sin(a), -4.22 + 0.17 * v, r * Math.cos(a)]; },
    color: (s, v) => rib(0.8 + 0.2 * Math.sin(v * 9)), delay,
  });
  // bow: two loops, two tails, a knot
  const front = [0, -4.20, 0.52];
  for (const sign of [-1, 1]) {
    const loop = bezier([[0, 0, 0], [sign * 0.85, 0.80, 0.16], [sign * 1.45, -0.25, 0.20], [0, 0, 0.10]], 60);
    const tail = bezier([[0, 0, 0.05], [sign * 0.20, -0.35, 0.22], [sign * 0.28, -0.75, 0.20], [sign * 0.62, -1.22, 0.30]], 40);
    for (const [path, width, isLoop] of [[loop, 0.17, true], [tail, 0.13, false]]) {
      const m = path.length;
      let len = 0; for (let i = 1; i < m; i++) len += vlen(vsub(path[i], path[i - 1]));
      const across = path.map((p, i) => {
        const tg = vsub(path[Math.min(m - 1, i + 1)], path[Math.max(0, i - 1)]);
        const flat = vnorm(vcross(tg, [0, 0, 1]));
        return vnorm(vadd(vmul(flat, 0.75), [0, 0, 0.66]));
      });
      const at = (s) => { const f = s * (m - 1), i = Math.min(m - 2, Math.floor(f)); return [i, f - i]; };
      const fn = (s, v) => {
        const [i, u] = at(s);
        const c = vadd(vmul(path[i], 1 - u), vmul(path[i + 1], u)), a = vnorm(vadd(vmul(across[i], 1 - u), vmul(across[i + 1], u)));
        const w = width * (0.35 + 0.65 * smooth(0, 0.3, s) * (isLoop ? smooth(1.0, 0.7, s) : 1));
        return vadd(vadd(front, c), vmul(a, w * v));
      };
      sheet(S, rng, {
        ns: Math.max(8, Math.ceil(len / spacing)), nv: Math.max(4, Math.ceil((2 * width) / spacing)), role: ROLE.RIBBON, size: spacing * 1.4, fn,
        color: (s, v) => rib(0.55 + 0.45 * Math.abs(v) + 0.2 * Math.sin(5 * s)), delay,
      });
    }
  }
  for (let i = 0; i < 160; i++) {
    const g = [rng() - 0.5, rng() - 0.5, rng() - 0.5], n = vnorm(g);
    S.add(ROLE.RIBBON, vadd(front, [n[0] * 0.13, n[1] * 0.15, 0.08 + n[2] * 0.11]), n, C.ribLight, spacing * 1.3, delay(), rng());
  }
  return S;
}

// ------------------------------- public --------------------------------------
export function buildBouquet({ tier = 'medium', seed = 3 } = {}) {
  const cfg = TIERS[tier];
  const rng = makeRng(seed);
  const axes = LAYOUT.map((l) => dir((l.polar * Math.PI) / 180, (l.az * Math.PI) / 180));

  const lilies = LAYOUT.map((l, i) => {
    const flower = new LilyFlower({
      points: Math.round(cfg.lily * (l.bloom < 0.6 ? 0.7 : 1)), seed: 11 + i * 13, stem: false, bloom: 0,
    });
    const origin = vadd(DOME, vmul(axes[i], R));
    // Keep every flower head above the paper rim; only the stem enters the wrap.
    origin[1] = l.baseY ?? Math.max(origin[1], 0.48);
    flower.setBloom(l.bloom);
    const matrix = frameMatrix(axes[i], rng() * TAU, l.scale * 0.86, origin);
    liftFlowerAboveWrap(flower, matrix, l.clearance);
    flower.setBloom(0);
    return {
      flower, scale: l.scale, maxBloom: l.bloom,
      matrix,
      objDelay: 0.30 + 0.05 * i, bloomStart: 3.4 + 0.28 * i, bloomDur: 2.6,
    };
  });

  const accent = buildTulipAccents(Math.max(0.018, 0.028 * (7600 / cfg.lily)), seed + 7);
  const stemSpecs = lilies.map((item, i) => ({ axis: axes[i], origin: [item.matrix[12], item.matrix[13], item.matrix[14]] })).concat(accent.stems);

  const N = cfg.stat;
  const parts = [
    fit(N * 0.49, 0.05, (sp) => buildPaper(sp, seed + 1)),
    fit(N * 0.29, 0.028, (sp) => buildLeaves(sp, seed + 2, axes)),
    fit(N * 0.13, 0.032, (sp) => buildStems(sp, seed + 4, stemSpecs)),
    fit(N * 0.06, 0.03, (sp) => buildRibbon(sp, seed + 5)),
    accent.set,
  ];
  const total = parts.reduce((a, p) => a + p.count, 0);
  const stat = {
    count: total, pos: new Float32Array(total * 3), nrm: new Float32Array(total * 3), col: new Float32Array(total * 3),
    size: new Float32Array(total), role: new Float32Array(total), delay: new Float32Array(total), seed: new Float32Array(total),
  };
  let o = 0;
  for (const p of parts) {
    stat.pos.set(p.pos, o * 3); stat.nrm.set(p.nrm, o * 3); stat.col.set(p.col, o * 3);
    stat.size.set(p.size, o); stat.role.set(p.role, o); stat.delay.set(p.delay, o); stat.seed.set(p.seed, o);
    o += p.count;
  }
  return { lilies, stat, axes, parts: parts.map((p) => p.count) };
}

// bloom value for lily i at timeline time t (seconds since the formation began)
export const bloomAt = (lily, t, speed = 1) =>
  lily.maxBloom * (() => { const x = clamp((t * speed - lily.bloomStart) / lily.bloomDur, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; })();
