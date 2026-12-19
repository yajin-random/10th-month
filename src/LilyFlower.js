// LilyFlower.js
// -----------------------------------------------------------------------------
// Procedural particle stargazer lily. Pure JS: no THREE dependency, so it can be
// unit-tested in Node and reused for every flower in the bouquet.
//
// Construction (adapted from the reference scripts, rewritten for typed arrays):
//   * 6 tepals: 3 broad inner petals + 3 narrower outer sepals, alternating.
//   * Each tepal is swept along a bending profile curve θ(s): nearly closed at
//     bloom=0, strongly reflexed (tips curling back) at bloom=1.
//   * Cross-section is cupped with a central groove, rippled margins and a
//     slightly wavy outline.
//   * Particles are sampled with uniform AREA density (stratified jitter), plus
//     a bright rim line, raised dark spots, 6 stamens with rust anthers, a
//     3-lobed pistil, drifting pollen and a short stem.
//   * Every particle stores a surface normal so the shader can light it, which
//     is what makes the form read as 3D instead of a flat glowing cloud.
//
// Usage:
//   const lily = new LilyFlower({ points: 9000, seed: 7 });
//   lily.setBloom(1);                 // rewrites lily.pos / lily.nrm in place
//   // static attributes: lily.col, lily.size, lily.role, lily.seed, lily.delay
//   // Particles are ordered by importance, so geometry.setDrawRange(0, k)
//   // thins the flower evenly while keeping stamens, rim and stem.
// -----------------------------------------------------------------------------

const TAU = Math.PI * 2;

export const ROLE = { PETAL: 0, RIM: 1, FILAMENT: 2, ANTHER: 3, POLLEN: 4, STEM: 5, SPOT: 6, PISTIL: 7 };
export const LILY_LENGTH = 1.15; // petal arc length in world units

const L = LILY_LENGTH;
const STEPS = 160;

// Palette authored in display space: blush / rose / pale white + champagne gold.
export const PALETTE = {
  white: [1.0, 0.93, 0.95],
  blush: [0.98, 0.70, 0.80],
  rose: [0.93, 0.40, 0.62],
  deep: [0.78, 0.16, 0.42],
  spot: [0.50, 0.05, 0.20],
  throat: [0.97, 0.85, 0.55],
  green: [0.66, 0.78, 0.42],
  filament: [0.93, 0.84, 0.60],
  anther: [0.74, 0.43, 0.25],
  pistil: [0.98, 0.80, 0.80],
  pollen: [1.0, 0.84, 0.46],
  stem: [0.30, 0.55, 0.33],
};

// kind 0 = inner petal, kind 1 = outer sepal. `open` = tangent angle (deg from the
// flower axis) at 6 evenly spaced stations from base to tip when fully open.
const KINDS = [
  { width: 0.335, cup: 0.17, ruffle: 0.055, open: [22, 36, 54, 74, 104, 142] },
  { width: 0.235, cup: 0.15, ruffle: 0.030, open: [26, 44, 66, 90, 122, 162] },
];
const CLOSED = [24, 14, 4, -4, -10, -15];

// ------------------------------- helpers -------------------------------------
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixTo = (o, a, b, t) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; };

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared geometry helpers used by Bouquet.js.
export { makeRng, gaussFrom, bezier, tube, clamp, lerp, smooth, mixTo, vsub, vadd, vmul, vlen, vnorm, vcross };
const gaussFrom = (rng) => () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(TAU * rng());

function interp(vals, s) {
  const n = vals.length - 1;
  const x = clamp(s, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return lerp(vals[i], vals[i + 1], x - i);
}

// Width profile: narrow claw at the base, widest near s≈.45, pointed tip.
const shapeOf = (s) => Math.pow(Math.max(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * s, 0.95)), 0), 0.8);

const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function bezier(p, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([0, 1, 2].map((k) => a * p[0][k] + b * p[1][k] + c * p[2][k] + d * p[3][k]));
  }
  return out;
}

