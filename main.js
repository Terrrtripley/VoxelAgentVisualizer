import * as THREE from 'three';
import { box } from './src/utils/voxels.js';
import { PAL } from './src/utils/palette.js';
import { createTerrain, sectorPoint, SECTOR_CENTERS } from './src/world/terrain.js';
import * as centerPlaza from './src/areas/centerPlaza.js';
import * as farm from './src/areas/farm.js';
import * as mine from './src/areas/mine.js';
import * as fishing from './src/areas/fishing.js';
import * as village from './src/areas/village.js';
import * as observatory from './src/areas/observatory.js';

/* =====================================================================
   VOXEL ISLE — FIVE REALMS DIORAMA
   Floating 104-wide voxel island with a central plaza and five realms
   (farm, mine, fishing, village, observatory) arranged around it.

   - src/world/terrain.js  : heightfield + culled terrain InstancedMesh
   - src/areas/*.js        : one module per realm (planTerrain + build)
   - src/utils/*.js        : deterministic rng, palette, voxel builders

   Golden-hour look: warm hemi + sun + cool fill, ACES tone mapping,
   gradient canvas sky, CSS edge DOF / vignette, gentle island bob.
   Controls: LMB pan · RMB orbit · wheel zoom · keys 0-5 focus presets.
   ===================================================================== */

/* ---------------------------------------------------------------------
   Renderer / scene / sky / fog
   --------------------------------------------------------------------- */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
const DPR_CAP = Math.min(window.devicePixelRatio || 1, 2);
let dpr = DPR_CAP;
renderer.setPixelRatio(dpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Gradient sky: sky blue up top -> warm peach at the horizon, plus a soft sun glow
function makeSkyTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 1024;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0.0, '#4d9fe0');
  g.addColorStop(0.45, '#8ec7ec');
  g.addColorStop(0.72, '#ffd9a6');
  g.addColorStop(1.0, '#ffb377');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);
  const sun = ctx.createRadialGradient(780, 280, 8, 780, 280, 430);
  sun.addColorStop(0.0, 'rgba(255,246,216,0.95)');
  sun.addColorStop(0.22, 'rgba(255,238,192,0.38)');
  sun.addColorStop(1.0, 'rgba(255,238,192,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 1024, 1024);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
scene.background = makeSkyTexture();
scene.fog = new THREE.Fog(0xffcf9e, 125, 290);

/* ---------------------------------------------------------------------
   Orthographic isometric camera + orbit / zoom / pan state
   --------------------------------------------------------------------- */
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 500);
const orbit = {
  target: new THREE.Vector3(0, 3, 0),
  tTarget: new THREE.Vector3(0, 3, 0),
  r: 120,
  az: Math.PI / 4, pol: 1.0647, zoom: 1,     // current
  tAz: Math.PI / 4, tPol: 1.0647, tZoom: 1,  // smoothed targets
};

const ZOOM_MIN = 0.45;
const ZOOM_MAX = 4.5;

function applyCamera() {
  const sp = Math.sin(orbit.pol);
  const cp = Math.cos(orbit.pol);
  camera.position.set(
    orbit.target.x + orbit.r * sp * Math.sin(orbit.az),
    orbit.target.y + orbit.r * cp,
    orbit.target.z + orbit.r * sp * Math.cos(orbit.az)
  );
  camera.lookAt(orbit.target);
  camera.zoom = orbit.zoom;
  camera.updateProjectionMatrix();
}

// Fit the 104-wide island with a comfortable margin; recomputed on resize.
function frameCamera() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const HALF_EXTENT = 58;
  const halfH = Math.max(HALF_EXTENT, HALF_EXTENT / aspect);
  camera.left = -halfH * aspect;
  camera.right = halfH * aspect;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
}
frameCamera();
applyCamera();

/* ---------------------------------------------------------------------
   Lights: warm golden-hour key, cool fill, soft ambient
   --------------------------------------------------------------------- */
const hemi = new THREE.HemisphereLight(0xbdd4ee, 0xc09a62, 0.8);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffd9a0, 3.25);
sun.position.set(32, 34, 15);
sun.castShadow = true;
const shadowSize = renderer.capabilities.maxTextureSize >= 4096 ? 4096 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.camera.left = -68;
sun.shadow.camera.right = 68;
sun.shadow.camera.top = 68;
sun.shadow.camera.bottom = -68;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 240;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

const fill = new THREE.DirectionalLight(0x9db8e8, 0.5);
fill.position.set(-28, 18, -12);
scene.add(fill);

const amb = new THREE.AmbientLight(0xffe8c8, 0.18);
scene.add(amb);

// Everything lives under `world` so the floating island can gently bob.
const world = new THREE.Group();
scene.add(world);

/* ---------------------------------------------------------------------
   Orchestration: terrain first, then every area's plan/build
   --------------------------------------------------------------------- */
const terrain = createTerrain();
const AREAS = [centerPlaza, farm, mine, fishing, village, observatory];

