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

/* Build stamp — single source of truth for the version shown top-left.
   v1.0.0 = five-realms diorama release; v1.1.0 = free-flight controls rework;
   v1.2.0 = first-person noclip flight (Roblox Studio fly style);
   v1.3.0 = perspective flycam per spec (yaw/pitch, pointer lock, Q/E, dolly wheel). */
const VERSION = '1.3.0';

/* =====================================================================
   VOXEL ISLE — FIVE REALMS DIORAMA
   Floating 104-wide voxel island with a central plaza and five realms
   (farm, mine, fishing, village, observatory) arranged around it.

   - src/world/terrain.js  : heightfield + culled terrain InstancedMesh
   - src/areas/*.js        : one module per realm (planTerrain + build)
   - src/utils/*.js        : deterministic rng, palette, voxel builders

   Golden-hour look: warm hemi + sun + cool fill, ACES tone mapping,
   gradient canvas sky, CSS vignette, gentle island bob.
   Controls: Roblox Studio flycam spec — perspective camera at the eyes of
   an invisible body; RMB + mouse steers (pointer-locked, pitch ±89°, no
   roll), WASD + Q/E fly, wheel dollies closer/farther, keys 0-5 presets.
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

// The warm haze band slides outward with the view once you fly well past
// the isle, so the island never disappears into an empty void no matter
// how far you roam (free flight must never strand the player).
const FOG_NEAR = 125;
const FOG_FAR = 290;
const FOG_HOME = 120; // haze starts sliding once the body is past this range
const FOG_ORIGIN = new THREE.Vector3(0, 3, 0);
function updateFog() {
  const drift = Math.max(0, orbit.target.distanceTo(FOG_ORIGIN) - FOG_HOME);
  scene.fog.near = FOG_NEAR + drift;
  scene.fog.far = FOG_FAR + drift;
}

/* ---------------------------------------------------------------------
   Perspective flycam at the body's eyes + yaw / pitch state
   --------------------------------------------------------------------- */
// Perspective flycam (Roblox Studio style), FOV 70 like Roblox's default.
// Perspective is what makes flying closer actually magnify the world.
// far = 1500 (not 500): free flight can carry the view far past the isle,
// and the island must stay inside the frustum wherever you roam.
const camera = new THREE.PerspectiveCamera(
  70,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  1500
);
// `target` is the invisible character's position — the "body" the camera is
// glued to, Roblox-Studio-fly style. tTarget is its smoothed destination.
// HOME is the old orbit-cam perch: hovering off the rim at the postcard angle.
const HOME = new THREE.Vector3(74.2, 61.5, 74.2);
const orbit = {
  target: HOME.clone(),
  tTarget: HOME.clone(),
  az: Math.PI / 4, pol: 1.0647,    // current yaw / polar angle
  tAz: Math.PI / 4, tPol: 1.0647,  // smoothed targets
};

// Pitch clamp ±89° (spec): pol is measured from +Y, so pitch = 90° - pol.
// Roll stays 0 for free — lookAt with a world-up reference never tilts.
const POL_MIN = (1 * Math.PI) / 180;
const POL_MAX = (179 * Math.PI) / 180;

// First-person rig: the camera sits exactly at the invisible body's eyes and
// looks along the view vector defined by az/pol (full pitch range).
const _fwd = new THREE.Vector3();
function viewForward(out) {
  const sp = Math.sin(orbit.pol);
  const cp = Math.cos(orbit.pol);
  return out.set(-sp * Math.sin(orbit.az), -cp, -sp * Math.cos(orbit.az));
}

function applyCamera() {
  viewForward(_fwd);
  camera.position.copy(orbit.target);
  camera.lookAt(
    orbit.target.x + _fwd.x,
    orbit.target.y + _fwd.y,
    orbit.target.z + _fwd.z
  );
}