// Dense point sampling on the surface of a tube following `path`.
function tube(path, radiusAt, spacing, rng) {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + vlen(vsub(path[i], path[i - 1])));
  const total = cum[cum.length - 1];
  const rings = Math.max(2, Math.round(total / spacing));
  const out = [];
  let seg = 0;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, d = t * total;
    while (seg < path.length - 2 && cum[seg + 1] < d) seg++;
    const f = clamp((d - cum[seg]) / Math.max(cum[seg + 1] - cum[seg], 1e-9), 0, 1);
    const p = vadd(path[seg], vmul(vsub(path[seg + 1], path[seg]), f));
    const tan = vnorm(vsub(path[seg + 1], path[seg]));
    const ref = Math.abs(tan[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const u = vnorm(vcross(tan, ref)), w = vcross(tan, u);
    const r = radiusAt(t);
    const m = Math.max(3, Math.round((TAU * r) / spacing));
    const ph = rng() * TAU;
    for (let q = 0; q < m; q++) {
      const a = ph + (TAU * q) / m;
      const n = [u[0] * Math.cos(a) + w[0] * Math.sin(a), u[1] * Math.cos(a) + w[1] * Math.sin(a), u[2] * Math.cos(a) + w[2] * Math.sin(a)];
      out.push({ p: vadd(p, vmul(n, r)), n, t });
    }
  }
  return out;
}

// ----------------------------- petal surface ---------------------------------
const _A = [0, 0], _B = [0, 0];

// Returns [across, lift] for a point (s along the petal, v across, -1..1).
function surface(cfg, ph, ph2, s, v, out) {
  const sh = shapeOf(s), av = Math.abs(v);
  const wave = 17 * s + ph + 1.2 * Math.sign(v);
  out[1] =
    (cfg.cup * v * v - 0.055 * Math.exp(-((v / 0.16) ** 2))) * sh * (cfg.width / 0.29) +
    cfg.ruffle * Math.sin(wave) * Math.pow(av, 2.5) * sh;
  out[0] = v * sh * cfg.width * (1 + 0.05 * Math.sin(13 * s + ph2) * av ** 3);
  return out;
}

// Normal in the petal frame (T, N0, Z) from finite differences of the surface.
function petalNormal(cfg, ph, ph2, s, v, out) {
  const ds = 0.004, dv = 0.02;
  const s0 = Math.max(0, s - ds), s1 = Math.min(1, s + ds);
  const v0 = Math.max(-1, v - dv), v1 = Math.min(1, v + dv);
  surface(cfg, ph, ph2, s0, v, _A); surface(cfg, ph, ph2, s1, v, _B);
  const c = clamp((_B[0] - _A[0]) / ((s1 - s0) * L), -4, 4);
  const ls = clamp((_B[1] - _A[1]) / ((s1 - s0) * L), -4, 4);
  surface(cfg, ph, ph2, s, v0, _A); surface(cfg, ph, ph2, s, v1, _B);
  const a = (_B[0] - _A[0]) / (v1 - v0);
  const lv = (_B[1] - _A[1]) / (v1 - v0);
  const nN = a, nT = c * lv - ls * a, nZ = -lv;
  const l = Math.hypot(nN, nT, nZ) || 1;
  out[0] = nN / l; out[1] = nT / l; out[2] = nZ / l;
  return out;
}
const _N = [0, 0, 0];

