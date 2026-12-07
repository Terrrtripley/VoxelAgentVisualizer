/* =====================================================================
   COZY VILLAGE QUARTER — sector 4 of 5
   Wedge +180°..+252° (center 216°), radii 13..52.

   A perfectly circular island sliced into five 72° sectors; this module
   owns the warm storybook village: a ring of cottages around a grassy
   green with a wishing well, a striped market stall, picket-fenced
   kitchen gardens, post lanterns, a swaying laundry line, chimney smoke
   and a handful of villagers (plus one very good dog) strolling the lanes.

   Static geometry is batched into a few Voxels InstancedMeshes grouped by
   material family (wall / roof / stone / wood / glass / lantern / garden /
   goods).  Only villagers, dog, laundry cloths and smoke are dynamic.
   ===================================================================== */

import * as THREE from 'three';
import { rand, randInt, pick } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels, box } from '../utils/voxels.js';
import { sectorPoint } from '../world/terrain.js';

const DEG = Math.PI / 180;

/* ---------------------------------------------------------------------
   Sector frame — the radial path runs along the 216° center ray
   --------------------------------------------------------------------- */
const S_C = Math.cos(216 * DEG);   // ≈ -0.8090
const S_S = Math.sin(216 * DEG);   // ≈ -0.5878
const PX = -S_S;                   // unit perpendicular to the ray (x)
const PZ = S_C;                    // unit perpendicular to the ray (z)

function rayPt(r, off = 0) {
  return { x: S_C * r + PX * off, z: S_S * r + PZ * off };
}
// radial distance / perpendicular offset of a world column
function pathInfo(x, z) {
  return { r: S_C * x + S_S * z, perp: PX * x + PZ * z };
}

/* ---------------------------------------------------------------------
   Layout (module scope so planTerrain and build agree exactly)
   --------------------------------------------------------------------- */
const GREEN = sectorPoint('village', 35, 7);   // ≈ (-25.6, -23.9)
const GREEN_R = 9.2;
const WELL = { x: Math.round(GREEN.x), z: Math.round(GREEN.z) };  // (-26, -24)
const STALL = { x: -18.6, z: -20.8 };

// dir = which wall the front door is on. `gable` = 'front' puts the
// stepped triangle toward the door, 'side' puts the eaves toward it.
const COTTAGES = [
  { x: -37, z: -17, w: 5, d: 4, dir: 'x+', stories: 1, gable: 'front',
    wall: 'stuccoCream', roof: 'roofTerracotta', timber: false,
    chimney: true, attic: true, ivy: true, door: PAL.doorGreen },
  { x: -38, z: -26, w: 5, d: 5, dir: 'x+', stories: 2, gable: 'side',
    wall: 'stuccoSage', roof: 'roofSlateBlue', timber: false,
    chimney: true, attic: false, ivy: false, door: PAL.doorWood },
  { x: -31, z: -32, w: 5, d: 5, dir: 'z+', stories: 1, gable: 'front',
    wall: 'stuccoTerracotta', roof: 'roofCedar', timber: true,
    chimney: true, attic: true, ivy: true, door: PAL.siloDoor },
  { x: -19, z: -35, w: 5, d: 4, dir: 'z+', stories: 1, gable: 'side',
    wall: 'stuccoCream', roof: 'roofSlateBlue', timber: true,
    chimney: false, attic: false, ivy: false, door: PAL.doorGreen },
  { x: -14, z: -17, w: 4, d: 4, dir: 'x-', stories: 1, gable: 'front',
    wall: 'stuccoSage', roof: 'roofTerracotta', timber: false,
    chimney: false, attic: true, ivy: true, door: PAL.doorWood },
  { x: -16, z: -28, w: 4, d: 5, dir: 'x-', stories: 2, gable: 'side',
    wall: 'stuccoCream', roof: 'roofCedar', timber: false,
    chimney: false, attic: false, ivy: false, door: PAL.doorGreen },
];

const GARDENS = [
  { x0: -31.5, z0: -12.5, x1: -28.0, z1: -9.5, gap: 'z-' },
  { x0: -33.6, z0: -16.4, x1: -30.6, z1: -13.4, gap: 'x-' },
  { x0: -14.5, z0: -23.0, x1: -11.0, z1: -20.0, gap: 'z+' },
];

// small orchard / shade trees between the cottages and the rim
const TREES = [
  { x: -44, z: -17, s: 1.15 },
  { x: -41, z: -11, s: 0.95 },
  { x: -24, z: -41, s: 1.05 },
  { x: -29, z: -38.5, s: 0.9 },
  { x: -42.5, z: -20.8, s: 0.95 },
  { x: -20, z: -40, s: 0.85 },
];

// post lanterns: two along the entry path, three on the green, one at the stall
const LANTERNS = [
  rayPt(16.5, 2.9), rayPt(16.5, -2.9),
  rayPt(23.5, 3.0), rayPt(23.5, -3.0),
  { x: GREEN.x + 8.6 * Math.cos(110 * DEG), z: GREEN.z + 8.6 * Math.sin(110 * DEG) },
  { x: GREEN.x + 8.6 * Math.cos(200 * DEG), z: GREEN.z + 8.6 * Math.sin(200 * DEG) },
  { x: GREEN.x + 8.6 * Math.cos(300 * DEG), z: GREEN.z + 8.6 * Math.sin(300 * DEG) },
  { x: STALL.x - 2.5, z: STALL.z + 2.3 },
];

/* ---- derived cottage data (rotation, world footprint, door position) ---- */
const ROT = { 'x+': Math.PI / 2, 'x-': -Math.PI / 2, 'z+': 0, 'z-': Math.PI };

function l2w(c, lx, lz) {
  return { x: c.x + lx * c.cs + lz * c.sn, z: c.z - lx * c.sn + lz * c.cs };
}

for (const c of COTTAGES) {
  const rot = ROT[c.dir];
  c.cs = Math.round(Math.cos(rot));
  c.sn = Math.round(Math.sin(rot));
  const swap = Math.abs(c.sn) === 1;    // 90° rotations swap the footprint axes
  c.fw = swap ? c.d : c.w;              // world extent along x
  c.fd = swap ? c.w : c.d;              // world extent along z
  c.x0 = c.x - c.fw / 2;
  c.x1 = c.x + c.fw / 2;
  c.z0 = c.z - c.fd / 2;
  c.z1 = c.z + c.fd / 2;
  const doorLx = c.w % 2 ? 0 : -0.5;
  c.doorLocalX = doorLx;
  c.door = l2w(c, doorLx, c.d / 2 + 0.95);
}

/* ---- lane spine points: arrival lane from the radial path + 6 door spurs ---- */
const LANE = [];
function linePoints(a, b, step) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.round(len / step));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    out.push({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
  }
  return out;
}
{
  const RING_R = 5.0;                              // brick ring around the well
  const A = sectorPoint('village', 27.4);          // where the radial path ends
  const aDir = { x: GREEN.x - A.x, z: GREEN.z - A.z };
  const aLen = Math.hypot(aDir.x, aDir.z);
  const entry = {
    x: GREEN.x - (aDir.x / aLen) * RING_R,
    z: GREEN.z - (aDir.z / aLen) * RING_R,
  };
  LANE.push(...linePoints(A, entry, 0.9));

  for (const c of COTTAGES) {
    const dx = c.door.x - GREEN.x;
    const dz = c.door.z - GREEN.z;
    const len = Math.hypot(dx, dz) || 1;
    const ring = { x: GREEN.x + (dx / len) * RING_R, z: GREEN.z + (dz / len) * RING_R };
    LANE.push(...linePoints(ring, c.door, 0.9));
  }
}

/* ---------------------------------------------------------------------
   Static voxel families (one InstancedMesh each)
   --------------------------------------------------------------------- */
