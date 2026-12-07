/* ============================================================================
   CHERRY BLOSSOM GROVE & CELESTIAL OBSERVATORY  —  sector 5 of 5
   ----------------------------------------------------------------------------
   Wedge: +252deg..+324deg (center 288deg), radii 13..52.
   A lush emerald hill wears a stepped white-stone observatory under a
   verdigris copper dome (slowly sweeping the sky), ringed by sculpted cherry
   trees, a koi pond with a red arched footbridge, stone lanterns and a small
   brass armillary sphere on the downhill terrace.
   ============================================================================ */

import * as THREE from 'three';
import { rand, pick } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels, box } from '../utils/voxels.js';
import { sectorPoint } from '../world/terrain.js';

const SECTOR = 'observatory';
const TAU = Math.PI * 2;

/* ---------------------------------------------------------------------------
   Anchors (polar -> integer voxel column)
   ------------------------------------------------------------------------- */
function polar(r, offDeg) {
  const p = sectorPoint(SECTOR, r, offDeg);
  return { x: Math.round(p.x), z: Math.round(p.z) };
}

const CREST  = polar(40, 0);      // 12, -38  observatory hill crest
const POND   = polar(34, -20);    // -1, -34  koi pond
const ORRERY = polar(31.5, 0);    // 10, -30  armillary terrace (downhill)
const ZEN    = polar(38.3, 16.5); // 22, -32  raked gravel garden

const POND_R = 5.4;       // carved basin radius
const POND_WATER_R = 5.6; // flooded to every column below the water line
const POND_LEVEL = 2.9;   // pond floor (~2) + 0.9
const OBS_H = 9;          // flattened observatory plateau height

/* Sculpted cherry trees: [radius, degree offset, size] ---------------------- */
const TREE_LAYOUT = [
  [17, -20, 0.95],
  [19, 18, 1.10],
  [23, -16, 1.05],
  [26, 27, 1.20],
  [21, 28, 0.85],
  [44, 18, 1.20],
  [45, -25, 1.10],
  [42, 30, 1.00],
  [37, 28, 1.05],
  [40, -30, 0.95],
  [47, -12, 0.85],
  [46, 24, 0.90],
  [34.4, 7.8, 1.00],
  [47.4, 6.9, 1.05],
].map(([r, o, s]) => ({ ...polar(r, o), s }));

/* Carved stone lanterns along the radial path edge -------------------------- */
const LANTERNS = [
  [17, 8.5],
  [23, -7.5],
  [26, 6.0],
  [28.5, -6.5],
].map(([r, o]) => polar(r, o));

/* ============================================================================
   PHASE 1 — TERRAIN PLAN
   ============================================================================ */
export function planTerrain(terrain) {
  // --- rolling emerald hills (bumps first; pads later flatten their crests) --
  terrain.bumpAt(SECTOR, 40, 0, 10, 5.5);    // main observatory hill
  terrain.bumpAt(SECTOR, 34, 23, 7.5, 3.0);  // east rolling mound
  terrain.bumpAt(SECTOR, 45, -22, 8.0, 3.6); // south-west shoulder

  // --- flat pads (registered after bumps so they level the crests) ----------
  terrain.pad(CREST.x, CREST.z, 5.4, OBS_H, 2.2);   // observatory platform
  terrain.pad(ORRERY.x, ORRERY.z, 2.8, 4, 1.6);     // armillary terrace
  terrain.pad(ZEN.x, ZEN.z, 4.6, 3, 1.8);           // raked gravel garden
  terrain.pad(POND.x, POND.z, 6.8, 3, 2.0);         // koi pond shore ring

  // --- koi pond basin (the 6.8-radius shore pad above also levels both
  //     footbridge landings, which sit 6.0 from the pond centre) --------------
  terrain.carve(POND.x, POND.z, POND_R, 1.5);
  // flat 2-deep bed: carve is feathered, so level the middle afterwards
  terrain.pad(POND.x, POND.z, 5.0, 2, 1.0);

  // small flat terraces so the path-side lanterns sit level with the walkway
  for (const l of LANTERNS) terrain.pad(l.x, l.z, 1.2, 3, 0.9);

  // --- ground paints: mossy hollows & cherry petal grass --------------------
  terrain.paintDisc(CREST.x, CREST.z, 9, 'moss');   // observatory hill
  terrain.paintDisc(24, -45, 8, 'moss');            // south grove floor
  terrain.paintDisc(26, -28, 6, 'moss');            // east grove floor
  terrain.paintDisc(16, -42, 7, 'moss');            // hill foot hollow
  terrain.paintDisc(12, -15, 4.5, 'moss');          // path-side grove floor

  // petal-grass carpets beneath the cherry trees
  for (const t of TREE_LAYOUT) {
    terrain.paintDisc(t.x, t.z, 3.2 + 0.7 * t.s, 'petalGrass');
  }

  // zen gravel: raked garden + a small pebble patch beside the pond
  terrain.paintDisc(ZEN.x, ZEN.z, 4.4, 'zenGravel');
  terrain.paintDisc(3, -41, 2.2, 'zenGravel');

  // observatory / orrery dressed stone
  terrain.paintDisc(CREST.x, CREST.z, 5.6, 'stone');
  terrain.paintDisc(ORRERY.x, ORRERY.z, 2.8, 'stone');

  // sandy pond bed (painted last so it wins over the moss washes)
  terrain.paintDisc(POND.x, POND.z, POND_R, 'sand');

  // --- translucent pond surface --------------------------------------------
  terrain.setWater(POND.x, POND.z, POND_WATER_R, POND_LEVEL);
}

