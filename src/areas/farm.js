/* =====================================================================
   src/areas/farm.js — GRAND FARMSTEAD  (sector 1 of 5)

   Wedge: angles -36°..+36° (centre ray = +x), radii 13..52.
   Ported & expanded from reference/legacy_main_v2.js:
     two-storey cream clapboard farmhouse (wrap porch / green door /
     stone chimney / stepped red gable roof), attached red barn wing,
     red & white domed silo, tilled wheat + carrot fields, post-and-rail
     fence with gate, windmill on a hill (spinning 12-blade wheel),
     hero cow + 3 sheep + 6 chickens + 2 pigs, two-tone voxel trees,
     grass blades & wildflowers.
   NEW: pumpkin & melon patch, apple orchard, hay bales, water trough,
     farm wagon, lane furniture (ruts, rails, hay tufts), scarecrow.

   Everything static is baked through Voxels passes. Only the windmill
   wheel, cow tail and chicken bodies are live objects / groups.

   All layout in world space.  Walkable lane: z≈0 for x 11.5..29.
   ===================================================================== */

import * as THREE from 'three';
import { makeRandom } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels } from '../utils/voxels.js';
import { sectorPoint } from '../world/terrain.js';

/* ---------------------------------------------------------------------
   Deterministic stream (local, independent of other areas)
   --------------------------------------------------------------------- */
const { rand, randInt, pick } = makeRandom(0x5eedfa);

const P = (r, deg) => sectorPoint('farm', r, deg);
const jp = (arr, amt = 0.08) => jitterRGB(pick(arr), amt);
const jc = (hex, amt = 0.06) => jitterRGB(hex, amt);
const DEG = Math.PI / 180;

/* ---------------------------------------------------------------------
   Layout anchors (world space)
   --------------------------------------------------------------------- */
const HOUSE_C = P(33.0, 14.5);      // ≈ (31.95, 8.26) — porch faces -x
const BARN_C = P(33.8, -1.7);       // ≈ (33.79, -1.00) — doors face -x
const SILO_C = P(43.4, 24.2);       // ≈ (39.58, 17.79), tucked behind the house
const MILL_C = P(43.0, -24.0);      // ≈ (39.28, -17.49) — on its knoll

const HOUSE_S = 1.35;
const BARN_S = 1.4;
const SILO_S = 1.4;
const MILL_S = 1.55;

/* Fenced crop block (axis-aligned so terrain paint/rectPad line up) */
const FIELD = { x0: 41.4, x1: 48.7, z0: -7.4, z1: 12.8 };
const WHEAT = { x0: 42.2, x1: 48.0, z0: -6.8, z1: -1.2 };
const CARROT = { x0: 42.2, x1: 48.0, z0: -0.2, z1: 5.8 };
const PUMPKIN = { x0: 42.3, x1: 47.9, z0: 6.8, z1: 11.9 };
const GATE = { z0: -1.3, z1: 0.4 };   // opening in the west fence line

/* Flattened farmstead apron (house + barn + pasture + props) */
const YARD = { x0: 24, z0: -11, x1: 40.5, z1: 17 };

/* Props */
const TROUGH = { x: 34.0, z: -6.4 };
const WAGON = { x: 27.2, z: -2.7 };
const HAY = [
  [37.2, -6.3, 1], [38.2, -6.9, 1], [37.7, -6.6, 2], [39.6, -7.4, 1],
];

/* Animals */
const COW = { x: 26.2, z: -8.0, rot: 2.25 };
const SHEEP = [
  [31.0, -10.2, 1.2], [36.2, -9.4, -0.8], [43.4, 14.9, 2.4],   // 3rd grazes the orchard
];
const CHICKEN = [
  [29.4, -4.6], [24.4, -3.0], [25.4, 1.9], [38.8, -9.2], [27.8, 2.2], [24.7, 3.4],
];
const PIGS = [[33.6, -10.2, 0.4], [30.6, -6.6, -1.9]];
const BARRELS = [[24.6, -5.0], [25.3, -4.6]];

/* Apple orchard + shade trees: [x, z, scale, apple?] */
const TREES = [
  /* apple orchard — +z flank, around the silo */
  [42.4, 14.0, 1.5, 1],
  [45.0, 16.2, 1.5, 1],
  [44.0, 19.8, 1.45, 1],
  [41.4, 23.2, 1.4, 1],
  /* apple orchard — -z flank, climbing the windmill knoll */
  [44.2, -17.0, 1.5, 1],
  [46.0, -13.0, 1.4, 1],
  [46.0, -10.0, 1.5, 1],
  [43.0, -21.5, 1.4, 1],
  [40.8, -24.4, 1.4, 1],
  /* plain shade trees */
  [23.5, 3.2, 1.75, 0],      // overhangs the lane
  [25.0, -12.2, 1.55, 0],    // pasture corner
  [21.8, -9.6, 1.5, 0],      // behind the lane fence
  [23.6, -11.6, 1.4, 0],     // west pasture edge
];

/* ---------------------------------------------------------------------
   Small helpers
   --------------------------------------------------------------------- */
function groundAt(terrain, x, z) {
  return terrain.heightAt(Math.round(x), Math.round(z));
}

/* Lowest of the centre column and its 4 neighbours — keeps loose props
   from floating when they straddle the ±1 organic terrain noise. */
function groundLow(terrain, x, z) {
  const cx = Math.round(x), cz = Math.round(z);
  let m = terrain.heightAt(cx, cz);
  m = Math.min(m, terrain.heightAt(cx + 1, cz), terrain.heightAt(cx - 1, cz));
  m = Math.min(m, terrain.heightAt(cx, cz + 1), terrain.heightAt(cx, cz - 1));
  return m;
}

/* Median of the centre column + 4 neighbours — the local plateau level.
   Used for tall/large props (trees) so they neither float nor sink. */
function groundMed(terrain, x, z) {
  const cx = Math.round(x), cz = Math.round(z);
  const hs = [
    terrain.heightAt(cx, cz),
    terrain.heightAt(cx + 1, cz), terrain.heightAt(cx - 1, cz),
    terrain.heightAt(cx, cz + 1), terrain.heightAt(cx, cz - 1),
  ].sort((a, b) => a - b);
  return hs[2];
}

function inRect(x, z, r, pad = 0) {
  return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
}

/* Wedge + island guard (footprints stay well inside both boundaries). */
function inWedge(x, z, maxR = 50.5, maxDeg = 34) {
  if (Math.hypot(x, z) > maxR) return false;
  return Math.abs(Math.atan2(z, x)) <= maxDeg * DEG;
}

/* =====================================================================
   PHASE 1 — terrain plan
   ===================================================================== */