const V = {
  wall: new Voxels(),      // stucco walls + white trim
  roof: new Voxels(),      // shingles
  stone: new Voxels(),     // foundations, chimneys, well, walls, steps
  wood: new Voxels(),      // doors, timber, fences, posts, signposts
  glass: new Voxels(),     // emissive window panes (single glow pass)
  lantern: new Voxels(),   // emissive lantern heads
  garden: new Voxels(),    // crops, flowers, leaves, grass tufts
  goods: new Voxels(),     // awnings, bread, fruit, crates
};

const put = (fam, x, y, z, color, sx = 1, sy = sx, sz = sx) =>
  V[fam].add(x, y, z, color, sx, sy, sz);

// cottage-local placement: rotates positions and swaps box extents
function cput(c, fam, lx, ly, lz, color, sx = 1, sy = sx, sz = sx) {
  const p = l2w(c, lx, lz);
  const wsx = Math.abs(c.cs) * sx + Math.abs(c.sn) * sz;
  const wsz = Math.abs(c.sn) * sx + Math.abs(c.cs) * sz;
  V[fam].add(p.x, ly, p.z, color, wsx, sy, wsz);
}

/* ---- shared colour helpers ---- */
const stoneC = () => jitterRGB(pick(PAL.stone), 0.07);
const trimC = () => jitterRGB(PAL.trim, 0.03);
const woodC = () => jitterRGB(PAL.fenceWood, 0.08);
const glassC = () => jitterRGB(0xffd9a0, 0.05);

/* ---------------------------------------------------------------------
   Terrain phase 1 — pads, flats and painted lanes
   --------------------------------------------------------------------- */
export function planTerrain(terrain) {
  // village lawn: the quarter's open ground is meadow (lanes/beds repaint below)
  terrain.paintSector('village', 30, 51, 34, 'grass');
  for (const c of COTTAGES) {
    const pi = pathInfo(c.x, c.z);
    const half = Math.hypot(c.fw, c.fd) / 2;
    // keep the lawn disc clear of the radial path corridor
    const rad = Math.max(2.6, Math.min(half + 0.9, Math.abs(pi.perp) - 2.0));
    terrain.paintDisc(c.x, c.z, rad, 'grass');
  }

  // village green: broad flat lawn in the middle of the quarter
  terrain.pad(GREEN.x, GREEN.z, GREEN_R, 3, 2.6);

  // every cottage footprint sits dead flat (foundations never float)
  for (const c of COTTAGES) {
    terrain.rectPad(c.x0 - 1.7, c.z0 - 1.7, c.x1 + 1.7, c.z1 + 1.7, 3, 1.6);
  }

  // kitchen gardens + market stall pads
  for (const g of GARDENS) {
    terrain.rectPad(g.x0 - 0.9, g.z0 - 0.9, g.x1 + 0.9, g.z1 + 0.9, 3, 1.1);
  }
  terrain.pad(STALL.x, STALL.z, 3.6, 3, 1.5);

  // lane spurs: flatten the walk between the green edge and the doorsteps
  for (const p of LANE) {
    if (Math.hypot(p.x - GREEN.x, p.z - GREEN.z) > GREEN_R - 0.6) {
      terrain.pad(p.x, p.z, 1.6, 3, 1.0);
    }
  }

  // ---- surfaces ----
  terrain.paintDisc(GREEN.x, GREEN.z, GREEN_R, 'grass');

  // brick lane circling the wishing well
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    terrain.paintDisc(GREEN.x + Math.cos(a) * 5.0, GREEN.z + Math.sin(a) * 5.0, 1.5, 'brick');
  }
  // arrival lane + spurs out to every front door
  for (const p of LANE) terrain.paintDisc(p.x, p.z, 1.55, 'brick');

  // flagstone apron around the well, and under the market stall
  terrain.paintRect(WELL.x - 2.5, WELL.z - 2.5, WELL.x + 2.5, WELL.z + 2.5, 'flagstone');
  terrain.paintDisc(STALL.x, STALL.z, 3.2, 'flagstone');

  // tilled vegetable beds (painted last so they stay soil)
  for (const g of GARDENS) terrain.paintRect(g.x0, g.z0, g.x1, g.z1, 'tilled');

  // doorstep aprons
  for (const c of COTTAGES) terrain.paintDisc(c.door.x, c.door.z, 1.6, 'flagstone');
}

/* ---------------------------------------------------------------------
   Build helpers
   --------------------------------------------------------------------- */
let T_ = null;                                  // baked terrain (phase 2/3)
const groundY = (x, z) => T_.heightAt(Math.round(x), Math.round(z));

const chimneys = [];                            // { x, z, y } smoke anchors

/* ---- windows: trim plate + warm pane + mullions, on a local wall face ---- */
function addWindow(c, lx, ly, lz, nx, nz) {
  const alongX = nz !== 0;                      // pane faces ±z → plate is wide in x
  const pw = alongX ? 1.26 : 0.15;
  const pd = alongX ? 0.15 : 1.26;
  cput(c, 'wall', lx + nx * 0.07, ly, lz + nz * 0.07, trimC(), pw, 1.42, pd);

  const gw = alongX ? 0.88 : 0.14;
  const gd = alongX ? 0.14 : 0.88;
  cput(c, 'glass', lx + nx * 0.15, ly, lz + nz * 0.15, glassC(), gw, 1.0, gd);

  // cross mullions
  cput(c, 'wall', lx + nx * 0.21, ly, lz + nz * 0.21, trimC(),
    alongX ? 0.08 : 0.13, 1.0, alongX ? 0.13 : 0.08);
  cput(c, 'wall', lx + nx * 0.21, ly, lz + nz * 0.21, trimC(),
    alongX ? 0.88 : 0.13, 0.08, alongX ? 0.13 : 0.88);
}

/* ---- flower box under a window (local +z facade) ---- */
function addFlowerBox(c, lx, ly, lz) {
  cput(c, 'wood', lx, ly, lz, jitterRGB(pick(PAL.wagonWood), 0.07), 1.0, 0.3, 0.4);
  const cols = [PAL.blossomPink, PAL.flowerYellow, PAL.blossomMagenta];
  for (let i = 0; i < 3; i++) {
    cput(c, 'garden', lx - 0.32 + i * 0.32, ly + 0.25, lz,
      jitterRGB(cols[i], 0.08), 0.2, 0.2, 0.2);
    cput(c, 'garden', lx - 0.32 + i * 0.32, ly + 0.1, lz - 0.02,
      jitterRGB(pick(PAL.leafOlive), 0.1), 0.16, 0.16, 0.1);
  }
}

/* ---------------------------------------------------------------------
   Cottage
   --------------------------------------------------------------------- */
