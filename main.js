import * as THREE from 'three';

/* =====================================================================
   ISOMETRIC VOXEL FARM DIORAMA  (v2 — grand farmstead expansion)
   Everything is built from voxel-style boxes (unit cubes + slabs).
   - Floating 28x28 terrain cutaway (grass top / dirt cross-section)
   - Grand two-story farmhouse + attached red barn wing + silo
   - Wheat & carrot fields behind a post fence, windmill on the hill
   - Cow, sheep, chickens, pigs in the pasture
   - Voxel clouds, golden-hour sun, gradient sky, soft edge DOF
   - Controls: scroll = zoom, hold right mouse = orbit
   ===================================================================== */

// ---------------------------------------------------------------------
// Deterministic randomness (stable composition between reloads)
// ---------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261204);
const rand = (a, b) => (b === undefined ? rng() * a : a + rng() * (b - a));
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

// Per-channel jitter for matte, hand-placed voxel variety
function jitterRGB(hex, amt = 0.08) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * (1 + (rng() - 0.5) * amt * 2) * (1 + (rng() - 0.5) * amt));
  c.g = Math.min(1, c.g * (1 + (rng() - 0.5) * amt * 2));
  c.b = Math.min(1, c.b * (1 + (rng() - 0.5) * amt * 2));
  return c;
}

// ---------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------
const PAL = {
  grass:      [0x84c24f, 0x79b747, 0x92cd5c, 0x6cab41],
  grassDry:   [0xa3c455, 0xb5cf62],
  dirt:       [0x8a5a34, 0x7e5130, 0x97663d, 0x86563a],
  dirtDeep:   [0x63402a, 0x573722, 0x6d4830],
  tilled:     0x7a4e2c,
  furrow:     0x5f3d22,
  clapboard:  [0xf2e9d8, 0xefe5d1, 0xf5eddc],
  trim:       0xf6f1e2,
  roofRed:    [0xa8432e, 0xb04a33, 0x9f3f2b],
  wingRed:    [0xb0432f, 0xa83f2c, 0xb84a34],
  siloRed:    [0xa8402c, 0xb0462f, 0x9f3c29],
  doorGreen:  0x4a6741,
  doorWood:   0x6b4830,
  siloDoor:   0x5d4030,
  glass:      0x333a45,
  stone:      [0x9a9a92, 0x8f8f88, 0xa3a39a],
  stoneDark:  0x7c7c76,
  fenceWood:  0x9a7a52,
  straw:      [0xd9b44a, 0xc9a83f, 0xe0bd55],
  wheatHead:  [0xe8c25a, 0xdcb64e, 0xf0cc66],
  carrotLeaf: [0x4f9339, 0x5aa042, 0x468a33],
  carrotRoot: 0xe07820,
  cowWhite:   0xf7f4ec,
  cowSpot:    0x27231f,
  cowSnout:   0xe9a7ae,
  cowHoof:    0x3a352f,
  cowHorn:    0xe6d8b8,
  wool:       [0xf3efe4, 0xefe9db, 0xf7f3ea],
  sheepFace:  0x4a4038,
  chickWhite: [0xf5f1e6, 0xe8dcc4],
  chickBrown: [0xb98a4e, 0xa97c42],
  comb:       0xc0392b,
  beak:       0xe0912f,
  pigPink:    0xe8a8b0,
  pigDark:    0xd9959e,
  trunk:      [0x7a5230, 0x6f4a2b, 0x835a36],
  leafLime:   [0xa9d84f, 0x9ccf47],
  leafOlive:  [0x87993c, 0x7d8f37],
  leafDark:   0x66782f,
  cloudWhite: 0xfefdf8,
  cloudCream: 0xf7ecd4,
  flowerYellow: 0xffd23e,
  flowerPurple: 0xa45de0,
  stem:       [0x5f9e3c, 0x54923a, 0x6aa845],
  gold:       0xd9a441,
  millGray:   [0x8f959c, 0x868c93, 0x989ea5],
  millDark:   0x6f757c,
  millBlade:  0xf1e9d6,
};

// ---------------------------------------------------------------------
// Renderer / scene / camera / lights
// ---------------------------------------------------------------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
scene.fog = new THREE.Fog(0xffcf9e, 60, 130);

// Isometric orthographic camera; driven by the orbit/zoom controller below
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 240);
const orbit = {
  target: new THREE.Vector3(0, 3, 0),
  r: 60,
  az: Math.PI / 4, pol: 1.0647, zoom: 1,   // current
  tAz: Math.PI / 4, tPol: 1.0647, tZoom: 1, // targets (smoothed toward)
};
function applyCamera() {
  const sp = Math.sin(orbit.pol), cp = Math.cos(orbit.pol);
  camera.position.set(
    orbit.target.x + orbit.r * sp * Math.sin(orbit.az),
    orbit.target.y + orbit.r * cp,
    orbit.target.z + orbit.r * sp * Math.cos(orbit.az)
  );
  camera.lookAt(orbit.target);
  camera.zoom = orbit.zoom;
  camera.updateProjectionMatrix();
}
function frameCamera() {
  const a = window.innerWidth / window.innerHeight;
  const needHalfW = 21.5, needHalfH = 16.5;
  const halfH = Math.max(needHalfH, needHalfW / a);
  camera.left = -halfH * a;
  camera.right = halfH * a;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
}
frameCamera();
applyCamera();