export function planTerrain(terrain) {
  /* --- windmill knoll (registered before pads: pads win where they meet) */
  terrain.bumpAt('farm', 43, -24, 7.0, 4.0);
  terrain.pad(MILL_C.x, MILL_C.z, 3.6, 7, 2.0);   // level summit at y=7

  /* --- flattened farmstead yard (house / barn / pasture / props) ------- */
  terrain.rectPad(YARD.x0, YARD.z0, YARD.x1, YARD.z1, 3, 1.8);
  terrain.pad(SILO_C.x, SILO_C.z, 5.4, 3, 1.5);   // silo footing

  /* --- open lane approach (fence posts + flowers sit on it) ----------- */
  terrain.rectPad(12, -4.5, 24, 4.5, 3, 1.5);

  /* --- crop block behind the house ------------------------------------ */
  terrain.rectPad(FIELD.x0 - 0.4, FIELD.z0 - 0.4, FIELD.x1 + 0.8, FIELD.z1 + 0.4, 3, 1.4);

  /* --- surfaces ------------------------------------------------------- */
  terrain.paintRect(26.5, -6.5, 40.4, 15.5, 'dirt');    // packed farmyard
  terrain.paintRect(39.8, -1.4, 41.6, 0.6, 'dirt');     // yard -> crop gate
  terrain.paintRect(FIELD.x0, FIELD.z0, FIELD.x1, FIELD.z1, 'tilled');
}

/* =====================================================================
   PHASE 2 — geometry
   ===================================================================== */
export function build(ctx) {
  const live = { chickens: [], cowTail: null };

  const house = buildFarmhouse(ctx);
  const barn = buildBarn(ctx);
  const silo = buildSilo(ctx);
  buildFields(ctx);
  buildFences(ctx);
  const mill = buildWindmill(ctx);
  buildTrees(ctx);
  buildFoliage(ctx);
  buildProps(ctx);
  buildAnimals(ctx, live);

  /* -------- one frame updater for the whole farm (t, dt) ------------- */
  ctx.anims.push((t, dt) => {
    mill.wheel.rotation.z -= dt * 1.1;                       // 12-blade wheel
    if (live.cowTail) live.cowTail.rotation.x = Math.sin(t * 1.8) * 0.12;
    for (const c of live.chickens) {
      const s = Math.sin(t * 2.2 + c.phase);                 // pecking
      c.obj.rotation.z = s > 0 ? -s * 0.3 : 0;
    }
  });

  return { house, barn, silo, mill };
}

/* =====================================================================
   FARMHOUSE — two storeys, wrap-around porch, green door, stepped roof
   ===================================================================== */
function buildFarmhouse(ctx) {
  const { world, terrain } = ctx;
  const g = new THREE.Group();
  const gy = groundAt(terrain, HOUSE_C.x, HOUSE_C.z);
  g.position.set(HOUSE_C.x, gy - 3 * HOUSE_S, HOUSE_C.z);
  g.rotation.y = -Math.PI / 2;          // porch (local +z) now faces -x
  g.scale.setScalar(HOUSE_S);

  const vox = new Voxels();             // opaque structure
  const glow = new Voxels();            // warm window / lantern glow
  const OX = 6.95, OZ = 1.15;           // legacy-local centre of the house
  const B = (w, h, d, x, y, z, c) => vox.add(x - OX, y, z - OZ, c, w, h, d);
  const W = (w, h, d, x, y, z, c) => glow.add(x - OX, y, z - OZ, c, w, h, d);

  /* --- window helper (legacy) ---------------------------------------- */
  const addWindow = (x, y, z, axis) => {
    if (axis === 'z') {
      B(1.2, 1.4, 0.14, x, y, z + 0.06, PAL.trim);
      W(0.85, 1.05, 0.12, x, y, z + 0.1, jc(PAL.lanternGlow, 0.05));
      B(0.07, 1.05, 0.06, x, y, z + 0.16, PAL.trim);
      B(0.85, 0.07, 0.06, x, y, z + 0.16, PAL.trim);
    } else {
      B(0.14, 1.4, 1.2, x + 0.06, y, z, PAL.trim);
      W(0.12, 1.05, 0.85, x + 0.1, y, z, jc(PAL.lanternGlow, 0.05));
      B(0.06, 1.05, 0.07, x + 0.16, y, z, PAL.trim);
      B(0.06, 0.07, 0.85, x + 0.16, y, z, PAL.trim);
    }
  };

  /* --- main block walls (cream clapboard, white corner boards) -------- */
  for (const y of [3.5, 4.5, 5.5, 6.5, 7.5]) {
    for (let x = 4; x <= 10; x++) {
      for (let z = -2; z <= 2; z++) {
        const perim = x === 4 || x === 10 || z === -2 || z === 2;
        if (!perim) continue;
        const corner = (x === 4 || x === 10) && (z === -2 || z === 2);
        B(1, 1, 1, x, y, z, corner ? jc(PAL.trim, 0.04) : jp(PAL.clapboard, 0.05));
      }
    }
  }

  /* --- skirt + floor band trim ---------------------------------------- */
  B(7.3, 0.3, 5.3, 7, 3.15, 0, PAL.trim);
  B(7.25, 0.22, 5.25, 7, 5.9, 0, PAL.trim);

  /* --- steep stepped gable roof (red) --------------------------------- */
  for (const [y, w, h] of [[8.5, 8.0, 1], [9.5, 6.0, 1], [10.5, 4.0, 1], [11.25, 2.0, 0.5]]) {
    B(w, h, 5.6, 7, y, 0, jp(PAL.roofRed, 0.04));
  }
  B(0.9, 0.9, 0.14, 7, 8.5, 2.86, PAL.trim);          // gable vent
  W(0.62, 0.62, 0.1, 7, 8.5, 2.92, jc(PAL.lanternGlow, 0.04));

  /* --- stone chimney on the west gable end ---------------------------- */
  for (let k = 3; k <= 12; k++) {
    B(0.9, 1, 0.9, 3.3, k + 0.5, 0.5, jp(PAL.stone, 0.06));
  }
  B(1.2, 0.3, 1.2, 3.3, 12.65, 0.5, PAL.stoneDark);

  /* --- wrap-around front porch ---------------------------------------- */
  B(7.8, 0.35, 2.3, 7, 3.175, 3.65, jc(PAL.fenceWood, 0.05));   // deck
  B(2.4, 0.17, 0.55, 7, 3.085, 4.95, jc(PAL.fenceWood, 0.05));  // step
  for (const cx of [3.9, 6.1, 7.9, 10.1]) {
    B(0.32, 3.9, 0.32, cx, 5.3, 4.55, PAL.trim);                // columns
  }
  B(8.0, 0.28, 2.5, 7, 7.35, 3.75, jp(PAL.roofRed, 0.04));      // porch roof
  B(8.0, 0.28, 1.5, 7, 7.63, 3.0, jp(PAL.roofRed, 0.04));       // porch roof step

  /* railings with balusters (gap left for the door) */
  for (const [a, b] of [[3.9, 6.1], [7.9, 10.1]]) {
    const cx = (a + b) / 2, len = b - a;
    B(len, 0.12, 0.12, cx, 4.15, 4.55, PAL.trim);
    for (let bx = a + 0.3; bx < b - 0.15; bx += 0.42) {
      B(0.09, 0.75, 0.09, bx, 3.75, 4.55, PAL.trim);
    }
  }

  /* --- front door (green) --------------------------------------------- */
  B(1.6, 2.7, 0.16, 7, 4.7, 2.56, PAL.trim);
  B(1.2, 2.5, 0.14, 7, 4.6, 2.62, PAL.doorGreen);
  B(0.1, 0.1, 0.08, 7.45, 4.5, 2.72, PAL.gold);

  /* --- windows --------------------------------------------------------- */
  addWindow(4.9, 4.6, 2.5, 'z');
  addWindow(9.1, 4.6, 2.5, 'z');
  addWindow(4.9, 6.8, 2.5, 'z');
  addWindow(7.0, 6.8, 2.5, 'z');
  addWindow(9.1, 6.8, 2.5, 'z');
  addWindow(10.5, 4.6, -1, 'x');
  addWindow(10.5, 4.6, 1, 'x');
  addWindow(10.5, 6.8, -1, 'x');
  addWindow(10.5, 6.8, 1, 'x');
  for (const x of [5.5, 8.5]) {          // back wall
    B(1.2, 1.4, 0.14, x, 4.6, -2.56, PAL.trim);
    W(0.85, 1.05, 0.12, x, 4.6, -2.6, jc(PAL.lanternGlow, 0.05));
    B(1.2, 1.4, 0.14, x, 6.8, -2.56, PAL.trim);
    W(0.85, 1.05, 0.12, x, 6.8, -2.6, jc(PAL.lanternGlow, 0.05));
  }

  /* --- porch lantern by the door -------------------------------------- */
  B(0.12, 0.5, 0.12, 8.2, 4.62, 2.8, PAL.millDark);
  W(0.34, 0.4, 0.3, 8.2, 4.28, 2.8, jc(PAL.lanternGlow, 0.03));

  /* --- a bench on the porch (new, cosy) ------------------------------- */
  B(1.5, 0.12, 0.45, 5.2, 4.0, 3.7, jc(PAL.fenceWood, 0.06));
  B(1.5, 0.4, 0.1, 5.2, 4.35, 3.5, jc(PAL.fenceWood, 0.06));
  for (const bx of [4.6, 5.8]) {
    B(0.12, 0.5, 0.4, bx, 3.75, 3.7, jc(PAL.fenceWood, 0.06));
  }

  vox.build(g);
  glow.build(g, { emissive: 0xffb765, emissiveIntensity: 0.5 });
  world.add(g);
  return g;
}