// Colour of the petal surface at (s, v).
const _c = [0, 0, 0];
function petalColor(out, s, v, kind) {
  const P = PALETTE, a = Math.abs(v);
  const margin = Math.max(smooth(0.60, 1.0, a), 0.9 * smooth(0.78, 1.0, s));
  mixTo(out, P.blush, P.rose, 0.38 * (1 - margin));
  mixTo(out, out, P.white, 0.88 * margin);
  const heart = Math.exp(-((v / (0.50 - 0.22 * s)) ** 2)) * smooth(1.02, 0.40, s);
  mixTo(out, out, P.deep, (kind === 0 ? 0.58 : 0.46) * heart);
  const vein = Math.pow(0.5 + 0.5 * Math.cos(v * 28 * (1 - 0.15 * s)), 4) * (1 - margin) * smooth(0.10, 0.30, s) * smooth(1.0, 0.60, s);
  mixTo(out, out, P.deep, 0.22 * vein);
  const rib = Math.exp(-((v / 0.05) ** 2)) * smooth(0.95, 0.50, s);
  mixTo(out, out, P.white, 0.22 * rib);
  // glowing champagne throat with a hint of green at the very heart
  const throat = smooth(0.34, 0.10, s) * (1 - 0.55 * smooth(0.30, 0.85, a));
  mixTo(out, out, P.throat, 0.92 * throat);
  mixTo(out, out, P.green, 0.55 * smooth(0.12, 0.02, s) * Math.exp(-((v / 0.30) ** 2)));
  return out;
}

// ------------------------------ curves / pose --------------------------------
function makeCurves(bloom) {
  return KINDS.map((k) => {
    const sin = new Float32Array(STEPS + 1), cos = new Float32Array(STEPS + 1);
    const r = new Float32Array(STEPS + 1), h = new Float32Array(STEPS + 1);
    let rr = 0.05, hh = 0;
    const step = L / STEPS;
    for (let i = 0; i <= STEPS; i++) {
      const s = i / STEPS;
      const th = (lerp(interp(CLOSED, s), interp(k.open, s), bloom) * Math.PI) / 180;
      const sn = Math.sin(th), cs = Math.cos(th);
      rr += sn * step; hh += cs * step;
      sin[i] = sn; cos[i] = cs; r[i] = Math.max(rr, 0.01); h[i] = hh;
    }
    return { sin, cos, r, h };
  });
}

// ------------------------------- builder -------------------------------------
class Builder {
  constructor() {
    this.col = []; this.size = []; this.role = []; this.key = []; this.delay = []; this.seed = [];
    this.type = []; // 0 petal (posed per bloom), 1 stamen group (grows with bloom), 2 static
    this.tf = [];   // petal template: s, across, lift, phi, kind, nN, nT, nZ
    this.lc = [];   // local pos + normal for type 1 / 2
  }
  get n() { return this.type.length; }
  _common(role, col, size, key, delay, seed, type) {
    this.col.push(col[0], col[1], col[2]);
    this.size.push(size); this.role.push(role); this.key.push(key); this.delay.push(delay); this.seed.push(seed); this.type.push(type);
  }
  petal(role, col, size, key, delay, seed, t) {
    this._common(role, col, size, key, delay, seed, 0);
    this.tf.push(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7]);
    this.lc.push(0, 0, 0, 0, 0, 0);
  }
  local(type, role, col, size, key, delay, seed, p, n) {
    this._common(role, col, size, key, delay, seed, type);
    this.tf.push(0, 0, 0, 0, 0, 0, 0, 0);
    this.lc.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  }
}

function estimateArea() {
  let a = 0;
  for (const k of KINDS) {
    let sum = 0;
    for (let i = 0; i < 200; i++) sum += 2 * k.width * shapeOf((i + 0.5) / 200);
    a += 3 * (sum / 200) * L;
  }
  return a;
}