/* ============================================================================
   PHASE 2 — GEOMETRY
   ============================================================================ */
export function build(ctx) {
  const { world, terrain, anims } = ctx;

  const flora = new Voxels();  // trunks, canopies, ground petals, groundcover
  const stone = new Voxels();  // tower, bridge, lanterns, plinth, rake ridges
  const glow  = new Voxels();  // warm emissive windows & lantern light
  const water = new Voxels();  // single translucent pond pass

  buildCherryGrove(flora, terrain);
  buildBlossomShrubs(flora, terrain);
  scatterGroundCover(flora, terrain);
  scatterWildflowers(flora, terrain);
  scatterPetalDrift(flora, terrain);
  buildObservatory(world, terrain, stone, glow, anims);
  buildOrrery(world, terrain, stone, anims);
  buildFootbridge(stone, terrain);
  addSteppingStones(stone, terrain);
  buildLanterns(stone, glow, terrain);
  buildZenGarden(stone, terrain);
  scatterBoulders(stone, terrain);
  addPondCurb(stone, terrain);
  buildPond(world, terrain, water, flora, stone, anims);
  buildBlossomPetals(world, terrain, anims);

  flora.build(world, { name: 'observatoryFlora' });
  stone.build(world, { name: 'observatoryStone' });
  glow.build(world, {
    name: 'observatoryGlow',
    emissive: PAL.lanternGlow,
    emissiveIntensity: 0.5,
  });
  water.build(world, {
    name: 'observatoryWater',
    transparent: true,
    opacity: 0.78,
    cast: false,
  });
}

/* ---------------------------------------------------------------------------
   Small helpers
   ------------------------------------------------------------------------- */
function heightAt(terrain, x, z) {
  return terrain.heightAt(Math.round(x), Math.round(z));
}

function insideIsland(terrain, x, z) {
  return terrain.isInside(Math.round(x), Math.round(z));
}

function near(x, z, cx, cz, rad) {
  return Math.hypot(x - cx, z - cz) < rad;
}

/* ============================================================================
   CHERRY GROVE — dark gnarled trunks + layered blossom canopies
   (legacy ellipsoid canopy generator, recoloured to cherry blossom)
   ============================================================================ */
function buildCherryGrove(vox, terrain) {
  for (const t of TREE_LAYOUT) {
    addCherryTree(vox, terrain, t.x, t.z, t.s);
  }
}

function addCherryTree(vox, terrain, tx, tz, s) {
  const base = terrain.heightAt(tx, tz);
  if (base <= 0) return;

  // --- gnarled trunk: slightly tapered, leaning at the midpoint -------------
  const trunkH = Math.max(3, Math.round(3.2 * s));
  let leanX = 0;
  let leanZ = 0;
  for (let k = 0; k < trunkH; k++) {
    if (k === 2) {
      leanX = rand(0, 1) < 0.5 ? 1 : 0;
      leanZ = leanX ? 0 : (rand(0, 1) < 0.5 ? 1 : -1);
    }
    const bark = jitterRGB(pick(PAL.trunk), 0.14);
    if (k === 0) bark.multiplyScalar(0.86);
    const taper = k < trunkH - 1 ? 0.9 : 0.78;
    vox.add(tx + leanX, base + k + 0.5, tz + leanZ, bark, taper, 0.95, taper);
  }

  const topX = tx + leanX;
  const topZ = tz + leanZ;
  const topY = base + trunkH;

  // --- bent branch voxels reaching up into the canopy -----------------------
  for (const [bx, bz] of [[1, 0], [0, 1], [-1, 0]]) {
    if (rand(0, 1) < 0.35) continue;
    for (let i = 1; i <= 2; i++) {
      vox.add(
        topX + bx * i,
        topY - 0.6 + i * 0.75,
        topZ + bz * i,
        jitterRGB(pick(PAL.trunk), 0.14),
        0.55, 0.55, 0.55
      );
    }
  }

  // --- layered blossom canopy (three overlapping ellipsoids) ---------------
  const lobes = [
    { ox: 0,            oy: 1.55 * s, oz: 0,            rx: 2.2 * s,  ry: 1.7 * s },
    { ox: 1.45 * s,     oy: 0.9 * s,  oz: 0.5 * s,      rx: 1.4 * s,  ry: 1.15 * s },
    { ox: -1.15 * s,    oy: 1.0 * s,  oz: -0.85 * s,    rx: 1.25 * s, ry: 1.05 * s },
    { ox: 0.15 * s,     oy: 2.55 * s, oz: -0.2 * s,     rx: 1.15 * s, ry: 0.95 * s },
  ];

  for (const lobe of lobes) {
    const RX = lobe.rx;
    const RY = lobe.ry;
    const R = Math.ceil(Math.max(RX, RY)) + 1;
    for (let gx = -R; gx <= R; gx++) {
      for (let gy = -R; gy <= R; gy++) {
        for (let gz = -R; gz <= R; gz++) {
          const d = (gx * gx) / (RX * RX) + (gy * gy) / (RY * RY) + (gz * gz) / (RX * RX);
          if (d > 1) continue;
          if (rand(0, 1) < 0.05 * d) continue; // a few airy gaps in the blossom

          const rel = gy / RY; // -1 (under) .. +1 (crown)
          let col;
          if (rel < -0.3) {
            col = rand(0, 1) < 0.55 ? PAL.blossomMagenta : PAL.blossomPink;
          } else if (rel > 0.5) {
            col = rand(0, 1) < 0.55 ? PAL.blossomBlush : PAL.blossomPink;
          } else {
            const r = rand(0, 1);
            col = r < 0.16 ? PAL.blossomMagenta : (r < 0.52 ? PAL.blossomBlush : PAL.blossomPink);
          }
          col = jitterRGB(col, 0.1);

          const px = Math.round(topX + lobe.ox + gx);
          const pz = Math.round(topZ + lobe.oz + gz);
          const py = topY + lobe.oy + 1.0 + gy;
          if (Math.hypot(px, pz) > 51) continue; // keep clear of the island rim
          vox.add(px, py, pz, col);
        }
      }
    }
  }

  // --- fallen petals scattered on the grass around the trunk ---------------
  for (let i = 0; i < 10; i++) {
    const a = rand(0, TAU);
    const d = rand(1.2, 4.2);
    const px = Math.round(tx + Math.cos(a) * d);
    const pz = Math.round(tz + Math.sin(a) * d);
    if (!insideIsland(terrain, px, pz)) continue;
    if (Math.hypot(px, pz) > 51) continue;
    if (terrain.waterAt(px, pz) !== null) continue;
    const py = terrain.heightAt(px, pz);
    if (py <= 0) continue;
    vox.add(
      px, py + 0.04, pz,
      jitterRGB(pick([PAL.petalPink, PAL.blossomBlush, PAL.blossomPink]), 0.08),
      0.8, 0.07, 0.8
    );
  }
}