/* =====================================================================
   BARN WING — one storey red gambrel wing with big doors + loft window
   ===================================================================== */
function buildBarn(ctx) {
  const { world, terrain } = ctx;
  const g = new THREE.Group();
  const gy = groundAt(terrain, BARN_C.x, BARN_C.z);
  g.position.set(BARN_C.x, gy - 3 * BARN_S, BARN_C.z);
  g.rotation.y = -Math.PI / 2;          // doors face -x, toward the lane
  g.scale.setScalar(BARN_S);

  const vox = new Voxels();
  const OX = 1, OZ = 1;
  const B = (w, h, d, x, y, z, c) => vox.add(x - OX, y, z - OZ, c, w, h, d);

  /* --- walls (door opening cut in the front face) --------------------- */
  for (const y of [3.5, 4.5]) {
    for (let x = -1; x <= 3; x++) {
      for (let z = -1; z <= 3; z++) {
        const perim = x === -1 || x === 3 || z === -1 || z === 3;
        if (!perim) continue;
        if (z === 3 && (x === 0 || x === 1) && y === 3.5) continue;
        const corner = (x === -1 || x === 3) && (z === -1 || z === 3);
        B(1, 1, 1, x, y, z, corner ? jc(PAL.trim, 0.04) : jp(PAL.wingRed, 0.09));
      }
    }
  }

  /* --- gambrel roof ---------------------------------------------------- */
  B(5.8, 1, 5.6, 1, 6.5, 1, jp(PAL.roofRed, 0.04));
  B(3.4, 0.6, 5.6, 1, 7.3, 1, jp(PAL.roofRed, 0.04));
  B(1.6, 0.3, 5.6, 1, 7.75, 1, jp(PAL.roofRed, 0.04));

  /* --- doors + frame + loft window ------------------------------------ */
  B(2.6, 2.5, 0.16, 1, 4.25, 3.56, PAL.trim);
  B(2.2, 2.3, 0.14, 1, 4.15, 3.62, jc(PAL.doorWood, 0.06));
  B(0.16, 2.3, 0.06, 1, 4.15, 3.7, PAL.trim);          // door split
  B(2.4, 0.14, 0.16, 1, 5.0, 3.66, PAL.trim);          // cross brace
  B(1.0, 1.0, 0.14, 1, 5.6, 3.56, PAL.trim);
  B(0.7, 0.7, 0.12, 1, 5.6, 3.6, PAL.glass);

  /* --- hayloft hatch on the gable -------------------------------------- */
  B(1.4, 1.2, 0.14, 1, 6.9, 3.5, PAL.trim);
  B(1.1, 0.9, 0.12, 1, 6.9, 3.56, jc(PAL.doorWood, 0.05));

  vox.build(g);
  world.add(g);
  return g;
}

/* =====================================================================
   SILO — red & white banded cylinder with stepped white dome
   ===================================================================== */
function buildSilo(ctx) {
  const { world, terrain } = ctx;
  const g = new THREE.Group();
  const gy = groundAt(terrain, SILO_C.x, SILO_C.z);
  g.position.set(SILO_C.x, gy - 3 * SILO_S, SILO_C.z);
  g.rotation.y = Math.PI;               // door toward the yard
  g.scale.setScalar(SILO_S);

  const vox = new Voxels();
  const R = 2.15;

  for (let k = 3.5; k <= 10.5; k += 1) {
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        if (Math.hypot(gx, gz) > R - 0.05) continue;
        const isBand = k === 9.5;
        vox.add(gx, k, gz, isBand ? jc(PAL.trim, 0.04) : jp(PAL.siloRed, 0.09));
      }
    }
  }
  /* dome */
  for (const [y, r] of [[11.5, 1.9], [12.5, 1.25], [13.5, 0.4]]) {
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        if (Math.hypot(gx, gz) > r) continue;
        vox.add(gx, y, gz, jc(PAL.trim, 0.03));
      }
    }
  }
  /* cap + door */
  vox.add(0, 14.22, 0, jc(PAL.trim, 0.03), 0.45, 0.44, 0.45);
  vox.add(2.52, 3.9, 0, PAL.siloDoor, 0.16, 1.8, 1.15);
  /* a couple of frost rings + a ladder rail */
  for (const y of [5.5, 7.5]) {
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        if (Math.hypot(gx, gz) < R - 0.05 || Math.hypot(gx, gz) > R + 0.05) continue;
        if (gz < 0) continue;
        vox.add(gx, y, gz, jc(PAL.millDark, 0.05), 0.7, 0.08, 0.7);
      }
    }
  }

  vox.build(g);
  world.add(g);
  return g;
}

