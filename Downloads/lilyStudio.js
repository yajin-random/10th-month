// lilyStudio.js — Stage 1 viewer: ONE lily, so the flower can be judged on its own
// before it is multiplied into a bouquet. Served by Vite at /lily.html.
//
// Rendering: one shared BufferGeometry drawn twice.
//   pass 1 "core": opaque, depth-written, lit beads (gives real occlusion, so
//                  front petals hide back petals instead of mushing together).
//   pass 2 "halo": additive, depth-tested, soft glow (the stardust shimmer).
// Lighting is computed in the vertex shader from a per-particle normal.

import * as THREE from 'three';
import { LilyFlower } from './LilyFlower.js';

const TIERS = {
  low: { points: 5500, pixelRatio: 1 },
  medium: { points: 10000, pixelRatio: 1.5 },
  high: { points: 16000, pixelRatio: 2 },
};
const ORDER = ['low', 'medium', 'high'];
const FOV = 32;
const DEBUG = new URLSearchParams(location.search).has('debug');

const vertexShader = /* glsl */ `
  uniform float uScale, uSize, uHalo;
  attribute vec3 aNormal, aColor;
  attribute float aSize, aRole, aSeed;
  varying vec3 vColor;
  varying float vLit, vRim, vRole, vSeed;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * aNormal);
    vec3 V = normalize(-mv.xyz);
    float key  = abs(dot(n, normalize(vec3(-0.45, 0.62, 0.64))));
    float fill = abs(dot(n, normalize(vec3( 0.60,-0.20, 0.50))));
    float lit = 0.40 + 0.62 * key + 0.18 * fill;
    // petals are translucent: the outer face stays luminous and a little paler
    float petalish = (aRole < 1.5 || (aRole > 5.5 && aRole < 6.5)) ? 1.0 : 0.0;
    float back = (1.0 - smoothstep(-0.35, 0.15, dot(n, V))) * petalish;
    lit = mix(lit, max(lit, 0.88), 0.75 * back);
    float peak = clamp(max(aColor.r, max(aColor.g, aColor.b)), 0.6, 1.0);
    vColor = mix(aColor, vec3(1.0, 0.87, 0.91) * peak, 0.5 * back);
    vLit = lit;
    vRim = pow(1.0 - abs(dot(n, V)), 2.2);
    vRole = aRole; vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uSize * mix(1.0, 3.4, uHalo) * uScale / -mv.z, 1.0, 96.0);
  }
`;

const coreFragment = /* glsl */ `
  uniform float uTime;
  varying vec3 vColor;
  varying float vLit, vRim, vRole, vSeed;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float bead = 1.0 - 0.38 * d * d;
    float spec = pow(max(0.0, 1.0 - length(q - vec2(-0.14, -0.14)) * 3.2), 2.0);
    float tw = (vRole > 3.5 && vRole < 4.5) ? 0.75 + 0.5 * sin(uTime * 2.6 + vSeed * 60.0) : 1.0;
    vec3 col = vColor * vLit * bead * tw + vColor * vRim * 0.45 + vec3(1.0, 0.95, 0.97) * spec * 0.20;
    gl_FragColor = vec4(min(col, vec3(1.15)), 1.0);
  }
`;

const haloFragment = /* glsl */ `
  uniform float uTime;
  varying vec3 vColor;
  varying float vLit, vRim, vRole, vSeed;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    // glow weight per role: petal, rim, filament, anther, pollen, stem, spot, pistil
    float w = vRole < 0.5 ? 0.04 : vRole < 1.5 ? 0.12 : vRole < 2.5 ? 0.08 : vRole < 3.5 ? 0.25
            : vRole < 4.5 ? 0.90 : vRole < 5.5 ? 0.02 : vRole < 6.5 ? 0.02 : 0.08;
    float tw = (vRole > 3.5 && vRole < 4.5) ? 0.75 + 0.5 * sin(uTime * 2.6 + vSeed * 60.0) : 1.0;
    gl_FragColor = vec4(vColor * (0.9 + 0.6 * vRim) * tw, exp(-d * d * 3.2) * w * 0.16);
  }
`;

// ------------------------------- scene setup ---------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setClearColor(0x020202, 1);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
const pivot = new THREE.Group();          // yaw/pitch happen here, around the flower's heart
pivot.rotation.order = 'YXZ';
const holder = new THREE.Group();
holder.position.set(0, -0.15, 0);
pivot.add(holder);
scene.add(pivot);

const shared = { uTime: { value: 0 }, uScale: { value: 1 }, uSize: { value: 0.8 } };
const coreMat = new THREE.ShaderMaterial({
  uniforms: { ...shared, uHalo: { value: 0 } },
  vertexShader, fragmentShader: coreFragment,
});
const haloMat = new THREE.ShaderMaterial({
  uniforms: { ...shared, uHalo: { value: 1 } },
  vertexShader, fragmentShader: haloFragment,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});

let tier = matchMedia('(pointer: coarse)').matches ? 'low' : 'medium';
let lily = null, geometry = null, core = null, halo = null;
let bloom = 0, manual = false, bloomStart = performance.now() + 400;