/* ---------------------------------------------------------------------------
   Blossom shrubs — low pink mounds tucked around the grove
   ------------------------------------------------------------------------- */
function buildBlossomShrubs(vox, terrain) {
  const SHRUBS = [[23, -19], [28, -38], [14, -44], [33, -30], [20, -24], [3, -24]];
  for (const [sx, sz] of SHRUBS) {
    const base = terrain.heightAt(sx, sz);
    if (base <= 0) continue;
    vox.add(sx, base + 0.3, sz, jitterRGB(pick(PAL.trunk), 0.12), 0.5, 0.5, 0.5);
    const R = 2;
    for (let gx = -R; gx <= R; gx++) {
      for (let gy = 0; gy <= 2; gy++) {
        for (let gz = -R; gz <= R; gz++) {
          const d = (gx * gx) / 2.1 + (gy * gy) / 1.6 + (gz * gz) / 2.1;
          if (d > 1) continue;
          if (Math.hypot(sx + gx, sz + gz) > 51) continue;
          const r = rand(0, 1);
          const col = r < 0.16 ? PAL.blossomMagenta : (r < 0.55 ? PAL.blossomBlush : PAL.blossomPink);
          vox.add(sx + gx, base + 0.55 + gy * 0.85, sz + gz, jitterRGB(col, 0.1));
        }
      }
    }
  }
}

/* ---------------------------------------------------------------------------
   Moss tufts, tiny blossoms & petal drifts across the grove floor
   ------------------------------------------------------------------------- */
function scatterGroundCover(vox, terrain) {
  let placed = 0;
  let guard = 0;
  while (placed < 200 && guard++ < 1600) {
    const p = sectorPoint(SECTOR, rand(15, 48), rand(-33, 32));
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    if (near(x, z, POND.x, POND.z, 5.8)) continue;
    if (near(x, z, CREST.x, CREST.z, 5.8)) continue;
    if (near(x, z, ORRERY.x, ORRERY.z, 3.0)) continue;
    if (near(x, z, ZEN.x, ZEN.z, 4.6)) continue;
    if (terrain.onPath(x, z)) continue;

    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;

    const blades = rand(0, 1) < 0.35 ? 2 : 1;
    for (let k = 0; k < blades; k++) {
      vox.add(
        x + (k ? 0.3 : 0), y + 0.13 + k * 0.12, z,
        jitterRGB(rand(0, 1) < 0.62 ? pick(PAL.moss) : PAL.mossDark, 0.12),
        0.42, 0.26, 0.42
      );
    }
    if (rand(0, 1) < 0.22) {
      vox.add(
        x, y + 0.44, z,
        jitterRGB(pick([PAL.blossomPink, PAL.petalPink]), 0.1),
        0.18, 0.18, 0.18
      );
    }
    placed++;
  }
}

/* ---------------------------------------------------------------------------
   Tiny wildflowers & fallen-petal drifts in the grove
   ------------------------------------------------------------------------- */
function scatterWildflowers(vox, terrain) {
  let placed = 0;
  let guard = 0;
  while (placed < 120 && guard++ < 1200) {
    const p = sectorPoint(SECTOR, rand(16, 46), rand(-32, 31));
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    if (terrain.onPath(x, z)) continue;
    if (near(x, z, POND.x, POND.z, 5.6)) continue;
    if (near(x, z, CREST.x, CREST.z, 5.6)) continue;
    if (near(x, z, ORRERY.x, ORRERY.z, 2.8)) continue;
    if (near(x, z, ZEN.x, ZEN.z, 4.4)) continue;

    const surf = terrain.surfaceAt(x, z);
    if (surf === 'zenGravel' || surf === 'stone' || surf === 'sand') continue;

    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;

    const bloom = rand(0, 1) < 0.55 ? PAL.flowerYellow : PAL.flowerPurple;
    vox.add(x, y + 0.16, z, jitterRGB(pick(PAL.stem), 0.1), 0.1, 0.32, 0.1);
    vox.add(x, y + 0.39, z, jitterRGB(bloom, 0.08), 0.18, 0.16, 0.18);
    placed++;
  }
}