function buildCottage(c) {
  const y0 = groundY(c.x, c.z);
  const w = c.w;
  const d = c.d;
  const hw = w / 2;
  const hd = d / 2;
  const levels = c.stories * 2;                 // 2 blocks of wall per storey
  const doorLx = c.doorLocalX;

  const xs = [];
  for (let i = 0; i < w; i++) xs.push(-hw + 0.5 + i);
  const zs = [];
  for (let i = 0; i < d; i++) zs.push(-hd + 0.5 + i);
  const doorI = xs.indexOf(doorLx) >= 0
    ? xs.indexOf(doorLx)
    : w >> 1;

  const wallCols = PAL[c.wall];
  const roofCols = PAL[c.roof];
  const wC = () => jitterRGB(pick(wallCols), 0.05);
  const rC = () => jitterRGB(pick(roofCols), 0.07);

  // ---- stone foundation band ----
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < d; j++) {
      if (!(i === 0 || i === w - 1 || j === 0 || j === d - 1)) continue;
      cput(c, 'stone', xs[i], y0 + 0.5, zs[j], stoneC(), 1, 1, 1);
    }
  }

  // ---- walls: per-block, white corner quoins, door opening on the front ----
  for (let lv = 0; lv < levels; lv++) {
    const yy = y0 + 1.5 + lv;
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < d; j++) {
        const ex = i === 0 || i === w - 1;
        const ez = j === 0 || j === d - 1;
        if (!ex && !ez) continue;
        if (j === d - 1 && i === doorI && lv < 2) continue;    // door hole
        const corner = ex && ez;
        cput(c, 'wall', xs[i], yy, zs[j], corner ? trimC() : wC(), 1, 1, 1);
      }
    }
  }

  // ---- honey timber framing ----
  if (c.timber) {
    const tC = () => jitterRGB(pick(PAL.honeyTimber), 0.07);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cput(c, 'wood', sx * (hw - 0.5), y0 + 1 + levels / 2, sz * (hd - 0.5),
          tC(), 0.26, levels, 0.26);
      }
    }
    for (let s = 0; s < c.stories; s++) {
      const yy = y0 + 1 + 2 * (s + 1) - 0.12;
      cput(c, 'wood', 0, yy, hd - 0.5, tC(), w - 0.55, 0.24, 0.24);
      cput(c, 'wood', 0, yy, -(hd - 0.5), tC(), w - 0.55, 0.24, 0.24);
      cput(c, 'wood', hw - 0.5, yy, 0, tC(), 0.24, 0.24, d - 0.55);
      cput(c, 'wood', -(hw - 0.5), yy, 0, tC(), 0.24, 0.24, d - 0.55);
    }
    // a couple of front studs
    for (const sx of [-hw + 1.1, hw - 1.1]) {
      cput(c, 'wood', sx, y0 + 2.0, hd - 0.5, tC(), 0.2, 1.8, 0.2);
    }
  }

  // ---- front door, frame, knob, stone steps, door lantern ----
  cput(c, 'wall', doorLx, y0 + 2.0, hd + 0.03, trimC(), 1.3, 2.15, 0.12);
  cput(c, 'wood', doorLx, y0 + 1.95, hd + 0.13,
    jitterRGB(c.door, 0.05), 0.98, 1.9, 0.1);
  cput(c, 'wood', doorLx + 0.3, y0 + 1.9, hd + 0.2,
    jitterRGB(PAL.gold, 0.05), 0.1, 0.1, 0.06);
  cput(c, 'stone', doorLx, y0 + 0.2, hd + 0.6, stoneC(), 1.5, 0.4, 0.9);
  cput(c, 'stone', doorLx, y0 + 0.55, hd + 0.4, stoneC(), 1.3, 0.3, 0.5);
  // little canopy over the door (two-storey cottages have wall to spare)
  if (c.stories > 1) {
    cput(c, 'wood', doorLx, y0 + 3.0, hd + 0.32, jitterRGB(pick(PAL.roofCedar), 0.06),
      1.7, 0.18, 0.85);
  }
  // warm lantern hung over the door, tucked under the eave
  cput(c, 'wood', doorLx, y0 + 2.95, hd + 0.2, jitterRGB(PAL.ironDark, 0.05), 0.1, 0.28, 0.1);
  cput(c, 'lantern', doorLx, y0 + 2.68, hd + 0.24, jitterRGB(PAL.lanternGlow, 0.04),
    0.3, 0.32, 0.3);

  // ---- windows: front / sides / back, both storeys ----
  const frontXs = w >= 6 ? [-1.9, 1.9] : (w === 5 ? [-1.5, 1.5] : [1.05]);
  const floors = [y0 + 2.1];
  if (c.stories > 1) floors.push(y0 + 4.1);
  for (const fy of floors) {
    for (const fx of frontXs) addWindow(c, fx, fy, hd, 0, 1);
    addWindow(c, hw, fy, 0, 1, 0);
    addWindow(c, -hw, fy, 0, -1, 0);
    addWindow(c, 0, fy, -hd, 0, -1);
  }
  // flower boxes under the ground-floor front windows
  for (const fx of frontXs) addFlowerBox(c, fx, y0 + 1.42, hd + 0.24);
  // shutter panels flanking the ground-floor front windows
  for (const fx of frontXs) {
    const shC = () => jitterRGB(pick(PAL.honeyTimber), 0.08);
    cput(c, 'wood', fx - 0.78, y0 + 2.05, hd + 0.03, shC(), 0.3, 1.3, 0.1);
    cput(c, 'wood', fx + 0.78, y0 + 2.05, hd + 0.03, shC(), 0.3, 1.3, 0.1);
  }

  // ivy climbing the back wall
  if (c.ivy) {
    for (let i = 0; i < 7; i++) {
      cput(c, 'garden',
        -hw + 0.7 + rand(0, 1.6), y0 + 1.15 + rand(0, 1.7), -hd - 0.02,
        jitterRGB(pick(PAL.leafOlive), 0.12), 0.5, 0.42, 0.12);
    }
  }

  // ---- stepped pitched roof ----
  const roofBase = y0 + 1 + levels;
  const gableFront = c.gable === 'front';
  const span = gableFront ? w : d;
  const rows = Math.max(1, Math.ceil((span + 1) / 2));
  const depth = gableFront ? d + 1 : w + 1;     // constant dimension across rows

  for (let i = 0; i < rows; i++) {
    const ww = span + 1 - 2 * i;
    if (ww < 0.9) break;
    const nA = Math.max(1, Math.round(ww / 0.9));
    const ca = ww / nA;
    const nB = Math.max(1, Math.round(depth / 0.95));
    const cb = depth / nB;
    for (let a = 0; a < nA; a++) {
      for (let b = 0; b < nB; b++) {
        const pa = -ww / 2 + ca / 2 + a * ca;
        const pb = -depth / 2 + cb / 2 + b * cb;
        if (gableFront) {
          cput(c, 'roof', pa, roofBase + i + 0.5, pb, rC(), ca * 1.05, 1.06, cb * 1.05);
        } else {
          cput(c, 'roof', pb, roofBase + i + 0.5, pa, rC(), cb * 1.05, 1.06, ca * 1.05);
        }
      }
    }
  }
  const ridgeY = roofBase + rows + 0.1;
  if (gableFront) {
    cput(c, 'roof', 0, ridgeY, 0, rC(), 1.7, 0.55, d + 1.15);
  } else {
    cput(c, 'roof', 0, ridgeY, 0, rC(), w + 1.15, 0.55, 1.7);
  }

  // attic vent on the gable end facing the green
  if (c.attic) {
    cput(c, 'wall', 0, roofBase + 1.5, hd + 0.55, trimC(), 0.94, 0.94, 0.12);
    cput(c, 'glass', 0, roofBase + 1.5, hd + 0.62, glassC(), 0.64, 0.64, 0.1);
  }

  // ---- stone chimney (pokes through the roof) ----
  if (c.chimney) {
    const chx = -hw + 0.8;
    const chz = -hd + 0.8;
    const topY = roofBase + rows + 1.1;
    for (let yy = y0 + 0.5; yy < topY; yy += 1) {
      cput(c, 'stone', chx, yy, chz, stoneC(), 0.94, 1, 0.94);
    }
    cput(c, 'stone', chx, topY, chz, jitterRGB(PAL.stoneDark, 0.04), 1.16, 0.28, 1.16);
    cput(c, 'stone', chx, topY + 0.2, chz, jitterRGB(PAL.ironDark, 0.05), 0.42, 0.3, 0.42);
    const wp = l2w(c, chx, chz);
    chimneys.push({ x: wp.x, z: wp.z, y: topY + 0.45, seed: rand(0, 1) });
  }
}

/* ---------------------------------------------------------------------
   Wishing well (green centre)
   --------------------------------------------------------------------- */
