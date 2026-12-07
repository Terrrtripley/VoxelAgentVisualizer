/* =====================================================================
   CENTER PLAZA — Driveway Roundabout & Grand Fountain
   ---------------------------------------------------------------------
   r = 0..13.5, flat ground at y = 3 (queried, never assumed).
     - Ring driveway  r 7..11.5  : thin two-tone cobble / sandstone / slate paver
                                   slabs laid on a 0.5 grid with angular + radial
                                   banding, cut open along the five radial paths.
     - Curb rings     r ~6.8 and ~11.8 : jittered stone kerbstones with gaps at
                                   the five path exits.
     - Five "gate" groups at the boundary angles (36,108,180,252,324 deg):
       iron streetlamp (emissive lantern), tapered stone bollard and a trimmed
       hedge-and-flower planter.
     - Grand tiered fountain r 0..6.5 : carved octagonal basin (wall 1.2 high),
       translucent two-layer pool, three tapered stone tiers with mouldings and a
       brass sunburst finial rising to y ~9.5.
     - Animated: 8 parabolic droplet streams (one InstancedMesh), pulsing foam at
       every impact point, gently breathing shimmer layer.
   All static geometry is baked through `Voxels` (one InstancedMesh per material
   pass). Only per-frame-updated geometry (droplets, foam) is instanced dynamically.
   ===================================================================== */

import * as THREE from 'three';
import { rand, randInt, pick } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels } from '../utils/voxels.js';

// ---------------------------------------------------------------------
// Layout constants (degrees / radii straight from the brief)
// ---------------------------------------------------------------------
const DEG = Math.PI / 180;
const PATH_DEG = [0, 72, 144, 216, 288];      // radial path centre rays
const GATE_DEG = [36, 108, 180, 252, 324];    // between the path exits
const PATH_CLEAR = 1.9;                       // keep this far off a path ray

const RING_IN = 7.0;                          // paver ring inner edge
const RING_OUT = 11.5;                        // paver ring outer edge
const CURB_IN = [6.3, 6.95];                  // inner kerb radial band
const CURB_OUT = [11.45, 12.05];              // outer kerb radial band

const BASIN_R = 6.15;                         // octagon circumradius of the basin
const BASIN_T = 0.8;                          // carved wall thickness
const S = 0.5;                                // fine voxel grid (carving / paving)