function scatterPetalDrift(vox, terrain) {
  let placed = 0;
  let guard = 0;
  while (placed < 240 && guard++ < 2000) {
    const t = TREE_LAYOUT[Math.floor(rand(0, 1) * TREE_LAYOUT.length)];
    const a = rand(0, TAU);
    const d = rand(1.4, 5.2);
    const x = Math.round(t.x + Math.cos(a) * d);
    const z = Math.round(t.z + Math.sin(a) * d);
    if (Math.hypot(x, z) < 13.6 || Math.hypot(x, z) > 51) continue; // clear of the plaza & rim
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;
    vox.add(
      x, y + 0.035, z,
      jitterRGB(pick([PAL.petalPink, PAL.blossomBlush]), 0.09),
      0.56, 0.05, 0.56
    );
    placed++;
  }
}

/* ============================================================================
   CELESTIAL OBSERVATORY — stepped white-stone tower + rotating copper dome
   ============================================================================ */
function buildObservatory(world, terrain, stone, glow, anims) {
  const cx = CREST.x;
  const cz = CREST.z;
  const baseY = terrain.heightAt(cx, cz);
  if (baseY <= 0) return;

  // --- stepped white-stone drum (3 tiers, ~6 blocks tall) ------------------
  const TIERS = [
    { r: 4.35, y0: 0, h: 2 },
    { r: 3.45, y0: 2, h: 2 },
    { r: 2.55, y0: 4, h: 2 },
  ];

  for (const tier of TIERS) {
    const rr = Math.ceil(tier.r);
    for (let l = 0; l < tier.h; l++) {
      const y = baseY + tier.y0 + l + 0.5;
      for (let dx = -rr; dx <= rr; dx++) {
        for (let dz = -rr; dz <= rr; dz++) {
          if (Math.hypot(dx, dz) > tier.r) continue;
          // door recess on the +z (plaza-facing) face of the ground tier
          if (tier.y0 === 0 && l < 2 && dz === 4 && Math.abs(dx) <= 1) continue;
          stone.add(cx + dx, y, cz + dz, jitterRGB(pick(PAL.whiteStone), 0.06));
        }
      }
    }
  }

  // --- cornice ring under the dome -----------------------------------------
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 3.0 || d <= 2.55) continue;
      stone.add(cx + dx, baseY + 6.2, cz + dz, jitterRGB(pick(PAL.whiteStone), 0.05), 1, 0.4, 1);
    }
  }

  // --- door panel + brass jambs + lamp above the door ----------------------
  stone.add(cx, baseY + 1.05, cz + 3.45, jitterRGB(PAL.doorWood, 0.06), 1.5, 2.0, 0.22);
  stone.add(cx - 0.85, baseY + 1.05, cz + 4.02, jitterRGB(PAL.gold, 0.05), 0.14, 2.0, 0.14);
  stone.add(cx + 0.85, baseY + 1.05, cz + 4.02, jitterRGB(PAL.gold, 0.05), 0.14, 2.0, 0.14);
  glow.add(cx, baseY + 2.4, cz + 3.58, PAL.lanternGlow, 0.32, 0.26, 0.18);

  // --- warm arched windows (emissive pass) ---------------------------------
  // ground tier (door side left clear)
  obsWindow(glow, cx + 4.55, baseY + 1.15, cz, 'x');
  obsWindow(glow, cx - 4.55, baseY + 1.15, cz, 'x');
  obsWindow(glow, cx, baseY + 1.15, cz - 4.55, 'z');
  // middle tier
  obsWindow(glow, cx + 3.56, baseY + 3.15, cz, 'x');
  obsWindow(glow, cx - 3.56, baseY + 3.15, cz, 'x');
  obsWindow(glow, cx, baseY + 3.15, cz - 3.56, 'z');
  obsWindow(glow, cx, baseY + 3.15, cz + 3.56, 'z');
  // top tier
  obsWindow(glow, cx + 2.56, baseY + 5.1, cz, 'x');
  obsWindow(glow, cx - 2.56, baseY + 5.1, cz, 'x');
  obsWindow(glow, cx, baseY + 5.1, cz - 2.56, 'z');
  obsWindow(glow, cx, baseY + 5.1, cz + 2.56, 'z');

  // --- verdigris dome + brass telescope (one animated group) ---------------
  const domeGroup = new THREE.Group();
  domeGroup.position.set(cx, baseY + 6.4, cz);
  domeGroup.name = 'observatoryDome';

  const patina = new Voxels();
  const brass = new Voxels();

  // hollow copper-patina shell; the +x sector is left open as a sky slit
  const DOME_LAYERS = [
    [0.5, 2.95],
    [1.5, 2.6],
    [2.45, 1.9],
    [3.15, 1.05],
  ];
  for (const [ly, r] of DOME_LAYERS) {
    const rr = Math.ceil(r);
    for (let gx = -rr; gx <= rr; gx++) {
      for (let gz = -rr; gz <= rr; gz++) {
        const d = Math.hypot(gx, gz);
        if (d > r || d < r - 1.0) continue;
        // open slit for the telescope (keep the base ring and the crown)
        if (ly > 0.6 && ly < 2.8 && gx > 0 && Math.abs(gz) < 1.1) continue;
        patina.add(gx, ly, gz, jitterRGB(pick(PAL.copperPatina), 0.08));
      }
    }
  }

  // gold trim ring around the dome foot
  const TRIM_N = 36;
  for (let i = 0; i < TRIM_N; i++) {
    const a = (i / TRIM_N) * TAU;
    brass.add(Math.cos(a) * 3.0, 0.18, Math.sin(a) * 3.0, jitterRGB(PAL.gold, 0.05), 0.28, 0.34, 0.28);
  }

  // gold finial
  brass.add(0, 3.88, 0, jitterRGB(PAL.gold, 0.05), 0.34, 0.34, 0.34);
  brass.add(0, 4.22, 0, jitterRGB(PAL.gold, 0.05), 0.12, 0.46, 0.12);

  // brass telescope poking through the open slit
  const ux = 0.82 / Math.hypot(0.82, 0.57);
  const uy = 0.57 / Math.hypot(0.82, 0.57);
  for (let i = 0; i < 9; i++) {
    const px = -0.35 + ux * (i * 0.52);
    const py = 1.0 + uy * (i * 0.52);
    const sz = i < 6 ? 0.5 : 0.42;
    brass.add(px, py, 0, jitterRGB(pick(PAL.brass), 0.07), sz, sz, sz);
  }
  brass.add(-0.6, 0.78, 0, jitterRGB(pick(PAL.brass), 0.05), 0.36, 0.36, 0.36); // eyepiece
  const ex = -0.35 + ux * (9 * 0.52);
  const ey = 1.0 + uy * (9 * 0.52);
  brass.add(ex, ey, 0, jitterRGB(PAL.gold, 0.04), 0.62, 0.62, 0.62);      // lens ring

  patina.build(domeGroup, { name: 'observatoryDomePatina' });
  brass.build(domeGroup, { name: 'observatoryDomeBrass' });
  world.add(domeGroup);

  // slow celestial sweep: +/-40deg yaw, 26 s period
  anims.push((t) => {
    domeGroup.rotation.y = Math.sin((t * TAU) / 26) * 0.70;
  });
}