// Warm golden-hour key light from the upper right / front
const hemi = new THREE.HemisphereLight(0xbdd4ee, 0xc09a62, 0.8);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffd9a0, 3.25);
sun.position.set(32, 34, 15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 140;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

// Cool fill from the back-left so shadow sides stay readable
const fill = new THREE.DirectionalLight(0x9db8e8, 0.5);
fill.position.set(-28, 18, -12);
scene.add(fill);

const amb = new THREE.AmbientLight(0xffe8c8, 0.18);
scene.add(amb);

// Everything lives under `world` so the floating island can gently bob
const world = new THREE.Group();
scene.add(world);

// ---------------------------------------------------------------------
// Small build helpers
// ---------------------------------------------------------------------
function box(w, h, d, x, y, z, color, opts = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = true;
  return mesh;
}

// Collects cubes and bakes them into one InstancedMesh (one draw call)
class Voxels {
  constructor() { this.items = []; }
  add(x, y, z, color, sx = 1, sy = sx, sz = sx) {
    this.items.push({ x, y, z, color, sx, sy, sz });
    return this;
  }
  build(parent, opts = {}) {
    const n = this.items.length;
    if (!n) return null;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s3 = new THREE.Vector3();
    this.items.forEach((it, i) => {
      v.set(it.x, it.y, it.z);
      s3.set(it.sx, it.sy, it.sz);
      m4.compose(v, q, s3);
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, it.color instanceof THREE.Color ? it.color : new THREE.Color(it.color));
    });
    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = opts.receive !== false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }
}

// ---------------------------------------------------------------------
// Terrain: floating square cutaway with stepped hills
// ---------------------------------------------------------------------
const SIZE = 28;
const CENTER = (SIZE - 1) / 2;
const heights = [];

function hillAmp(wx, wz, cx, cz, r, amp) {
  const d = Math.hypot(wx - cx, wz - cz);
  if (d >= r) return 0;
  const t = 1 - (d / r) * (d / r);
  return amp * t * t;
}

for (let i = 0; i < SIZE; i++) {
  heights[i] = [];
  for (let j = 0; j < SIZE; j++) {
    const wx = i - CENTER;
    const wz = j - CENTER;
    let h = 3; // base: 3 layers -> nice dirt cross-section on the sides
    h += hillAmp(wx, wz, -8.5, -7.0, 9.5, 3.8);  // big hill, back-center/left
    h += hillAmp(wx, wz, -12.5, 3.0, 6.5, 2.3);  // hill on the left (windmill)
    h += hillAmp(wx, wz, 0.5, -10.5, 7.0, 2.7);  // hill, back center
    h += hillAmp(wx, wz, -4.0, -12.5, 5.0, 1.8); // far back bump
    const flatFarm = wx >= -2 && wz >= -8;                       // house / wing / pasture
    const flatField = wx >= -8.5 && wx <= 2 && wz >= -4 && wz <= 12.5; // crop fields
    if (flatFarm || flatField) h = 3;
    else h += (rng() - 0.5) * 0.45;
    heights[i][j] = Math.max(2, Math.round(h));
  }
}

function columnAt(wx, wz) {
  const i = THREE.MathUtils.clamp(Math.floor(wx + CENTER + 0.5), 0, SIZE - 1);
  const j = THREE.MathUtils.clamp(Math.floor(wz + CENTER + 0.5), 0, SIZE - 1);
  return [i, j];
}
function heightAt(wx, wz) {
  const [i, j] = columnAt(wx, wz);
  return heights[i][j];
}

{
  const vox = new Voxels();
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE; j++) {
      const H = heights[i][j];
      const wx = i - CENTER;
      const wz = j - CENTER;
      // Cheap ambient-occlusion feel: grass in a hollow gets slightly darker
      let hollow = false;
      for (const [di, dj] of NB) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= SIZE || nj >= SIZE) continue;
        if (heights[ni][nj] > H) { hollow = true; break; }
      }
      for (let k = 0; k < H; k++) {
        let col;
        if (k === H - 1) col = jitterRGB(pick(PAL.grass), 0.1);
        else if (k >= H - 3) col = jitterRGB(pick(PAL.dirt), 0.1);
        else col = jitterRGB(pick(PAL.dirtDeep), 0.1);
        if (k === 0) col.multiplyScalar(0.78);
        if (hollow && k === H - 1) col.multiplyScalar(0.84);
        if (rng() < 0.05 && k < H - 1) col.multiplyScalar(0.85); // dirt speckle
        vox.add(wx, k + 0.5, wz, col);
      }
    }
  }
  vox.build(world);
}

// ---------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------
const COW = { x: 5.5, z: 7.5 };
const SILO = { x: 9.8, z: -5.0, r: 2.15 };
const HOUSE = { x0: 2.9, x1: 11.1, z0: -3.1, z1: 5.4 };
const WING = { x0: -2.1, x1: 3.6, z0: -1.6, z1: 3.6 };
const FIELD = { x0: -8.6, x1: 2.1, z0: -4.1, z1: 12.6 };
const WHEAT = { x0: -8, x1: 1.5, z0: 4, z1: 12 };
const CARROT = { x0: -8, x1: 1.5, z0: -3.5, z1: 2.5 };
const MILL = { x: -11, z: 2 };
const TREES = [
  [-9.0, -6.5, 1.15],
  [-12.0, -1.5, 1.0],
  [-6.5, -10.5, 0.9],
  [-1.5, -11.5, 0.85],
  [-13.0, 8.0, 0.95],
  [-4.5, -5.0, 0.7],
];

function blocked(x, z) {
  const inRect = (R) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1;
  if (inRect(HOUSE) || inRect(WING) || inRect(FIELD)) return true;
  if (Math.hypot(x - MILL.x, z - MILL.z) < 2.2) return true;
  if (Math.hypot(x - SILO.x, z - SILO.z) < SILO.r + 0.7) return true;
  if (Math.hypot(x - COW.x, z - COW.z) < 1.5) return true;
  for (const [tx, tz] of TREES) if (Math.hypot(x - tx, z - tz) < 1.1) return true;
  return false;
}

