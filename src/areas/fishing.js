/* =====================================================================
   SUNLIT FISHING COVE — sector 3 of 5   (angles +108°..+180°, centre 144°)
   ---------------------------------------------------------------------
   A tranquil sunken lagoon ringed with sand, fed by a spring-fed waterfall
   that sheets off the high rocky shoulder shared with the mine sector.

     - Lagoon      : carved basin, r ~9.4 around a point at r = 38 (≈136°),
                     water flagged at y = 1.8 (shore sits at 2..3, so the
                     cove reads sunken). Two-layer translucent water with a
                     turquoise→cerulean shore-distance gradient, a foam
                     fringe and a breathing "shine" layer.
     - Ridge       : bumpAt() rocky ledge on the mine-side shoulder, water
                     spout + two-tier cascade + falling droplets + foam pool.
     - Pier        : driftwood walkway off the path end, timber deck on
                     pilings sunk into the lagoon floor, bollards, coiled
                     rope, barrels, a leaning rod with a bobbing bobber.
     - Bait shack  : blue-and-cream coastal shack, shingled roof, drying
                     rack of fish, life-preserver ring, warm lantern.
     - Lighthouse  : red/white striped tower on the outer rocks with a
                     gallery, lantern room and a slowly sweeping beacon.
     - Life        : five fish looping under the surface (one leaps),
                     two lazily banking seagulls, lily pads and cattails.

   All static geometry is baked through `Voxels`. Only moving parts
   (boat, bobber, fish, gulls, droplets, beacon) are Groups / dynamic
   InstancedMeshes. Every updater is frame-rate independent (t / dt).
   ===================================================================== */

import * as THREE from 'three';
import { rand, randInt, pick } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels } from '../utils/voxels.js';
import { sectorPoint } from '../world/terrain.js';

/* ---------------------------------------------------------------------
   Anchors — deterministic, polar around the sector centre ray (144°)
   --------------------------------------------------------------------- */
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const T144 = 144 * DEG;
const cosT = Math.cos(T144);
const sinT = Math.sin(T144);

const COVE = { r: 38, deg: -8, radius: 9.4, depth: 2, level: 1.8 };
const COVE_C = sectorPoint('fishing', COVE.r, COVE.deg);      // ≈ (-27.3, 26.4)

const RIDGE = { r: 38, deg: -27, radius: 7.6, amp: 5.2 };
const RIDGE_C = sectorPoint('fishing', RIDGE.r, RIDGE.deg);   // ≈ (-17.3, 33.9)

const SHACK_POS = sectorPoint('fishing', 30, 7);              // ≈ (-26.2, 14.5)
const LH_POS = sectorPoint('fishing', 47, 8);                 // ≈ (-41.5, 22.1)

/* Pier runs straight out along the sector ray, off the end of the path. */
const PIER = { r0: 29.1, r1: 36.9, rHead: 39.1, width: 2.5, headW: 4.4 };

/* ---------------------------------------------------------------------
   Small helpers
   --------------------------------------------------------------------- */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const C_SHALLOW = new THREE.Color(PAL.waterShallow);
const C_DEEP = new THREE.Color(PAL.waterDeep);
const C_FOAM = new THREE.Color(PAL.foam);

/* Shore-distance / depth driven lagoon colour with a whisper of jitter. */
function waterCol(t) {
  const c = C_SHALLOW.clone().lerp(C_DEEP, clamp01(t));
  return c.multiplyScalar(1 + rand(-0.5, 0.5) * 0.11);
}

/* =====================================================================
   PHASE 1 — TERRAIN
   ===================================================================== */
export function planTerrain(terrain) {
  /* --- 1. the sunken lagoon ---------------------------------------- */
  terrain.sectorCarve('fishing', COVE.r, COVE.deg, COVE.radius, COVE.depth);
  /* The carve's quadratic falloff only reaches the water line at its very
     centre, so two shallow floor pads grade the basin: a wet-sand shelf at
     y=2 and the true lagoon floor at y=1.                                */
  terrain.pad(COVE_C.x, COVE_C.z, 8.4, 2, 2.0);
  terrain.pad(COVE_C.x, COVE_C.z, 6.8, 1, 2.2);
  terrain.setWater(COVE_C.x, COVE_C.z, COVE.radius, COVE.level);

  /* --- 2. high rocky ridge on the mine-side shoulder ---------------- */
  terrain.bumpAt('fishing', RIDGE.r, RIDGE.deg, RIDGE.radius, RIDGE.amp);
  terrain.bumpAt('fishing', 43, -31, 4.6, 2.2);   // back shoulder so the ridge reads tall
  terrain.paintDisc(RIDGE_C.x, RIDGE_C.z, 8.2, 'stone');

  /* --- 3. sandy beach ring around the cove + landing apron ---------- */
  terrain.paintDisc(COVE_C.x, COVE_C.z, COVE.radius + 3.2, 'sand');
  terrain.paintSector('fishing', 27.5, 31.5, 5.5, 'sand');

  /* --- 4. flat build pads (land columns only) ----------------------- */
  terrain.pad(SHACK_POS.x, SHACK_POS.z, 2.5, 3, 1.5);   // bait & tackle shack
  terrain.bump(LH_POS.x, LH_POS.z, 5.2, 1.5);           // rocky outcrop mound
  terrain.pad(LH_POS.x, LH_POS.z, 3.1, 4, 1.5);         // lighthouse plateau
  terrain.paintDisc(LH_POS.x, LH_POS.z, 3.8, 'stone');
}

/* =====================================================================
   PHASE 2 — GEOMETRY
   ===================================================================== */