function buildWell() {
  const y0 = groundY(WELL.x, WELL.z);
  const cx = WELL.x;
  const cz = WELL.z;

  // octagonal stone ring (two courses)
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const rr = Math.hypot(dx, dz);
      if (rr < 1.7 || rr > 2.7) continue;
      put('stone', cx + dx, y0 + 0.5, cz + dz, stoneC(), 1, 1, 1);
      put('stone', cx + dx, y0 + 1.35, cz + dz, stoneC(), 1, 0.75, 1);
    }
  }
  // water deep down the shaft
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      put('stone', cx + dx, y0 + 1.05, cz + dz,
        jitterRGB(PAL.waterDeep, 0.04), 1, 0.4, 1);
    }
  }

  // four posts + crossbeam
  for (const ox of [-1.7, 1.7]) {
    for (const oz of [-1.7, 1.7]) {
      put('wood', cx + ox, y0 + 2.85, cz + oz, jitterRGB(pick(PAL.pierWood), 0.06),
        0.2, 2.5, 0.2);
    }
  }
  put('wood', cx, y0 + 4.1, cz, jitterRGB(pick(PAL.pierWood), 0.05), 3.9, 0.2, 0.2);

  // tiny shingled roof
  put('roof', cx, y0 + 4.65, cz, jitterRGB(pick(PAL.roofCedar), 0.06), 4.8, 0.42, 3.4);
  put('roof', cx, y0 + 5.1, cz, jitterRGB(pick(PAL.roofCedar), 0.06), 3.6, 0.42, 2.5);
  put('roof', cx, y0 + 5.5, cz, jitterRGB(PAL.stoneDark, 0.05), 1.5, 0.32, 1.1);

  // rope + bucket
  put('wood', cx, y0 + 3.2, cz, jitterRGB(pick(PAL.driftwood), 0.06), 0.08, 1.7, 0.08);
  put('wood', cx, y0 + 2.3, cz, jitterRGB(pick(PAL.wagonWood), 0.07), 0.56, 0.5, 0.56);
  put('wood', cx, y0 + 2.58, cz, jitterRGB(PAL.brass[0], 0.05), 0.64, 0.1, 0.64);
}

/* ---------------------------------------------------------------------
   Market stall with red-cream striped awning
   --------------------------------------------------------------------- */
function buildStall() {
  const x = STALL.x;
  const z = STALL.z;
  const y0 = groundY(x, z);
  const post = () => jitterRGB(pick(PAL.wagonWood), 0.07);

  // posts
  for (const ox of [-1.2, 1.2]) {
    for (const oz of [-2.0, 2.0]) {
      put('wood', x + ox, y0 + 1.5, z + oz, post(), 0.17, 2.95, 0.17);
    }
  }
  // counter + lip
  put('wood', x, y0 + 1.0, z, jitterRGB(pick(PAL.pierWood), 0.06), 2.0, 0.72, 3.8);
  put('wood', x, y0 + 1.45, z, jitterRGB(PAL.trim, 0.05), 2.35, 0.13, 4.05);
  put('wood', x - 1.05, y0 + 0.95, z, jitterRGB(PAL.trim, 0.05), 0.1, 0.6, 3.6);

  // stepped striped awning
  for (let i = 0; i < 5; i++) {
    const zz = z - 1.95 + 0.82 * i + 0.41;
    const colA = i % 2 ? PAL.canvasCream : PAL.canvasRed;
    const colB = i % 2 ? PAL.canvasRed : PAL.canvasCream;
    put('goods', x - 0.55, y0 + 3.05, zz, jitterRGB(colA, 0.03), 2.1, 0.28, 0.8);
    put('goods', x + 0.62, y0 + 3.55, zz, jitterRGB(colB, 0.03), 1.5, 0.28, 0.8);
  }

  // goods on the counter: bread, apples, greens, a basket
  for (let i = 0; i < 3; i++) {
    put('goods', x + 0.25, y0 + 1.72, z - 1.2 + i * 0.85,
      jitterRGB(pick(PAL.hayBale), 0.06), 0.5, 0.32, 0.68);
  }
  for (let i = 0; i < 3; i++) {
    put('goods', x - 0.35, y0 + 1.65, z - 1.5 + i * 0.55,
      jitterRGB(PAL.appleRed, 0.07), 0.22, 0.22, 0.22);
  }
  put('goods', x - 0.35, y0 + 1.65, z + 0.55, jitterRGB(pick(PAL.melon), 0.06), 0.34, 0.3, 0.34);
  put('goods', x - 0.35, y0 + 1.65, z + 1.05, jitterRGB(PAL.carrotRoot, 0.06), 0.3, 0.3, 0.3);
  put('wood', x - 1.2, y0 + 1.72, z + 1.55, jitterRGB(pick(PAL.wagonWood), 0.06),
    0.8, 0.3, 0.6);

  // hand-painted sign board on the front
  put('wood', x - 1.32, y0 + 2.65, z, jitterRGB(PAL.canvasCream, 0.03), 1.5, 0.5, 0.12);
  for (let i = 0; i < 3; i++) {
    put('goods', x - 1.38, y0 + 2.65, z - 0.4 + i * 0.4,
      jitterRGB(PAL.ironDark, 0.05), 0.06, 0.1, 0.24);
  }

  // crates and barrels beside the stall
  put('wood', x + 1.6, y0 + 0.45, z - 1.3, jitterRGB(pick(PAL.wagonWood), 0.07), 0.8, 0.9, 0.8);
  put('wood', x + 1.6, y0 + 0.45, z - 0.4, jitterRGB(pick(PAL.wagonWood), 0.07), 0.8, 0.9, 0.8);
  put('wood', x + 1.6, y0 + 0.95, z - 1.3, jitterRGB(PAL.trim, 0.04), 0.84, 0.12, 0.84);
  put('wood', x + 1.6, y0 + 0.95, z - 0.4, jitterRGB(PAL.trim, 0.04), 0.84, 0.12, 0.84);
}

/* ---------------------------------------------------------------------
   Vegetable garden: tilled bed, picket fence with a gate, crops
   --------------------------------------------------------------------- */
function buildGarden(g) {
  const y0 = groundY((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2);
  const pickC = () => jitterRGB(PAL.trim, 0.03);
  const railC = () => jitterRGB(PAL.fenceWood, 0.06);

  const sides = [
    { ax: g.x0, az: g.z0, bx: g.x1, bz: g.z0, id: 'z-' },
    { ax: g.x1, az: g.z0, bx: g.x1, bz: g.z1, id: 'x+' },
    { ax: g.x1, az: g.z1, bx: g.x0, bz: g.z1, id: 'z+' },
    { ax: g.x0, az: g.z1, bx: g.x0, bz: g.z0, id: 'x-' },
  ];
  for (const s of sides) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const n = Math.max(1, Math.round(len / 0.62));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (s.id === g.gap && t > 0.3 && t < 0.72) continue;     // gate opening
      const x = s.ax + (s.bx - s.ax) * t;
      const z = s.az + (s.bz - s.az) * t;
      put('wood', x, y0 + 0.34, z, pickC(), 0.13, 0.68, 0.13);
    }
    // two rails
    for (const ry of [0.36, 0.58]) {
      const mx = (s.ax + s.bx) / 2;
      const mz = (s.az + s.bz) / 2;
      const alongX = Math.abs(s.bx - s.ax) > Math.abs(s.bz - s.az);
      put('wood', mx, y0 + ry, mz, railC(),
        alongX ? len : 0.08, 0.09, alongX ? 0.08 : len);
    }
  }

  // soil furrows
  for (let z = g.z0 + 0.5; z < g.z1 - 0.2; z += 0.7) {
    put('stone', (g.x0 + g.x1) / 2, y0 + 0.06, z, jitterRGB(PAL.furrow, 0.08),
      g.x1 - g.x0 - 0.5, 0.12, 0.24);
  }

  // crops
  for (let x = g.x0 + 0.45; x < g.x1 - 0.2; x += 0.62) {
    for (let z = g.z0 + 0.5; z < g.z1 - 0.2; z += 0.62) {
      const r = rand(0, 1);
      if (r < 0.42) {
        put('garden', x, y0 + 0.32, z, jitterRGB(pick(PAL.carrotLeaf), 0.1), 0.22, 0.5, 0.22);
        put('garden', x, y0 + 0.16, z, jitterRGB(PAL.carrotRoot, 0.08), 0.2, 0.2, 0.2);
      } else if (r < 0.72) {
        put('garden', x, y0 + 0.3, z, jitterRGB(pick(PAL.stem), 0.1), 0.24, 0.46, 0.24);
        put('garden', x, y0 + 0.52, z, jitterRGB(pick(PAL.melon), 0.08), 0.26, 0.24, 0.26);
      } else {
        put('garden', x, y0 + 0.26, z, jitterRGB(pick(PAL.leafOlive), 0.1), 0.3, 0.4, 0.3);
      }
    }
  }
  // a couple of pumpkins on the corner
  put('garden', g.x0 + 0.6, y0 + 0.28, g.z0 + 0.6, jitterRGB(pick(PAL.pumpkin), 0.06),
    0.42, 0.42, 0.42);
}