// ---------------------------------------------------------------------
// Grand farmhouse: two-story clapboard block, wrap porch, gable roof
// ---------------------------------------------------------------------
function addWindow(g, x, y, z, axis) {
  // axis 'z': pane faces +Z ; axis 'x': pane faces +X
  if (axis === 'z') {
    g.add(box(1.2, 1.4, 0.14, x, y, z + 0.06, PAL.trim));
    g.add(box(0.85, 1.05, 0.12, x, y, z + 0.1, PAL.glass));
    g.add(box(0.07, 1.05, 0.06, x, y, z + 0.16, PAL.trim));
    g.add(box(0.85, 0.07, 0.06, x, y, z + 0.16, PAL.trim));
  } else {
    g.add(box(0.14, 1.4, 1.2, x + 0.06, y, z, PAL.trim));
    g.add(box(0.12, 1.05, 0.85, x + 0.1, y, z, PAL.glass));
    g.add(box(0.06, 1.05, 0.07, x + 0.16, y, z, PAL.trim));
    g.add(box(0.06, 0.07, 0.85, x + 0.16, y, z, PAL.trim));
  }
}

{
  const g = new THREE.Group();
  const vox = new Voxels();

  // --- main block walls (cream clapboard, white corners) ---
  const wallY = [3.5, 4.5, 5.5, 6.5, 7.5];
  const xs = [4, 5, 6, 7, 8, 9, 10];
  const zs = [-2, -1, 0, 1, 2];
  for (const y of wallY) {
    for (const x of xs) {
      for (const z of zs) {
        const perim = (x === 4 || x === 10 || z === -2 || z === 2);
        if (!perim) continue;
        const corner = (x === 4 || x === 10) && (z === -2 || z === 2);
        vox.add(x, y, z, corner ? jitterRGB(PAL.trim, 0.04) : jitterRGB(pick(PAL.clapboard), 0.05));
      }
    }
  }
  vox.build(g);

  // skirt + floor band trim
  g.add(box(7.3, 0.3, 5.3, 7, 3.15, 0, PAL.trim));
  g.add(box(7.25, 0.22, 5.25, 7, 5.9, 0, PAL.trim));

  // --- steep stepped gable roof (red), ridge running front-to-back ---
  const slabs = [
    [8.5, 8.0, 1], [9.5, 6.0, 1], [10.5, 4.0, 1], [11.25, 2.0, 0.5],
  ];
  for (const [y, w, h] of slabs) {
    g.add(box(w, h, 5.6, 7, y, 0, jitterRGB(pick(PAL.roofRed), 0.04)));
  }
  // gable vent window
  g.add(box(0.9, 0.9, 0.14, 7, 8.5, 2.86, PAL.trim));
  g.add(box(0.62, 0.62, 0.1, 7, 8.5, 2.92, PAL.glass));

  // --- stone chimney on the west gable end ---
  for (let k = 3; k <= 12; k++) {
    g.add(box(0.9, 1, 0.9, 3.3, k + 0.5, 0.5, jitterRGB(pick(PAL.stone), 0.06)));
  }
  g.add(box(1.2, 0.3, 1.2, 3.3, 12.65, 0.5, PAL.stoneDark));

  // --- wrap-around front porch ---
  g.add(box(7.8, 0.35, 2.3, 7, 3.175, 3.65, jitterRGB(PAL.fenceWood, 0.05))); // deck
  g.add(box(2.4, 0.17, 0.55, 7, 3.085, 4.95, jitterRGB(PAL.fenceWood, 0.05))); // step
  for (const cx of [3.9, 6.1, 7.9, 10.1]) {
    g.add(box(0.32, 3.9, 0.32, cx, 5.3, 4.55, PAL.trim)); // columns
  }
  g.add(box(8.0, 0.28, 2.5, 7, 7.35, 3.75, jitterRGB(pick(PAL.roofRed), 0.04))); // porch roof
  g.add(box(8.0, 0.28, 1.5, 7, 7.63, 3.0, jitterRGB(pick(PAL.roofRed), 0.04)));  // porch roof step
  // railings with balusters (door gap between the middle columns)
  for (const [a, b] of [[3.9, 6.1], [7.9, 10.1]]) {
    const cx = (a + b) / 2, len = b - a;
    g.add(box(len, 0.12, 0.12, cx, 4.15, 4.55, PAL.trim));
    for (let bx = a + 0.3; bx < b - 0.15; bx += 0.42) {
      g.add(box(0.09, 0.75, 0.09, bx, 3.75, 4.55, PAL.trim));
    }
  }

  // --- front door ---
  g.add(box(1.6, 2.7, 0.16, 7, 4.7, 2.56, PAL.trim));
  g.add(box(1.2, 2.5, 0.14, 7, 4.6, 2.62, PAL.doorGreen));
  g.add(box(0.1, 0.1, 0.08, 7.45, 4.5, 2.72, PAL.gold));

  // --- windows: two floors, front + visible side ---
  addWindow(g, 4.9, 4.6, 2.5, 'z'); addWindow(g, 9.1, 4.6, 2.5, 'z');
  addWindow(g, 4.9, 6.8, 2.5, 'z'); addWindow(g, 7, 6.8, 2.5, 'z'); addWindow(g, 9.1, 6.8, 2.5, 'z');
  addWindow(g, 10.5, 4.6, -1, 'x'); addWindow(g, 10.5, 4.6, 1, 'x');
  addWindow(g, 10.5, 6.8, -1, 'x'); addWindow(g, 10.5, 6.8, 1, 'x');
  // back wall windows (visible when orbiting behind)
  for (const x of [5.5, 8.5]) {
    g.add(box(1.2, 1.4, 0.14, x, 4.6, -2.56, PAL.trim));
    g.add(box(0.85, 1.05, 0.12, x, 4.6, -2.6, PAL.glass));
    g.add(box(1.2, 1.4, 0.14, x, 6.8, -2.56, PAL.trim));
    g.add(box(0.85, 1.05, 0.12, x, 6.8, -2.6, PAL.glass));
  }

  world.add(g);
}