for (const area of AREAS) area.planTerrain(terrain);
terrain.bake();

const ctx = { world, scene, terrain, anims: [] };
for (const area of AREAS) area.build(ctx);

// Terrain mesh is baked last so area builders can query the final field
// without paying for the (largest) terrain InstancedMesh earlier.
const terrainMesh = terrain.buildMeshes(world);

/* ---------------------------------------------------------------------
   Voxel clouds (puffy white + cream clusters) drifting around the isle
   --------------------------------------------------------------------- */
const clouds = [];
{
  const puffs = [
    [-2.0, 0.0, 0.1, 2.0, 1.1, 1.5],
    [-0.3, 0.25, -0.1, 2.2, 1.5, 1.8],
    [1.6, 0.0, 0.15, 1.7, 1.0, 1.4],
    [-1.0, -0.45, 0.2, 1.4, 0.8, 1.2],
    [0.9, -0.4, -0.15, 1.3, 0.7, 1.1],
    [-0.7, 1.05, 0.0, 1.5, 0.9, 1.2],
    [0.9, 0.95, -0.05, 1.2, 0.8, 1.0],
    [0.05, 1.7, 0.05, 0.9, 0.6, 0.75],
  ];
  const defs = [
    // Sky puffs ring the isle OUTSIDE the rim (r ~ 62-78) so they never
    // visually sit on top of towers or cliffs from the diorama angles.
    { x: 66.0, y: 11.0, z: 22.0, s: 1.55 },
    { x: -28.0, y: 15.0, z: 68.0, s: 1.40 },
    { x: -64.0, y: 8.5, z: -30.0, s: 1.20 },
    { x: 24.0, y: 17.0, z: -70.0, s: 1.30 },
  ];
  defs.forEach((d, ci) => {
    const g = new THREE.Group();
    puffs.forEach((p, i) => {
      const [x, y, z, w, h, dp] = p;
      const col = (i + ci) % 3 === 0 ? PAL.cloudCream : (i % 2 ? PAL.cloudWhite : 0xfffaf0);
      g.add(box(w * d.s, h * d.s, dp * d.s, x * d.s, y * d.s, z * d.s, col));
    });
    g.position.set(d.x, d.y, d.z);
    g.userData = { x: d.x, y: d.y, p: ci * 2.1 };
    world.add(g);
    clouds.push(g);
  });
}

/* ---------------------------------------------------------------------
   Quick-focus presets (keys 0-5 + HUD pills)
   --------------------------------------------------------------------- */
const AREA_KEYS = ['farm', 'mine', 'fishing', 'village', 'observatory'];

function focusPreset(n) {
  if (n === 0) {
    orbit.tTarget.set(0, 3, 0);
    orbit.tZoom = 1;
    orbit.tAz = Math.PI / 4;
    orbit.tPol = 1.0647;
    return;
  }
  const sectorId = AREA_KEYS[n - 1];
  if (!sectorId) return;
  const pt = sectorPoint(sectorId, 30);
  const th = SECTOR_CENTERS[sectorId] * Math.PI / 180;
  orbit.tTarget.set(pt.x, 3, pt.z);
  orbit.tZoom = 2.0;
  // Camera sits between the plaza and the area, looking outward.
  orbit.tAz = -Math.PI / 2 - th;
  orbit.tPol = 1.02;
}

/* ---------------------------------------------------------------------
   Controls: LMB pan · RMB orbit · wheel zoom · WASD/arrows pan · keys 0-5
   --------------------------------------------------------------------- */
const dom = renderer.domElement;
dom.style.cursor = 'grab';
dom.addEventListener('contextmenu', (e) => e.preventDefault());

let mode = null; // 'pan' | 'orbit'
let lastX = 0;
let lastY = 0;

function clampTarget(v) {
  const rr = Math.hypot(v.x, v.z);
  if (rr > 46) {
    const k = 46 / rr;
    v.x *= k;
    v.z *= k;
  }
  v.y = 3;
}

function panByScreen(dx, dy) {
  const viewH = (camera.top - camera.bottom) / orbit.zoom;
  const s = viewH / Math.max(1, window.innerHeight);
  const az = orbit.az;
  const rightX = Math.cos(az);
  const rightZ = -Math.sin(az);
  const fwdX = -Math.sin(az);
  const fwdZ = -Math.cos(az);
  const mx = -(rightX * dx + fwdX * dy) * s;
  const mz = -(rightZ * dx + fwdZ * dy) * s;
  orbit.target.x += mx;
  orbit.target.z += mz;
  orbit.tTarget.x += mx;
  orbit.tTarget.z += mz;
  clampTarget(orbit.target);
  clampTarget(orbit.tTarget);
}

dom.addEventListener('mousedown', (e) => {
  if (e.button === 2) mode = 'orbit';
  else if (e.button === 0) mode = 'pan';
  else return;
  lastX = e.clientX;
  lastY = e.clientY;
  dom.style.cursor = 'grabbing';
  e.preventDefault();
});