/* =====================================================================
   FIELDS — tilled beds, furrows, wheat, carrots, pumpkin & melon patch
   ===================================================================== */
function buildFields(ctx) {
  const { world, terrain } = ctx;
  const vox = new Voxels();
  const gy = 3;
  const ground = (x, z) => groundAt(terrain, x, z);

  /* soil bed + furrow ridges ------------------------------------------ */
  const bed = (R, ridgeStep, ridgeW) => {
    const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
    vox.add(cx, gy + 0.06, cz, jc(PAL.tilled, 0.05), R.x1 - R.x0, 0.12, R.z1 - R.z0);
    for (let z = R.z0 + ridgeStep * 0.5; z < R.z1; z += ridgeStep) {
      vox.add(cx, gy + 0.15, z, jc(PAL.furrow, 0.08), R.x1 - R.x0 - 0.35, 0.1, ridgeW);
    }
  };
  bed(WHEAT, 0.55, 0.42);
  bed(CARROT, 0.6, 0.44);
  bed(PUMPKIN, 1.1, 0.3);

  /* wheat: straw stalks + golden heads -------------------------------- */
  for (let z = WHEAT.z0 + 0.35; z <= WHEAT.z1 - 0.2; z += 0.46) {
    for (let x = WHEAT.x0 + 0.3; x <= WHEAT.x1 - 0.2; x += 0.4) {
      const jx = x + rand(-0.08, 0.08), jz = z + rand(-0.06, 0.06);
      const base = ground(jx, jz) + 0.2;
      const h = rand(0.74, 1.02);
      vox.add(jx, base + h / 2, jz, jp(PAL.straw, 0.1), 0.07, h, 0.07);
      vox.add(jx, base + h + 0.16, jz, jp(PAL.wheatHead, 0.08), 0.17, 0.3, 0.17);
    }
  }

  /* carrots: leafy tufts + orange shoulders --------------------------- */
  for (let z = CARROT.z0 + 0.3; z <= CARROT.z1 - 0.2; z += 0.5) {
    for (let x = CARROT.x0 + 0.3; x <= CARROT.x1 - 0.2; x += 0.46) {
      const jx = x + rand(-0.08, 0.08), jz = z + rand(-0.06, 0.06);
      const base = ground(jx, jz) + 0.2;
      vox.add(jx, base + 0.17, jz, jp(PAL.carrotLeaf, 0.1), 0.2, 0.34, 0.2);
      vox.add(jx, base + 0.02, jz, jc(PAL.carrotRoot, 0.08), 0.22, 0.14, 0.22);
    }
  }

  /* pumpkin & melon patch --------------------------------------------- */
  const spots = [];
  for (let z = PUMPKIN.z0 + 0.95; z <= PUMPKIN.z1 - 0.6; z += 1.45) {
    for (let x = PUMPKIN.x0 + 0.95; x <= PUMPKIN.x1 - 0.7; x += 1.45) {
      spots.push([x + rand(-0.35, 0.35), z + rand(-0.35, 0.35)]);
    }
  }
  spots.forEach(([px, pz], i) => {
    const base = ground(px, pz) + 0.12;
    if (i % 3 === 2) melon(vox, px, base, pz);
    else pumpkin(vox, px, base, pz);
  });
  /* sprawling vines */
  for (let i = 0; i < 26; i++) {
    const px = rand(PUMPKIN.x0 + 0.5, PUMPKIN.x1 - 0.5);
    const pz = rand(PUMPKIN.z0 + 0.5, PUMPKIN.z1 - 0.5);
    const base = ground(px, pz) + 0.2;
    const len = rand(0.7, 1.6), horiz = rand(0, Math.PI) < Math.PI / 2;
    if (horiz) vox.add(px, base, pz, jp(PAL.carrotLeaf, 0.12), len, 0.09, 0.1);
    else vox.add(px, base, pz, jp(PAL.carrotLeaf, 0.12), 0.1, 0.09, len);
    // leaf pads
    vox.add(px + rand(-0.4, 0.4), base + 0.06, pz + rand(-0.4, 0.4),
      jp(PAL.melon, 0.1), 0.38, 0.08, 0.38);
  }

  /* --- scarecrow in the wheat ---------------------------------------- */
  {
    const sx = 45.2, sz = -3.6, groundY = ground(sx, sz);
    vox.add(sx, groundY + 1.3, sz, jc(PAL.doorWood, 0.06), 0.16, 2.6, 0.16);       // post
    vox.add(sx, groundY + 2.05, sz, jc(PAL.doorWood, 0.06), 1.5, 0.14, 0.14);      // arms
    vox.add(sx, groundY + 2.1, sz, jc(PAL.canvasRed, 0.08), 0.72, 0.8, 0.4);       // shirt
    vox.add(sx, groundY + 2.65, sz, jp(PAL.straw, 0.08), 0.42, 0.42, 0.42);        // head
    vox.add(sx, groundY + 2.95, sz, jp(PAL.straw, 0.08), 0.7, 0.12, 0.7);          // hat brim
    vox.add(sx, groundY + 3.14, sz, jp(PAL.straw, 0.08), 0.4, 0.28, 0.4);          // hat
    vox.add(sx, groundY + 2.68, sz + 0.23, PAL.cowSpot, 0.08, 0.08, 0.05);
    vox.add(sx, groundY + 2.68, sz - 0.23, PAL.cowSpot, 0.08, 0.08, 0.05);
    vox.add(sx, groundY + 1.75, sz, jp(PAL.straw, 0.1), 0.9, 0.5, 0.24);           // straw fringe
  }

  vox.build(world);
}