// ---------------------------------------------------------------------
// Attached red barn wing (one story, mini gambrel roof, big doors)
// ---------------------------------------------------------------------
{
  const g = new THREE.Group();
  const vox = new Voxels();
  const xs = [-1, 0, 1, 2, 3];
  const zs = [-1, 0, 1, 2, 3];
  for (const y of [3.5, 4.5]) {
    for (const x of xs) {
      for (const z of zs) {
        const perim = (x === -1 || x === 3 || z === -1 || z === 3);
        if (!perim) continue;
        if (z === 3 && (x === 0 || x === 1) && y === 3.5) continue; // door opening
        const corner = (x === -1 || x === 3) && (z === -1 || z === 3);
        vox.add(x, y, z, corner ? jitterRGB(PAL.trim, 0.04) : jitterRGB(pick(PAL.wingRed), 0.09));
      }
    }
  }
  vox.build(g);

  g.add(box(5.8, 1, 5.6, 1, 6.5, 1, jitterRGB(pick(PAL.roofRed), 0.04)));
  g.add(box(3.4, 0.6, 5.6, 1, 7.3, 1, jitterRGB(pick(PAL.roofRed), 0.04)));
  g.add(box(1.6, 0.3, 5.6, 1, 7.75, 1, jitterRGB(pick(PAL.roofRed), 0.04)));

  // big barn doors + frame + loft window on the front face
  g.add(box(2.6, 2.5, 0.16, 1, 4.25, 3.56, PAL.trim));
  g.add(box(2.2, 2.3, 0.14, 1, 4.15, 3.62, jitterRGB(PAL.doorWood, 0.06)));
  g.add(box(1.0, 1.0, 0.14, 1, 5.6, 3.56, PAL.trim));
  g.add(box(0.7, 0.7, 0.12, 1, 5.6, 3.6, PAL.glass));

  world.add(g);
}

// ---------------------------------------------------------------------
// Silo: voxel cylinder, white band, stepped white dome cap
// ---------------------------------------------------------------------
{
  const g = new THREE.Group();
  const vox = new Voxels();
  const { x: cx, z: cz } = SILO;

  for (let k = 3.5; k <= 10.5; k += 1) {
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        if (Math.hypot(gx, gz) > SILO.r - 0.05) continue;
        const isBand = (k === 9.5);
        vox.add(cx + gx, k, cz + gz,
          isBand ? jitterRGB(PAL.trim, 0.04) : jitterRGB(pick(PAL.siloRed), 0.09));
      }
    }
  }
  const dome = [[11.5, 1.9], [12.5, 1.25], [13.5, 0.4]];
  for (const [y, r] of dome) {
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        if (Math.hypot(gx, gz) > r) continue;
        vox.add(cx + gx, y, cz + gz, jitterRGB(PAL.trim, 0.03));
      }
    }
  }
  vox.build(g);
  g.add(box(0.45, 0.44, 0.45, cx, 14.22, cz, jitterRGB(PAL.trim, 0.03)));
  g.add(box(0.16, 1.8, 1.15, cx + 2.52, 3.9, cz, PAL.siloDoor));
  world.add(g);
}