window.addEventListener('mousemove', (e) => {
  if (!mode) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (mode === 'orbit') {
    orbit.tAz -= dx * 0.006;
    orbit.tPol = THREE.MathUtils.clamp(orbit.tPol - dy * 0.005, 0.35, 1.35);
  } else {
    panByScreen(dx, dy);
  }
});

window.addEventListener('mouseup', (e) => {
  if ((e.button === 2 && mode === 'orbit') || (e.button === 0 && mode === 'pan')) {
    mode = null;
    dom.style.cursor = 'grab';
  }
});

dom.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.tZoom = THREE.MathUtils.clamp(
    orbit.tZoom * (e.deltaY > 0 ? 0.88 : 1.14),
    ZOOM_MIN,
    ZOOM_MAX
  );
}, { passive: false });

// --- keyboard: WASD / arrows pan, digits 0-5 focus ---
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.length === 1 && e.key >= '0' && e.key <= '5') {
    focusPreset(Number(e.key));
    return;
  }
  keys.add(e.key.toLowerCase());
  if (e.key.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => keys.clear());

function stepKeyboardPan(dt) {
  let mx = 0;
  let mz = 0;
  if (keys.has('w') || keys.has('arrowup')) mz += 1;
  if (keys.has('s') || keys.has('arrowdown')) mz -= 1;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (!mx && !mz) return;

  const len = Math.hypot(mx, mz);
  const step = 20 * dt;
  const az = orbit.az;
  const fwdX = -Math.sin(az);
  const fwdZ = -Math.cos(az);
  const rightX = Math.cos(az);
  const rightZ = -Math.sin(az);
  const dx = ((fwdX * mz + rightX * mx) / len) * step;
  const dz = ((fwdZ * mz + rightZ * mx) / len) * step;

  orbit.target.x += dx;
  orbit.target.z += dz;
  orbit.tTarget.x += dx;
  orbit.tTarget.z += dz;
  clampTarget(orbit.target);
  clampTarget(orbit.tTarget);
}

// --- HUD pill bar ---
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    focusPreset(Number(btn.dataset.preset));
    btn.blur();
  });
});

/* ---------------------------------------------------------------------
   Animation loop + resize
   --------------------------------------------------------------------- */
/* ---------------------------------------------------------------------
    Adaptive resolution: keeps the diorama smooth on weak compositor
    paths (high-DPR software/emulated GPU buffers can be pathologically
    slow) while staying crisp on capable machines. Steps down when fps
    sags, steps back up when there is headroom.
    --------------------------------------------------------------------- */
let fpsFrames = 0;
let fpsWindowStart = 0;
let fpsCooldown = 3.0; // skip the first seconds (load hitches)
function adaptResolution() {
  const now = performance.now() / 1000; // wall clock: sim time is clamped
  if (fpsWindowStart === 0) { fpsWindowStart = now; return; }
  const span = now - fpsWindowStart;
  if (span < 2.0) return;
  const fps = fpsFrames / span;
  fpsFrames = 0;
  fpsWindowStart = now;
  if (fpsCooldown > 0) { fpsCooldown -= span; return; }
  if (fps < 45 && dpr > 1) {
    dpr = Math.max(1, dpr - 0.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  } else if (fps > 57 && dpr < DPR_CAP) {
    dpr = Math.min(DPR_CAP, dpr + 0.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

const clock = new THREE.Clock();
let tAccum = 0;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  tAccum += dt;
  const t = tAccum;
  fpsFrames++;
  adaptResolution();

  // camera: shortest-path azimuth smoothing + damped target / pol / zoom
  const dAz = Math.atan2(Math.sin(orbit.tAz - orbit.az), Math.cos(orbit.tAz - orbit.az));
  const k = 1 - Math.exp(-10 * dt);
  orbit.az += dAz * k;
  orbit.pol += (orbit.tPol - orbit.pol) * k;
  orbit.zoom += (orbit.tZoom - orbit.zoom) * k;
  orbit.target.lerp(orbit.tTarget, k);

  stepKeyboardPan(dt);
  applyCamera();

  // the floating island bobs very gently
  world.position.y = Math.sin(t * 0.55) * 0.14;

  // clouds drift and bob
  for (const c of clouds) {
    c.position.y = c.userData.y + Math.sin(t * 0.5 + c.userData.p) * 0.3;
    c.position.x = c.userData.x + Math.sin(t * 0.11 + c.userData.p * 1.7) * 1.4;
  }

  // every area's frame updater (frame-rate independent)
  for (const fn of ctx.anims) fn(t, dt);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();

window.addEventListener('resize', () => {
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  frameCamera();
  applyCamera();
});

// Exposed for local debugging in the console (not used by any module).
window.__voxelIsle = { scene, camera, world, terrain, terrainMesh, orbit, renderer, ctx };