function obsWindow(glow, x, y, z, axis) {
  if (axis === 'x') {
    glow.add(x, y, z, PAL.lanternGlow, 0.14, 1.0, 0.6);
    glow.add(x, y + 0.62, z, PAL.lanternGlow, 0.14, 0.3, 0.3);
  } else {
    glow.add(x, y, z, PAL.lanternGlow, 0.6, 1.0, 0.14);
    glow.add(x, y + 0.62, z, PAL.lanternGlow, 0.3, 0.3, 0.14);
  }
}

/* ============================================================================
   ARMILLARY SPHERE / ORRERY on the downhill terrace
   ============================================================================ */
function buildOrrery(world, terrain, stone, anims) {
  const cx = ORRERY.x;
  const cz = ORRERY.z;
  const baseY = terrain.heightAt(cx, cz);
  if (baseY <= 0) return;

  // stone plinth
  for (let l = 0; l < 2; l++) {
    const y = baseY + 0.2 + l * 0.4;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.hypot(dx, dz) > 2.05) continue;
        stone.add(cx + dx, y, cz + dz, jitterRGB(pick(PAL.stone), 0.07), 1, 0.4, 1);
      }
    }
  }
  for (let l = 0; l < 3; l++) {
    const y = baseY + 1.0 + l * 0.45;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.hypot(dx, dz) > 1.0) continue;
        stone.add(cx + dx, y, cz + dz, jitterRGB(PAL.stoneDark, 0.06), 1, 0.45, 1);
      }
    }
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (Math.hypot(dx, dz) > 1.45) continue;
      stone.add(cx + dx, baseY + 2.375, cz + dz, jitterRGB(pick(PAL.whiteStone), 0.05), 1, 0.45, 1);
    }
  }

  // armillary assembly (raised clear of the plinth cap so rings never clip)
  const center = new THREE.Group();
  center.position.set(cx, baseY + 4.0, cz);
  center.name = 'observatoryOrrery';
  world.add(center);

  // brass spindle joining the plinth cap (baseY + 2.6) to the sphere core
  const spindle = box(0.18, 1.4, 0.18, 0, -0.7, 0, pick(PAL.brass));
  spindle.castShadow = false;
  center.add(spindle);

  const RINGS = [
    { radius: 1.7, plane: 'xz', speed: 0.35, phase: 0.4, bead: PAL.oreRuby },
    { radius: 1.35, plane: 'xy', speed: -0.55, phase: 1.1, bead: PAL.oreSapphire },
    { radius: 1.05, plane: 'yz', speed: 0.8, phase: 2.0, bead: PAL.oreEmerald },
  ];
  const spinners = [];

  for (const spec of RINGS) {
    const spinner = new THREE.Group();
    const vox = new Voxels();
    const n = Math.max(20, Math.round((TAU * spec.radius) / 0.26));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const c = Math.cos(a) * spec.radius;
      const s = Math.sin(a) * spec.radius;
      let px = 0;
      let py = 0;
      let pz = 0;
      if (spec.plane === 'xz') { px = c; pz = s; }
      else if (spec.plane === 'xy') { px = c; py = s; }
      else { py = c; pz = s; }
      vox.add(px, py, pz, jitterRGB(pick(PAL.brass), 0.06), 0.2, 0.2, 0.2);
    }
    // a small planet bead so the rotation is readable
    if (spec.plane === 'xz') vox.add(spec.radius, 0, 0, jitterRGB(spec.bead, 0.05), 0.3, 0.3, 0.3);
    else if (spec.plane === 'xy') vox.add(spec.radius, 0, 0, jitterRGB(spec.bead, 0.05), 0.3, 0.3, 0.3);
    else vox.add(0, spec.radius, 0, jitterRGB(spec.bead, 0.05), 0.3, 0.3, 0.3);

    vox.build(spinner, { name: 'orreryRing' });
    center.add(spinner);
    spinners.push({ spinner, spec });
  }

  // gold core
  const core = box(0.62, 0.62, 0.62, 0, 0, 0, PAL.gold, {
    emissive: 0xffc46b,
    emissiveIntensity: 0.25,
  });
  center.add(core);

  anims.push((t) => {
    for (const { spinner, spec } of spinners) {
      const a = t * spec.speed + spec.phase;
      if (spec.plane === 'xz') spinner.rotation.y = a;
      else if (spec.plane === 'xy') spinner.rotation.z = a;
      else spinner.rotation.x = a;
    }
  });
}