// ---------------------------------------------------------------------
// Wheat & carrot fields: tilled soil, furrows, instanced crops
// ---------------------------------------------------------------------
{
  // soil beds + furrow ridges
  const soil = new THREE.Group();
  soil.add(box(WHEAT.x1 - WHEAT.x0, 0.14, WHEAT.z1 - WHEAT.z0,
    (WHEAT.x0 + WHEAT.x1) / 2, 3.07, (WHEAT.z0 + WHEAT.z1) / 2, jitterRGB(PAL.tilled, 0.06)));
  soil.add(box(CARROT.x1 - CARROT.x0, 0.14, CARROT.z1 - CARROT.z0,
    (CARROT.x0 + CARROT.x1) / 2, 3.07, (CARROT.z0 + CARROT.z1) / 2, jitterRGB(PAL.tilled, 0.06)));
  for (let z = WHEAT.z0 + 0.35; z < WHEAT.z1; z += 0.55) {
    soil.add(box(WHEAT.x1 - WHEAT.x0 - 0.4, 0.12, 0.42,
      (WHEAT.x0 + WHEAT.x1) / 2, 3.16, z, jitterRGB(PAL.furrow, 0.08)));
  }
  for (let z = CARROT.z0 + 0.3; z < CARROT.z1; z += 0.6) {
    soil.add(box(CARROT.x1 - CARROT.x0 - 0.4, 0.12, 0.42,
      (CARROT.x0 + CARROT.x1) / 2, 3.16, z, jitterRGB(PAL.furrow, 0.08)));
  }
  world.add(soil);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
        e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();

  // wheat: straw stalks + golden heads on the furrows
  const stalkData = [], headData = [];
  for (let z = WHEAT.z0 + 0.35; z < WHEAT.z1 - 0.1; z += 0.55) {
    for (let x = WHEAT.x0 + 0.25; x < WHEAT.x1 - 0.1; x += 0.42) {
      const jx = x + rand(-0.1, 0.1), jz = z + rand(-0.08, 0.08);
      stalkData.push({ x: jx, y: 3.2, z: jz, sy: rand(0.7, 0.95), col: jitterRGB(pick(PAL.straw), 0.1) });
      headData.push({ x: jx, y: 3.2 + rand(0.78, 1.02), z: jz, col: jitterRGB(pick(PAL.wheatHead), 0.08) });
    }
  }
  const stalkGeo = new THREE.BoxGeometry(0.07, 1, 0.07); stalkGeo.translate(0, 0.5, 0);
  const headGeo = new THREE.BoxGeometry(0.16, 0.3, 0.16);
  const stalks = new THREE.InstancedMesh(stalkGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), stalkData.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), headData.length);
  stalkData.forEach((s, i) => {
    e.set(0, rand(0, Math.PI), 0); q.setFromEuler(e);
    v.set(s.x, s.y, s.z); s3.set(1, s.sy, 1);
    m4.compose(v, q, s3); stalks.setMatrixAt(i, m4); stalks.setColorAt(i, s.col);
    v.set(headData[i].x, headData[i].y, headData[i].z); s3.set(1, 1, 1);
    m4.compose(v, q, s3); heads.setMatrixAt(i, m4); heads.setColorAt(i, headData[i].col);
  });
  stalks.castShadow = heads.castShadow = true;
  stalks.frustumCulled = heads.frustumCulled = false;
  stalks.receiveShadow = heads.receiveShadow = true;
  world.add(stalks, heads);

  // carrots: leafy tufts with orange shoulders peeking out of the rows
  const leafData = [], rootData = [];
  for (let z = CARROT.z0 + 0.3; z < CARROT.z1 - 0.1; z += 0.6) {
    for (let x = CARROT.x0 + 0.25; x < CARROT.x1 - 0.1; x += 0.45) {
      const jx = x + rand(-0.08, 0.08), jz = z + rand(-0.06, 0.06);
      leafData.push({ x: jx, y: 3.22, z: jz, col: jitterRGB(pick(PAL.carrotLeaf), 0.1) });
      rootData.push({ x: jx, y: 3.24, z: jz, col: jitterRGB(PAL.carrotRoot, 0.08) });
    }
  }
  const leafGeo = new THREE.BoxGeometry(0.16, 0.3, 0.16); leafGeo.translate(0, 0.15, 0);
  const rootGeo = new THREE.BoxGeometry(0.2, 0.14, 0.2);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), leafData.length);
  const roots = new THREE.InstancedMesh(rootGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), rootData.length);
  leafData.forEach((l, i) => {
    e.set(0, rand(0, Math.PI), 0); q.setFromEuler(e);
    v.set(l.x, l.y, l.z); s3.set(1, rand(0.8, 1.2), 1);
    m4.compose(v, q, s3); leaves.setMatrixAt(i, m4); leaves.setColorAt(i, l.col);
    v.set(rootData[i].x, rootData[i].y, rootData[i].z); s3.set(1, 1, 1);
    m4.compose(v, q, s3); roots.setMatrixAt(i, m4); roots.setColorAt(i, rootData[i].col);
  });
  leaves.frustumCulled = roots.frustumCulled = false;
  world.add(leaves, roots);
}

// ---------------------------------------------------------------------
// Post-and-rail fence around the fields (gate on the east side)
// ---------------------------------------------------------------------
{
  const vox = new Voxels();
  const posts = [];
  const run = (ax, az, bx, bz, gateD0, gateD1) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 1.6));
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    for (let i = 0; i <= n; i++) {
      const t = i / n, d = t * len;
      if (gateD0 !== undefined && d > gateD0 && d < gateD1) continue;
      posts.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t });
    }
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, dm = ((t0 + t1) / 2) * len;
      if (gateD0 !== undefined && dm > gateD0 && dm < gateD1) continue;
      const mx = ax + (bx - ax) * (t0 + t1) / 2;
      const mz = az + (bz - az) * (t0 + t1) / 2;
      const seg = len / n;
      for (const ry of [3.62, 4.02]) {
        const col = jitterRGB(PAL.fenceWood, 0.08);
        if (alongX) vox.add(mx, ry, mz, col, seg, 0.1, 0.1);
        else vox.add(mx, ry, mz, col, 0.1, 0.1, seg);
      }
    }
  };
  const { x0: X0, x1: X1, z0: Z0, z1: Z1 } = FIELD;
  run(X0, Z0, X1, Z0);                 // south
  run(X1, Z0, X1, Z1, 7.7, 9.3);       // east (gate gap)
  run(X1, Z1, X0, Z1);                 // north
  run(X0, Z1, X0, Z0);                 // west
  for (const p of posts) {
    vox.add(p.x, 3.55, p.z, jitterRGB(PAL.fenceWood, 0.08), 0.16, 1.1, 0.16);
  }
  vox.build(world);
}

// ---------------------------------------------------------------------
// Windmill on the left hill: lattice tower + spinning 12-blade wheel
// ---------------------------------------------------------------------
let millWheel = null;
{
  const g = new THREE.Group();
  const base = heightAt(MILL.x, MILL.z);
  g.position.set(MILL.x, base, MILL.z);

  const vox = new Voxels();
  for (let k = 0; k < 8; k++) {
    const h = 1.5 - k * 0.13;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      vox.add(sx * h, k + 0.5, sz * h, jitterRGB(pick(PAL.millGray), 0.06), 0.24, 1, 0.24);
    }
    if (k === 2 || k === 4 || k === 6) {
      const col = jitterRGB(PAL.millGray, 0.06);
      for (const s of [-1, 1]) {
        vox.add(0, k + 0.5, s * h, col, 2 * h, 0.12, 0.12);
        vox.add(s * h, k + 0.5, 0, col, 0.12, 0.12, 2 * h);
      }
    }
  }
  vox.build(g);

  // head + wheel + tail, oriented to face the camera azimuth
  const top = new THREE.Group();
  top.position.set(0, 8.0, 0);
  top.rotation.y = Math.PI / 4;
  top.add(box(0.8, 0.6, 1.0, 0, 0.2, 0, PAL.millDark));
  const wheel = new THREE.Group();
  wheel.position.set(0, 0.5, 0.45);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = box(0.34, 1.5, 0.08, Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0,
      i % 2 ? PAL.millBlade : jitterRGB(PAL.millBlade, 0.05));
    b.rotation.z = a - Math.PI / 2;
    wheel.add(b);
  }
  wheel.add(box(0.45, 0.45, 0.5, 0, 0, 0.1, jitterRGB(pick(PAL.roofRed), 0.04))); // hub
  top.add(wheel);
  top.add(box(0.12, 0.12, 2.6, 0, 0.5, -1.5, PAL.millDark));  // tail boom
  top.add(box(0.1, 0.8, 1.4, 0, 0.6, -2.6, PAL.millBlade));    // tail vane
  g.add(top);
  millWheel = wheel;
  world.add(g);
}

