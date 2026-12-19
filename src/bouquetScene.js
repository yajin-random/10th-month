import * as THREE from 'three';
import { LilyFlower } from './LilyFlower.js';

const TIERS = {
  low: { points: 1800, ambient: 260, pixelRatio: 1 },
  medium: { points: 3200, ambient: 520, pixelRatio: 1.35 },
  high: { points: 5200, ambient: 900, pixelRatio: 1.5 },
};

const VERTEX = `
  uniform float uScale, uSize, uHalo, uTime, uDim, uScatter;
  attribute vec3 aNormal, aColor;
  attribute float aSize, aRole, aSeed;
  varying vec3 vColor;
  varying float vLit, vRim, vRole, vSeed;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * aNormal);
    vec3 V = normalize(-mv.xyz);
    float key = abs(dot(n, normalize(vec3(-0.45, 0.62, 0.64))));
    float fill = abs(dot(n, normalize(vec3(0.60, -0.20, 0.50))));
    float lit = 0.42 + 0.58 * key + 0.16 * fill;
    float petalish = (aRole < 1.5 || (aRole > 5.5 && aRole < 6.5)) ? 1.0 : 0.0;
    float back = (1.0 - smoothstep(-0.35, 0.15, dot(n, V))) * petalish;
    lit = mix(lit, max(lit, 0.88), 0.7 * back);
    float peak = clamp(max(aColor.r, max(aColor.g, aColor.b)), 0.6, 1.0);
    vColor = mix(aColor, vec3(1.0, 0.87, 0.91) * peak, 0.42 * back);
    vLit = lit; vRim = pow(1.0 - abs(dot(n, V)), 2.2); vRole = aRole; vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uSize * mix(1.0, 2.6, uHalo) * uScale / -mv.z, 1.0, 42.0);
  }
`;

const CORE = `
  uniform float uTime;
  varying vec3 vColor; varying float vLit, vRim, vRole, vSeed;
  void main() {
    vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0; if (d > 1.0) discard;
    float bead = 1.0 - 0.34 * d * d;
    float spec = pow(max(0.0, 1.0 - length(q - vec2(-0.14)) * 3.2), 2.0);
    float tw = (vRole > 3.5 && vRole < 4.5) ? 0.78 + 0.4 * sin(uTime * 2.6 + vSeed * 60.0) : 1.0;
    vec3 col = vColor * vLit * bead * tw + vColor * vRim * 0.34 + vec3(1.0, 0.95, 0.97) * spec * 0.16;
    gl_FragColor = vec4(min(col, vec3(1.05)), 1.0);
  }
`;

const HALO = `
  uniform float uTime;
  varying vec3 vColor; varying float vLit, vRim, vRole, vSeed;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
    float w = vRole < 0.5 ? 0.035 : vRole < 1.5 ? 0.10 : vRole < 2.5 ? 0.07 : vRole < 3.5 ? 0.20 : vRole < 4.5 ? 0.75 : 0.02;
    float tw = (vRole > 3.5 && vRole < 4.5) ? 0.8 + 0.4 * sin(uTime * 2.6 + vSeed * 60.0) : 1.0;
    gl_FragColor = vec4(vColor * (0.85 + 0.5 * vRim) * tw, exp(-d * d * 3.2) * w * 0.12);
  }
`;

const AMBIENT_VS = `uniform float uTime; attribute float aSize; void main(){vec3 p=position; p.y+=sin(uTime*.12+position.x*2.)*.08; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*(180./-mv.z),.6,3.5);}`;
const AMBIENT_FS = `void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(1.,.25,.42,(1.-smoothstep(.05,.5,d))*.22);}`;

const FLOWERS = [
  [-1.30, -0.18, 0.30, 1.00, -0.16], [-0.68, 0.72, 0.05, 0.92, 0.12],
  [0.00, 0.02, 0.54, 1.06, 0.00], [0.72, 0.72, 0.12, 0.94, -0.10],
  [1.30, -0.18, 0.28, 0.98, 0.15], [0.02, 1.46, -0.02, 0.86, 0.04],
];

function makeMaterial(shader, halo, shared) {
  return new THREE.ShaderMaterial({ uniforms: { ...shared, uHalo: { value: halo ? 1 : 0 } }, vertexShader: VERTEX, fragmentShader: shader, transparent: halo, depthWrite: !halo, depthTest: true, blending: halo ? THREE.AdditiveBlending : THREE.NormalBlending });
}

function makeAmbient(count, seed = 12) {
  const pos = new Float32Array(count * 3), size = new Float32Array(count);
  for (let i = 0; i < count; i++) { const a = Math.sin((i + seed) * 17.13) * 43758.5; const r = 2.4 + (a - Math.floor(a)) * 4.2; const b = Math.sin((i + 100) * 4.73) * 43758.5; pos[i * 3] = Math.cos(b) * r; pos[i * 3 + 1] = -1.7 + (b - Math.floor(b)) * 4.1; pos[i * 3 + 2] = Math.sin(b) * r; size[i] = 0.5 + (a - Math.floor(a)) * 1.6; }
  return { pos, size };
}