function buildPetal(B, k, spacing, rng, gauss) {
  const kind = k % 2, cfg = KINDS[kind];
  const phi = (TAU * k) / 6 + (rng() - 0.5) * 0.1;
  const ph = rng() * TAU, ph2 = rng() * TAU;
  const kindDelay = 0.012 * k;
  const col = [0, 0, 0];

  // raised dark spots (papillae), concentrated along the heart of the petal
  const nSpots = kind === 0 ? 28 : 18;
  const spots = [];
  for (let i = 0; i < nSpots; i++) {
    spots.push({ s: 0.14 + 0.50 * Math.pow(rng(), 0.9), v: (rng() < 0.5 ? -1 : 1) * Math.pow(rng(), 1.3) * 0.72, r: 0.011 + 0.010 * rng() });
  }
  const spotAt = (s, v) => {
    let peak = 0;
    for (const sp of spots) {
      const ds = (s - sp.s) * L, dv = (v - sp.v) * cfg.width * shapeOf(sp.s);
      peak = Math.max(peak, Math.exp(-(ds * ds + dv * dv) / (sp.r * sp.r)));
    }
    return peak;
  };

  const emit = (s, v, role, sizeMul, keyScale, extraLift, forceSpot) => {
    surface(cfg, ph, ph2, s, v, _A);
    petalNormal(cfg, ph, ph2, s, v, _N);
    petalColor(col, s, v, kind);
    const peak = forceSpot ? 1 : spotAt(s, v);
    if (peak > 0.02) mixTo(col, col, PALETTE.spot, 0.92 * Math.min(1.25 * peak, 1));
    if (role === ROLE.RIM) mixTo(col, col, PALETTE.white, 0.35);
    const j = 0.9 + 0.2 * rng();
    const c = [col[0] * j, col[1] * j, col[2] * j];
    const lift = _A[1] + extraLift + 0.012 * peak + (rng() - 0.5) * 0.010;
    const r = peak > 0.35 && role === ROLE.PETAL ? ROLE.SPOT : role;
    B.petal(r, c, spacing * sizeMul * (0.85 + 0.4 * rng()), rng() * keyScale, 0.20 + 0.36 * s + kindDelay + 0.04 * rng(), rng(),
      [s, _A[0], lift, phi, kind, _N[0], _N[1], _N[2]]);
  };

  // body: uniform-area stratified sampling
  const ns = Math.ceil(L / spacing);
  for (let i = 0; i < ns; i++) {
    const rows = cfg.width * 2 * shapeOf((i + 0.5) / ns) / spacing;
    const nv = Math.floor(rows + rng());
    for (let j = 0; j < nv; j++) emit((i + rng()) / ns, -1 + (2 * (j + rng())) / Math.max(nv, 1), ROLE.PETAL, 1.5, 1, 0, false);
  }
  // luminous rim
  const ne = Math.ceil((L * 1.05) / (spacing * 0.9));
  for (const side of [-1, 1]) for (let i = 0; i < ne; i++) emit((i + rng()) / ne, side * (1 - 0.015 * rng()), ROLE.RIM, 1.1, 0.6, 0, false);
  // spot clusters so freckles survive the sampling resolution
  for (const sp of spots) {
    const sigS = (sp.r * 0.6) / L, sigV = (sp.r * 0.6) / (cfg.width * shapeOf(sp.s) + 1e-3);
    for (let i = 0; i < 3; i++) emit(clamp(sp.s + gauss() * sigS, 0.05, 0.98), clamp(sp.v + gauss() * sigV, -0.95, 0.95), ROLE.SPOT, 1.0, 0.5, 0.010, true);
  }
}