/* squashed voxel pumpkin */
function pumpkin(vox, x, y, z, s = 0.36) {
  const body = pick(PAL.pumpkin);
  const rib = jitterRGB(0xb86e1e, 0.05);
  // bottom (cross)
  for (const [gx, gz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    vox.add(x + gx * s, y + s * 0.5, z + gz * s, (gx + gz) % 2 ? rib : body, s, s, s);
  }
  // belly (3x3)
  for (let gx = -1; gx <= 1; gx++) {
    for (let gz = -1; gz <= 1; gz++) {
      vox.add(x + gx * s, y + s * 1.5, z + gz * s,
        (gx === 0 ? body : rib), s, s, s);
    }
  }
  // crown (cross)
  for (const [gx, gz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    vox.add(x + gx * s, y + s * 2.5, z + gz * s, body, s, s, s);
  }
  vox.add(x, y + s * 3.1, z, PAL.stem[0], s * 0.35, s * 0.55, s * 0.35);
}

/* striped voxel melon */
function melon(vox, x, y, z, s = 0.3) {
  const light = pick(PAL.melon);
  const dark = jc(PAL.mossDark, 0.05);
  for (let gy2 = 0; gy2 < 2; gy2++) {
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        if (Math.abs(gx) + Math.abs(gz) === 2 && gy2 === 1) continue;
        vox.add(x + gx * s, y + s * (0.5 + gy2), z + gz * s,
          (gx + 1) % 2 ? light : dark, s, s, s);
      }
    }
  }
  vox.add(x, y + s * 1.55, z, PAL.stem[0], s * 0.3, s * 0.4, s * 0.3);
}

/* =====================================================================
   FENCES — post-and-rail around the crop field + lane borders
   ===================================================================== */
function buildFences(ctx) {
  const { world, terrain } = ctx;
  const vox = new Voxels();
  const POST_H = 1.5, POST_W = 0.2, RAILS = [0.84, 1.38], RAIL_W = 0.13, STEP = 2.1;

  const post = (x, z) => {
    const g = groundLow(terrain, x, z);
    vox.add(x, g + POST_H / 2 - 0.15, z, jc(PAL.fenceWood, 0.08), POST_W, POST_H, POST_W);
    vox.add(x, g + POST_H - 0.12, z, jc(PAL.fenceWood, 0.06), POST_W + 0.08, 0.1, POST_W + 0.08);
  };

  const run = (ax, az, bx, bz, gap0, gap1) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / STEP));
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const g = groundAt(terrain, (ax + bx) / 2, (az + bz) / 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n, d = t * len;
      if (gap0 !== undefined && d > gap0 && d < gap1) continue;
      post(ax + (bx - ax) * t, az + (bz - az) * t);
    }
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, dm = ((t0 + t1) / 2) * len;
      if (gap0 !== undefined && dm > gap0 && dm < gap1) continue;
      const mx = ax + (bx - ax) * (t0 + t1) / 2;
      const mz = az + (bz - az) * (t0 + t1) / 2;
      const seg = (len / n) * 0.97;
      for (const ry of RAILS) {
        const col = jc(PAL.fenceWood, 0.08);
        if (alongX) vox.add(mx, g + ry, mz, col, seg, RAIL_W, RAIL_W);
        else vox.add(mx, g + ry, mz, col, RAIL_W, RAIL_W, seg);
      }
    }
  };

  /* crop-field perimeter ---------------------------------------------- */
  const { x0, x1, z0, z1 } = FIELD;
  run(x0, z0, x1, z0);                             // south
  run(x1, z0, x1, z1);                             // east
  run(x1, z1, x0, z1);                             // north
  run(x0, z1, x0, z0, z1 - GATE.z1, z1 - GATE.z0); // west (gate gap)

  /* gate posts (heavier) ---------------------------------------------- */
  for (const gz of [GATE.z0, GATE.z1]) {
    const g = groundAt(terrain, x0, gz);
    vox.add(x0, g + 0.9, gz, jc(PAL.doorWood, 0.06), 0.34, 2.0, 0.34);
    vox.add(x0, g + 1.95, gz, jc(PAL.doorWood, 0.06), 0.46, 0.12, 0.46);
  }
  // an open gate leaf, swung into the field along x
  {
    const g = groundAt(terrain, x0, GATE.z1);
    vox.add(x0 + 0.85, g + 0.85, GATE.z1, jc(PAL.fenceWood, 0.08), 1.7, 0.12, 0.12);
    vox.add(x0 + 0.85, g + 1.35, GATE.z1, jc(PAL.fenceWood, 0.08), 1.7, 0.12, 0.12);
    vox.add(x0 + 1.6, g + 1.1, GATE.z1, jc(PAL.fenceWood, 0.08), 0.14, 1.3, 0.14);
    vox.add(x0 + 0.1, g + 1.1, GATE.z1, jc(PAL.fenceWood, 0.08), 0.14, 1.3, 0.14);
  }

  /* lane-side rails (with a stile gap on the pasture side) ------------- */
  run(12.5, -2.8, 23.5, -2.8, 4.4, 6.0);
  run(12.5, 2.9, 19.0, 2.9, 4.2, 5.6);

  vox.build(world);
}

/* =====================================================================
   WINDMILL — lattice tower on the knoll + spinning 12-blade wheel
   ===================================================================== */
function buildWindmill(ctx) {
  const { world, terrain } = ctx;
  const g = new THREE.Group();
  const base = groundAt(terrain, MILL_C.x, MILL_C.z);
  g.position.set(MILL_C.x, base, MILL_C.z);
  g.scale.setScalar(MILL_S);

  const vox = new Voxels();

  /* tapering lattice tower --------------------------------------------- */
  for (let k = 0; k < 8; k++) {
    const h = 1.5 - k * 0.13;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        vox.add(sx * h, k + 0.5, sz * h, jp(PAL.millGray, 0.06), 0.26, 1, 0.26);
      }
    }
    if (k === 2 || k === 4 || k === 6) {
      const col = jp(PAL.millGray, 0.06);
      for (const s of [-1, 1]) {
        vox.add(0, k + 0.5, s * h, col, 2 * h, 0.12, 0.12);
        vox.add(s * h, k + 0.5, 0, col, 0.12, 0.12, 2 * h);
      }
    }
  }
  /* top deck + head bed (head is turned -90°, so these bake axis-aligned) */
  vox.add(0, 7.72, 0, jc(PAL.millDark, 0.05), 1.7, 0.16, 1.7);
  vox.add(0.15, 8.2, 0, PAL.millDark, 1.7, 0.6, 0.8);   // head bed
  vox.add(-0.85, 8.5, 0, PAL.millDark, 0.6, 0.14, 0.14); // wheel axle
  /* tail boom + vane (points away from the plaza) */
  vox.add(1.5, 8.5, 0, PAL.millDark, 2.6, 0.12, 0.12);
  vox.add(2.6, 8.6, 0, PAL.millBlade, 1.4, 0.8, 0.1);

  vox.build(g);

  /* --- the wheel (dynamic; one instanced draw call, spins as a group) - */
  const wheel = new THREE.Group();
  wheel.position.set(-1.0, 8.5, 0);    // sits clear in front of the tower
  wheel.rotation.y = -Math.PI / 2;     // wheel disc faces the plaza (-x)
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    13
  );
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
        e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    e.set(0, 0, a - Math.PI / 2);
    q.setFromEuler(e);
    v.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0);
    s3.set(0.34, 1.5, 0.08);
    m4.compose(v, q, s3);
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, jc(PAL.millBlade, 0.05));
  }
  e.set(0, 0, 0); q.setFromEuler(e);
  v.set(0, 0, 0.12); s3.set(0.45, 0.45, 0.5);
  m4.compose(v, q, s3);
  mesh.setMatrixAt(12, m4);
  mesh.setColorAt(12, jp(PAL.roofRed, 0.04));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  wheel.add(mesh);
  g.add(wheel);

  world.add(g);
  return { group: g, wheel };
}