// ---------------------------------------------------------------------
// Grass blades + wildflowers (instanced)
// ---------------------------------------------------------------------
{
  const bladeGeo = new THREE.BoxGeometry(0.18, 1, 0.18);
  bladeGeo.translate(0, 0.5, 0);
  const bladeData = [];
  const addBlade = (x, z, minH, maxH) => {
    if (blocked(x, z)) return;
    bladeData.push({
      x, y: heightAt(x, z), z,
      sy: rand(minH, maxH),
      sx: rand(0.75, 1.35),
      rot: rand(0, Math.PI),
      col: jitterRGB(rng() < 0.12 ? pick(PAL.grassDry) : pick(PAL.grass), 0.13),
    });
  };
  // dense clusters across the foreground pasture
  for (let c = 0; c < 80; c++) {
    const cx = rand(1.5, 13.2), cz = rand(3.5, 13.2);
    const n = randInt(8, 18);
    for (let b = 0; b < n; b++) addBlade(cx + rand(-1.8, 1.8), cz + rand(-1.8, 1.8), 0.45, 1.15);
  }
  // sparse blades everywhere else, including the hills
  for (let b = 0; b < 380; b++) addBlade(rand(-13.2, 13.2), rand(-13.2, 13.2), 0.35, 0.85);

  const blades = new THREE.InstancedMesh(
    bladeGeo,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    bladeData.length
  );
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
        e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  bladeData.forEach((b, idx) => {
    e.set(0, b.rot, 0); q.setFromEuler(e);
    v.set(b.x, b.y, b.z); s3.set(b.sx, b.sy, b.sx);
    m4.compose(v, q, s3);
    blades.setMatrixAt(idx, m4);
    blades.setColorAt(idx, b.col);
  });
  blades.castShadow = true;
  blades.receiveShadow = true;
  blades.frustumCulled = false;
  world.add(blades);
}

{
  const stemGeo = new THREE.BoxGeometry(0.07, 1, 0.07);
  stemGeo.translate(0, 0.5, 0);
  const headGeo = new THREE.BoxGeometry(0.26, 0.2, 0.26);
  const flowers = [];
  for (let c = 0; c < 24; c++) {
    const cx = rand(1.5, 12.5), cz = rand(3.5, 12.5);
    const n = randInt(2, 4);
    for (let f = 0; f < n; f++) {
      const x = cx + rand(-1.2, 1.2), z = cz + rand(-1.2, 1.2);
      if (blocked(x, z)) continue;
      flowers.push({
        x, z, y: heightAt(x, z),
        h: rand(0.35, 0.6),
        rot: rand(0, Math.PI),
        col: rng() < 0.6 ? jitterRGB(PAL.flowerYellow, 0.1) : jitterRGB(PAL.flowerPurple, 0.1),
      });
    }
  }
  const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), flowers.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), flowers.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
        e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  const stemCol = new THREE.Color();
  flowers.forEach((f, idx) => {
    e.set(0, f.rot, 0); q.setFromEuler(e);
    v.set(f.x, f.y, f.z); s3.set(1, f.h, 1);
    m4.compose(v, q, s3);
    stems.setMatrixAt(idx, m4);
    stems.setColorAt(idx, stemCol.set(pick(PAL.stem)));
    v.set(f.x, f.y + f.h + 0.07, f.z); s3.set(1, 1, 1);
    m4.compose(v, q, s3);
    heads.setMatrixAt(idx, m4);
    heads.setColorAt(idx, f.col);
  });
  stems.castShadow = true; stems.frustumCulled = false;
  heads.castShadow = true; heads.frustumCulled = false;
  stems.receiveShadow = true; heads.receiveShadow = true;
  world.add(stems, heads);
}