export function createBouquetScene(host, { onMessage } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x020202, 1); host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  const pivot = new THREE.Group(); pivot.rotation.order = 'YXZ'; scene.add(pivot);
  const holder = new THREE.Group(); holder.position.y = -0.12; pivot.add(holder);
  const shared = { uTime: { value: 0 }, uScale: { value: 1 }, uSize: { value: 0.78 }, uDim: { value: 0 }, uScatter: { value: 0 } };
  const coreMat = makeMaterial(CORE, false, shared), haloMat = makeMaterial(HALO, true, shared);
  let tier = matchMedia('(pointer: coarse)').matches ? 'low' : 'medium';
  let flowers = [], bloom = 0, running = false, message = false;
  const geometries = [], cores = [], halos = [];

  function clearFlowers() { for (const o of [...cores, ...halos]) holder.remove(o); for (const g of geometries) g.dispose(); flowers = []; geometries.length = cores.length = halos.length = 0; }
  function buildFlowers() {
    clearFlowers(); const cfg = TIERS[tier];
    for (let i = 0; i < FLOWERS.length; i++) {
      const [x, y, z, scale, yaw] = FLOWERS[i]; const lily = new LilyFlower({ points: cfg.points, seed: 17 + i * 31, bloom: 0, stem: true });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(lily.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aNormal', new THREE.BufferAttribute(lily.nrm, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aColor', new THREE.BufferAttribute(lily.col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(lily.size, 1)); g.setAttribute('aRole', new THREE.BufferAttribute(lily.role, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(lily.seed, 1));
      const group = new THREE.Group(); group.position.set(x, y, z); group.scale.setScalar(scale); group.rotation.y = yaw;
      const c = new THREE.Points(g, coreMat), h = new THREE.Points(g, haloMat); h.renderOrder = 2; c.frustumCulled = h.frustumCulled = false; group.add(c, h); holder.add(group); flowers.push({ lily, g, group }); geometries.push(g); cores.push(c); halos.push(h);
    }
  }
  buildFlowers();
  const amb = makeAmbient(TIERS[tier].ambient), ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(amb.pos, 3)); ag.setAttribute('aSize', new THREE.BufferAttribute(amb.size, 1)); const ambient = new THREE.Points(ag, new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime }, vertexShader: AMBIENT_VS, fragmentShader: AMBIENT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(ambient);

  let yaw = 0.10, pitch = 0.08, ty = yaw, tp = pitch, dist = 7.4, td = 7.4; const pointers = new Map(); let pinch = 0, lastTouch = 0;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } lastTouch = performance.now(); });
  el.addEventListener('pointermove', e => { const old = pointers.get(e.pointerId); if (!old) return; pointers.set(e.pointerId, [e.clientX, e.clientY]); lastTouch = performance.now(); if (pointers.size === 1) { ty = THREE.MathUtils.clamp(ty + (e.clientX - old[0]) * .0035, -.62, .62); tp = THREE.MathUtils.clamp(tp + (e.clientY - old[1]) * .002, -.40, .40); } else { const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) td = THREE.MathUtils.clamp(td * pinch / d, 5.4, 11); pinch = d; } });
  const release = e => { pointers.delete(e.pointerId); pinch = 0; }; el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('wheel', e => { td = THREE.MathUtils.clamp(td * Math.exp(e.deltaY * .001), 5.4, 11); }, { passive: true });
  el.addEventListener('dblclick', () => { message = !message; onMessage?.(message); shared.uDim.value = message ? 0.72 : 0; shared.uScatter.value = message ? 0.55 : 0; });

  function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, TIERS[tier].pixelRatio)); renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / h; camera.fov = w < 650 ? 40 : 34; camera.updateProjectionMatrix(); shared.uScale.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); }
  addEventListener('resize', resize); resize();
  let raf = 0, last = performance.now(), frames = 0, fpsAt = last, slow = 0;
  function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now; shared.uTime.value = now * .001; if (running && !message) bloom = Math.min(1, bloom + dt / 5.6); for (const [i, f] of flowers.entries()) { const b = THREE.MathUtils.clamp((bloom - i * .045) / .75, 0, 1); f.lily.setBloom(b); f.g.attributes.position.needsUpdate = true; f.g.attributes.aNormal.needsUpdate = true; } if (pointers.size === 0 && bloom > .98 && now - lastTouch > 2800 && !message) ty += dt * .035; yaw += (ty - yaw) * .09; pitch += (tp - pitch) * .09; dist += (td - dist) * .09; pivot.rotation.set(pitch, yaw, 0); camera.position.set(0, .06, dist); camera.lookAt(0, .20, 0); renderer.render(scene, camera); frames++; if (now - fpsAt > 1200) { const fps = frames * 1000 / (now - fpsAt); frames = 0; fpsAt = now; if (fps < 29 && tier !== 'low' && slow++ > 1) { tier = 'low'; buildFlowers(); resize(); slow = 0; } } }
  raf = requestAnimationFrame(frame);
  return { start() { running = true; }, dispose() { cancelAnimationFrame(raf); removeEventListener('resize', resize); clearFlowers(); ag.dispose(); ambient.material.dispose(); coreMat.dispose(); haloMat.dispose(); renderer.dispose(); renderer.domElement.remove(); } };
}