/* =====================================================================
   TREES — two-tone voxel canopies, apple orchard + shade trees
   ===================================================================== */
function buildTrees(ctx) {
  const { world, terrain } = ctx;
  const vox = new Voxels();

  for (const [tx, tz, s, apple] of TREES) {
    if (!inWedge(tx, tz, 51, 35)) continue;
    const base = groundMed(terrain, tx, tz);
    const trunkH = Math.max(2, Math.round(2.6 * s));
    const tw = 0.55 * Math.max(0.9, s * 0.72);

    for (let k = 0; k < trunkH; k++) {
      vox.add(tx, base + k + 0.5, tz, jp(PAL.trunk, 0.08), tw, 1.02, tw);
    }
    /* root flare */
    vox.add(tx, base + 0.16, tz, jp(PAL.trunk, 0.06), tw + 0.32, 0.34, tw + 0.32);

    const cy = base + trunkH + 1.2 * s;
    const RX = 2.05 * s, RY = 1.65 * s;
    const RR = Math.ceil(Math.max(RX, RY)) + 1;
    for (let gx = -RR; gx <= RR; gx++) {
      for (let gy = -RR; gy <= RR; gy++) {
        for (let gz = -RR; gz <= RR; gz++) {
          const d = (gx * gx) / (RX * RX) + (gy * gy) / (RY * RY) + (gz * gz) / (RX * RX);
          if (d > 1) continue;
          if (rand(0, 1) < 0.1 * d) continue;
          const r = rand(0, 1);
          let col;
          if (gy <= 0 && r < 0.4) col = jc(PAL.leafDark, 0.1);
          else if (r < 0.68) col = jp(PAL.leafLime, 0.1);
          else col = jp(PAL.leafOlive, 0.1);
          vox.add(tx + gx, cy + gy, tz + gz, col);
        }
      }
    }

    /* apples dotted on the outer canopy shell */
    if (apple) {
      const n = randInt(7, 11);
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        const rr = rand(0.62, 0.92) * RX;
        const yy = rand(-0.55, 0.6) * RY;
        vox.add(tx + Math.cos(a) * rr, cy + yy, tz + Math.sin(a) * rr,
          jc(PAL.appleRed, 0.1), 0.26, 0.26, 0.26);
      }
    }
  }

  vox.build(world);
}

/* =====================================================================
   FOLIAGE — grass blades, wildflowers, lane hay tufts
   ===================================================================== */
function buildFoliage(ctx) {
  const { world, terrain } = ctx;
  const vox = new Voxels();

  const nearHouse = (x, z) => {
    if (x > 25.0 && x < 33.4 && z > 2.2 && z < 16.4) return true;   // house + porch
    if (x > 29.2 && x < 36.6 && z > -6.2 && z < 3.8) return true;   // barn
    if (Math.hypot(x - SILO_C.x, z - SILO_C.z) < 3.6) return true;  // silo
    if (Math.hypot(x - MILL_C.x, z - MILL_C.z) < 1.4) return true;  // mill legs
    return false;
  };
  const blocked = (x, z) => {
    if (!inWedge(x, z, 50.4, 34.5)) return true;
    if (inRect(x, z, FIELD, 0.2)) return true;
    if (nearHouse(x, z)) return true;
    if (terrain.onPath && terrain.onPath(x, z)) return true;
    if (Math.abs(z) < 1.9 && x > 11 && x < 29.5) return true;       // lane clear
    return false;
  };

  const blade = (x, z, minH, maxH) => {
    if (blocked(x, z)) return;
    const g = groundAt(terrain, x, z);
    const h = rand(minH, maxH);
    const w = rand(0.13, 0.22);
    vox.add(x, g + h / 2, z, rand(0, 1) < 0.12 ? jp(PAL.grassDry, 0.13) : jp(PAL.grass, 0.13),
      w, h, w);
  };

  /* dense pasture clusters */
  for (let c = 0; c < 132; c++) {
    const a = rand(-34, 34) * DEG;
    const r = rand(15, 47);
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const n = randInt(7, 15);
    for (let b = 0; b < n; b++) {
      blade(cx + rand(-2.2, 2.2), cz + rand(-2.2, 2.2), 0.42, 1.1);
    }
  }
  /* sparse blades everywhere, bigger on the outer rim */
  for (let b = 0; b < 1150; b++) {
    const a = rand(-34.5, 34.5) * DEG;
    const r = rand(14, 50);
    blade(Math.cos(a) * r, Math.sin(a) * r, 0.3, 0.9);
  }
  /* lane hay tufts */
  for (let i = 0; i < 26; i++) {
    const x = rand(12.5, 28.5);
    const side = rand(0, 1) < 0.5 ? -1 : 1;
    const z = side * rand(2.1, 3.2);
    if (blocked(x, z)) continue;
    const g = groundAt(terrain, x, z);
    for (let t = 0; t < randInt(2, 4); t++) {
      vox.add(x + rand(-0.3, 0.3), g + 0.16, z + rand(-0.3, 0.3),
        jp(PAL.straw, 0.12), rand(0.1, 0.2), rand(0.2, 0.45), rand(0.1, 0.2));
    }
  }

  /* wildflowers -------------------------------------------------------- */
  const flower = (x, z) => {
    if (blocked(x, z)) return;
    const g = groundAt(terrain, x, z);
    const h = rand(0.32, 0.62);
    const head = rand(0, 1) < 0.6 ? jc(PAL.flowerYellow, 0.1) : jc(PAL.flowerPurple, 0.1);
    vox.add(x, g + h / 2, z, jp(PAL.stem, 0.08), 0.06, h, 0.06);
    vox.add(x, g + h + 0.07, z, head, 0.24, 0.18, 0.24);
    if (rand(0, 1) < 0.4) {
      vox.add(x + 0.14, g + h * 0.6, z + 0.1, jp(PAL.stem, 0.08), 0.06, h * 0.5, 0.06);
      vox.add(x + 0.14, g + h * 0.6 + 0.2, z + 0.1, head, 0.2, 0.16, 0.2);
    }
  };
  for (let c = 0; c < 40; c++) {
    const a = rand(-33, 33) * DEG;
    const r = rand(18, 46);
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    for (let f = 0; f < randInt(3, 6); f++) {
      flower(cx + rand(-1.6, 1.6), cz + rand(-1.6, 1.6));
    }
  }
  /* flowers hugging the lane */
  for (let i = 0; i < 30; i++) {
    const x = rand(12, 28);
    const side = rand(0, 1) < 0.5 ? -1 : 1;
    flower(x, side * rand(2.0, 3.0));
  }

  vox.build(world);
}