// ---------------------------------------------------------------------
// Animals: cow (hero), sheep, chickens, pigs
// ---------------------------------------------------------------------
let cowTail = null;
function buildCow() {
  const g = new THREE.Group();
  const M = (w, h, d, x, y, z, color) => { g.add(box(w, h, d, x, y, z, color)); };
  const S = PAL.cowSpot;
  for (const [lx, lz] of [[1.05, 0.55], [1.05, -0.55], [-1.05, 0.55], [-1.05, -0.55]]) {
    M(0.5, 0.9, 0.5, lx, 0.7, lz, PAL.cowWhite);
    M(0.52, 0.28, 0.52, lx, 0.14, lz, PAL.cowHoof);
  }
  M(2.9, 1.3, 1.5, 0, 1.8, 0, PAL.cowWhite);
  M(1.05, 1.0, 0.95, 1.95, 2.15, 0, PAL.cowWhite);
  M(0.4, 0.42, 0.6, 2.62, 1.92, 0, PAL.cowSnout);
  M(0.07, 0.09, 0.09, 2.84, 1.98, 0.14, S);
  M(0.07, 0.09, 0.09, 2.84, 1.98, -0.14, S);
  M(0.07, 0.18, 0.18, 2.49, 2.4, 0.26, S);
  M(0.07, 0.18, 0.18, 2.49, 2.4, -0.26, S);
  M(0.3, 0.18, 0.34, 1.62, 2.62, 0.6, PAL.cowWhite);
  M(0.3, 0.18, 0.34, 1.62, 2.62, -0.6, PAL.cowWhite);
  M(0.2, 0.26, 0.2, 1.72, 2.78, 0.3, PAL.cowHorn);
  M(0.2, 0.26, 0.2, 1.72, 2.78, -0.3, PAL.cowHorn);
  M(1.1, 0.75, 0.06, 0.45, 1.95, 0.76, S);
  M(0.55, 0.45, 0.06, -0.15, 1.55, 0.76, S);
  M(0.6, 0.5, 0.06, -0.95, 2.0, 0.76, S);
  M(0.9, 0.06, 0.75, 0.2, 2.46, 0.05, S);
  M(0.45, 0.06, 0.4, -0.75, 2.46, -0.2, S);
  M(0.95, 0.7, 0.06, -0.3, 1.85, -0.76, S);
  M(0.5, 0.4, 0.06, 0.7, 2.1, -0.76, S);
  M(0.06, 0.8, 0.7, -1.46, 1.9, 0.1, S);
  M(0.4, 0.4, 0.05, 1.9, 2.0, 0.48, S);
  M(0.55, 0.3, 0.55, -0.85, 1.05, 0, PAL.cowSnout);
  cowTail = new THREE.Group();
  cowTail.position.set(-1.48, 2.35, 0);
  cowTail.add(box(0.16, 1.0, 0.16, 0, -0.5, 0, PAL.cowWhite));
  cowTail.add(box(0.26, 0.3, 0.26, 0, -1.1, 0, S));
  g.add(cowTail);
  return g;
}

function buildSheep() {
  const g = new THREE.Group();
  g.add(box(1.5, 1.0, 1.0, 0, 0.95, 0, jitterRGB(pick(PAL.wool), 0.04)));
  for (const [fx, fy, fz] of [[0.4, 1.5, 0.3], [-0.3, 1.55, -0.25], [0, 1.6, 0], [0.5, 1.2, -0.4], [-0.5, 1.25, 0.4]]) {
    g.add(box(0.45, 0.45, 0.45, fx, fy, fz, jitterRGB(pick(PAL.wool), 0.05)));
  }
  g.add(box(0.5, 0.5, 0.45, 0.95, 1.05, 0, PAL.sheepFace));       // head
  g.add(box(0.16, 0.1, 0.1, 0.95, 1.2, 0.28, PAL.sheepFace));     // ears
  g.add(box(0.16, 0.1, 0.1, 0.95, 1.2, -0.28, PAL.sheepFace));
  g.add(box(0.1, 0.1, 0.1, 1.21, 1.12, 0.12, PAL.cowSpot));       // eyes
  g.add(box(0.1, 0.1, 0.1, 1.21, 1.12, -0.12, PAL.cowSpot));
  for (const [lx, lz] of [[0.5, 0.3], [0.5, -0.3], [-0.5, 0.3], [-0.5, -0.3]]) {
    g.add(box(0.18, 0.55, 0.18, lx, 0.28, lz, PAL.sheepFace));
  }
  g.add(box(0.22, 0.22, 0.22, -0.8, 1.0, 0, jitterRGB(pick(PAL.wool), 0.04))); // tail
  return g;
}

const chickens = [];
function buildChicken(bodyCol) {
  const g = new THREE.Group();
  g.add(box(0.45, 0.4, 0.32, 0, 0.42, 0, bodyCol));
  g.add(box(0.2, 0.28, 0.1, -0.28, 0.58, 0, jitterRGB(bodyCol, 0.1)));  // tail
  g.add(box(0.26, 0.26, 0.24, 0.28, 0.72, 0, bodyCol));                 // head
  g.add(box(0.1, 0.14, 0.08, 0.28, 0.9, 0, PAL.comb));                  // comb
  g.add(box(0.12, 0.08, 0.1, 0.44, 0.7, 0, PAL.beak));                  // beak
  g.add(box(0.06, 0.06, 0.06, 0.4, 0.76, 0.1, PAL.cowSpot));            // eye
  g.add(box(0.06, 0.06, 0.06, 0.4, 0.76, -0.1, PAL.cowSpot));
  for (const lz of [0.1, -0.1]) {
    g.add(box(0.06, 0.25, 0.06, 0.02, 0.12, lz, PAL.beak));
  }
  g.scale.setScalar(1.3); // readable at diorama scale
  g.userData.phase = rand(0, Math.PI * 2);
  chickens.push(g);
  return g;
}

function buildPig() {
  const g = new THREE.Group();
  g.add(box(1.3, 0.8, 0.8, 0, 0.75, 0, PAL.pigPink));
  g.add(box(0.18, 0.3, 0.34, 0.72, 0.7, 0, PAL.pigDark));   // snout
  g.add(box(0.06, 0.08, 0.08, 0.82, 0.74, 0.08, PAL.cowSpot));
  g.add(box(0.06, 0.08, 0.08, 0.82, 0.74, -0.08, PAL.cowSpot));
  g.add(box(0.16, 0.2, 0.1, 0.45, 1.2, 0.28, PAL.pigDark)); // ears
  g.add(box(0.16, 0.2, 0.1, 0.45, 1.2, -0.28, PAL.pigDark));
  g.add(box(0.06, 0.06, 0.06, 0.66, 0.95, 0.24, PAL.cowSpot));
  g.add(box(0.06, 0.06, 0.06, 0.66, 0.95, -0.24, PAL.cowSpot));
  for (const [lx, lz] of [[0.45, 0.25], [0.45, -0.25], [-0.45, 0.25], [-0.45, -0.25]]) {
    g.add(box(0.2, 0.4, 0.2, lx, 0.2, lz, PAL.pigDark));
  }
  g.add(box(0.1, 0.1, 0.16, -0.68, 0.95, 0, PAL.pigDark));  // curly tail
  return g;
}