// ---------------------------------------------------------------------
// Deterministic helpers (pattern hashing only — no Math.random anywhere)
// ---------------------------------------------------------------------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth value noise on the hash lattice — gives the pavers/water their variety.
function noise2(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = x - x0, fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

// Radius of a regular octagon (circumradius R) along direction theta.
// Slight octagonal flattening keeps the basin hand-carved rather than machine round.
function octR(theta, R) {
  const seg = Math.PI / 4;
  const a = ((((theta + Math.PI / 8) % seg) + seg) % seg) - Math.PI / 8;
  return (R * Math.cos(Math.PI / 8)) / Math.cos(a);
}

// Perpendicular distance from (x,z) to the nearest outward path ray (Infinity if none ahead).
function pathClearance(x, z) {
  const r = Math.hypot(x, z);
  if (r < 1e-6) return Infinity;
  const th = Math.atan2(z, x);
  let best = Infinity;
  for (let k = 0; k < PATH_DEG.length; k++) {
    const d = th - PATH_DEG[k] * DEG;
    if (Math.cos(d) <= 0) continue;
    const perp = Math.abs(r * Math.sin(d));
    if (perp < best) best = perp;
  }
  return best;
}

// ---------------------------------------------------------------------
// PHASE 1 — terrain planning
// terrain.js already flattens r <= 13.5 and paints cobble; re-assert the pad so
// the ring, kerbs and fountain apron share one crisp plane even if the layout
// of the foundation's plaza pad shifts by a fraction.
// ---------------------------------------------------------------------
export function planTerrain(terrain) {
  if (!terrain || typeof terrain.pad !== 'function') return;
  terrain.pad(0, 0, 13.6, 3, 1.2);
  if (typeof terrain.paintDisc === 'function') terrain.paintDisc(0, 0, 13.5, 'cobble');
}

// ---------------------------------------------------------------------
// PHASE 2 — geometry + animation
// ---------------------------------------------------------------------
export function build(ctx) {
  const world = ctx.world;
  const terrain = ctx.terrain;
  const anims = ctx.anims || [];

  // Ground query: plaza should read 3, but always ask the terrain.
  const probe = terrain.heightAt(0, 0);
  const plazaY = probe > 0 ? probe : 3;
  const groundY = (x, z) => {
    const h = terrain.heightAt(Math.round(x), Math.round(z));
    return h > 0 ? h : plazaY;
  };

  const F = plazaY;              // fountain / paving datum
  const POOL_TOP = F + 0.83;     // still-water surface inside the basin

  // --- material passes (one InstancedMesh each) ----------------------
  const vPaver = new Voxels();    // driveway slabs
  const vStone = new Voxels();    // kerbs, bollards, carved fountain stone
  const vStoneDark = new Voxels();// granite accents, planter troughs, plinths
  const vBrass = new Voxels();    // sunburst finial + lamp finials
  const vIron = new Voxels();     // lamp posts, lantern frames, roofs
  const vHedge = new Voxels();    // clipped hedges
  const vFlower = new Voxels();   // blooms
  const vGlow = new Voxels();     // emissive lantern glass
  const vCore = new Voxels();     // emissive gold finial core
  const vWater = new Voxels();    // translucent main pool

  // Jittered colour from a palette entry (number or array of variants).
  const col = (entry, amt = 0.07) =>
    jitterRGB(Array.isArray(entry) ? pick(entry) : entry, amt);

  /* -----------------------------------------------------------------
     1. DRIVEWAY RING — thin paver slabs, angular + radial banding
     ----------------------------------------------------------------- */
  for (let i = -24; i < 24; i++) {
    for (let j = -24; j < 24; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      if (r < RING_IN || r > RING_OUT) continue;
      if (pathClearance(x, z) < PATH_CLEAR) continue;   // keep path exits walkable

      const th = Math.atan2(z, x);
      // Weave: radial rings x angular bands, three warm/cool tones alternating.
      const radial = Math.floor((r - RING_IN) / 1.05);
      const angular = Math.floor((th + Math.PI) / (Math.PI / 17));
      let band = (radial + angular) % 3;
      if (noise2(x * 0.35, z * 0.35, 11) > 0.74) band = (band + 1) % 3;   // organic drift
      const entry = band === 0 ? PAL.cobble : band === 1 ? PAL.sandstone : PAL.slatePaver;

      // Hairline grout: slabs sit just under 0.5 wide over the cobble terrain.
      vPaver.add(x, groundY(x, z) + 0.05, z, col(entry, 0.06), 0.47, 0.1, 0.47);
    }
  }

  /* -----------------------------------------------------------------
     2. KERB RINGS — small jittered stones, gapped at the five path exits
     ----------------------------------------------------------------- */
  for (let i = -26; i < 26; i++) {
    for (let j = -26; j < 26; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      const inner = r > CURB_IN[0] && r <= CURB_IN[1];
      const outer = r > CURB_OUT[0] && r <= CURB_OUT[1];
      if (!inner && !outer) continue;
      if (pathClearance(x, z) < PATH_CLEAR + 0.1) continue;

      const h = 0.3 + hash2(i, j, 5) * 0.12;
      const pale = hash2(i, j, 9) > 0.45;
      vStone.add(
        x, groundY(x, z) + h / 2, z,
        col(pale ? PAL.whiteStone : PAL.granite, 0.07),
        0.5, h, 0.5
      );
    }
  }

  /* -----------------------------------------------------------------
     3. GATE FURNITURE — lamps, bollards, planters between the exits
     ----------------------------------------------------------------- */
  function bollard(x, z) {
    const y = groundY(x, z);
    // Tapered stack of shrinking stone voxels.
    vStone.add(x, y + 0.22, z, col(PAL.whiteStone, 0.06), 0.56, 0.44, 0.56);
    vStone.add(x, y + 0.63, z, col(PAL.granite, 0.06), 0.42, 0.38, 0.42);
    vStone.add(x, y + 0.93, z, col(PAL.whiteStone, 0.05), 0.30, 0.22, 0.30);
  }

  function lamp(x, z) {
    const y = groundY(x, z);
    // Stone plinth
    vStoneDark.add(x, y + 0.16, z, col(PAL.granite, 0.06), 0.62, 0.32, 0.62);
    // Iron post — four stacked segments (post ~2.0 high)
    for (let k = 0; k < 4; k++) {
      vIron.add(x, y + 0.57 + k * 0.5, z, col(PAL.iron, 0.05), 0.2, 0.5, 0.2);
    }
    // Collar + lantern base plate
    vIron.add(x, y + 2.35, z, col(PAL.ironDark, 0.04), 0.34, 0.1, 0.34);
    vIron.add(x, y + 2.45, z, col(PAL.iron, 0.04), 0.56, 0.12, 0.56);
    // Warm glowing lantern core (emissive pass)
    vGlow.add(x, y + 2.72, z, PAL.lanternGlow, 0.4, 0.4, 0.4);
    // Lantern frame corners
    const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (let c = 0; c < corners.length; c++) {
      vIron.add(
        x + corners[c][0] * 0.23, y + 2.72, z + corners[c][1] * 0.23,
        col(PAL.ironDark, 0.05), 0.1, 0.46, 0.1
      );
    }
    // Roof pyramid + brass finial
    vIron.add(x, y + 3.0, z, col(PAL.ironDark, 0.04), 0.66, 0.1, 0.66);
    vIron.add(x, y + 3.08, z, col(PAL.iron, 0.04), 0.44, 0.08, 0.44);
    vBrass.add(x, y + 3.17, z, col(PAL.brass, 0.05), 0.12, 0.14, 0.12);
  }

  function planter(x, z) {
    const y = groundY(x, z);
    // Stone trough + pale rim
    vStoneDark.add(x, y + 0.18, z, col(PAL.stone, 0.06), 1.28, 0.36, 1.28);
    vStone.add(x, y + 0.42, z, col(PAL.whiteStone, 0.05), 1.36, 0.12, 1.36);
    // Clipped hedge (3x3 chunky voxels, gently uneven top)
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const hx = x + (i - 1) * 0.36;
        const hz = z + (j - 1) * 0.36;
        const hh = 0.46 + hash2(i + (x | 0) * 7, j + (z | 0) * 11, 31) * 0.2;
        const leaf = hash2(i, j, 33) > 0.55 ? PAL.leafLime : PAL.moss;
        vHedge.add(hx, y + 0.46 + hh / 2, hz, col(leaf, 0.08), 0.36, hh, 0.36);
      }
    }
    // Blooms poking out of the clipped top
    const blooms = randInt(4, 6);
    for (let k = 0; k < blooms; k++) {
      const bx = x + rand(-0.48, 0.48);
      const bz = z + rand(-0.48, 0.48);
      const by = y + 0.9 + rand(0, 0.12);
      const bloom = pick([PAL.petalPink, PAL.blossomPink, PAL.blossomMagenta, PAL.flowerYellow]);
      vFlower.add(bx, by, bz, col(bloom, 0.05), 0.16, 0.16, 0.16);
    }
  }

  for (let g = 0; g < GATE_DEG.length; g++) {
    const b = GATE_DEG[g];
    planter(Math.cos(b * DEG) * 12.85, Math.sin(b * DEG) * 12.85);

    const la = (b - 8) * DEG;
    lamp(Math.cos(la) * 12.5, Math.sin(la) * 12.5);

    const ba = (b + 8) * DEG;
    bollard(Math.cos(ba) * 12.5, Math.sin(ba) * 12.5);
  }

  /* -----------------------------------------------------------------
     4. FOUNTAIN — carved octagonal basin wall (1.2 high)
     ----------------------------------------------------------------- */
  for (let i = -15; i < 15; i++) {
    for (let j = -15; j < 15; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      if (r > BASIN_R + 0.4) continue;
      const th = Math.atan2(z, x);
      const rOut = octR(th, BASIN_R);
      if (r > rOut || r < rOut - BASIN_T) continue;

      const y = groundY(x, z);
      const body = hash2(i, j, 3) > 0.62 ? PAL.granite : PAL.whiteStone;
      // Wall body 0 .. 1.0, moulded pale cap 1.0 .. 1.2 (slight overhang)
      vStone.add(x, y + 0.5, z, col(body, 0.06), S + 0.02, 1.0, S + 0.02);
      vStone.add(x, y + 1.1, z, col(PAL.whiteStone, 0.05), S + 0.08, 0.2, S + 0.08);
    }
  }

  /* -----------------------------------------------------------------
     5. FOUNTAIN WATER — main translucent pool (second, pulsing layer after)
     ----------------------------------------------------------------- */
  for (let i = -14; i < 14; i++) {
    for (let j = -14; j < 14; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      if (r < 2.1) continue;                        // pedestal footprint
      const th = Math.atan2(z, x);
      const rIn = octR(th, BASIN_R) - BASIN_T - 0.12;
      if (r > rIn) continue;

      const t = clamp01((r - 2.1) / Math.max(0.001, rIn - 2.1));
      const c = new THREE.Color(PAL.waterDeep)
        .lerp(new THREE.Color(PAL.waterShallow), 0.22 + t * 0.7);
      if (noise2(x * 0.55, z * 0.55, 21) > 0.78) c.lerp(new THREE.Color(PAL.foam), 0.5);
      c.multiplyScalar(0.94 + hash2(i, j, 7) * 0.12);

      vWater.add(x, F + 0.78, z, c, S, 0.1, S);
    }
  }

  // Small pools that fill the two spilling lips, so the arcs visibly emerge from water.
  for (let i = -6; i < 6; i++) {
    for (let j = -6; j < 6; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      if (r > 2.3 || r < 1.0) continue;   // leave the upper shaft standing clear
      const c = new THREE.Color(PAL.waterShallow)
        .lerp(new THREE.Color(PAL.waterDeep), 0.15 + 0.4 * clamp01(r / 2.3));
      vWater.add(x, F + 2.76, z, c, S, 0.08, S);
    }
  }
  for (let i = -3; i < 3; i++) {
    for (let j = -3; j < 3; j++) {
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      if (Math.hypot(x, z) > 1.0) continue;
      const c = new THREE.Color(PAL.waterShallow).lerp(new THREE.Color(PAL.foam), 0.3);
      vWater.add(x, F + 5.42, z, c, S, 0.08, S);
    }
  }

  // Raised shimmer layer — its own InstancedMesh so the whole sheet can breathe.
  const vShimmer = new Voxels();
  for (let i = -13; i < 13; i++) {
    for (let j = -13; j < 13; j++) {
      if (hash2(i, j, 13) < 0.55) continue;
      const x = i * S + S / 2;
      const z = j * S + S / 2;
      const r = Math.hypot(x, z);
      if (r < 2.16) continue;
      if (r > octR(Math.atan2(z, x), BASIN_R) - BASIN_T - 0.2) continue;

      const c = new THREE.Color(PAL.foam).lerp(new THREE.Color(PAL.waterShallow), 0.4);
      vShimmer.add(x, F + 0.86, z, c, S, 0.07, S);
    }
  }

  /* -----------------------------------------------------------------
     6. FOUNTAIN PEDESTAL — three tapered octagonal tiers + mouldings
     ----------------------------------------------------------------- */

  // Fill an octagonal stone disc between two absolute heights.
  function stoneDisc(v, R, y0, y1, entry, jitter = 0.06) {
    const lim = Math.ceil(R / S) + 2;
    const cy = (y0 + y1) / 2;
    const hh = y1 - y0;
    for (let i = -lim; i <= lim; i++) {
      for (let j = -lim; j <= lim; j++) {
        const x = i * S + S / 2;
        const z = j * S + S / 2;
        if (Math.hypot(x, z) > octR(Math.atan2(z, x), R)) continue;
        v.add(x, cy, z, col(entry, jitter), S + 0.02, hh, S + 0.02);
      }
    }
  }

  // Tier profile tapers inward with height, and every spilling lip is wider than
  // the tier below it — so falling water never clips the stonework.
  stoneDisc(vStone, 2.00, F + 0.00, F + 1.10, PAL.whiteStone, 0.05);   // broad foot
  stoneDisc(vStoneDark, 2.15, F + 1.10, F + 1.30, PAL.granite, 0.06);  // foot moulding
  stoneDisc(vStone, 1.55, F + 1.30, F + 2.45, PAL.whiteStone, 0.05);   // middle tier
  stoneDisc(vStoneDark, 2.45, F + 2.45, F + 2.72, PAL.granite, 0.06);  // middle lip (stream landing)
  stoneDisc(vStone, 0.95, F + 2.72, F + 3.85, PAL.whiteStone, 0.05);   // upper shaft
  stoneDisc(vStoneDark, 1.20, F + 3.85, F + 4.05, PAL.granite, 0.06);  // upper moulding
  stoneDisc(vStone, 0.55, F + 4.05, F + 4.90, PAL.whiteStone, 0.05);   // thin shaft
  stoneDisc(vStone, 1.30, F + 4.90, F + 5.15, PAL.whiteStone, 0.05);   // top dish
  stoneDisc(vStoneDark, 1.44, F + 5.15, F + 5.38, PAL.granite, 0.06);  // top dish rim

  /* -----------------------------------------------------------------
     7. BRASS SUNBURST FINIAL (top ~ y 9.5) + emissive gold core
     ----------------------------------------------------------------- */
  const rayY = F + 5.95;
  vBrass.add(0, F + 5.63, 0, col(PAL.brass, 0.05), 0.34, 0.5, 0.34);   // stem
  for (let k = 0; k < 8; k++) {
    const a = k * 45 * DEG;
    const len = k % 2 === 0 ? 0.66 : 0.44;
    const rr = 0.28 + len * 0.5;
    vBrass.add(
      Math.cos(a) * rr, rayY, Math.sin(a) * rr,
      col(PAL.brass, 0.06), len, 0.22, len
    );
  }
  for (let k = 0; k < 4; k++) {                                         // upward flame rays
    const a = (k * 90 + 45) * DEG;
    vBrass.add(
      Math.cos(a) * 0.22, rayY + 0.3, Math.sin(a) * 0.22,
      col(PAL.brass, 0.05), 0.2, 0.46, 0.2
    );
  }
  vBrass.add(0, rayY + 0.55, 0, col(PAL.brass, 0.04), 0.16, 0.3, 0.16);
  vCore.add(0, rayY, 0, 0xffe9b0, 0.3, 0.3, 0.3);                       // emissive core

  /* -----------------------------------------------------------------
     8. ARCED STREAMS — 8 parabolas (4 upper, 4 lower), one InstancedMesh
     ----------------------------------------------------------------- */
  const arcs = [];
  function makeArc(deg, r0, y0, r1, y1, bulge, rise) {
    const a = deg * DEG;
    arcs.push({
      p0: new THREE.Vector3(Math.cos(a) * r0, y0, Math.sin(a) * r0),
      p1: new THREE.Vector3(Math.cos(a) * r1, y1, Math.sin(a) * r1),
      out: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      bulge,
      rise,
    });
  }

  // upper dish rim -> middle tier lip (lip is wider than everything below it)
  for (const d of [0, 90, 180, 270]) {
    makeArc(d, 1.34, F + 5.48, 1.68, F + 2.80, 0.55, 0.35);
  }
  // middle tier lip -> main basin
  for (const d of [45, 135, 225, 315]) {
    makeArc(d, 2.42, F + 2.80, 4.85, POOL_TOP + 0.01, 0.42, 0.42);
  }

  const DROPS_PER_ARC = 9;
  const dropData = [];
  for (let a = 0; a < arcs.length; a++) {
    for (let k = 0; k < DROPS_PER_ARC; k++) {
      dropData.push({
        arc: arcs[a],
        offset: k / DROPS_PER_ARC + rand(-0.015, 0.015) + a * 0.03,
        speed: rand(0.34, 0.46),
        size: rand(0.13, 0.21),
      });
    }
  }

  const dropMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
    dropData.length
  );
  dropMesh.name = 'plazaFountainStreams';
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dropMesh.frustumCulled = false;
  dropMesh.castShadow = false;
  dropMesh.receiveShadow = false;
  world.add(dropMesh);

  const dropColor = new THREE.Color();
  const shallow = new THREE.Color(PAL.waterShallow);
  for (let i = 0; i < dropData.length; i++) {
    dropColor.set(PAL.foam).lerp(shallow, rand(0.1, 0.8));
    dropMesh.setColorAt(i, dropColor);
  }
  if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;

  // -----------------------------------------------------------------
  // 9. IMPACT FOAM — tiny instanced puffs where the streams land
  // -----------------------------------------------------------------
  const foamData = [];
  for (const d of [45, 135, 225, 315]) {
    const a = d * DEG;
    for (let k = 0; k < 5; k++) {
      const ra = a + (k - 2) * 0.4;
      const rr = 4.85 + (k % 2 === 0 ? 0.3 : -0.16);
      foamData.push({
        x: Math.cos(ra) * rr,
        z: Math.sin(ra) * rr,
        y: POOL_TOP + 0.06,
        size: 0.14 + (k % 3) * 0.045,
        phase: rand(0, Math.PI * 2),
      });
    }
  }
  for (const d of [0, 90, 180, 270]) {
    const a = d * DEG;
    for (let k = 0; k < 4; k++) {
      const ra = a + (k - 1.5) * 0.42;
      const rr = 1.68 + (k % 2 === 0 ? 0.26 : -0.12);
      foamData.push({
        x: Math.cos(ra) * rr,
        z: Math.sin(ra) * rr,
        y: F + 2.80,
        size: 0.11 + (k % 2) * 0.04,
        phase: rand(0, Math.PI * 2),
      });
    }
  }

  const foamMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({
      color: PAL.foam,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
    foamData.length
  );
  foamMesh.name = 'plazaFountainFoam';
  foamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  foamMesh.frustumCulled = false;
  foamMesh.castShadow = false;
  foamMesh.receiveShadow = false;
  world.add(foamMesh);

  /* -----------------------------------------------------------------
     10. BUILD THE STATIC PASSES
     ----------------------------------------------------------------- */
  vPaver.build(world, { name: 'plazaPavers', cast: false, receive: true });
  const stoneMesh = vStone.build(world, { name: 'plazaStone' });
  vStoneDark.build(world, { name: 'plazaStoneDark' });
  vBrass.build(world, { name: 'plazaBrass' });
  vIron.build(world, { name: 'plazaIron' });
  vHedge.build(world, { name: 'plazaHedge' });
  vFlower.build(world, { name: 'plazaFlowers', cast: false, receive: false });
  const lanternMesh = vGlow.build(world, {
    name: 'plazaLanternGlow',
    emissive: PAL.lanternGlow,
    emissiveIntensity: 0.5,
    cast: false,
    receive: false,
  });
  vCore.build(world, {
    name: 'plazaFinialCore',
    emissive: 0xffe9b0,
    emissiveIntensity: 0.42,
    cast: false,
    receive: false,
  });
  vWater.build(world, {
    name: 'plazaWater',
    transparent: true,
    opacity: 0.78,
    cast: false,
    receive: false,
  });
  const shimmerMesh = vShimmer.build(world, {
    name: 'plazaWaterShimmer',
    transparent: true,
    opacity: 0.55,
    cast: false,
    receive: false,
  });

  if (!stoneMesh) return;   // defensive: nothing to animate without the fountain

  /* -----------------------------------------------------------------
     11. ANIMATION REGISTRATION
     ----------------------------------------------------------------- */
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  // Parabolic point along an arc at normalised progress u.
  function arcPoint(arc, u, out) {
    out.copy(arc.p0).lerp(arc.p1, u);
    const s = Math.sin(Math.PI * u);
    out.y += arc.rise * s;
    out.x += arc.out.x * arc.bulge * s;
    out.z += arc.out.z * arc.bulge * s;
    return out;
  }

  // (a) droplet streams — phase = (t * speed + offset) mod 1, frame-rate free
  function updateStreams(t) {
    for (let i = 0; i < dropData.length; i++) {
      const d = dropData[i];
      let u = (t * d.speed + d.offset) % 1;
      if (u < 0) u += 1;
      arcPoint(d.arc, u, _p);

      const taper = 0.62 + 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.2));
      const sc = d.size * taper;
      _s.set(sc, sc * 1.5, sc);                     // stretched teardrop
      _m.compose(_p, _q, _s);
      dropMesh.setMatrixAt(i, _m);
    }
    dropMesh.instanceMatrix.needsUpdate = true;
  }
  updateStreams(0);                                 // prime before the first frame
  anims.push(updateStreams);

  // (b) impact foam — sin pulse on scale and lift
  function updateFoam(t) {
    for (let i = 0; i < foamData.length; i++) {
      const f = foamData[i];
      const pulse = 0.62 + 0.42 * Math.sin(t * 3.1 + f.phase);
      const sc = f.size * (0.7 + pulse * 0.85);
      _p.set(f.x, f.y + pulse * 0.03, f.z);
      _s.set(sc, sc * 0.5, sc);
      _m.compose(_p, _q, _s);
      foamMesh.setMatrixAt(i, _m);
    }
    foamMesh.instanceMatrix.needsUpdate = true;
  }
  updateFoam(0);
  anims.push(updateFoam);

  // (c) shimmer layer — gentle vertical breath + opacity swell
  if (shimmerMesh) {
    anims.push((t) => {
      shimmerMesh.position.y = Math.sin(t * 1.45) * 0.035;
      const op = 0.5 + 0.16 * Math.sin(t * 1.9 + 0.7);
      shimmerMesh.material.opacity = op;
    });
  }

  // (d) lantern flicker — tiny emissive swell so the iron lamps feel lit
  if (lanternMesh) {
    anims.push((t) => {
      lanternMesh.material.emissiveIntensity = 0.45 + 0.1 * Math.sin(t * 2.3);
    });
  }
}