export function build(ctx) {
  const { world, terrain, anims } = ctx;

  /* ---------------- terrain query helpers ---------------- */
  const H = (x, z) => terrain.heightAt(Math.round(x), Math.round(z));
  const WA = (x, z) => terrain.waterAt(Math.round(x), Math.round(z));
  const land = (x, z) => terrain.isInside(x, z) && WA(x, z) === null;
  const nearShore = (x, z) => Math.hypot(x, z) <= 49.4;
  const perpPath = (x, z) => Math.abs(-x * sinT + z * cosT);
  const alongPath = (x, z) => x * cosT + z * sinT;
  /* Walkable corridor guard (path is r 11.5..28, ±1.6 wide). */
  const clearOfPath = (x, z, pad = 0) =>
    !(alongPath(x, z) > 11.5 - pad && alongPath(x, z) < 28 + pad && perpPath(x, z) < 1.0 + pad);

  const props = new Voxels();   // opaque world-space detail
  const glow = new Voxels();    // emissive world-space accents

  /* =================================================================
     1. THE LAGOON — water body, foam fringe, shimmer
     ================================================================= */
  const waterVox = new Voxels();

  const CR = Math.ceil(COVE.radius) + 1;
  const bx0 = Math.floor(COVE_C.x) - CR, bx1 = Math.ceil(COVE_C.x) + CR;
  const bz0 = Math.floor(COVE_C.z) - CR, bz1 = Math.ceil(COVE_C.z) + CR;

  /* Collect every column that is flagged water AND actually below the
     water line (the rocky headland inside the disc is dry land).        */
  const cells = new Map();
  for (let wx = bx0; wx <= bx1; wx++) {
    for (let wz = bz0; wz <= bz1; wz++) {
      const lvl = WA(wx, wz);
      if (lvl === null) continue;
      const h = H(wx, wz);
      if (h >= lvl - 0.06) continue;
      cells.set(wx + ':' + wz, { wx, wz, h, lvl, edge: 999 });
    }
  }

  /* distance-to-shore (4-neighbour BFS) drives the shallow→deep gradient */
  const NB4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const bfs = [];
  for (const c of cells.values()) {
    for (let n = 0; n < 4; n++) {
      if (!cells.has((c.wx + NB4[n][0]) + ':' + (c.wz + NB4[n][1]))) {
        c.edge = 1;
        bfs.push(c);
        break;
      }
    }
  }
  for (let i = 0; i < bfs.length; i++) {
    const c = bfs[i];
    for (let n = 0; n < 4; n++) {
      const nb = cells.get((c.wx + NB4[n][0]) + ':' + (c.wz + NB4[n][1]));
      if (nb && nb.edge > c.edge + 1) { nb.edge = c.edge + 1; bfs.push(nb); }
    }
  }

  const deepCells = [];
  for (const c of cells.values()) {
    const shoal = clamp01((c.edge - 1) / 5);          // 0 at the sand, 1 mid-lagoon
    const depth = c.lvl - c.h;
    const t = clamp01(shoal * 0.78 + clamp01(depth / 2) * 0.35);
    const half = depth * 0.5;
    waterVox.add(c.wx, c.h + half * 0.5, c.wz,
      waterCol(clamp01(t + 0.32)).multiplyScalar(0.93), 1.0, half + 0.02, 1.0);
    waterVox.add(c.wx, c.lvl - half * 0.5, c.wz,
      waterCol(t), 1.0, half + 0.02, 1.0);

    /* foam fringe where the water meets the sand */
    if (c.edge === 1 && rand(0, 1) < 0.6) {
      props.add(c.wx + rand(-0.16, 0.16), c.lvl + 0.03, c.wz + rand(-0.16, 0.16),
        jitterRGB(PAL.foam, 0.05), rand(0.42, 0.92), 0.1, rand(0.42, 0.92));
    }
    if (c.edge >= 2) deepCells.push(c);
  }

  waterVox.build(world, {
    transparent: true, opacity: 0.78, cast: false, receive: true, name: 'coveWater',
  });

  /* thin "shine" flecks that breathe on the surface — one cheap pass */
  const shineVox = new Voxels();
  const shineN = Math.min(50, Math.floor(deepCells.length * 0.28));
  for (let i = 0; i < shineN; i++) {
    const c = deepCells[randInt(0, deepCells.length - 1)];
    shineVox.add(c.wx + rand(-0.2, 0.2), c.lvl + 0.045, c.wz + rand(-0.2, 0.2),
      jitterRGB(PAL.foam, 0.06), rand(0.35, 0.85), 0.03, rand(0.35, 0.85));
  }
  const shineMesh = shineVox.build(world, {
    transparent: true, opacity: 0.34, cast: false, receive: false, name: 'coveShine',
  });
  if (shineMesh) {
    anims.push((t) => {
      shineMesh.material.opacity = 0.26 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.15));
      shineMesh.position.y = Math.sin(t * 0.7) * 0.02;
    });
  }

  /* =================================================================
     2. SPRING WATERFALL off the rocky ridge
     ================================================================= */
  const rdx = RIDGE_C.x - COVE_C.x, rdz = RIDGE_C.z - COVE_C.z;
  const rlen = Math.hypot(rdx, rdz);
  const ru = { x: rdx / rlen, z: rdz / rlen };          // cove centre -> ridge
  const fu = { x: -ru.x, z: -ru.z };                    // fall faces the cove
  const lat = { x: -fu.z, z: fu.x };                    // lateral axis of the sheet

  /* Last genuinely wet column walking out toward the ridge = the headland tip */
  let sEdge = 5.6;
  for (let s = 4.0; s <= 12.0; s += 0.15) {
    const px = COVE_C.x + ru.x * s, pz = COVE_C.z + ru.z * s;
    const lvl = WA(px, pz);
    if (lvl !== null && H(px, pz) < lvl - 0.06) sEdge = s;
  }

  const lipS = sEdge + 0.6;
  const lip = { x: COVE_C.x + ru.x * lipS, z: COVE_C.z + ru.z * lipS };
  const lipG = H(lip.x, lip.z);
  const ledgeY = Math.max(3.8, lipG + 1.1);            // stone shelf the water leaves from
  const fallBot = COVE.level + 0.05;

  /* --- stone headwall + ledge (dry rock, world space) --------------- */
  const stonePick = () => (rand(0, 1) < 0.55 ? pick(PAL.slateRock) : pick(PAL.basalt));

  for (let du = -1.3; du <= 3.1; du += 0.6) {
    for (let dl = -1.7; dl <= 1.7; dl += 0.55) {
      if (du > -1.05 && du < -0.2) continue;             // keep the spillway clear
      const px = lip.x + ru.x * du + lat.x * dl;
      const pz = lip.z + ru.z * du + lat.z * dl;
      if (!terrain.isInside(px, pz)) continue;
      const lvl = WA(px, pz);
      const g = H(px, pz);
      if (lvl !== null && g < lvl - 0.06) continue;      // never build rock in the water
      const backT = clamp01((du + 0.2) / 3.6);           // rises towards the ridge
      const top = ledgeY - 0.35 + backT * 3.3;
      for (let y = g; y < top; y += 0.5) {
        const shade = jitterRGB(stonePick(), 0.1).multiplyScalar(0.82 + rand(0, 1) * 0.26);
        props.add(px + rand(-0.06, 0.06), y + 0.25, pz + rand(-0.06, 0.06),
          shade, 0.58, 0.52, 0.56);
      }
      /* wet, dark rock face right behind the fall */
      if (backT > 0.4 && rand(0, 1) < 0.45) {
        props.add(px, top + 0.35 + rand(0, 1) * 0.5, pz,
          jitterRGB(pick(PAL.basalt), 0.08).multiplyScalar(0.8), 0.5, 0.9, 0.5);
      }
    }
  }

  /* the lip itself: two cheek stones leaving a notch the water pours through */
  for (const side of [-1, 1]) {
    props.add(lip.x + lat.x * side * 0.8, ledgeY + 0.12, lip.z + lat.z * side * 0.8,
      jitterRGB(pick(PAL.slateRock), 0.09), 0.78, 0.5, 0.72);
    props.add(lip.x + lat.x * side * 0.8 + fu.x * 0.2, ledgeY + 0.46,
      lip.z + lat.z * side * 0.8 + fu.z * 0.2,
      jitterRGB(pick(PAL.basalt), 0.09), 0.6, 0.46, 0.58);
  }
  /* shelf floor the spout sits on (small cubes so it follows the fall axis) */
  for (const dl of [-0.55, 0, 0.55]) {
    props.add(lip.x + lat.x * dl - fu.x * 0.3, ledgeY + 0.06, lip.z + lat.z * dl - fu.z * 0.3,
      jitterRGB(pick(PAL.granite), 0.09), 0.58, 0.38, 0.58);
  }

  /* --- the falling sheet (translucent pass, built from slim cubes) --- */
  const fallVox = new Voxels();
  const sheetOff = 0.5;                                 // overhangs the water edge
  for (let y = ledgeY + 0.05; y > fallBot + 0.1; y -= 0.42) {
    const u = clamp01((ledgeY - y) / (ledgeY - fallBot));
    const drift = u * u * 0.26;                         // slight outward bow
    const w = 1.08 - u * 0.3;
    for (const dl of [-0.36, 0, 0.36]) {
      const px = lip.x + lat.x * dl * w / 0.72 + fu.x * (sheetOff + drift);
      const pz = lip.z + lat.z * dl * w / 0.72 + fu.z * (sheetOff + drift);
      fallVox.add(px, y, pz,
        C_FOAM.clone().lerp(C_SHALLOW, 0.4 + rand(0, 0.35)),
        0.46, 0.44, 0.3);
    }
    /* white collision spray just in front */
    if (u > 0.18 && rand(0, 1) < 0.55) {
      props.add(lip.x + fu.x * (0.85 + drift) + lat.x * rand(-0.4, 0.4),
        y + 0.2, lip.z + fu.z * (0.85 + drift) + lat.z * rand(-0.4, 0.4),
        jitterRGB(PAL.foam, 0.05), 0.22, 0.3, 0.22);
    }
  }

  /* --- upper trickle running down the crest ramp onto the shelf ------- */
  {
    const rampTop = (du) => ledgeY - 0.35 + clamp01((du + 0.2) / 3.6) * 3.3;
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const du = 3.0 - u * 3.0;                          // crest -> lip
      const px = lip.x + ru.x * du, pz = lip.z + ru.z * du;
      if (!terrain.isInside(px, pz)) continue;
      if (H(px, pz) > rampTop(du) + 0.4) continue;        // don't bury it in the hill
      fallVox.add(px, rampTop(du) + 0.22, pz,
        C_FOAM.clone().lerp(C_SHALLOW, 0.55 + rand(0, 0.3)), 0.46, 0.3, 0.46);
      if (rand(0, 1) < 0.4) {
        props.add(px + lat.x * rand(-0.5, 0.5), rampTop(du) + 0.42, pz + lat.z * rand(-0.5, 0.5),
          jitterRGB(PAL.foam, 0.05), 0.14, 0.16, 0.14);
      }
    }
  }

  /* --- foam pool where the cascade lands ---------------------------- */
  const poolC = { x: lip.x + fu.x * 1.05, z: lip.z + fu.z * 1.05 };
  for (let i = 0; i < 26; i++) {
    const a = rand(0, TAU), rr = Math.sqrt(rand(0, 1)) * 1.55;
    const px = poolC.x + Math.cos(a) * rr, pz = poolC.z + Math.sin(a) * rr;
    const lvl = WA(px, pz);
    if (lvl === null || H(px, pz) >= lvl) continue;
    props.add(px, lvl + 0.05 + rand(0, 0.02), pz,
      jitterRGB(PAL.foam, 0.05), rand(0.3, 0.75), 0.12, rand(0.3, 0.75));
  }
  for (let i = 0; i < 6; i++) {
    const a = rand(0, TAU);
    props.add(poolC.x + Math.cos(a) * 1.85, COVE.level + 0.08, poolC.z + Math.sin(a) * 1.85,
      jitterRGB(pick(PAL.basalt), 0.08), rand(0.3, 0.55), 0.3, rand(0.3, 0.55));
  }

  /* --- animated falling droplets (one dynamic InstancedMesh) -------- */
  const DROPS = 30;
  const dropMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    DROPS,
  );
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dropMesh.castShadow = false;
  dropMesh.receiveShadow = false;
  dropMesh.frustumCulled = false;
  dropMesh.name = 'fallDroplets';
  const dropData = [];
  for (let i = 0; i < DROPS; i++) {
    const near = rand(0, 1) < 0.72;                       // most droplets on the main sheet
    const top = near ? ledgeY + 0.1 : ledgeY + rand(1.0, 2.0);
    dropData.push({
      top,
      bot: fallBot - 0.04,
      x: lip.x + fu.x * (0.55 + rand(0, 0.32)) + lat.x * rand(-0.5, 0.5),
      z: lip.z + fu.z * (0.55 + rand(0, 0.32)) + lat.z * rand(-0.5, 0.5),
      spd: near ? rand(0.55, 0.9) : rand(0.35, 0.55),
      ph: rand(0, 1),
      sw: rand(0.02, 0.07),
      sx: rand(0.1, 0.22),
      sy: rand(0.14, 0.3),
    });
  }
  for (let i = 0; i < DROPS; i++) {
    const c = i % 3 === 0 ? C_SHALLOW.clone() : C_FOAM.clone();
    dropMesh.setColorAt(i, c.multiplyScalar(0.95 + rand(0, 0.1)));
  }
  if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
  world.add(dropMesh);

  {
    const p = new THREE.Vector3(), s = new THREE.Vector3(),
      q = new THREE.Quaternion(), m = new THREE.Matrix4();
    anims.push((t) => {
      for (let i = 0; i < DROPS; i++) {
        const d = dropData[i];
        const u = ((t * d.spd + d.ph) % 1 + 1) % 1;
        const y = d.top - u * (d.top - d.bot);
        const sway = Math.sin(u * 7.0 + d.ph * 9.0) * d.sw;
        p.set(d.x + lat.x * sway, y, d.z + lat.z * sway);
        s.set(d.sx, d.sy * (0.75 + u * 0.7), d.sx);
        m.compose(p, q, s);
        dropMesh.setMatrixAt(i, m);
      }
      dropMesh.instanceMatrix.needsUpdate = true;
    });
  }

  /* =================================================================
     3. THE PIER (built in a rotated group straight along the path ray)
     ================================================================= */
  const pierGroup = new THREE.Group();
  pierGroup.position.set(0, 0, 0);
  pierGroup.rotation.y = -T144;
  pierGroup.name = 'fishingPier';
  world.add(pierGroup);

  const pierVox = new Voxels();
  const pierToWorld = (lx, lz) => ({
    x: lx * cosT - lz * sinT,
    z: lx * sinT + lz * cosT,
  });

  const pStart = pierToWorld(PIER.r0 + 0.5, 0);
  const deckY = Math.max(2.9, H(pStart.x, pStart.z) + 0.14);

  /* driftwood walkway from the path end (r 28) onto the beach */
  for (let lx = 28.0; lx < PIER.r0; lx += 0.52) {
    const w = pierToWorld(lx + 0.24, 0);
    const g = H(w.x, w.z);
    pierVox.add(lx + 0.24, g + 0.07, 0, jitterRGB(pick(PAL.driftwood), 0.13),
      0.46, 0.14, 2.05);
  }
  for (const side of [-1, 1]) {
    const w = pierToWorld(28.2, side * 1.15);
    pierVox.add(28.2, H(w.x, w.z) + 0.24, side * 1.15,
      jitterRGB(pick(PAL.driftwood), 0.12), 2.2, 0.2, 0.22);
  }

  /* deck planks */
  for (let lx = PIER.r0; lx < PIER.r1; lx += 0.54) {
    pierVox.add(lx + 0.27, deckY - 0.09, 0, jitterRGB(pick(PAL.pierWood), 0.13),
      0.47, 0.18, PIER.width);
  }
  /* head platform */
  for (let lx = PIER.r1; lx < PIER.rHead; lx += 0.6) {
    pierVox.add(lx + 0.3, deckY - 0.09, 0, jitterRGB(pick(PAL.pierWood), 0.13),
      0.53, 0.18, PIER.headW);
  }
  /* fascia beams */
  for (const side of [-1, 1]) {
    pierVox.add((PIER.r0 + PIER.r1) * 0.5, deckY - 0.27, side * (PIER.width * 0.5 - 0.06),
      jitterRGB(pick(PAL.wagonWood), 0.1), PIER.r1 - PIER.r0, 0.3, 0.2);
    pierVox.add((PIER.r1 + PIER.rHead) * 0.5, deckY - 0.27, side * (PIER.headW * 0.5 - 0.06),
      jitterRGB(pick(PAL.wagonWood), 0.1), PIER.rHead - PIER.r1, 0.3, 0.2);
  }

  /* pilings — always reach the lagoon floor */
  const pileRows = [
    [29.7, PIER.width * 0.5 - 0.15], [31.5, PIER.width * 0.5 - 0.15],
    [33.3, PIER.width * 0.5 - 0.15], [35.1, PIER.width * 0.5 - 0.15],
    [36.8, PIER.headW * 0.5 - 0.3], [38.5, PIER.headW * 0.5 - 0.3],
  ];
  for (const [lx, lz] of pileRows) {
    for (const side of [-1, 1]) {
      const w = pierToWorld(lx, side * lz);
      const fl = H(w.x, w.z);
      const top = deckY - 0.2;
      const bot = Math.min(fl, COVE.level) - 0.4;
      const hgt = Math.max(0.6, top - bot);
      pierVox.add(lx, bot + hgt * 0.5, side * lz,
        jitterRGB(pick(PAL.pierWood), 0.1), 0.36, hgt, 0.36);
      /* barnacle ring at the waterline */
      pierVox.add(lx, COVE.level - 0.05, side * lz,
        jitterRGB(PAL.mossDark, 0.1), 0.42, 0.16, 0.42);
    }
  }

  /* bollards */
  for (const [lx, lz] of [[37.1, -1.85], [37.1, 1.85], [38.9, -1.85], [38.9, 1.85]]) {
    pierVox.add(lx, deckY + 0.3, lz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.26, 0.6, 0.26);
    pierVox.add(lx, deckY + 0.63, lz, jitterRGB(PAL.ironDark, 0.06), 0.34, 0.08, 0.34);
  }
  /* railing posts along one side */
  for (const lx of [29.9, 31.7, 33.5, 35.3]) {
    pierVox.add(lx, deckY + 0.3, PIER.width * 0.5 - 0.08,
      jitterRGB(pick(PAL.pierWood), 0.12), 0.22, 0.6, 0.22);
  }

  /* coiled rope (two rings of tan voxels) */
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    pierVox.add(37.0 + Math.cos(a) * 0.33, deckY + 0.06, -0.6 + Math.sin(a) * 0.33,
      jitterRGB(PAL.fenceWood, 0.1), 0.18, 0.12, 0.18);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.32;
    pierVox.add(37.0 + Math.cos(a) * 0.17, deckY + 0.17, -0.6 + Math.sin(a) * 0.17,
      jitterRGB(PAL.fenceWood, 0.1), 0.16, 0.11, 0.16);
  }

  /* barrels */
  for (const [bx, bz] of [[38.2, -1.2], [38.75, 1.5]]) {
    pierVox.add(bx, deckY + 0.16, bz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.78, 0.32, 0.78);
    pierVox.add(bx, deckY + 0.44, bz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.86, 0.24, 0.86);
    pierVox.add(bx, deckY + 0.68, bz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.76, 0.24, 0.76);
    pierVox.add(bx, deckY + 0.33, bz, jitterRGB(PAL.ironDark, 0.05), 0.9, 0.07, 0.9);
    pierVox.add(bx, deckY + 0.62, bz, jitterRGB(PAL.ironDark, 0.05), 0.9, 0.07, 0.9);
  }

  /* rope rail slung between the shoreward posts */
  for (let lx = 30.0; lx <= 35.2; lx += 0.46) {
    const sag = Math.sin(((lx - 30.0) / 5.2) * Math.PI) * 0.1;
    pierVox.add(lx, deckY + 0.56 - sag, PIER.width * 0.5 - 0.08,
      jitterRGB(PAL.fenceWood, 0.09), 0.11, 0.11, 0.11);
  }

  /* ladder down the seaward face of the head */
  for (const side of [-1, 1]) {
    pierVox.add(38.6, deckY - 0.75, -(PIER.headW * 0.5) + side * 0.24,
      jitterRGB(pick(PAL.pierWood), 0.1), 0.1, 2.2, 0.1);
  }
  for (let k = 0; k < 5; k++) {
    pierVox.add(38.6, deckY - 0.05 - k * 0.4, -(PIER.headW * 0.5),
      jitterRGB(pick(PAL.pierWood), 0.1), 0.12, 0.09, 0.6);
  }

  /* lobster pots stacked on the head */
  for (const [px, pz, pr] of [[37.4, 1.6, 0.2], [38.4, 0.9, -0.5], [37.9, 1.9, 0.9]]) {
    pierVox.add(px, deckY + 0.19, pz, jitterRGB(pick(PAL.straw), 0.1), 0.5, 0.36, 0.42);
    pierVox.add(px, deckY + 0.39, pz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.54, 0.08, 0.46);
    pierVox.add(px, deckY + 0.5, pz, jitterRGB(PAL.foam, 0.08), 0.14, 0.14, 0.14);
    pierVox.add(px + Math.cos(pr) * 0.2, deckY + 0.46, pz + Math.sin(pr) * 0.2,
      jitterRGB(pick(PAL.wagonWood), 0.1), 0.1, 0.1, 0.1);
  }

  /* leaning fishing rod + line (static voxels, staircase diagonal) */
  const rodX = 37.3, rodZ = -1.75;
  let rodTip = { x: rodX, y: deckY + 0.2, z: rodZ };
  for (let i = 0; i <= 9; i++) {
    const u = i / 9;
    const rx = rodX + u * 0.35, ry = deckY + 0.22 + u * 2.35, rz = rodZ - u * 0.95;
    pierVox.add(rx, ry, rz, jitterRGB(pick(PAL.driftwood), 0.09), 0.13, 0.13, 0.13);
    rodTip = { x: rx, y: ry, z: rz };
  }
  for (let y = rodTip.y - 0.3; y > COVE.level + 0.05; y -= 0.3) {
    pierVox.add(rodTip.x, y, rodTip.z, jitterRGB(PAL.whiteStone, 0.06), 0.055, 0.3, 0.055);
  }
  /* rod rest stake */
  pierVox.add(rodX - 0.1, deckY + 0.18, rodZ - 0.05,
    jitterRGB(pick(PAL.wagonWood), 0.1), 0.16, 0.5, 0.16);

  /* driftwood entrance posts framing the head of the walkway */
  {
    const gL = pierToWorld(28.85, -1.42), gR = pierToWorld(28.85, 1.42);
    const gLg = H(gL.x, gL.z), gRg = H(gR.x, gR.z);
    pierVox.add(28.85, gLg + 1.15, -1.42, jitterRGB(pick(PAL.driftwood), 0.12), 0.22, 2.3, 0.22);
    pierVox.add(28.85, gRg + 1.15, 1.42, jitterRGB(pick(PAL.driftwood), 0.12), 0.22, 2.3, 0.22);
    pierVox.add(28.85, Math.max(gLg, gRg) + 2.28, 0,
      jitterRGB(pick(PAL.driftwood), 0.11), 0.26, 0.22, 3.1);
    for (const lz of [-0.9, 0.9]) {
      pierVox.add(28.85, Math.max(gLg, gRg) + 2.06, lz,
        jitterRGB(PAL.fenceWood, 0.08), 0.06, 0.34, 0.06);
    }
  }

  pierVox.build(pierGroup, { name: 'pierTimber' });

  /* --- bobber (animated, floats on the lagoon) ---------------------- */
  const bobWorld = pierToWorld(rodTip.x, rodTip.z);
  const bobberGroup = new THREE.Group();
  bobberGroup.position.set(bobWorld.x, COVE.level - 0.02, bobWorld.z);
  world.add(bobberGroup);
  {
    const v = new Voxels();
    v.add(0, 0.09, 0, jitterRGB(PAL.canvasRed, 0.05), 0.19, 0.17, 0.19);
    v.add(0, -0.08, 0, jitterRGB(PAL.whiteStone, 0.05), 0.17, 0.17, 0.17);
    v.add(0, 0.2, 0, jitterRGB(PAL.ironDark, 0.05), 0.04, 0.14, 0.04);
    v.build(bobberGroup, { name: 'bobber' });
  }
  anims.push((t) => {
    bobberGroup.position.y = COVE.level - 0.02 + Math.sin(t * 1.35) * 0.055
      + Math.sin(t * 2.7 + 1.3) * 0.015;
    bobberGroup.rotation.z = Math.sin(t * 1.05) * 0.13;
    bobberGroup.rotation.x = Math.cos(t * 0.87) * 0.1;
  });

  /* =================================================================
     4. BAIT & TACKLE SHACK on the beach
     ================================================================= */
  const shackGroup = new THREE.Group();
  shackGroup.position.set(SHACK_POS.x, 0, SHACK_POS.z);
  shackGroup.rotation.y = Math.atan2(COVE_C.x - SHACK_POS.x, COVE_C.z - SHACK_POS.z);
  shackGroup.name = 'baitShack';
  world.add(shackGroup);

  const shackVox = new Voxels();
  const shackGlow = new Voxels();

  const gy = H(SHACK_POS.x, SHACK_POS.z);
  const HW = 1.9, HD = 1.4, WH = 2.35;
  const WALL_T = 0.3;
  const blue = () => jitterRGB(pick(PAL.roofSlateBlue), 0.08);

  /* a wall running along local X at z = zc; skip(x, yLocal) can cut openings */
  const wallX = (zc, skip) => {
    const n = 8, w = (HW * 2) / n;
    const rows = Math.round(WH / 0.47);
    for (let i = 0; i < n; i++) {
      const x = -HW + w * (i + 0.5);
      for (let k = 0; k < rows; k++) {
        const y = gy + 0.235 + k * 0.47;
        if (skip && skip(x, y - gy)) continue;
        const c = jitterRGB(pick(PAL.clapboard), 0.05);
        if (k % 2 === 1) c.multiplyScalar(0.955);
        shackVox.add(x, y, zc, c, w, 0.47, WALL_T);
      }
    }
  };
  /* a wall running along local Z at x = xc */
  const wallZ = (xc, skip) => {
    const n = 6, d = (HD * 2) / n;
    const rows = Math.round(WH / 0.47);
    for (let i = 0; i < n; i++) {
      const z = -HD + d * (i + 0.5);
      for (let k = 0; k < rows; k++) {
        const y = gy + 0.235 + k * 0.47;
        if (skip && skip(z, y - gy)) continue;
        const c = jitterRGB(pick(PAL.clapboard), 0.05);
        if (k % 2 === 1) c.multiplyScalar(0.955);
        shackVox.add(xc, y, z, c, WALL_T, 0.47, d);
      }
    }
  };

  /* front (faces the lagoon) — door + window openings */
  wallX(HD, (x, yl) => (Math.abs(x) < 0.62 && yl < 1.62) || (x > 0.9 && x < 1.45 && yl > 0.88 && yl < 1.72));
  wallX(-HD, (x, yl) => x > -1.45 && x < -0.9 && yl > 0.9 && yl < 1.7);
  wallZ(-HW, (z, yl) => z > -1.42 && z < -0.9 && yl > 0.9 && yl < 1.75);
  wallZ(HW, null);

  /* corner boards in coastal blue */
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        shackVox.add(sx * (HW - 0.02), gy + 0.24 + k * 0.47, sz * (HD - 0.02),
          blue(), 0.34, 0.47, 0.34);
      }
    }
  }

  /* door */
  for (let i = 0; i < 4; i++) {
    shackVox.add(-0.42 + i * 0.28, gy + 0.82, HD - 0.02,
      jitterRGB(PAL.doorWood, 0.08), 0.26, 1.6, 0.14);
  }
  shackVox.add(0, gy + 1.68, HD + 0.1, blue(), 1.42, 0.16, 0.18);
  for (const sx of [-1, 1]) {
    shackVox.add(sx * 0.64, gy + 0.85, HD + 0.1, blue(), 0.16, 1.7, 0.18);
  }
  shackVox.add(0.3, gy + 0.95, HD + 0.06, jitterRGB(PAL.brass, 0.08), 0.1, 0.1, 0.1);

  /* window glazing + frames */
  const glaze = (x, y, z, w, h, axisX) => {
    if (axisX) {
      shackVox.add(x, y, z, jitterRGB(PAL.trim, 0.04), w, h, 0.1);
      shackGlow.add(x, y, z, jitterRGB(PAL.glass, 0.06), w * 0.78, h * 0.78, 0.1);
      shackVox.add(x, y, z + 0.02, jitterRGB(PAL.trim, 0.04), 0.06, h, 0.08);
    } else {
      shackVox.add(x, y, z, jitterRGB(PAL.trim, 0.04), 0.1, h, w);
      shackGlow.add(x, y, z, jitterRGB(PAL.glass, 0.06), 0.1, h * 0.78, w * 0.78);
      shackVox.add(x, y, z + 0.02, jitterRGB(PAL.trim, 0.04), 0.08, h, 0.06);
    }
  };
  glaze(1.19, gy + 1.3, HD + 0.1, 0.48, 0.8, true);
  glaze(-1.19, gy + 1.3, -HD - 0.1, 0.48, 0.74, true);
  glaze(-HW - 0.1, gy + 1.32, -1.17, 0.44, 0.78, false);

  /* shutters either side of the front window */
  for (const sx of [0.78, 1.56]) {
    shackVox.add(sx, gy + 1.3, HD + 0.17, blue(), 0.18, 0.86, 0.1);
  }

  /* gable end infill (triangles at ±X) */
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const half = 0.9 - k * 0.34;
      shackVox.add(sx * (HW - 0.05), gy + WH + 0.12 + k * 0.24, 0,
        jitterRGB(pick(PAL.clapboard), 0.05), 0.3, 0.26, half * 2);
    }
  }

  /* shingled gable roof (ridge along local X) */
  const ROOF_STEPS = 5;
  for (let j = 0; j < ROOF_STEPS; j++) {
    const y = gy + WH + 0.16 + j * 0.235;
    const zHalf = HD + 0.42 - j * 0.36;
    const xHalf = HW + 0.4 - j * 0.11;
    const segZ = Math.max(2, Math.round((zHalf * 2) / 0.52));
    const segX = 3;
    for (let ix = 0; ix < segX; ix++) {
      for (let iz = 0; iz < segZ; iz++) {
        const zz = -zHalf + (iz + 0.5) * ((zHalf * 2) / segZ);
        const xx = -xHalf + (ix + 0.5) * ((xHalf * 2) / segX);
        const c = jitterRGB(pick(PAL.roofSlateBlue), 0.11);
        if ((ix + iz + j) % 2 === 0) c.multiplyScalar(0.91);
        shackVox.add(xx, y, zz, c, (xHalf * 2) / segX * 0.97, 0.235, (zHalf * 2) / segZ * 0.97);
      }
    }
  }
  /* ridge cap + finial */
  shackVox.add(0, gy + WH + 1.34, 0, jitterRGB(PAL.roofSlateBlue, 0.08), HW * 2 + 0.5, 0.16, 0.34);
  shackVox.add(0, gy + WH + 1.56, 0, jitterRGB(PAL.ironDark, 0.05), 0.1, 0.42, 0.1);
  shackVox.add(0, gy + WH + 1.8, 0, jitterRGB(PAL.brass, 0.08), 0.18, 0.18, 0.18);

  /* life preserver ring on the front wall */
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.26;
    const c = i % 2 === 0 ? PAL.canvasRed : pick(PAL.whiteStone);
    shackVox.add(-1.32 + Math.cos(a) * 0.4, gy + 1.42 + Math.sin(a) * 0.4, HD + 0.19,
      jitterRGB(c, 0.05), 0.17, 0.17, 0.1);
  }

  /* hanging lantern under the eave (emissive) */
  shackVox.add(1.45, gy + 2.2, HD + 0.16, jitterRGB(PAL.ironDark, 0.05), 0.1, 0.1, 0.5);
  shackVox.add(1.45, gy + 2.06, HD + 0.42, jitterRGB(PAL.ironDark, 0.05), 0.12, 0.24, 0.12);
  shackGlow.add(1.45, gy + 1.82, HD + 0.42, jitterRGB(PAL.lanternGlow, 0.04), 0.26, 0.34, 0.26);
  shackVox.add(1.45, gy + 1.62, HD + 0.42, jitterRGB(PAL.ironDark, 0.05), 0.3, 0.08, 0.3);

  /* sign board over the door with a little carved fish */
  shackVox.add(0, gy + 1.98, HD + 0.14, jitterRGB(pick(PAL.honeyTimber), 0.09), 1.4, 0.36, 0.09);
  shackVox.add(0.06, gy + 1.98, HD + 0.2, jitterRGB(PAL.fishDark, 0.06), 0.42, 0.13, 0.05);
  shackVox.add(-0.2, gy + 1.98, HD + 0.2, jitterRGB(PAL.fishDark, 0.06), 0.14, 0.19, 0.05);

  /* front step + a crate and a barrel beside the door */
  shackVox.add(0, gy + 0.05, HD + 0.62, jitterRGB(pick(PAL.stone), 0.08), 1.5, 0.14, 0.75);
  shackVox.add(-1.55, gy + 0.33, HD + 0.5, jitterRGB(pick(PAL.wagonWood), 0.1), 0.62, 0.62, 0.62);
  shackVox.add(-1.55, gy + 0.66, HD + 0.5, jitterRGB(PAL.ironDark, 0.05), 0.68, 0.06, 0.68);
  shackVox.add(1.85, gy + 0.3, HD + 0.35, jitterRGB(pick(PAL.wagonWood), 0.1), 0.55, 0.6, 0.55);
  shackVox.add(1.85, gy + 0.56, HD + 0.35, jitterRGB(PAL.ironDark, 0.05), 0.62, 0.07, 0.62);

  shackVox.build(shackGroup, { name: 'shackVoxels' });
  shackGlow.build(shackGroup, {
    emissive: PAL.lanternGlow, emissiveIntensity: 0.52, cast: false, name: 'shackGlow',
  });

  /* =================================================================
     5. DRYING FISH RACK beside the shack
     ================================================================= */
  {
    const rp = { x: SHACK_POS.x - 1.0, z: SHACK_POS.z - 2.4 };
    const rg = H(rp.x, rp.z);
    if (land(rp.x, rp.z)) {
      for (const side of [-1, 1]) {
        const px = rp.x + side * 1.05;
        const pg = H(px, rp.z);
        props.add(px, pg + 1.0, rp.z, jitterRGB(pick(PAL.wagonWood), 0.1), 0.16, 2.0, 0.16);
        props.add(px, pg + 2.02, rp.z, jitterRGB(pick(PAL.wagonWood), 0.1), 0.2, 0.12, 0.2);
      }
      props.add(rp.x, rg + 1.92, rp.z, jitterRGB(pick(PAL.fenceWood), 0.08), 2.3, 0.1, 0.1);
      for (let i = 0; i < 4; i++) {
        const fx = rp.x - 0.78 + i * 0.52;
        props.add(fx, rg + 1.62, rp.z, jitterRGB(PAL.whiteStone, 0.08), 0.035, 0.52, 0.035);
        const dark = i % 2 === 0;
        const fc = dark ? jitterRGB(PAL.fishDark, 0.08) : jitterRGB(PAL.fishSilver, 0.08);
        props.add(fx, rg + 1.22, rp.z, fc, 0.16, 0.3, 0.32);
        props.add(fx, rg + 1.0, rp.z, fc, 0.1, 0.18, 0.16);
      }
      /* bait bucket */
      props.add(rp.x + 1.4, rg + 0.24, rp.z + 0.4,
        jitterRGB(pick(PAL.wagonWood), 0.1), 0.44, 0.48, 0.44);
      props.add(rp.x + 1.4, rg + 0.5, rp.z + 0.4, jitterRGB(PAL.ironDark, 0.05), 0.5, 0.06, 0.5);

      /* stacked crab pots beside the rack */
      for (const [ox, oz, oy] of [[-1.3, 0.9, 0], [-1.3, 0.9, 0.42], [-0.9, 1.25, 0]]) {
        props.add(rp.x + ox, rg + 0.19 + oy, rp.z + oz,
          jitterRGB(pick(PAL.straw), 0.09), 0.52, 0.36, 0.44);
        props.add(rp.x + ox, rg + 0.38 + oy, rp.z + oz,
          jitterRGB(pick(PAL.wagonWood), 0.1), 0.56, 0.07, 0.48);
      }
    }
  }

  /* =================================================================
     6. MINI LIGHTHOUSE on the outer rocks
     ================================================================= */
  const lhGroup = new THREE.Group();
  lhGroup.position.set(LH_POS.x, 0, LH_POS.z);
  lhGroup.name = 'lighthouse';
  world.add(lhGroup);

  const lhVox = new Voxels();
  const lhGlow = new Voxels();
  const lhGY = H(LH_POS.x, LH_POS.z);

  /* rocky base */
  for (let i = 0; i < 16; i++) {
    const a = (i / 15) * TAU + rand(-0.1, 0.1);
    const rr = rand(2.0, 2.95);
    const px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
    const wx = LH_POS.x + px, wz = LH_POS.z + pz;
    if (!terrain.isInside(wx, wz)) continue;
    const g = H(wx, wz);
    const s = rand(0.6, 1.1);
    lhVox.add(px, g + s * 0.35, pz,
      jitterRGB(rand(0, 1) < 0.5 ? pick(PAL.granite) : pick(PAL.slateRock), 0.1),
      s, s * 0.85, s * 0.95);
  }

  /* plinth */
  lhVox.add(0, lhGY + 0.22, 0, jitterRGB(pick(PAL.granite), 0.08),
    2.9, 0.44, 2.9);

  /* striped tower */
  const TB_H = 7.0, TB_STEP = 0.58;
  const layers = Math.round(TB_H / TB_STEP);
  for (let k = 0; k < layers; k++) {
    const w = 1.12 - 0.028 * k;
    const y = lhGY + 0.44 + TB_STEP * (k + 0.5);
    const red = Math.floor(k / 2) % 2 === 0;
    const base = red ? PAL.canvasRed : pick(PAL.whiteStone);
    const seg = (w * 2) / 4;
    for (let i = 0; i < 4; i++) {
      const off = -w + seg * (i + 0.5);
      const c1 = jitterRGB(base, 0.07);
      const c2 = jitterRGB(base, 0.07);
      const c3 = jitterRGB(base, 0.07);
      const c4 = jitterRGB(base, 0.07);
      lhVox.add(off, y, w, c1, seg * 1.02, TB_STEP * 1.02, 0.34);
      lhVox.add(off, y, -w, c2, seg * 1.02, TB_STEP * 1.02, 0.34);
      lhVox.add(w, y, off, c3, 0.34, TB_STEP * 1.02, seg * 1.02);
      lhVox.add(-w, y, off, c4, 0.34, TB_STEP * 1.02, seg * 1.02);
    }
  }
  const towerTop = lhGY + 0.44 + TB_H;

  /* gallery deck + railing */
  lhVox.add(0, towerTop + 0.12, 0, jitterRGB(pick(PAL.wagonWood), 0.1), 3.1, 0.24, 3.1);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    lhVox.add(Math.cos(a) * 1.42, towerTop + 0.52, Math.sin(a) * 1.42,
      jitterRGB(PAL.ironDark, 0.06), 0.12, 0.62, 0.12);
  }
  for (const side of [-1, 1]) {
    lhVox.add(0, towerTop + 0.86, side * 1.42, jitterRGB(PAL.ironDark, 0.06), 2.94, 0.09, 0.09);
    lhVox.add(side * 1.42, towerTop + 0.86, 0, jitterRGB(PAL.ironDark, 0.06), 0.09, 0.09, 2.94);
  }

  /* lantern room */
  const LR_Y = towerTop + 0.86;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        lhVox.add(sx * 0.72, LR_Y + 0.24 + k * 0.42, sz * 0.72,
          jitterRGB(PAL.ironDark, 0.05), 0.14, 0.44, 0.14);
      }
    }
  }
  for (const [dx, dz, sx, sz] of [[0, 0.72, 1.2, 0.1], [0, -0.72, 1.2, 0.1], [0.72, 0, 0.1, 1.2], [-0.72, 0, 0.1, 1.2]]) {
    lhGlow.add(dx, LR_Y + 0.62, dz, jitterRGB(PAL.lanternGlow, 0.03), sx, 1.1, sz);
  }
  lhGlow.add(0, LR_Y + 0.62, 0, jitterRGB(PAL.lanternGlow, 0.02), 0.5, 0.6, 0.5);

  /* cap */
  lhVox.add(0, LR_Y + 1.28, 0, jitterRGB(pick(PAL.slateRock), 0.08), 2.0, 0.16, 2.0);
  lhVox.add(0, LR_Y + 1.52, 0, jitterRGB(pick(PAL.slateRock), 0.08), 1.42, 0.28, 1.42);
  lhVox.add(0, LR_Y + 1.76, 0, jitterRGB(pick(PAL.slateRock), 0.08), 0.82, 0.24, 0.82);
  lhVox.add(0, LR_Y + 1.94, 0, jitterRGB(PAL.ironDark, 0.06), 0.1, 0.3, 0.1);
  lhVox.add(0, LR_Y + 2.1, 0, jitterRGB(PAL.brass, 0.08), 0.16, 0.16, 0.16);

  lhVox.build(lhGroup, { name: 'lighthouseStone' });
  lhGlow.build(lhGroup, {
    emissive: PAL.lanternGlow, emissiveIntensity: 0.55, cast: false, name: 'lighthouseGlow',
  });

  /* slowly sweeping beacon */
  const beacon = new THREE.Group();
  beacon.position.set(0, LR_Y + 0.62, 0);
  lhGroup.add(beacon);
  {
    const v = new Voxels();
    v.add(1.35, 0, 0, jitterRGB(PAL.lanternGlow, 0.03), 2.5, 0.3, 0.7);
    v.add(-1.35, 0, 0, jitterRGB(PAL.lanternGlow, 0.03), 2.5, 0.3, 0.7);
    v.build(beacon, {
      transparent: true, opacity: 0.17, emissive: PAL.lanternGlow,
      emissiveIntensity: 1.1, cast: false, receive: false, name: 'beaconBeams',
    });
  }
  anims.push((t) => { beacon.rotation.y = t * 0.42; });

  /* a couple of barrels up by the lighthouse */
  {
    const bx = LH_POS.x + 1.9, bz = LH_POS.z - 1.5;
    if (land(bx, bz)) {
      const bg = H(bx, bz);
      props.add(bx, bg + 0.3, bz, jitterRGB(pick(PAL.wagonWood), 0.1), 0.52, 0.6, 0.52);
      props.add(bx, bg + 0.56, bz, jitterRGB(PAL.ironDark, 0.05), 0.6, 0.07, 0.6);
    }
  }

  /* =================================================================
     7. BOBBING ROWBOAT tethered to the pier
     ================================================================= */
  const boatW = pierToWorld(36.2, -4.0);
  const boatGroup = new THREE.Group();
  boatGroup.position.set(boatW.x, COVE.level - 0.12, boatW.z);
  boatGroup.rotation.y = -T144 + 0.5;
  boatGroup.name = 'rowboat';
  world.add(boatGroup);
  {
    const v = new Voxels();
    const hull = () => jitterRGB(pick(PAL.driftwood), 0.1);
    /* hull sides */
    for (const side of [-1, 1]) {
      v.add(0, 0.16, side * 0.48, hull(), 2.1, 0.5, 0.16);
      v.add(0.98, 0.24, side * 0.3, hull(), 0.3, 0.42, 0.16);
      v.add(-0.98, 0.24, side * 0.3, hull(), 0.3, 0.42, 0.16);
    }
    /* bottom + ends */
    v.add(0, -0.06, 0, hull(), 1.9, 0.14, 0.85);
    v.add(-1.06, 0.2, 0, hull(), 0.18, 0.4, 0.7);
    v.add(1.02, 0.2, 0, hull(), 0.18, 0.4, 0.7);
    /* seats */
    v.add(-0.35, 0.3, 0, jitterRGB(pick(PAL.pierWood), 0.1), 0.32, 0.12, 0.9);
    v.add(0.42, 0.3, 0, jitterRGB(pick(PAL.pierWood), 0.1), 0.32, 0.12, 0.9);
    /* oars laid inside */
    for (const side of [-1, 1]) {
      v.add(0.1, 0.36, side * 0.16, jitterRGB(pick(PAL.honeyTimber), 0.08), 1.7, 0.08, 0.1);
    }
    /* a small stern lantern + creel */
    v.add(-0.85, 0.44, 0, jitterRGB(PAL.ironDark, 0.06), 0.16, 0.2, 0.16);
    v.add(0.62, 0.42, -0.2, jitterRGB(pick(PAL.straw), 0.1), 0.34, 0.24, 0.3);
    v.build(boatGroup, { name: 'boatVoxels' });
  }
  anims.push((t) => {
    boatGroup.position.y = COVE.level - 0.12 + Math.sin(t * 0.9) * 0.055;
    boatGroup.rotation.z = Math.sin(t * 0.72 + 0.6) * 0.045;
    boatGroup.rotation.x = Math.sin(t * 0.61 + 2.1) * 0.028;
    boatGroup.rotation.y = -T144 + 0.5 + Math.sin(t * 0.33) * 0.05;
  });

  /* tether rope from the bow up to the pier edge */
  {
    const bow = { x: boatW.x, z: boatW.z };
    const moor = pierToWorld(36.4, -1.2);
    for (let i = 0; i <= 5; i++) {
      const u = i / 5;
      const px = bow.x + (moor.x - bow.x) * u;
      const pz = bow.z + (moor.z - bow.z) * u;
      const py = COVE.level - 0.1 + u * (deckY - 0.3 - (COVE.level - 0.1))
        + Math.sin(u * Math.PI) * 0.12;
      props.add(px, py, pz, jitterRGB(PAL.fenceWood, 0.08), 0.07, 0.07, 0.07);
    }
  }

  /* =================================================================
     8. FISH looping under the surface
     ================================================================= */
  const fishGroups = [];
  const fishDefs = [
    { ox: -1.2, oz: 0.6, rx: 2.3, rz: 1.5, w: 0.52, ph: 0.0, y: 1.4, dark: true, leap: false },
    { ox: 1.4, oz: -1.0, rx: 1.9, rz: 2.2, w: -0.44, ph: 1.7, y: 1.32, dark: false, leap: false },
    { ox: 0.2, oz: 2.4, rx: 2.6, rz: 1.3, w: 0.37, ph: 3.1, y: 1.45, dark: true, leap: false },
    { ox: -2.6, oz: -1.8, rx: 1.5, rz: 1.8, w: -0.63, ph: 4.4, y: 1.28, dark: false, leap: false },
    { ox: 2.2, oz: 1.6, rx: 1.7, rz: 1.4, w: 0.29, ph: 2.2, y: 1.38, dark: true, leap: true },
  ];
  for (const f of fishDefs) {
    const g = new THREE.Group();
    const v = new Voxels();
    const body = f.dark ? jitterRGB(PAL.fishDark, 0.1) : jitterRGB(PAL.fishSilver, 0.1);
    const body2 = f.dark ? jitterRGB(PAL.fishDark, 0.14) : jitterRGB(PAL.fishSilver, 0.14);
    v.add(0, 0, 0, body, 0.5, 0.22, 0.18);
    v.add(0.2, 0.015, 0, body2, 0.24, 0.16, 0.15);
    v.add(-0.32, 0.02, 0, body2, 0.2, 0.2, 0.05);
    v.add(-0.44, 0.02, 0, body2, 0.14, 0.3, 0.04);
    v.add(0.02, 0.13, 0, body2, 0.22, 0.12, 0.05);
    v.add(0.17, 0.05, 0.09, jitterRGB(PAL.ironDark, 0.05), 0.07, 0.07, 0.03);
    v.add(0.17, 0.05, -0.09, jitterRGB(PAL.ironDark, 0.05), 0.07, 0.07, 0.03);
    v.build(g, { name: 'fish', cast: false });
    g.position.set(COVE_C.x + f.ox, f.y, COVE_C.z + f.oz);
    world.add(g);
    fishGroups.push(g);
  }
  anims.push((t) => {
    for (let i = 0; i < fishDefs.length; i++) {
      const f = fishDefs[i], g = fishGroups[i];
      const a = f.ph + t * f.w;
      const x = COVE_C.x + f.ox + Math.cos(a) * f.rx;
      const z = COVE_C.z + f.oz + Math.sin(a) * f.rz;
      const vx = -Math.sin(a) * f.rx * f.w;
      const vz = Math.cos(a) * f.rz * f.w;
      let y = f.y + Math.sin(t * 0.85 + f.ph) * 0.05;
      if (f.leap) {
        const lp = Math.max(0, Math.sin(t * 0.42 + f.ph));
        y += Math.pow(lp, 7) * 1.25;
      }
      g.position.set(x, y, z);
      g.rotation.y = Math.atan2(-vz, vx);
      g.rotation.x = (f.w > 0 ? 1 : -1) * 0.3 + Math.sin(t * 1.6 + f.ph) * 0.06;
      g.rotation.z = f.leap ? -Math.pow(Math.max(0, Math.sin(t * 0.42 + f.ph)), 7) * 0.7 : 0.06;
    }
  });

  /* =================================================================
     9. SEAGULLS circling over the cove
     ================================================================= */
  const gullGroups = [];
  const gullDefs = [
    { ox: 0.5, oz: 0.0, r: 7.4, w: 0.3, ph: 0.0, y: 11.4 },
    { ox: -1.5, oz: 1.5, r: 9.8, w: -0.22, ph: 2.4, y: 13.1 },
  ];
  for (const gd of gullDefs) {
    const g = new THREE.Group();
    const v = new Voxels();
    v.add(0, 0, 0, jitterRGB(PAL.seagullWhite, 0.05), 0.55, 0.2, 0.22);
    v.add(0.33, 0.05, 0, jitterRGB(PAL.seagullWhite, 0.05), 0.22, 0.19, 0.19);
    v.add(0.49, 0.03, 0, jitterRGB(PAL.beak, 0.05), 0.15, 0.07, 0.07);
    v.add(-0.31, 0.03, 0, jitterRGB(PAL.seagullGray, 0.07), 0.18, 0.06, 0.22);
    v.add(0.04, 0.07, 0.34, jitterRGB(PAL.seagullGray, 0.08), 0.5, 0.06, 0.5);
    v.add(0.04, 0.07, -0.34, jitterRGB(PAL.seagullGray, 0.08), 0.5, 0.06, 0.5);
    v.add(0.3, 0.0, 0, jitterRGB(PAL.seagullWhite, 0.05), 0.14, 0.13, 0.14);
    v.build(g, { name: 'gull' });
    g.position.set(COVE_C.x + gd.ox, gd.y, COVE_C.z + gd.oz);
    world.add(g);
    gullGroups.push(g);
  }
  anims.push((t) => {
    for (let i = 0; i < gullDefs.length; i++) {
      const d = gullDefs[i], g = gullGroups[i];
      const a = d.ph + t * d.w;
      const vx = -Math.sin(a) * d.w, vz = Math.cos(a) * d.w;
      g.position.set(
        COVE_C.x + d.ox + Math.cos(a) * d.r,
        d.y + Math.sin(t * 0.55 + d.ph) * 0.35,
        COVE_C.z + d.oz + Math.sin(a) * d.r,
      );
      g.rotation.y = Math.atan2(-vz, vx);
      g.rotation.x = (d.w > 0 ? 1 : -1) * 0.3 + Math.sin(t * 0.8 + d.ph) * 0.09;
      g.rotation.z = Math.sin(t * 0.65 + d.ph) * 0.05;
    }
  });

  /* =================================================================
     10. BEACH DRESSING — grass, pebbles, driftwood, lilies, cattails
     ================================================================= */

  /* grass tufts on the dry beach ring */
  let tufts = 0;
  for (let i = 0; i < 320 && tufts < 140; i++) {
    const a = rand(0, TAU);
    const rr = rand(COVE.radius + 0.4, COVE.radius + 4.6);
    const x = COVE_C.x + Math.cos(a) * rr;
    const z = COVE_C.z + Math.sin(a) * rr;
    if (!terrain.isInside(x, z) || !land(x, z) || !nearShore(x, z)) continue;
    if (!clearOfPath(x, z, 1.0)) continue;
    if (Math.hypot(x - SHACK_POS.x, z - SHACK_POS.z) < 3.2) continue;
    if (perpPath(x, z) < 1.6) continue;
    const g = H(x, z);
    const blades = randInt(2, 4);
    for (let b = 0; b < blades; b++) {
      props.add(x + rand(-0.28, 0.28), g + rand(0.18, 0.36), z + rand(-0.28, 0.28),
        jitterRGB(pick(PAL.grass), 0.14), 0.11, rand(0.3, 0.66), 0.11);
    }
    if (rand(0, 1) < 0.16) {
      props.add(x, g + 0.5, z,
        jitterRGB(rand(0, 1) < 0.5 ? PAL.flowerYellow : PAL.flowerPurple, 0.08),
        0.16, 0.14, 0.16);
    }
    tufts++;
  }
  /* dune grass on the ridge shoulder */
  for (let i = 0; i < 110; i++) {
    const a = rand(0, TAU), rr = rand(4.4, 8.2);
    const x = RIDGE_C.x + Math.cos(a) * rr, z = RIDGE_C.z + Math.sin(a) * rr;
    if (!terrain.isInside(x, z) || !land(x, z)) continue;
    const g = H(x, z);
    props.add(x, g + rand(0.2, 0.42), z, jitterRGB(pick(PAL.grassDry), 0.14),
      0.12, rand(0.3, 0.62), 0.12);
  }

  /* pebbles / shells along the waterline */
  for (let i = 0; i < 240; i++) {
    const a = rand(0, TAU);
    const rr = rand(COVE.radius + 0.1, COVE.radius + 1.9);
    const x = COVE_C.x + Math.cos(a) * rr, z = COVE_C.z + Math.sin(a) * rr;
    if (!land(x, z) || !nearShore(x, z)) continue;
    if (Math.hypot(x - SHACK_POS.x, z - SHACK_POS.z) < 2.2) continue;
    const g = H(x, z);
    const shell = rand(0, 1) < 0.24;
    props.add(x, g + 0.05, z,
      shell ? jitterRGB(PAL.whiteStone, 0.1) : jitterRGB(pick(PAL.sand), 0.12),
      rand(0.14, 0.34), rand(0.1, 0.2), rand(0.14, 0.34));
  }

  /* driftwood logs on the sand */
  for (let i = 0; i < 7; i++) {
    const a = rand(0, TAU);
    const rr = rand(COVE.radius + 1.4, COVE.radius + 3.4);
    const x = COVE_C.x + Math.cos(a) * rr, z = COVE_C.z + Math.sin(a) * rr;
    if (!land(x, z) || !nearShore(x, z) || perpPath(x, z) < 2.4) continue;
    const g = H(x, z);
    const long = rand(1.2, 2.2);
    props.add(x, g + 0.16, z, jitterRGB(pick(PAL.driftwood), 0.12), long, 0.3, 0.36);
    if (rand(0, 1) < 0.6) {
      props.add(x + rand(-0.6, 0.6), g + 0.4, z + rand(-0.2, 0.2),
        jitterRGB(pick(PAL.driftwood), 0.12), 0.26, 0.22, 0.5);
    }
  }

  /* boulders on the ridge + a few scattered on the beach */
  for (let i = 0; i < 60; i++) {
    const a = rand(0, TAU), rr = rand(2.2, 7.6);
    const x = RIDGE_C.x + Math.cos(a) * rr, z = RIDGE_C.z + Math.sin(a) * rr;
    if (!terrain.isInside(x, z) || !land(x, z)) continue;
    const g = H(x, z);
    const s = rand(0.5, 1.3);
    props.add(x, g + s * 0.3, z,
      jitterRGB(rand(0, 1) < 0.45 ? pick(PAL.granite) : pick(PAL.slateRock), 0.11),
      s, s * 0.8, s * 0.9);
  }
  for (let i = 0; i < 30; i++) {
    const a = rand(0, TAU);
    const rr = rand(COVE.radius + 0.9, COVE.radius + 3.0);
    const x = COVE_C.x + Math.cos(a) * rr, z = COVE_C.z + Math.sin(a) * rr;
    if (!land(x, z) || !nearShore(x, z) || !clearOfPath(x, z, 0.5)) continue;
    const g = H(x, z);
    const s = rand(0.4, 0.95);
    props.add(x, g + s * 0.28, z, jitterRGB(pick(PAL.rockLight), 0.1), s, s * 0.7, s * 0.85);
  }

  /* lily pads floating in the shallows */
  const shallow = [...cells.values()].filter((c) => c.edge >= 2 && c.edge <= 4);
  for (let i = 0; i < 22 && shallow.length > 6; i++) {
    const c = shallow[randInt(0, shallow.length - 1)];
    const px = c.wx + rand(-0.18, 0.18), pz = c.wz + rand(-0.18, 0.18);
    if (perpPath(px, pz) < 2.6) continue;
    const s = rand(0.5, 0.85);
    props.add(px, c.lvl + 0.05, pz, jitterRGB(pick(PAL.leafOlive), 0.1), s, 0.06, s);
    if (rand(0, 1) < 0.3) {
      props.add(px, c.lvl + 0.13, pz, jitterRGB(PAL.blossomPink, 0.08), 0.16, 0.12, 0.16);
    }
  }

  /* cattails + reeds standing in the shallows */
  const reedy = [...cells.values()].filter((c) => c.edge === 1 || c.edge === 2);
  for (let i = 0; i < 20 && reedy.length > 4; i++) {
    const c = reedy[randInt(0, reedy.length - 1)];
    if (perpPath(c.wx, c.wz) < 2.0) continue;
    const bx = c.wx + rand(-0.3, 0.3), bz = c.wz + rand(-0.3, 0.3);
    const h = rand(0.95, 1.5);
    props.add(bx, c.lvl + h * 0.5, bz, jitterRGB(pick(PAL.stem), 0.12), 0.07, h, 0.07);
    props.add(bx, c.lvl + h + 0.1, bz, jitterRGB(pick(PAL.wheatHead), 0.1),
      0.13, 0.34, 0.13);
    if (rand(0, 1) < 0.6) {
      props.add(bx + rand(-0.35, 0.35), c.lvl + h * 0.42, bz + rand(-0.35, 0.35),
        jitterRGB(pick(PAL.stem), 0.14), 0.06, h * 0.8, 0.06);
    }
  }

  /* floating mooring buoys out on the water */
  for (const [ox, oz] of [[3.6, -4.2], [-4.8, 2.4], [5.2, 3.6]]) {
    const bx = COVE_C.x + ox, bz = COVE_C.z + oz;
    const lvl = WA(bx, bz);
    if (lvl === null || H(bx, bz) >= lvl) continue;
    props.add(bx, lvl + 0.06, bz, jitterRGB(PAL.canvasRed, 0.06), 0.34, 0.2, 0.34);
    props.add(bx, lvl + 0.19, bz, jitterRGB(PAL.canvasCream, 0.05), 0.2, 0.1, 0.2);
    props.add(bx, lvl + 0.36, bz, jitterRGB(PAL.fenceWood, 0.08), 0.05, 0.3, 0.05);
  }

  /* eelgrass swaying in the shallows (rooted on the lagoon floor) */
  const grassy = [...cells.values()].filter((c) => c.edge >= 1 && c.edge <= 4);
  for (let i = 0; i < 34 && grassy.length > 8; i++) {
    const c = grassy[randInt(0, grassy.length - 1)];
    if (perpPath(c.wx, c.wz) < 2.2) continue;
    const blades = randInt(1, 2);
    for (let b = 0; b < blades; b++) {
      const bh = c.lvl - c.h + rand(0.3, 0.85);
      props.add(c.wx + rand(-0.3, 0.3), c.h + bh * 0.5, c.wz + rand(-0.3, 0.3),
        jitterRGB(rand(0, 1) < 0.5 ? PAL.mossDark : pick(PAL.moss), 0.12),
        0.08, bh, 0.08);
    }
  }

  /* net-mending frame on the seaward side of the shack */
  {
    const np = { x: SHACK_POS.x - 2.7, z: SHACK_POS.z + 1.2 };
    if (land(np.x, np.z) && clearOfPath(np.x, np.z, 1.4)) {
      const ng = H(np.x, np.z);
      for (const side of [-1, 1]) {
        props.add(np.x + side * 0.95, ng + 1.05, np.z,
          jitterRGB(pick(PAL.wagonWood), 0.1), 0.14, 2.1, 0.14);
      }
      props.add(np.x, ng + 1.95, np.z, jitterRGB(pick(PAL.fenceWood), 0.08), 2.1, 0.1, 0.1);
      for (let i = 0; i < 5; i++) {
        props.add(np.x - 0.7 + i * 0.35, ng + 1.6, np.z,
          jitterRGB(PAL.smoke, 0.12), 0.06, 0.4, 0.06);
      }
      for (let i = 0; i < 6; i++) {
        props.add(np.x - 0.75 + i * 0.3, ng + 1.36, np.z,
          jitterRGB(PAL.smoke, 0.12), 0.06, 0.06, 0.34);
      }
    }
  }

  /* lantern post beside the walkway so the pier reads at dusk */
  {
    const lp = pierToWorld(28.4, 2.0);
    if (land(lp.x, lp.z) && perpPath(lp.x, lp.z) > 1.2) {
      const g = H(lp.x, lp.z);
      props.add(lp.x, g + 0.85, lp.z, jitterRGB(pick(PAL.pierWood), 0.1), 0.16, 1.7, 0.16);
      props.add(lp.x, g + 1.72, lp.z, jitterRGB(PAL.ironDark, 0.05), 0.3, 0.1, 0.3);
      glow.add(lp.x, g + 1.52, lp.z, jitterRGB(PAL.lanternGlow, 0.03), 0.26, 0.3, 0.26);
    }
  }

  /* =================================================================
     11. BAKE STATIC PASSES
     ================================================================= */
  fallVox.build(world, {
    transparent: true, opacity: 0.7, cast: false, receive: false, name: 'fallSheet',
  });
  props.build(world, { name: 'coveProps' });
  glow.build(world, {
    emissive: PAL.lanternGlow, emissiveIntensity: 0.5, cast: false, name: 'coveGlow',
  });
}