function disposeLily() {
  if (core) holder.remove(core);
  if (halo) holder.remove(halo);
  geometry?.dispose();
  core = halo = geometry = lily = null;
}

function buildLily() {
  disposeLily();
  lily = new LilyFlower({ points: TIERS[tier].points, seed: 7, bloom });
  geometry = new THREE.BufferGeometry();
  const dyn = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', dyn(lily.pos, 3));
  geometry.setAttribute('aNormal', dyn(lily.nrm, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(lily.col, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(lily.size, 1));
  geometry.setAttribute('aRole', new THREE.BufferAttribute(lily.role, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(lily.seed, 1));
  core = new THREE.Points(geometry, coreMat);
  halo = new THREE.Points(geometry, haloMat);
  halo.renderOrder = 1;
  core.frustumCulled = halo.frustumCulled = false; // positions change every bloom step
  holder.add(core, halo);
  resize();
}

// ------------------------------- interaction ---------------------------------
let yaw = 0.35, pitch = 0.95, targetYaw = yaw, targetPitch = pitch;
let fitDist = 6, dist = 6, targetDist = 6, lastTouch = 0;
const pointers = new Map();
let pinch = 0;

const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  lastTouch = performance.now();
});
el.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  lastTouch = performance.now();
  if (pointers.size === 1) {
    targetYaw += (e.clientX - prev[0]) * 0.006;
    targetPitch = THREE.MathUtils.clamp(targetPitch + (e.clientY - prev[1]) * 0.005, 0.05, 1.45);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch > 0) targetDist = THREE.MathUtils.clamp(targetDist * (pinch / d), fitDist * 0.5, fitDist * 1.7);
    pinch = d;
  }
});
const release = (e) => { pointers.delete(e.pointerId); pinch = 0; };
el.addEventListener('pointerup', release);
el.addEventListener('pointercancel', release);
el.addEventListener('wheel', (e) => {
  targetDist = THREE.MathUtils.clamp(targetDist * Math.exp(e.deltaY * 0.001), fitDist * 0.5, fitDist * 1.7);
}, { passive: true });

// ---------------------------------- UI ---------------------------------------
const slider = document.getElementById('bloom');
const stat = document.getElementById('stat');
slider.addEventListener('input', () => { manual = true; bloom = +slider.value; });
document.getElementById('replay').addEventListener('click', () => { manual = false; bloom = 0; bloomStart = performance.now() + 200; });
const qButtons = [...document.querySelectorAll('[data-q]')];
const syncButtons = () => qButtons.forEach((b) => b.classList.toggle('on', b.dataset.q === tier));
qButtons.forEach((b) => b.addEventListener('click', () => { tier = b.dataset.q; syncButtons(); resize(); buildLily(); }));
syncButtons();

// --------------------------------- resize ------------------------------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, TIERS[tier].pixelRatio));
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
  shared.uScale.value = buf.y / (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2));
  const prevFit = fitDist;
  fitDist = (1.45 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2)) / Math.min(1, camera.aspect);
  targetDist = (targetDist / prevFit) * fitDist; dist = (dist / prevFit) * fitDist;
}
addEventListener('resize', resize);

// --------------------------------- loop --------------------------------------
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let raf = 0, last = performance.now(), slow = 0, frames = 0, fpsClock = last, fps = 60;

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  shared.uTime.value = now * 0.001;

  if (!manual) {
    bloom = ease(THREE.MathUtils.clamp((now - bloomStart) / 4200, 0, 1));
    slider.value = bloom;
  }
  if (lily.bloom !== bloom) {
    lily.setBloom(bloom);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aNormal.needsUpdate = true;
  }

  // gentle idle sway once the flower is open and nobody is touching it
  if (pointers.size === 0 && bloom > 0.95 && now - lastTouch > 2500) targetYaw += dt * 0.12;
  yaw += (targetYaw - yaw) * 0.1;
  pitch += (targetPitch - pitch) * 0.1;
  dist += (targetDist - dist) * 0.1;
  pivot.rotation.set(pitch, yaw, 0);
  camera.position.set(0, 0, dist);

  renderer.render(scene, camera);

  // adaptive quality: step DOWN if frames stay slow (never auto-upgrade; avoids flapping)
  frames++;
  if (now - fpsClock > 1000) {
    fps = (frames * 1000) / (now - fpsClock);
    frames = 0; fpsClock = now;
    slow = fps < 28 ? slow + 1 : 0;
    if (slow >= 2 && tier !== 'low') { tier = ORDER[ORDER.indexOf(tier) - 1]; slow = 0; syncButtons(); buildLily(); }
    if (DEBUG) stat.textContent = `${fps.toFixed(0)} fps\n${tier}  ${lily.count} particles`;
  }
}

buildLily();
raf = requestAnimationFrame(frame);

function dispose() {
  cancelAnimationFrame(raf);
  removeEventListener('resize', resize);
  disposeLily();
  coreMat.dispose(); haloMat.dispose();
  renderer.dispose();
  renderer.domElement.remove();
}
import.meta.hot?.dispose(dispose);