function buildStamens(B, spacing, rng, gauss) {
  const up = [0, 1, 0];
  const grid = spacing;
  for (let k = 0; k < 7; k++) {
    const pistil = k === 6;
    const ang = (TAU * (k + 0.5)) / 6 + (rng() - 0.5) * 0.3;
    const out = [Math.cos(ang), 0, Math.sin(ang)];
    const reach = pistil ? 0.86 : 0.70 * (0.92 + 0.13 * rng());
    const spread = pistil ? 0.12 : 0.40 * (0.85 + 0.25 * rng());
    const path = bezier([
      [0, 0.05, 0],
      vadd(vmul(up, reach * 0.45), vmul(out, spread * 0.15)),
      vadd(vmul(up, reach * 0.85), vmul(out, spread * 0.55)),
      vadd(vmul(up, reach * 0.98), vmul(out, spread)),
    ], 24);
    const rad = pistil ? (t) => 0.016 + 0.005 * t : (t) => 0.011 - 0.004 * t;
    const base = pistil ? PALETTE.pistil : PALETTE.filament;
    for (const { p, n, t } of tube(path, rad, grid * 1.0, rng)) {
      const j = 0.9 + 0.2 * rng();
      B.local(1, pistil ? ROLE.PISTIL : ROLE.FILAMENT, [base[0] * j, base[1] * j, base[2] * j], grid * 1.2, 0.25 * rng(), 0.55 + 0.1 * rng(), rng(), p, n);
    }
    const tip = path[path.length - 1];
    if (pistil) {
      // three-lobed stigma
      for (let i = 0; i < 260; i++) {
        const y = 1 - (2 * (i + 0.5)) / 260, rr = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
        const nrm = [Math.cos(a) * rr, y, Math.sin(a) * rr];
        const lobes = 1 + 0.22 * Math.cos(3 * Math.atan2(nrm[2], nrm[0]));
        const p = [tip[0] + nrm[0] * 0.045 * lobes, tip[1] + nrm[1] * 0.030 * lobes, tip[2] + nrm[2] * 0.045 * lobes];
        const j = 0.9 + 0.2 * rng();
        B.local(1, ROLE.PISTIL, [0.98 * j, 0.78 * j, 0.74 * j], grid * 1.2, 0.2 * rng(), 0.6 + 0.08 * rng(), rng(), p, nrm);
      }
    } else {
      // versatile (T-shaped) anther lying across the filament tip
      const side = vnorm(vcross(up, out));
      const tangent = vnorm(vsub(tip, path[path.length - 4]));
      const dir = vnorm(vadd(side, vmul(tangent, 0.35)));
      const bar = [];
      for (let i = 0; i < 14; i++) bar.push(vadd(tip, vmul(dir, (i / 13 - 0.5) * 0.20)));
      for (const { p, n } of tube(bar, (t) => 0.012 + 0.028 * Math.pow(Math.sin(Math.PI * t), 0.7), grid * 0.7, rng)) {
        const dust = 0.15 + 0.35 * rng();
        const c = [lerp(PALETTE.anther[0], PALETTE.pollen[0], dust), lerp(PALETTE.anther[1], PALETTE.pollen[1], dust), lerp(PALETTE.anther[2], PALETTE.pollen[2], dust)];
        B.local(1, ROLE.ANTHER, c, grid * 1.3, 0.2 * rng(), 0.58 + 0.08 * rng(), rng(), p, n);
      }
      // pollen specks clinging to and drifting from the anther
      for (let i = 0; i < 26; i++) {
        const p = [tip[0] + gauss() * 0.07, tip[1] - Math.abs(gauss()) * 0.07, tip[2] + gauss() * 0.07];
        B.local(1, ROLE.POLLEN, PALETTE.pollen, grid * 0.9, 0.35 * rng(), 0.70 + 0.08 * rng(), rng(), p, [0, 1, 0]);
      }
    }
  }
}

function buildStem(B, spacing, rng) {
  const path = bezier([[0, 0.02, 0], [0.0, -0.40, 0.0], [0.05, -0.90, 0.03], [0.13, -1.50, 0.07]], 30);
  const rad = (t) => (t < 0.07 ? 0.034 : 0.024);
  for (const { p, n, t } of tube(path, rad, spacing, rng)) {
    const j = 0.78 + 0.4 * rng();
    const c = [PALETTE.stem[0] * j, PALETTE.stem[1] * j, PALETTE.stem[2] * j];
    B.local(2, ROLE.STEM, c, spacing * 1.2, 0.2 * rng(), 0.04 + 0.16 * t, rng(), p, n);
  }
}

function generate(spacing, seed, withStem) {
  const rng = makeRng(seed), gauss = gaussFrom(rng);
  const B = new Builder();
  for (let k = 0; k < 6; k++) buildPetal(B, k, spacing, rng, gauss);
  buildStamens(B, spacing, rng, gauss);
  if (withStem) buildStem(B, spacing * 1.5, rng);
  return B;
}