/* ---------------------------------------------------------------------
   Post lanterns (emissive heads), signposts, low stone garden walls
   --------------------------------------------------------------------- */
function buildLantern(x, z) {
  const y0 = groundY(x, z);
  put('wood', x, y0 + 0.14, z, jitterRGB(PAL.stoneDark, 0.06), 0.46, 0.3, 0.46);
  put('wood', x, y0 + 1.35, z, jitterRGB(PAL.ironDark, 0.05), 0.17, 2.5, 0.17);
  put('wood', x, y0 + 2.5, z, jitterRGB(PAL.ironDark, 0.05), 0.34, 0.1, 0.34);
  put('lantern', x, y0 + 2.7, z, jitterRGB(PAL.lanternGlow, 0.04), 0.4, 0.44, 0.4);
  put('wood', x, y0 + 2.98, z, jitterRGB(PAL.ironDark, 0.05), 0.56, 0.14, 0.56);
  put('wood', x, y0 + 3.08, z, jitterRGB(PAL.ironDark, 0.05), 0.2, 0.12, 0.2);
}

function buildSignpost(x, z) {
  const y0 = groundY(x, z);
  put('wood', x, y0 + 1.2, z, jitterRGB(PAL.fenceWood, 0.07), 0.2, 2.4, 0.2);
  put('stone', x, y0 + 0.16, z, stoneC(), 0.62, 0.32, 0.62);
  // two arrow boards at slight height offsets
  put('wood', x + 0.62, y0 + 2.05, z, jitterRGB(PAL.canvasCream, 0.03), 1.3, 0.36, 0.1);
  put('wood', x - 0.52, y0 + 1.68, z + 0.02, jitterRGB(PAL.canvasCream, 0.03),
    1.1, 0.34, 0.1);
  for (let i = 0; i < 3; i++) {
    put('goods', x + 0.35 + i * 0.28, y0 + 2.05, z + 0.06,
      jitterRGB(PAL.ironDark, 0.05), 0.16, 0.07, 0.03);
    put('goods', x - 0.75 + i * 0.24, y0 + 1.68, z + 0.08,
      jitterRGB(PAL.ironDark, 0.05), 0.14, 0.07, 0.03);
  }
}

// low stone wall hugging the entry path (edge decor, never on the path)
function buildPathWalls() {
  for (const side of [-1, 1]) {
    const off = side * 2.95;
    for (let r = 14; r <= 25.5; r += 1.0) {
      if (Math.abs(r - 16.5) < 1.0 || Math.abs(r - 23.5) < 1.0) continue; // lantern gaps
      if (rand(0, 1) < 0.14) continue;                                        // weathered gaps
      const p = rayPt(r, off);
      const y0 = groundY(p.x, p.z);
      put('stone', p.x, y0 + 0.42, p.z, stoneC(), 0.98, 0.84, 0.98);
      put('stone', p.x, y0 + 0.9, p.z, jitterRGB(PAL.stoneDark, 0.05), 0.88, 0.16, 0.88);
    }
  }
}

/* ---------------------------------------------------------------------
   Trees, bushes, grass tufts and wildflowers
   --------------------------------------------------------------------- */
function buildTree(t) {
  const y0 = groundY(t.x, t.z);
  const s = t.s;
  for (let k = 0; k < 3; k++) {
    put('wood', t.x, y0 + 0.5 + k * 0.95, t.z, jitterRGB(pick(PAL.trunk), 0.07),
      0.34 * s, 1.0, 0.34 * s);
  }
  const layers = [
    [y0 + 3.0, 1.55, 6],
    [y0 + 3.85, 1.25, 5],
    [y0 + 4.6, 0.85, 4],
    [y0 + 5.2, 0.5, 2],
  ];
  for (const [ly, rad, n] of layers) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rad * 1.7;
      put('garden', t.x + Math.cos(a) * rad * s * 0.75, ly,
        t.z + Math.sin(a) * rad * s * 0.75,
        jitterRGB(pick(i % 2 ? PAL.leafLime : PAL.leafOlive), 0.1),
        0.95 * s, 0.85, 0.95 * s);
    }
    put('garden', t.x, ly + 0.15, t.z,
      jitterRGB(pick(PAL.leafLime), 0.1),
      1.1 * s, 0.9, 1.1 * s);
  }
}

function buildBush(x, z, rad) {
  const y0 = groundY(x, z);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    put('garden', x + Math.cos(a) * rad * 0.45, y0 + 0.32, z + Math.sin(a) * rad * 0.45,
      jitterRGB(pick(PAL.leafOlive), 0.1), rad, 0.66, rad);
  }
  put('garden', x, y0 + 0.52, z, jitterRGB(pick(PAL.leafLime), 0.1), rad * 0.85, 0.7, rad * 0.85);
  if (rand(0, 1) < 0.5) {
    put('garden', x + 0.2, y0 + 0.82, z - 0.1, jitterRGB(PAL.blossomPink, 0.08), 0.16, 0.16, 0.16);
    put('garden', x - 0.14, y0 + 0.78, z + 0.18, jitterRGB(PAL.flowerYellow, 0.08), 0.14, 0.14, 0.14);
  }
}

/* -- free-space test used for scatters (paths, buildings, beds, props) -- */
function isFree(x, z, margin = 0) {
  if (Math.hypot(x, z) > 48.5) return false;
  const pi = pathInfo(x, z);
  if (pi.r > 9 && pi.r < 29.5 && Math.abs(pi.perp) < 2.5 + margin) return false;
  for (const c of COTTAGES) {
    if (x > c.x0 - 0.4 - margin && x < c.x1 + 0.4 + margin &&
        z > c.z0 - 0.4 - margin && z < c.z1 + 0.4 + margin) return false;
  }
  for (const g of GARDENS) {
    if (x > g.x0 - 0.5 - margin && x < g.x1 + 0.5 + margin &&
        z > g.z0 - 0.5 - margin && z < g.z1 + 0.5 + margin) return false;
  }
  if (Math.hypot(x - STALL.x, z - STALL.z) < 2.7 + margin) return false;
  if (Math.hypot(x - WELL.x, z - WELL.z) < 3.0 + margin) return false;
  return true;
}

/* ---------------------------------------------------------------------
   Benches by the well
   --------------------------------------------------------------------- */