function placeAnimal(g, x, z, rot) {
  g.position.set(x, heightAt(x, z), z);
  g.rotation.y = rot;
  world.add(g);
}

{
  const cow = buildCow();
  placeAnimal(cow, COW.x, COW.z, Math.PI / 4);
  cow.scale.setScalar(1.15);

  placeAnimal(buildSheep(), 9.5, 9.5, 0.8);
  placeAnimal(buildSheep(), 11.5, 7.0, -2.2);
  placeAnimal(buildSheep(), 8.0, 12.0, 2.6);

  const chickSpots = [[3.5, 10.5], [4.6, 11.8], [6.6, 10.2], [10.2, 11.6], [12.0, 9.3], [2.9, 8.6]];
  chickSpots.forEach(([x, z], i) => {
    placeAnimal(buildChicken(i % 2 ? pick(PAL.chickBrown) : pick(PAL.chickWhite)), x, z, rand(0, Math.PI * 2));
  });

  placeAnimal(buildPig(), 12.2, 12.2, 0.6);
  placeAnimal(buildPig(), 10.6, 12.9, -1.8);
}

// ---------------------------------------------------------------------
// Trees: brown trunks, two-tone (olive + lime) voxel canopies
// ---------------------------------------------------------------------
{
  const vox = new Voxels();
  for (const [tx, tz, s] of TREES) {
    const base = heightAt(tx, tz);
    const trunkH = Math.max(2, Math.round(2.6 * s));
    for (let k = 0; k < trunkH; k++) {
      vox.add(tx, base + k + 0.5, tz, jitterRGB(pick(PAL.trunk), 0.08));
    }
    const cy = base + trunkH + 1.2 * s;
    const RX = 2.05 * s, RY = 1.65 * s;
    const R = Math.ceil(Math.max(RX, RY)) + 1;
    for (let gx = -R; gx <= R; gx++) {
      for (let gy = -R; gy <= R; gy++) {
        for (let gz = -R; gz <= R; gz++) {
          const d = (gx * gx) / (RX * RX) + (gy * gy) / (RY * RY) + (gz * gz) / (RX * RX);
          if (d > 1) continue;
          if (rng() < 0.1 * d) continue;
          const r = rng();
          let col;
          if (gy <= 0 && r < 0.4) col = jitterRGB(PAL.leafDark, 0.1);
          else if (r < 0.68) col = jitterRGB(pick(PAL.leafLime), 0.1);
          else col = jitterRGB(pick(PAL.leafOlive), 0.1);
          vox.add(tx + gx, cy + gy, tz + gz, col);
        }
      }
    }
  }
  vox.build(world);
}

// ---------------------------------------------------------------------
// Clouds: puffy voxel clusters of white + cream blocks
// ---------------------------------------------------------------------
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
    { x: -15.0, y: 14.2, z: 5.5, s: 0.95 },
    { x: 0.5, y: 13.4, z: -11.5, s: 0.85 },
    { x: 16.0, y: 10.6, z: -7.5, s: 0.7 },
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

// ---------------------------------------------------------------------
// Controls: scroll wheel = zoom, hold right mouse = orbit
// ---------------------------------------------------------------------
const dom = renderer.domElement;
dom.addEventListener('contextmenu', (e) => e.preventDefault());

let dragging = false;
let lastX = 0, lastY = 0;
dom.addEventListener('mousedown', (e) => {
  if (e.button !== 2) return;
  dragging = true;
  lastX = e.clientX; lastY = e.clientY;
  dom.style.cursor = 'grabbing';
});
window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  orbit.tAz -= dx * 0.006;
  orbit.tPol = THREE.MathUtils.clamp(orbit.tPol - dy * 0.005, 0.35, 1.35);
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2 && dragging) {
    dragging = false;
    dom.style.cursor = 'default';
  }
});
dom.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.tZoom = THREE.MathUtils.clamp(orbit.tZoom * (e.deltaY > 0 ? 0.88 : 1.14), 0.55, 3.5);
}, { passive: false });

// ---------------------------------------------------------------------
// Animation + resize
// ---------------------------------------------------------------------
const clock = new THREE.Clock();
let tAccum = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  tAccum += dt;
  const t = tAccum;

  // smooth orbit / zoom
  const k = 1 - Math.exp(-10 * dt);
  orbit.az += (orbit.tAz - orbit.az) * k;
  orbit.pol += (orbit.tPol - orbit.pol) * k;
  orbit.zoom += (orbit.tZoom - orbit.zoom) * k;
  applyCamera();

  // the floating island bobs very gently
  world.position.y = Math.sin(t * 0.55) * 0.14;
  // clouds drift and bob
  for (const c of clouds) {
    c.position.y = c.userData.y + Math.sin(t * 0.5 + c.userData.p) * 0.3;
    c.position.x = c.userData.x + Math.sin(t * 0.11 + c.userData.p * 1.7) * 1.4;
  }
  // windmill wheel spins; chickens peck; cow tail sways
  if (millWheel) millWheel.rotation.z -= dt * 1.1;
  for (const c of chickens) {
    const s = Math.sin(t * 2.2 + c.userData.phase);
    c.rotation.z = s > 0 ? -s * 0.3 : 0;
  }
  if (cowTail) cowTail.rotation.x = Math.sin(t * 1.8) * 0.12;

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  frameCamera();
});