// ------------------------------- public class --------------------------------
export class LilyFlower {
  constructor({ points = 9000, seed = 7, stem = true, bloom = 1 } = {}) {
    let spacing = Math.sqrt(estimateArea() / (points * 0.62));
    let B = generate(spacing, seed, stem);
    if (Math.abs(B.n / points - 1) > 0.06) {
      spacing *= Math.sqrt(B.n / points);
      B = generate(spacing, seed, stem);
    }
    const n = (this.count = B.n);
    this.spacing = spacing;

    // reorder by importance key so setDrawRange(0, k) thins evenly
    const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => B.key[a] - B.key[b]);
    const f32 = (src, stride) => {
      const out = new Float32Array(n * stride);
      for (let i = 0; i < n; i++) for (let k = 0; k < stride; k++) out[i * stride + k] = src[order[i] * stride + k];
      return out;
    };
    this.col = f32(B.col, 3);
    this.size = f32(B.size, 1);
    this.role = f32(B.role, 1);
    this.delay = f32(B.delay, 1);
    this.seed = f32(B.seed, 1);
    this._type = Uint8Array.from(order, (i) => B.type[i]);
    this._tf = f32(B.tf, 8);
    this._lc = f32(B.lc, 6);
    this.pos = new Float32Array(n * 3);
    this.nrm = new Float32Array(n * 3);
    this.bloom = -1;
    this.setBloom(bloom);
  }

  // Re-poses every particle for the given bloom (0 = closed bud, 1 = fully open).
  setBloom(bloom) {
    const b = clamp(bloom, 0, 1);
    if (b === this.bloom) return;
    this.bloom = b;
    const C = makeCurves(b);
    const grow = 0.35 + 0.65 * b, g2 = grow * grow, acs = 0.55 + 0.45 * b;
    const { pos, nrm, _type: type, _tf: tf, _lc: lc } = this;
    for (let i = 0; i < this.count; i++) {
      const t = type[i], i3 = i * 3;
      if (t === 0) {
        const o = i * 8;
        const s = tf[o], across = tf[o + 1] * acs, lift = tf[o + 2], phi = tf[o + 3], cu = C[tf[o + 4]];
        const f = s * STEPS, i0 = Math.min(STEPS - 1, Math.floor(f)), w = f - i0;
        const sn = lerp(cu.sin[i0], cu.sin[i0 + 1], w), cs = lerp(cu.cos[i0], cu.cos[i0 + 1], w);
        const r = lerp(cu.r[i0], cu.r[i0 + 1], w), h = lerp(cu.h[i0], cu.h[i0 + 1], w);
        const radial = r - lift * cs, height = h + lift * sn;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        pos[i3] = radial * cp - across * sp; pos[i3 + 1] = height; pos[i3 + 2] = radial * sp + across * cp;
        const nN = tf[o + 5], nT = tf[o + 6], nZ = tf[o + 7];
        const nx = -nN * cs + nT * sn, ny = nN * sn + nT * cs;
        nrm[i3] = nx * cp - nZ * sp; nrm[i3 + 1] = ny; nrm[i3 + 2] = nx * sp + nZ * cp;
      } else {
        const o = i * 6;
        if (t === 1) { pos[i3] = lc[o] * g2; pos[i3 + 1] = lc[o + 1] * grow; pos[i3 + 2] = lc[o + 2] * g2; }
        else if (this._staticDone) continue; // stem never moves: written on the first pose only
        else { pos[i3] = lc[o]; pos[i3 + 1] = lc[o + 1]; pos[i3 + 2] = lc[o + 2]; }
        nrm[i3] = lc[o + 3]; nrm[i3 + 1] = lc[o + 4]; nrm[i3 + 2] = lc[o + 5];
      }
    }
    this._staticDone = true;
  }
}