function buildBench(x, z, longAxisX, faceDir) {
  const y0 = groundY(x, z);
  const sx = longAxisX ? 1.5 : 0.56;
  const sz = longAxisX ? 0.56 : 1.5;
  put('wood', x, y0 + 0.52, z, jitterRGB(pick(PAL.pierWood), 0.06), sx, 0.16, sz);
  for (const s of [-1, 1]) {
    const ox = longAxisX ? s * 0.55 : 0;
    const oz = longAxisX ? 0 : s * 0.55;
    put('stone', x + ox, y0 + 0.25, z + oz, stoneC(), 0.2, 0.5, 0.2);
  }
  // backrest sits on the far side of `faceDir`
  const bx = longAxisX ? 0 : -faceDir * 0.26;
  const bz = longAxisX ? -faceDir * 0.26 : 0;
  put('wood', x + bx, y0 + 0.95, z + bz, jitterRGB(pick(PAL.pierWood), 0.06),
    longAxisX ? sx : 0.13, 0.42, longAxisX ? 0.13 : sz);
}

/* ---------------------------------------------------------------------
   Villagers, dog — tiny baked voxel bodies
   --------------------------------------------------------------------- */
function makeVillager(spec) {
  const g = new THREE.Group();
  const v = new Voxels();
  const shirt = jitterRGB(spec.shirt, 0.06);
  const pants = jitterRGB(spec.pants, 0.06);
  const skin = jitterRGB(pick(PAL.villagerSkin), 0.05);
  const hair = jitterRGB(spec.hair, 0.06);

  // legs + shoes
  for (const s of [-1, 1]) {
    v.add(s * 0.15, 0.3, 0, pants, 0.22, 0.6, 0.22);
    v.add(s * 0.15, 0.07, 0.05, jitterRGB(PAL.cowHoof, 0.06), 0.24, 0.15, 0.34);
  }
  // torso + arms + hands
  v.add(0, 0.86, 0, shirt, 0.6, 0.64, 0.4);
  v.add(0, 0.86, 0.21, jitterRGB(spec.shirt, 0.1), 0.44, 0.5, 0.06);   // apron/shirt panel
  for (const s of [-1, 1]) {
    v.add(s * 0.39, 0.9, 0, shirt, 0.17, 0.52, 0.2);
    v.add(s * 0.39, 0.6, 0.02, skin, 0.16, 0.15, 0.17);
  }
  // head, nose, eyes
  v.add(0, 1.36, 0, skin, 0.4, 0.4, 0.38);
  v.add(0, 1.33, 0.21, skin, 0.14, 0.12, 0.1);
  for (const s of [-1, 1]) {
    v.add(s * 0.1, 1.42, 0.19, jitterRGB(PAL.cowSpot, 0.04), 0.07, 0.09, 0.05);
  }
  // hair / hat
  if (spec.hat === 'straw') {
    v.add(0, 1.57, 0, jitterRGB(pick(PAL.straw), 0.06), 0.38, 0.12, 0.38);
    v.add(0, 1.63, 0, jitterRGB(0xd9b44a, 0.05), 0.66, 0.08, 0.66);
  } else if (spec.hat === 'cap') {
    v.add(0, 1.58, 0, hair, 0.44, 0.14, 0.42);
    v.add(0, 1.58, 0.24, hair, 0.4, 0.08, 0.2);
  } else {
    v.add(0, 1.57, 0, hair, 0.44, 0.16, 0.42);
    v.add(0, 1.45, -0.16, hair, 0.44, 0.24, 0.14);
  }
  v.build(g);
  return g;
}

function makeDog() {
  const g = new THREE.Group();
  const v = new Voxels();
  const fur = jitterRGB(pick(PAL.chickBrown), 0.06);
  const dark = jitterRGB(PAL.sheepFace, 0.06);
  const cream = jitterRGB(PAL.cowWhite, 0.04);

  v.add(0, 0.5, 0, fur, 0.8, 0.4, 0.36);                    // body
  v.add(0, 0.46, 0, cream, 0.5, 0.22, 0.37);                // belly
  v.add(0, 0.76, 0.42, fur, 0.38, 0.36, 0.32);              // head
  v.add(0, 0.7, 0.62, cream, 0.26, 0.2, 0.18);              // snout
  v.add(0, 0.8, 0.71, dark, 0.1, 0.09, 0.06);               // nose
  for (const s of [-1, 1]) {
    v.add(s * 0.14, 0.95, 0.34, dark, 0.12, 0.18, 0.08);    // ears
    v.add(s * 0.09, 0.84, 0.56, dark, 0.05, 0.06, 0.04);    // eyes
    v.add(s * 0.24, 0.18, 0.24, dark, 0.13, 0.36, 0.13);    // front legs
    v.add(s * 0.24, 0.18, -0.22, dark, 0.13, 0.36, 0.13);   // back legs
  }
  v.add(0, 0.72, -0.46, fur, 0.14, 0.3, 0.12);              // tail
  v.add(0, 0.88, -0.52, cream, 0.12, 0.14, 0.1);
  v.build(g);
  return g;
}

/* ---------------------------------------------------------------------
   Path walker: precomputed polyline, sampled by absolute time
   --------------------------------------------------------------------- */
function prepPath(pts, closed) {
  const p = closed ? pts.concat([pts[0]]) : pts.slice();
  const segs = [];
  let total = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i];
    const b = p[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segs.push({ a, b, len, start: total });
    total += len;
  }
  return { segs, total };
}

function samplePath(path, d) {
  const segs = path.segs;
  let s = segs[segs.length - 1];
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i].start + segs[i].len) { s = segs[i]; break; }
  }
  const k = s.len > 0 ? Math.min(1, Math.max(0, (d - s.start) / s.len)) : 0;
  return {
    x: s.a.x + (s.b.x - s.a.x) * k,
    z: s.a.z + (s.b.z - s.a.z) * k,
    dx: s.len > 0 ? (s.b.x - s.a.x) / s.len : 0,
    dz: s.len > 0 ? (s.b.z - s.a.z) / s.len : 1,
  };
}

/* ---------------------------------------------------------------------
   build()
   --------------------------------------------------------------------- */