/* ============================================================================
   STEPPED RED-AND-TIMBER ARCHED FOOTBRIDGE over the koi pond
   ============================================================================ */
function buildFootbridge(stone, terrain) {
  const zA = POND.z - 1;
  const zB = POND.z;
  const startX = POND.x - 6;
  const bankY = Math.min(
    terrain.heightAt(POND.x - 6, zA),
    terrain.heightAt(POND.x + 6, zA)
  ) || 3;

  // arch profile, 13 half-voxel steps
  const ARCH = [0, 0.35, 0.7, 1.0, 1.2, 1.35, 1.4, 1.35, 1.2, 1.0, 0.7, 0.35, 0];

  // deck: red steps over a 2-wide timber walkway
  for (let i = 0; i < ARCH.length; i++) {
    const h = ARCH[i];
    const x = startX + i;
    for (const z of [zA, zB]) {
      stone.add(x, bankY + h + 0.225, z, jitterRGB(pick(PAL.roofRed), 0.07), 0.98, 0.45, 0.98);
    }
    // slim timber stringer under each edge
    if (h > 0.2) {
      for (const z of [zA - 0.35, zB + 0.35]) {
        stone.add(x, bankY + h - 0.05, z, jitterRGB(pick(PAL.honeyTimber), 0.06), 0.9, 0.2, 0.12);
      }
    }
  }

  // railings: posts + stepped top rails on both sides
  const POST_I = [0, 3, 6, 9, 12];
  for (const i of POST_I) {
    const h = ARCH[i];
    const x = startX + i;
    for (const z of [zA - 0.55, zB + 0.55]) {
      stone.add(x, bankY + h + 0.95, z, jitterRGB(pick(PAL.honeyTimber), 0.07), 0.24, 1.0, 0.24);
    }
  }
  for (let p = 0; p < POST_I.length - 1; p++) {
    const i0 = POST_I[p];
    const i1 = POST_I[p + 1];
    for (let k = 0; k < 3; k++) {
      const tt = (k + 0.5) / 3;
      const h = ARCH[i0] + (ARCH[i1] - ARCH[i0]) * tt;
      const x = startX + i0 + k + 0.5;
      for (const z of [zA - 0.55, zB + 0.55]) {
        stone.add(x, bankY + h + 1.3, z, jitterRGB(pick(PAL.honeyTimber), 0.07), 0.95, 0.12, 0.16);
      }
    }
  }

  // stone landings at both banks
  for (const lx of [startX, startX + 12]) {
    stone.add(lx, bankY + 0.1, POND.z - 0.5, jitterRGB(pick(PAL.sandstone), 0.05), 1.5, 0.2, 3.3);
  }
}

/* ---------------------------------------------------------------------------
   Stepping stones from the path head to the bridge landing
   ------------------------------------------------------------------------- */
function addSteppingStones(stone, terrain) {
  const STEPS = [[8, -27], [7, -29], [6, -31], [5, -33]];
  for (const [x, z] of STEPS) {
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;
    stone.add(x, y + 0.06, z, jitterRGB(pick(PAL.sandstone), 0.05), 1.0, 0.14, 1.0);
  }
}

/* ---------------------------------------------------------------------------
   Low stone curb ringing the pond (skips the water & the bridge deck)
   ------------------------------------------------------------------------- */
function addPondCurb(stone, terrain) {
  const N = 34;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const x = Math.round(POND.x + Math.cos(a) * 6.0);
    const z = Math.round(POND.z + Math.sin(a) * 6.0);
    if (terrain.waterAt(x, z) !== null) continue;
    if (Math.abs(z - (POND.z - 0.5)) < 1.8 && x > POND.x - 8 && x < POND.x + 6) continue;
    if (!insideIsland(terrain, x, z)) continue;
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;
    stone.add(x, y + 0.14, z, jitterRGB(pick(PAL.stone), 0.07), 0.82, 0.28, 0.82);
  }
}

/* ============================================================================
   CARVED STONE LANTERNS
   ============================================================================ */
function buildLanterns(stone, glow, terrain) {
  for (const p of LANTERNS) {
    const { x, z } = p;
    if (!insideIsland(terrain, x, z)) continue;
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;

    // base + pedestal
    stone.add(x, y + 0.18, z, jitterRGB(PAL.stoneDark, 0.06), 0.95, 0.36, 0.95);
    stone.add(x, y + 0.8, z, jitterRGB(PAL.stoneDark, 0.06), 0.42, 0.88, 0.42);

    // light box: four stone posts + warm emissive core
    for (const [ox, oz] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) {
      stone.add(x + ox, y + 1.62, z + oz, jitterRGB(pick(PAL.stone), 0.05), 0.18, 0.8, 0.18);
    }
    glow.add(x, y + 1.6, z, PAL.lanternGlow, 0.56, 0.5, 0.56);

    // carved cap + finial
    stone.add(x, y + 2.12, z, jitterRGB(pick(PAL.stone), 0.05), 1.2, 0.2, 1.2);
    stone.add(x, y + 2.3, z, jitterRGB(PAL.stoneDark, 0.05), 0.8, 0.18, 0.8);
    stone.add(x, y + 2.48, z, jitterRGB(PAL.stoneDark, 0.06), 0.2, 0.2, 0.2);
  }
}