// Keep the projection aspect in sync with the window; recomputed on resize.
function frameCamera() {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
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

const EYE_HEIGHT = 1.7;
/* Body height for "stand here" presets: eyes a head above the ground top. */
function groundEyeY(x, z) {
  const h = terrain.heightAt(Math.round(x), Math.round(z));
  return Math.max(h, 0) + EYE_HEIGHT;
}

function focusPreset(n) {
  if (n === 0) {
    // Overview: hover off the rim at the old diorama postcard angle.
    orbit.tTarget.copy(HOME);
    orbit.tAz = Math.PI / 4;
    orbit.tPol = 1.0647;
    return;
  }
  const sectorId = AREA_KEYS[n - 1];
  if (!sectorId) return;
  const pt = sectorPoint(sectorId, 30);
  const th = SECTOR_CENTERS[sectorId] * Math.PI / 180;
  // Drop the body into the realm at eye height, facing outward from the plaza.
  orbit.tTarget.set(pt.x, groundEyeY(pt.x, pt.z), pt.z);
  orbit.tAz = -Math.PI / 2 - th;
  orbit.tPol = 1.3;
}

/* ---------------------------------------------------------------------
   Controls (Roblox Studio flycam spec): an invisible character (orbit.target)
   with a perspective camera at its eyes. Hold RMB + mouse = yaw/pitch
   (roll locked, pitch clamped ±89°, cursor pointer-locked while held);
   WASD thrusts along the view vector, Q/E rise/sink on the global Y axis;
   wheel dollies the camera closer / farther; keys 0-5 focus presets.

   Noclip: no collision, no bounds — fly through terrain, under the isle,
   way out into the void. The view is never clamped or pulled back; HUD /
   number-key jumps glide the body somewhere, then you fly off freely.
   --------------------------------------------------------------------- */
const dom = renderer.domElement;
dom.style.cursor = 'grab';
dom.addEventListener('contextmenu', (e) => e.preventDefault());

let mode = null; // 'look' while RMB is held
let lastX = 0;
let lastY = 0;

dom.addEventListener('mousedown', (e) => {
  if (e.button !== 2) return;
  mode = 'look';
  lastX = e.clientX;
  lastY = e.clientY;
  dom.style.cursor = 'grabbing';
  // Pointer-lock the cursor so steering never hits a screen edge.
  const req = dom.requestPointerLock && dom.requestPointerLock();
  if (req && req.catch) req.catch(() => {}); // fall back to raw deltas if refused
  e.preventDefault();
});

window.addEventListener('mousemove', (e) => {
  if (!mode) return;
  const locked = document.pointerLockElement === dom;
  const dx = locked ? e.movementX : e.clientX - lastX;
  const dy = locked ? e.movementY : e.clientY - lastY;
  if (!locked) {
    lastX = e.clientX;
    lastY = e.clientY;
  }
  orbit.tAz -= dx * 0.006;
  orbit.tPol = THREE.MathUtils.clamp(orbit.tPol - dy * 0.005, POL_MIN, POL_MAX);
});

window.addEventListener('mouseup', (e) => {
  if (e.button !== 2) return;
  mode = null;
  dom.style.cursor = 'grab';
  if (document.pointerLockElement === dom) document.exitPointerLock();
});

// If the lock drops unexpectedly (Esc), stop steering and restore the cursor.
document.addEventListener('pointerlockchange', () => {
  if (mode && document.pointerLockElement !== dom) {
    mode = null;
    dom.style.cursor = 'grab';
  }
});

// Wheel = zoom in the literal sense: dolly the camera along the view vector.
dom.addEventListener('wheel', (e) => {
  e.preventDefault();
  const step = THREE.MathUtils.clamp(-e.deltaY * 0.1, -25, 25);
  const f = viewForward(_fwd);
  orbit.tTarget.x += f.x * step;
  orbit.tTarget.y += f.y * step;
  orbit.tTarget.z += f.z * step;
}, { passive: false });

// --- keyboard: WASD/QE + arrows fly, digits 0-5 focus ---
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

// Flycam movement (spec): WASD/arrows thrust along the camera's basis —
// W/S along the look vector (pitch included), A/D strafe on the right
// vector — and Q/E rise/sink on the global Y axis. The combined direction
// is normalized so diagonals never exceed moveSpeed, and everything is
// multiplied by deltaTime for frame-rate independence.
const MOVE_SPEED = 32;

function stepFlight(dt) {
  let mx = 0;
  let mz = 0;
  let my = 0;
  if (keys.has('w') || keys.has('arrowup')) mz += 1;
  if (keys.has('s') || keys.has('arrowdown')) mz -= 1;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (keys.has('e')) my += 1;
  if (keys.has('q')) my -= 1;
  if (!mx && !mz && !my) return;

  const f = viewForward(_fwd);
  const rightX = Math.cos(orbit.az);
  const rightZ = -Math.sin(orbit.az);
  let vx = f.x * mz + rightX * mx;
  let vy = f.y * mz + my;
  let vz = f.z * mz + rightZ * mx;
  const vl = Math.hypot(vx, vy, vz) || 1;
  vx /= vl;
  vy /= vl;
  vz /= vl;

  const sx = vx * MOVE_SPEED * dt;
  const sy = vy * MOVE_SPEED * dt;
  const sz = vz * MOVE_SPEED * dt;
  orbit.target.x += sx;
  orbit.target.y += sy;
  orbit.target.z += sz;
  orbit.tTarget.x += sx;
  orbit.tTarget.y += sy;
  orbit.tTarget.z += sz;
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

  // camera: shortest-path azimuth smoothing + damped polar / position
  const dAz = Math.atan2(Math.sin(orbit.tAz - orbit.az), Math.cos(orbit.tAz - orbit.az));
  const k = 1 - Math.exp(-10 * dt);
  orbit.az += dAz * k;
  orbit.pol += (orbit.tPol - orbit.pol) * k;
  orbit.target.lerp(orbit.tTarget, k);

  stepFlight(dt);
  applyCamera();
  updateFog();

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

// Version stamp next to the title in the top-left HUD tag.
document.getElementById('tag-version').textContent = 'v' + VERSION;

// Exposed for local debugging in the console (not used by any module).
window.__voxelIsle = { scene, camera, world, terrain, terrainMesh, orbit, renderer, ctx, version: VERSION };