export function build(ctx) {
  const { world, terrain, anims } = ctx;
  T_ = terrain;

  const root = new THREE.Group();
  root.name = 'village';
  world.add(root);

  /* ---- cottages ---- */
  for (const c of COTTAGES) buildCottage(c);

  /* ---- village square ---- */
  buildWell();
  buildStall();
  for (const g of GARDENS) buildGarden(g);
  for (const l of LANTERNS) buildLantern(l.x, l.z);
  {
    const s1 = rayPt(27.2, 3.1);
    const s2 = rayPt(13.8, -3.1);
    buildSignpost(s1.x, s1.z);
    buildSignpost(s2.x, s2.z);
  }
  buildPathWalls();

  // benches facing the well
  buildBench(GREEN.x + 8.2 * Math.cos(130 * DEG), GREEN.z + 8.2 * Math.sin(130 * DEG), false, 1);
  buildBench(GREEN.x + 8.2 * Math.cos(285 * DEG), GREEN.z + 8.2 * Math.sin(285 * DEG), false, 1);

  /* ---- trees & bushes ---- */
  for (const t of TREES) buildTree(t);

  {
    // hand-picked shade bushes around the green edge
    const bushes = [
      [GREEN.x - 7.6, GREEN.z + 6.8, 1.05],
      [GREEN.x + 7.8, GREEN.z - 5.4, 0.9],
      [GREEN.x - 1.2, GREEN.z + 9.6, 1.1],
      [GREEN.x + 2.4, GREEN.z - 9.4, 1.0],
      [GREEN.x - 9.4, GREEN.z - 2.2, 0.95],
      [GREEN.x + 9.0, GREEN.z + 0.6, 0.85],
      [-23.6, -36.8, 0.9],
      [-23.2, -38.4, 0.95],
    ];
    for (const [bx, bz, br] of bushes) {
      if (T_.isInside(Math.round(bx), Math.round(bz))) buildBush(bx, bz, br);
    }
  }

  /* ---- meadow detail on the green (only where the surface is grass) ---- */
  {
    let tufts = 0;
    for (let i = 0; i < 620 && tufts < 210; i++) {
      const a = rand(0, Math.PI * 2);
      const rr = rand(2.8, 11.2);
      const x = GREEN.x + Math.cos(a) * rr;
      const z = GREEN.z + Math.sin(a) * rr;
      if (!isFree(x, z, 0.15)) continue;
      const wx = Math.round(x);
      const wz = Math.round(z);
      if (!T_.isInside(wx, wz)) continue;
      if (T_.surfaceAt(wx, wz) !== 'grass') continue;
      const y0 = T_.heightAt(wx, wz);
      const h = rand(0.24, 0.5);
      put('garden', x, y0 + h / 2, z, jitterRGB(pick(PAL.grass), 0.12),
        0.13, h, 0.13);
      if (rand(0, 1) < 0.45) {
        put('garden', x + rand(-0.14, 0.14), y0 + h * 0.6, z + rand(-0.14, 0.14),
          jitterRGB(pick(PAL.grassDry), 0.1), 0.11, h * 0.7, 0.11);
      }
      tufts++;
    }
    // wildflowers
    for (let i = 0; i < 130; i++) {
      const a = rand(0, Math.PI * 2);
      const rr = rand(3.0, 10.8);
      const x = GREEN.x + Math.cos(a) * rr;
      const z = GREEN.z + Math.sin(a) * rr;
      if (!isFree(x, z, 0.2)) continue;
      const wx = Math.round(x);
      const wz = Math.round(z);
      if (!T_.isInside(wx, wz)) continue;
      if (T_.surfaceAt(wx, wz) !== 'grass') continue;
      const y0 = T_.heightAt(wx, wz);
      put('garden', x, y0 + 0.2, z, jitterRGB(pick(PAL.stem), 0.1), 0.07, 0.4, 0.07);
      put('garden', x, y0 + 0.44, z,
        jitterRGB(rand(0, 1) < 0.55 ? PAL.flowerYellow : PAL.blossomPink, 0.08),
        0.18, 0.14, 0.18);
    }
  }

  /* ---- low stone planters flanking a few doorsteps ---- */
  {
    const planters = [
      [COTTAGES[0].door.x + 1.3, COTTAGES[0].door.z + 1.1],
      [COTTAGES[2].door.x - 1.5, COTTAGES[2].door.z + 1.1],
      [COTTAGES[4].door.x - 1.4, COTTAGES[4].door.z - 1.0],
    ];
    for (const [px, pz] of planters) {
      const y0 = groundY(px, pz);
      put('stone', px, y0 + 0.28, pz, stoneC(), 0.9, 0.55, 0.9);
      put('garden', px, y0 + 0.62, pz, jitterRGB(pick(PAL.leafOlive), 0.08), 0.7, 0.22, 0.7);
      put('garden', px + 0.18, y0 + 0.78, pz, jitterRGB(PAL.blossomPink, 0.07), 0.2, 0.2, 0.2);
      put('garden', px - 0.18, y0 + 0.76, pz + 0.14,
        jitterRGB(PAL.flowerYellow, 0.07), 0.18, 0.18, 0.18);
    }
  }

  /* ---- meadow detail across the whole quarter (lawn only) ---- */
  {
    let tufts = 0;
    for (let i = 0; i < 1400 && tufts < 380; i++) {
      const th = rand(182, 250) * DEG;
      const rr = rand(15, 48);
      const x = Math.cos(th) * rr;
      const z = Math.sin(th) * rr;
      if (!isFree(x, z, 0.1)) continue;
      const wx = Math.round(x);
      const wz = Math.round(z);
      if (!T_.isInside(wx, wz)) continue;
      if (T_.surfaceAt(wx, wz) !== 'grass') continue;
      const y0 = T_.heightAt(wx, wz);
      const h = rand(0.22, 0.46);
      put('garden', x, y0 + h / 2, z, jitterRGB(pick(PAL.grass), 0.12), 0.12, h, 0.12);
      if (rand(0, 1) < 0.3) {
        put('garden', x + rand(-0.16, 0.16), y0 + h * 0.65, z + rand(-0.16, 0.16),
          jitterRGB(pick(PAL.grassDry), 0.1), 0.1, h * 0.75, 0.1);
      }
      tufts++;
    }
    // village wildflowers
    for (let i = 0; i < 320; i++) {
      const th = rand(183, 249) * DEG;
      const rr = rand(16, 47);
      const x = Math.cos(th) * rr;
      const z = Math.sin(th) * rr;
      if (!isFree(x, z, 0.2)) continue;
      const wx = Math.round(x);
      const wz = Math.round(z);
      if (!T_.isInside(wx, wz)) continue;
      if (T_.surfaceAt(wx, wz) !== 'grass') continue;
      const y0 = T_.heightAt(wx, wz);
      put('garden', x, y0 + 0.18, z, jitterRGB(pick(PAL.stem), 0.1), 0.06, 0.36, 0.06);
      const fr = rand(0, 1);
      const fc = fr < 0.4 ? PAL.flowerYellow : (fr < 0.75 ? PAL.blossomPink : PAL.flowerPurple);
      put('garden', x, y0 + 0.4, z, jitterRGB(fc, 0.08), 0.16, 0.13, 0.16);
    }
  }

  /* ---- village props: firewood stack + notice board ---- */
  {
    // firewood leaning against the sage cottage
    const fx = -35.2;
    const fz = -27.4;
    const fy = groundY(fx, fz);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 3; k++) {
        put('wood', fx, fy + 0.16 + row * 0.24, fz - 0.55 + k * 0.55,
          jitterRGB(pick(PAL.trunk), 0.09), 0.7, 0.22, 0.24);
      }
    }
    put('wood', fx, fy + 0.9, fz, jitterRGB(pick(PAL.driftwood), 0.06), 0.9, 0.12, 1.7);

    // notice board by the green's southern edge
    const nx = -25.1;
    const nz = -32.5;
    const ny = groundY(nx, nz);
    for (const ox of [-0.7, 0.7]) {
      put('wood', nx + ox, ny + 0.85, nz, jitterRGB(PAL.fenceWood, 0.07), 0.16, 1.7, 0.16);
    }
    put('wood', nx, ny + 1.5, nz, jitterRGB(PAL.canvasCream, 0.03), 1.8, 1.0, 0.14);
    put('wood', nx, ny + 2.06, nz, jitterRGB(pick(PAL.roofCedar), 0.05), 2.0, 0.16, 0.6);
    const paperCols = [0xf7f4ec, 0xffd9a0, 0xb8c4a8];
    for (let i = 0; i < 3; i++) {
      put('goods', nx - 0.55 + i * 0.55, ny + 1.48, nz + 0.09,
        jitterRGB(paperCols[i], 0.04), 0.4, 0.5, 0.04);
      for (let r = 0; r < 3; r++) {
        put('goods', nx - 0.55 + i * 0.55, ny + 1.6 - r * 0.13, nz + 0.12,
          jitterRGB(PAL.ironDark, 0.05), 0.26, 0.04, 0.02);
      }
    }
  }

  /* =================================================================
     Laundry line between the two cottages on the western rim
     ================================================================= */
  {
    const a = COTTAGES[0];      // (-37, -17)  z0 -19 .. z1 -15
    const b = COTTAGES[1];      // (-38, -26)  z0 -28.5 .. z1 -23.5
    const ropeX = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2;
    const zStart = b.z1 + 0.15;                    // C2 front wall
    const zEnd = a.z0 - 0.15;                      // C1 back wall
    const baseY = groundY(ropeX, zStart) + 2.4;    // upper wall height
    const span = zEnd - zStart;

    // sagging rope (static, part of the wood batch)
    const nRope = 10;
    for (let i = 0; i < nRope; i++) {
      const u = (i + 0.5) / nRope;
      const z = zStart + span * u;
      const y = baseY - Math.sin(Math.PI * u) * 0.16;
      put('wood', ropeX, y, z, jitterRGB(pick(PAL.driftwood), 0.05), 0.07, 0.07, Math.abs(span) / nRope + 0.02);
    }

    // swaying cloths (dynamic groups, pivot on the rope)
    const nCloth = randInt(3, 5);
    const clothCols = [0xf7f4ec, 0xf5ecd7, PAL.blossomPink, 0xdfd6c2, 0xb8c4a8];
    const cloths = [];
    for (let i = 0; i < nCloth; i++) {
      const u = (i + 1) / (nCloth + 1);
      const z = zStart + span * u;
      const y = baseY - Math.sin(Math.PI * u) * 0.16;
      const g = new THREE.Group();
      g.position.set(ropeX, y, z);
      const col = jitterRGB(clothCols[i % clothCols.length], 0.03);
      const hgt = rand(0.7, 1.0);
      const m = box(0.07, hgt, 0.72, 0, -hgt / 2, 0, col, { cast: true });
      g.add(m);
      root.add(g);
      cloths.push({ g, phase: i * 1.37 + rand(0, 0.6) });
    }

    anims.push((t) => {
      for (const c of cloths) {
        c.g.rotation.z = Math.sin(t * 1.15 + c.phase) * 0.14;
        c.g.rotation.x = Math.sin(t * 0.82 + c.phase * 1.7) * 0.05;
      }
    });
  }

  /* =================================================================
     Chimney smoke — one InstancedMesh, animated purely from t
     ================================================================= */
  let smoke = null;
  if (chimneys.length) {
    const perChimney = 4;
    const puffCount = chimneys.length * perChimney;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({
      color: PAL.smoke,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    smoke = new THREE.InstancedMesh(geo, mat, puffCount);
    smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    smoke.frustumCulled = false;
    smoke.castShadow = false;
    smoke.receiveShadow = false;
    root.add(smoke);

    const dummy = new THREE.Object3D();
    anims.push((t) => {
      let idx = 0;
      for (const ch of chimneys) {
        for (let k = 0; k < perChimney; k++) {
          const p = (t * 0.26 + ch.seed + k * 0.25) % 1;
          const fade = p > 0.72 ? Math.max(0.001, 1 - (p - 0.72) / 0.28) : 1;
          const size = (0.55 + p * 1.45) * fade;
          dummy.position.set(
            ch.x + Math.sin(t * 0.7 + k * 1.7 + ch.seed * 6.28) * (0.16 + p * 0.6),
            ch.y + p * 3.4,
            ch.z + Math.cos(t * 0.55 + k * 2.1 + ch.seed * 4.1) * (0.12 + p * 0.45)
          );
          dummy.rotation.set(0, t * 0.35 + k * 0.8, 0);
          dummy.scale.setScalar(size * 0.55);
          dummy.updateMatrix();
          smoke.setMatrixAt(idx++, dummy.matrix);
        }
      }
      smoke.instanceMatrix.needsUpdate = true;
    });
  }

  /* =================================================================
     Villagers + dog
     ================================================================= */
  const walkers = [];
  const addWalker = (spec, pts, opts) => {
    const g = makeVillager(spec);
    root.add(g);
    walkers.push({
      g,
      path: prepPath(pts, !!opts.closed),
      closed: !!opts.closed,
      speed: opts.speed,
      phase: opts.phase,
      bobRate: opts.bobRate || 6.5,
    });
  };

  const G = (dx, dz) => ({ x: GREEN.x + dx, z: GREEN.z + dz });

  // 1 — strolls a loop around the wishing well
  addWalker(
    { shirt: 0x5b8bd9, pants: 0x5a5148, hat: 'straw', hair: 0x6b4830 },
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) =>
      G(4.3 * Math.cos(a * DEG), 4.3 * Math.sin(a * DEG))),
    { closed: true, speed: 0.8, phase: 0.0 }
  );
  // 2 — circles the brick lane around the green at a different pace,
  //     tucking in slightly to clear the market stall's awning
  addWalker(
    { shirt: 0xc06a4a, pants: 0x4a4456, hat: 'cap', hair: 0x3a2a1e },
    [
      [0, 4.7], [45, 4.7], [90, 5.6], [135, 5.8],
      [180, 5.8], [225, 5.6], [270, 5.6], [315, 5.2],
    ].map(([a, r]) => G(r * Math.cos(a * DEG), r * Math.sin(a * DEG))),
    { closed: true, speed: 0.72, phase: 4.2 }
  );
  // 3 — walks between the cream cottage door and the green
  addWalker(
    { shirt: 0x6fae6a, pants: 0x5a5148, hat: 'none', hair: 0x8a5a34 },
    [G(-7.6, 6.5), G(-1.4, 3.8)],
    { closed: false, speed: 0.62, phase: 1.4 }
  );
  // 4 — carries the shopping home from the market stall
  addWalker(
    { shirt: 0xb85f8a, pants: 0x4a4456, hat: 'straw', hair: 0x2f2318 },
    [G(4.2, 6.0), G(3.6, -2.8), G(1.0, -7.5)],
    { closed: false, speed: 0.55, phase: 2.6 }
  );

  // the dog trots a figure-8 on the green
  const dog = makeDog();
  root.add(dog);
  const dogPath = { cx: WELL.x, cz: WELL.z + 5.8, a: 2.4, b: 1.5, w: 0.5, phase: 0.7 };

  anims.push((t, dt) => {
    const step = Math.min(1, dt * 9);
    for (const w of walkers) {
      const total = w.path.total;
      if (total < 0.001) continue;
      let d;
      let sign = 1;
      if (w.closed) {
        d = (((t * w.speed + w.phase) % total) + total) % total;
      } else {
        const cycle = total * 2;
        const u = (((t * w.speed + w.phase) % cycle) + cycle) % cycle;
        if (u <= total) {
          d = u;
        } else {
          d = cycle - u;
          sign = -1;
        }
      }
      const p = samplePath(w.path, d);
      w.g.position.x = p.x;
      w.g.position.z = p.z;
      w.g.position.y =
        T_.heightAt(Math.round(p.x), Math.round(p.z)) +
        Math.abs(Math.sin(t * w.bobRate + w.phase)) * 0.055;

      const target = Math.atan2(p.dx * sign, p.dz * sign);
      let diff = target - w.g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      w.g.rotation.y += diff * step;
      w.g.rotation.z = Math.sin(t * w.bobRate + w.phase) * 0.035;
    }

    // dog: lemniscate around the well
    {
      const th = t * dogPath.w + dogPath.phase;
      const x = dogPath.cx + dogPath.a * Math.sin(th);
      const z = dogPath.cz + dogPath.b * Math.sin(2 * th);
      const dx = dogPath.a * Math.cos(th);
      const dz = 2 * dogPath.b * Math.cos(2 * th);
      dog.position.x = x;
      dog.position.z = z;
      dog.position.y =
        T_.heightAt(Math.round(x), Math.round(z)) +
        Math.abs(Math.sin(t * 8.5 + 0.4)) * 0.07;
      const target = Math.atan2(dx, dz);
      let diff = target - dog.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      dog.rotation.y += diff * step;
      dog.rotation.z = Math.sin(t * 8.5) * 0.06;
    }
  });

  /* =================================================================
     Bake static families (one InstancedMesh per material family)
     ================================================================= */
  V.wall.build(root, { name: 'village-walls' });
  V.roof.build(root, { name: 'village-roofs' });
  V.stone.build(root, { name: 'village-stone' });
  V.wood.build(root, { name: 'village-wood' });
  V.garden.build(root, { name: 'village-greenery' });
  V.goods.build(root, { name: 'village-goods' });
  // single warm emissive pass for every window pane in the village
  V.glass.build(root, { name: 'village-windows', emissive: 0xffc46b, emissiveIntensity: 0.45 });
  // lantern heads glow a touch hotter
  V.lantern.build(root, { name: 'village-lanterns', emissive: 0xffb45a, emissiveIntensity: 0.5 });
}