/* ============================================================================
   RAKED ZEN GRAVEL GARDEN (ridges + placed rocks)
   ============================================================================ */
function buildZenGarden(stone, terrain) {
  const y = terrain.heightAt(ZEN.x, ZEN.z);
  if (y <= 0) return;

  const ARCS = [
    [1.15, -0.3, 5.5],
    [1.85, 0.3, 5.9],
    [2.55, -0.5, 5.3],
    [3.25, 0.2, 5.7],
  ];
  for (const [rad, a0, a1] of ARCS) {
    const steps = Math.max(10, Math.round(((a1 - a0) * rad) / 0.3));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * (i / steps);
      const x = ZEN.x + Math.cos(a) * rad;
      const z = ZEN.z + Math.sin(a) * rad;
      if (!insideIsland(terrain, x, z)) continue;
      const gy = heightAt(terrain, x, z);
      stone.add(x, gy + 0.035, z, jitterRGB(pick(PAL.rockLight), 0.05), 0.42, 0.07, 0.42);
    }
  }

  addRock(stone, terrain, ZEN.x - 2.1, ZEN.z + 1.6, 0.95);
  addRock(stone, terrain, ZEN.x + 2.2, ZEN.z - 1.3, 0.7);
}

/* mossy boulders scattered over the grove & hill feet */
function scatterBoulders(stone, terrain) {
  addRock(stone, terrain, 24, -40, 0.85);
  addRock(stone, terrain, 30, -24, 0.75);
  addRock(stone, terrain, 2, -43, 0.8);
  addRock(stone, terrain, -6, -30, 0.7);
}

function addRock(stone, terrain, x, z, s) {
  const y = heightAt(terrain, x, z);
  if (y <= 0) return;
  const n = 3 + Math.floor(rand(0, 1) * 3);
  for (let i = 0; i < n; i++) {
    const ox = rand(-0.45, 0.45) * s;
    const oz = rand(-0.45, 0.45) * s;
    const ss = s * rand(0.45, 0.9);
    stone.add(
      x + ox, y + ss * 0.35, z + oz,
      jitterRGB(pick(rand(0, 1) < 0.5 ? PAL.granite : PAL.slateRock), 0.07),
      ss, ss * 0.8, ss
    );
  }
}

/* ============================================================================
   KOI POND — translucent water, lily pads, shore rocks, swimming koi
   ============================================================================ */
function buildPond(world, terrain, water, flora, stone, anims) {
  const level = terrain.waterAt(POND.x, POND.z) ?? (terrain.heightAt(POND.x, POND.z) + 0.9);

  // --- translucent water body (one transparent pass) -----------------------
  const reach = Math.ceil(POND_WATER_R) + 1;
  for (let x = POND.x - reach; x <= POND.x + reach; x++) {
    for (let z = POND.z - reach; z <= POND.z + reach; z++) {
      const wl = terrain.waterAt(x, z);
      if (wl === null) continue;
      const floor = terrain.heightAt(x, z);
      const depth = wl - floor;
      if (depth <= 0.05) continue; // flagged but above the water line: dry
      const d = Math.hypot(x - POND.x, z - POND.z);
      const col = d > POND_WATER_R - 0.85
        ? jitterRGB(PAL.foam, 0.04)
        : jitterRGB(PAL.waterShallow, 0.06);
      water.add(x, floor + depth * 0.5, z, col, 1, depth, 1);
    }
  }

  // --- lily pads ------------------------------------------------------------
  // kept clear of the footbridge deck (z = POND.z-1 .. POND.z)
  const PADS = [
    { x: POND.x - 3.0, z: POND.z + 2.2, r: 1.15 },
    { x: POND.x + 2.9, z: POND.z + 1.8, r: 0.95 },
    { x: POND.x + 1.4, z: POND.z + 3.4, r: 0.9 },
    { x: POND.x - 2.2, z: POND.z - 2.6, r: 0.85 },
  ];
  for (const pad of PADS) {
    const R = Math.ceil(pad.r);
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        if (Math.hypot(dx, dz) > pad.r) continue;
        if (Math.hypot(pad.x + dx - POND.x, pad.z + dz - POND.z) > POND_WATER_R - 0.6) continue;
        flora.add(
          pad.x + dx, level + 0.035, pad.z + dz,
          jitterRGB(rand(0, 1) < 0.7 ? pick(PAL.moss) : pick(PAL.leafOlive), 0.09),
          0.92, 0.07, 0.92
        );
      }
    }
    // tiny blossom on one pad
    if (rand(0, 1) < 0.7) {
      flora.add(pad.x + 0.3, level + 0.11, pad.z - 0.2, jitterRGB(PAL.blossomBlush, 0.06), 0.22, 0.12, 0.22);
      flora.add(pad.x - 0.25, level + 0.1, pad.z + 0.1, jitterRGB(PAL.blossomPink, 0.06), 0.2, 0.1, 0.2);
    }
  }

  // --- shore rocks & reeds --------------------------------------------------
  addRock(stone, terrain, POND.x - 5.0, POND.z + 3.7, 0.8);
  addRock(stone, terrain, POND.x + 4.4, POND.z - 4.5, 0.65);
  addPondReeds(flora, terrain);

  // --- koi fish (animated groups, gentle looping swim) ---------------------
  const koi = [];
  for (let i = 0; i < 5; i++) {
    const fish = makeKoi();
    const scale = rand(0.85, 1.15);
    fish.scale.setScalar(scale);
    world.add(fish);
    koi.push({
      mesh: fish,
      radius: rand(1.5, 3.3),
      phase: rand(0, TAU),
      speed: (rand(0, 1) < 0.5 ? -1 : 1) * rand(0.10, 0.18),
      y: level - 0.34 + rand(-0.05, 0.05),
      bob: rand(0.03, 0.07),
      bank: rand(0.1, 0.24),
    });
  }

  anims.push((t) => {
    for (const f of koi) {
      const a = f.phase + t * f.speed;
      const x = POND.x + Math.cos(a) * f.radius;
      const z = POND.z + Math.sin(a) * f.radius;
      f.mesh.position.set(x, f.y + Math.sin(t * 0.8 + f.phase) * f.bob, z);

      const sgn = Math.sign(f.speed) || 1;
      const dirX = -Math.sin(a) * sgn;
      const dirZ = Math.cos(a) * sgn;
      const yaw = Math.atan2(-dirZ, dirX);
      f.mesh.rotation.set(f.bank * Math.sin(a * 2 + t * 0.5), yaw, 0);
    }
  });
}