/* =====================================================================
   PROPS — hay bales, water trough, farm wagon, lane ruts, barrels
   ===================================================================== */
function buildProps(ctx) {
  const { world, terrain } = ctx;
  const vox = new Voxels();
  const water = new Voxels();

  /* --- hay bales ------------------------------------------------------ */
  for (const [hx, hz, stack] of HAY) {
    const g = groundLow(terrain, hx, hz);
    for (let level = 0; level < stack; level++) {
      const y0 = g + level * 1.16;
      const col = jp(PAL.hayBale, 0.08);
      const s = 0.62;
      for (const [gx, gz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        vox.add(hx + gx * s, y0 + 0.36, hz + gz * s, col, s, 0.7, s);
        vox.add(hx + gx * s, y0 + 0.98, hz + gz * s, jc(PAL.straw[0], 0.06), s, 0.55, s);
      }
      vox.add(hx, y0 + 1.25, hz, jc(PAL.straw[2], 0.05), 0.5, 0.12, 0.5);
      // binding bands
      vox.add(hx, y0 + 0.7, hz, jc(PAL.doorWood, 0.05), 1.3, 0.08, 0.12);
      vox.add(hx, y0 + 0.7, hz, jc(PAL.doorWood, 0.05), 0.12, 0.08, 1.3);
    }
  }

  /* --- water trough ---------------------------------------------------- */
  {
    const { x, z } = TROUGH;
    const g = groundLow(terrain, x, z);
    const wood = jp(PAL.wagonWood, 0.05);
    vox.add(x, g + 0.18, z, jp(PAL.wagonWood, 0.06), 2.8, 0.2, 1.25);              // bottom
    vox.add(x, g + 0.5, z - 0.56, wood, 2.8, 0.62, 0.14);                           // sides
    vox.add(x, g + 0.5, z + 0.56, wood, 2.8, 0.62, 0.14);
    vox.add(x - 1.34, g + 0.5, z, wood, 0.14, 0.62, 1.25);
    vox.add(x + 1.34, g + 0.5, z, wood, 0.14, 0.62, 1.25);
    for (const lx of [-1.15, 1.15]) {
      vox.add(x + lx, g + 0.06, z - 0.45, jp(PAL.wagonWood, 0.05), 0.16, 0.22, 0.16);
      vox.add(x + lx, g + 0.06, z + 0.45, jp(PAL.wagonWood, 0.05), 0.16, 0.22, 0.16);
    }
    water.add(x, g + 0.54, z, jc(PAL.waterDeep, 0.04), 2.5, 0.1, 0.95);
  }

  /* --- farm wagon (parked by the barn doors) --------------------------- */
  {
    const { x, z } = WAGON;
    const g = groundLow(terrain, x, z);
    const wood = jp(PAL.wagonWood, 0.05);
    /* wheels: rings of voxels in the XY plane, axles along z */
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-0.78, 0.78]) {
        const rad = wx > 0 ? 0.52 : 0.72;         // smaller front wheels
        const n = rad > 0.6 ? 12 : 10;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          vox.add(x + wx + Math.cos(a) * rad, g + rad + 0.16 + Math.sin(a) * rad, z + wz,
            jc(PAL.doorWood, 0.06), 0.22, 0.22, 0.2);
        }
        vox.add(x + wx, g + rad + 0.16, z + wz, jc(PAL.millDark, 0.04), 0.22, 0.22, 0.26);
        vox.add(x + wx, g + rad + 0.16, z + wz, jp(PAL.wagonWood, 0.05), 0.1, 0.1, 0.24);
      }
    }
    /* bed */
    vox.add(x, g + 0.98, z, wood, 2.9, 0.22, 1.6);
    vox.add(x, g + 1.24, z - 0.76, wood, 2.9, 0.5, 0.12);
    vox.add(x, g + 1.24, z + 0.76, wood, 2.9, 0.5, 0.12);
    vox.add(x - 1.4, g + 1.24, z, wood, 0.12, 0.5, 1.6);
    vox.add(x + 1.4, g + 1.24, z, wood, 0.12, 0.5, 1.6);
    /* slatted side walls */
    for (const lx of [-0.8, 0, 0.8]) {
      vox.add(x + lx, g + 1.24, z - 0.78, jp(PAL.wagonWood, 0.05), 0.16, 0.46, 0.1);
      vox.add(x + lx, g + 1.24, z + 0.78, jp(PAL.wagonWood, 0.05), 0.16, 0.46, 0.1);
    }
    /* tongue */
    vox.add(x + 1.9, g + 0.75, z, jc(PAL.doorWood, 0.05), 1.2, 0.14, 0.14);
    /* a couple of pumpkins riding in the bed */
    pumpkin(vox, x - 0.45, g + 1.14, z, 0.24);
    pumpkin(vox, x + 0.5, g + 1.14, z + 0.2, 0.22);
  }

  /* --- cart-wheel ruts along the dirt lane (flush, near the edges) ---- */
  for (let x = 17.0; x < 28.6; x += 1.15) {
    const g = groundAt(terrain, x, 0);
    for (const rz of [-1.2, 1.2]) {
      vox.add(x, g + 0.02, rz, jc(PAL.furrow, 0.05), 1.12, 0.04, 0.24);
    }
  }

  /* --- barrels by the barn -------------------------------------------- */
  for (const [bx, bz] of BARRELS) {
    const g = groundLow(terrain, bx, bz);
    for (const by of [0.3, 0.85]) {
      const s = by === 0.3 ? 0.86 : 0.74;
      vox.add(bx, g + by, bz, jp(PAL.wagonWood, 0.05), s, 0.56, s);
    }
    vox.add(bx, g + 0.55, bz, jc(PAL.millDark, 0.04), 0.9, 0.08, 0.9);
    vox.add(bx, g + 1.12, bz, jp(PAL.wagonWood, 0.05), 0.7, 0.1, 0.7);
  }

  vox.build(world);
  water.build(world, { transparent: true, opacity: 0.8 });
}

/* =====================================================================
   ANIMALS — cow (hero, swaying tail), 3 sheep, 6 chickens, 2 pigs
   ===================================================================== */