/* reed clumps on the pond bank */
function addPondReeds(vox, terrain) {
  for (let i = 0; i < 10; i++) {
    const a = rand(0, TAU);
    const d = rand(5.6, 6.3);
    const x = Math.round(POND.x + Math.cos(a) * d);
    const z = Math.round(POND.z + Math.sin(a) * d);
    // keep the footbridge approaches clear
    if (Math.abs(z - (POND.z - 0.5)) < 2.0 && x > POND.x - 8 && x < POND.x + 6) continue;
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;

    const stems = 2 + Math.floor(rand(0, 1) * 3);
    for (let k = 0; k < stems; k++) {
      const ox = rand(-0.35, 0.35);
      const oz = rand(-0.35, 0.35);
      const h = rand(0.55, 1.0);
      vox.add(
        x + ox, y + h * 0.5, z + oz,
        jitterRGB(pick(PAL.stem), 0.12),
        0.08, h, 0.08
      );
      vox.add(
        x + ox, y + h + 0.05, z + oz,
        jitterRGB(pick(PAL.driftwood), 0.1),
        0.13, 0.2, 0.13
      );
    }
  }
}

function makeKoi() {
  const g = new THREE.Group();
  const v = new Voxels();
  const org = () => jitterRGB(PAL.koiOrange, 0.07);
  const wht = () => jitterRGB(PAL.koiWhite, 0.05);

  v.add(0.0, 0.0, 0.0, org(), 0.66, 0.42, 0.46);
  v.add(0.44, 0.0, 0.0, wht(), 0.3, 0.36, 0.42);
  v.add(0.64, 0.0, 0.0, org(), 0.16, 0.26, 0.3);
  v.add(-0.42, 0.0, 0.0, wht(), 0.34, 0.34, 0.42);
  v.add(-0.7, 0.0, 0.0, org(), 0.12, 0.42, 0.34);
  v.add(-0.22, 0.26, 0.0, org(), 0.26, 0.14, 0.1);
  v.add(0.18, -0.05, 0.26, wht(), 0.2, 0.12, 0.1);
  v.add(0.18, -0.05, -0.26, wht(), 0.2, 0.12, 0.1);

  v.build(g, { name: 'koi' });
  return g;
}

/* ============================================================================
   BLOSSOM PETALS — one InstancedMesh, matrices animated every frame
   ============================================================================ */
function buildBlossomPetals(world, terrain, anims) {
  const COUNT = 52;
  const vox = new Voxels();
  const data = [];

  const anchors = [];
  let guard = 0;
  while (anchors.length < COUNT && guard++ < 900) {
    const p = sectorPoint(SECTOR, rand(17, 47), rand(-32, 31));
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    if (!insideIsland(terrain, x, z)) continue;
    if (terrain.waterAt(x, z) !== null) continue;
    if (near(x, z, CREST.x, CREST.z, 5.4)) continue; // don't rain through the tower
    const y = terrain.heightAt(x, z);
    if (y <= 0) continue;
    anchors.push({ x, z, y });
  }

  const palette = [PAL.petalPink, PAL.blossomBlush, PAL.blossomPink];

  for (const a of anchors) {
    const s = rand(0.15, 0.24);
    const ground = a.y + 0.05;
    const top = a.y + rand(7, 14);
    const color = jitterRGB(pick(palette), 0.08);
    vox.add(a.x, a.y + 4, a.z, color, s, s * 0.6, s);
    data.push({
      x: a.x,
      z: a.z,
      ground,
      top,
      fall: top - ground,
      speed: rand(0.5, 1.1),
      phase: rand(0, 90),
      swayAmp: rand(0.35, 1.4),
      swaySpeed: rand(0.4, 1.1),
      spin: rand(0.4, 1.6),
      s,
    });
  }

  const mesh = vox.build(world, { name: 'blossomPetals', cast: false, receive: false });
  if (!mesh) return;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const eul = new THREE.Euler();

  anims.push((t) => {
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      const drop = (t * d.speed + d.phase) % d.fall;
      const x = d.x + Math.sin(t * d.swaySpeed + d.phase) * d.swayAmp;
      const z = d.z + Math.cos(t * d.swaySpeed * 0.77 + d.phase * 1.7) * d.swayAmp * 0.7;
      const y = d.top - drop;

      eul.set(
        t * d.spin + d.phase,
        t * d.spin * 0.7 + d.phase * 0.5,
        Math.sin(t * d.spin * 0.6 + d.phase) * 0.8
      );
      quat.setFromEuler(eul);
      pos.set(x, y, z);
      scl.set(d.s, d.s * 0.55, d.s);
      m4.compose(pos, quat, scl);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
}