function buildAnimals(ctx, live) {
  const { world, terrain } = ctx;

  /* ------------------------------- cow -------------------------------- */
  {
    const g = new THREE.Group();
    const ground = groundAt(terrain, COW.x, COW.z);
    g.position.set(COW.x, ground, COW.z);
    g.rotation.y = COW.rot;
    g.scale.setScalar(1.15);

    const vox = new Voxels();
    const M = (w, h, d, x, y, z, c) => vox.add(x, y, z, c, w, h, d);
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
    /* spots */
    M(1.1, 0.75, 0.06, 0.45, 1.95, 0.76, S);
    M(0.55, 0.45, 0.06, -0.15, 1.55, 0.76, S);
    M(0.6, 0.5, 0.06, -0.95, 2.0, 0.76, S);
    M(0.9, 0.06, 0.75, 0.2, 2.46, 0.05, S);
    M(0.45, 0.06, 0.4, -0.75, 2.46, -0.2, S);
    M(0.95, 0.7, 0.06, -0.3, 1.85, -0.76, S);
    M(0.5, 0.4, 0.06, 0.7, 2.1, -0.76, S);
    M(0.06, 0.8, 0.7, -1.46, 1.9, 0.1, S);
    M(0.4, 0.4, 0.05, 1.9, 2.0, 0.48, S);
    /* udder */
    M(0.55, 0.3, 0.55, -0.85, 1.05, 0, PAL.cowSnout);

    vox.build(g);

    /* tail — animated, separate group */
    const tail = new THREE.Group();
    tail.position.set(-1.48, 2.35, 0);
    const tv = new Voxels();
    tv.add(0, -0.5, 0, PAL.cowWhite, 0.16, 1.0, 0.16);
    tv.add(0, -1.1, 0, S, 0.26, 0.3, 0.26);
    tv.build(tail);
    g.add(tail);
    live.cowTail = tail;

    world.add(g);
  }

  /* ------------------------------ sheep ------------------------------- */
  for (const [sx, sz, rot] of SHEEP) {
    const g = new THREE.Group();
    g.position.set(sx, groundAt(terrain, sx, sz), sz);
    g.rotation.y = rot;
    g.scale.setScalar(1.2);

    const vox = new Voxels();
    const M = (w, h, d, x, y, z, c) => vox.add(x, y, z, c, w, h, d);
    M(1.5, 1.0, 1.0, 0, 0.95, 0, jp(PAL.wool, 0.04));
    for (const [fx, fy, fz] of [[0.4, 1.5, 0.3], [-0.3, 1.55, -0.25], [0, 1.6, 0],
                                [0.5, 1.2, -0.4], [-0.5, 1.25, 0.4]]) {
      M(0.45, 0.45, 0.45, fx, fy, fz, jp(PAL.wool, 0.05));
    }
    M(0.5, 0.5, 0.45, 0.95, 1.05, 0, PAL.sheepFace);
    M(0.16, 0.1, 0.1, 0.95, 1.2, 0.28, PAL.sheepFace);
    M(0.16, 0.1, 0.1, 0.95, 1.2, -0.28, PAL.sheepFace);
    M(0.1, 0.1, 0.1, 1.21, 1.12, 0.12, PAL.cowSpot);
    M(0.1, 0.1, 0.1, 1.21, 1.12, -0.12, PAL.cowSpot);
    for (const [lx, lz] of [[0.5, 0.3], [0.5, -0.3], [-0.5, 0.3], [-0.5, -0.3]]) {
      M(0.18, 0.55, 0.18, lx, 0.28, lz, PAL.sheepFace);
    }
    M(0.22, 0.22, 0.22, -0.8, 1.0, 0, jp(PAL.wool, 0.04));
    vox.build(g);
    world.add(g);
  }

  /* ----------------------------- chickens ----------------------------- */
  for (let i = 0; i < CHICKEN.length; i++) {
    const [cx, cz] = CHICKEN[i];
    const g = new THREE.Group();
    g.position.set(cx, groundAt(terrain, cx, cz), cz);
    g.rotation.y = rand(0, Math.PI * 2);
    g.scale.setScalar(1.35);
    g.userData.phase = rand(0, Math.PI * 2);

    const bodyCol = i % 2 ? pick(PAL.chickBrown) : pick(PAL.chickWhite);
    const vox = new Voxels();
    const M = (w, h, d, x, y, z, c) => vox.add(x, y, z, c, w, h, d);
    M(0.45, 0.4, 0.32, 0, 0.42, 0, bodyCol);
    M(0.2, 0.28, 0.1, -0.28, 0.58, 0, jitterRGB(bodyCol, 0.1));
    M(0.26, 0.26, 0.24, 0.28, 0.72, 0, bodyCol);
    M(0.1, 0.14, 0.08, 0.28, 0.9, 0, PAL.comb);
    M(0.12, 0.08, 0.1, 0.44, 0.7, 0, PAL.beak);
    M(0.06, 0.06, 0.06, 0.4, 0.76, 0.1, PAL.cowSpot);
    M(0.06, 0.06, 0.06, 0.4, 0.76, -0.1, PAL.cowSpot);
    for (const lz of [0.1, -0.1]) M(0.06, 0.25, 0.06, 0.02, 0.12, lz, PAL.beak);
    vox.build(g);

    world.add(g);
    live.chickens.push({ obj: g, phase: g.userData.phase });
  }

  /* ------------------------------- pigs ------------------------------- */
  for (const [px, pz, rot] of PIGS) {
    const g = new THREE.Group();
    g.position.set(px, groundAt(terrain, px, pz), pz);
    g.rotation.y = rot;
    g.scale.setScalar(1.2);

    const vox = new Voxels();
    const M = (w, h, d, x, y, z, c) => vox.add(x, y, z, c, w, h, d);
    M(1.3, 0.8, 0.8, 0, 0.75, 0, PAL.pigPink);
    M(0.18, 0.3, 0.34, 0.72, 0.7, 0, PAL.pigDark);
    M(0.06, 0.08, 0.08, 0.82, 0.74, 0.08, PAL.cowSpot);
    M(0.06, 0.08, 0.08, 0.82, 0.74, -0.08, PAL.cowSpot);
    M(0.16, 0.2, 0.1, 0.45, 1.2, 0.28, PAL.pigDark);
    M(0.16, 0.2, 0.1, 0.45, 1.2, -0.28, PAL.pigDark);
    M(0.06, 0.06, 0.06, 0.66, 0.95, 0.24, PAL.cowSpot);
    M(0.06, 0.06, 0.06, 0.66, 0.95, -0.24, PAL.cowSpot);
    for (const [lx, lz] of [[0.45, 0.25], [0.45, -0.25], [-0.45, 0.25], [-0.45, -0.25]]) {
      M(0.2, 0.4, 0.2, lx, 0.2, lz, PAL.pigDark);
    }
    M(0.1, 0.1, 0.16, -0.68, 0.95, 0, PAL.pigDark);
    vox.build(g);
    world.add(g);
  }
}
