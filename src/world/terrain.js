import * as THREE from 'three';
import { rng, pick, makeValueNoise2D } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';

/* =====================================================================
   ISLAND TERRAIN  (voxel columns on integer wx/wz)

   Column (wx, wz) is a stack of unit cubes: block layer k occupies
   y in [k, k+1], so a column of height H has its top surface at y = H.

   Two phases:
     planTerrain(terrain)  -> pushes modifiers (pads / bumps / carves /
                              paints / water) in registration order
     terrain.bake()        -> resolves integer heights + surfaces + water
     build(ctx)            -> queries the baked API
     terrain.buildMeshes() -> one culled InstancedMesh for the whole island
   ===================================================================== */

export const R_ISLAND = 52;
export const H_BASE = 3;

export const SECTOR_CENTERS = Object.freeze({
  farm: 0,
  mine: 72,
  fishing: 144,
  village: 216,
  observatory: 288,
});

const SECTOR_IDS = Object.freeze(['farm', 'mine', 'fishing', 'village', 'observatory']);

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/* Exact float point on a sector's center ray. */
export function sectorPoint(sectorId, r, degOffset = 0) {
  const th = (SECTOR_CENTERS[sectorId] + degOffset) * DEG;
  return { x: Math.cos(th) * r, z: Math.sin(th) * r };
}

/* --- small math helpers ---------------------------------------------- */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth01 = (u) => {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
};
const normRad = (a) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};

/* --- column grid ------------------------------------------------------ */
const HALF = R_ISLAND;
const N = R_ISLAND * 2 + 1;
const GRID = N * N;
const colIndex = (x, z) => (x + HALF) * N + (z + HALF);

/* --- surface types ----------------------------------------------------
   `pal` names a PAL entry (number or variant array); petalGrass sprinkles
   blossom petals over grass. */
const SURFACE_DEFS = {
  grass:       { pal: 'grass' },
  grassDry:    { pal: 'grassDry' },
  moss:        { pal: 'moss' },
  sand:        { pal: 'sand' },
  cobble:      { pal: 'cobble' },
  gravel:      { pal: 'gravel' },
  crackedSlate:{ pal: 'crackedSlate' },
  brick:       { pal: 'brick' },
  flagstone:   { pal: 'slatePaver' },
  slatePaver:  { pal: 'slatePaver' },
  sandstone:   { pal: 'sandstone' },
  tilled:      { pal: 'tilled' },
  dirt:        { pal: 'dirt' },
  petalGrass:  { pal: 'grass', speckle: 'petalPink', speckleChance: 0.15 },
  zenGravel:   { pal: 'zenGravel' },
  stone:       { pal: 'stone' },
};

const SURF_NAMES = Object.keys(SURFACE_DEFS);
const SURF_INDEX = Object.create(null);
for (let i = 0; i < SURF_NAMES.length; i++) SURF_INDEX[SURF_NAMES[i]] = i;

const SURF_PAL = SURF_NAMES.map((n) => PAL[SURFACE_DEFS[n].pal]);
const SURF_SPECKLE = SURF_NAMES.map((n) => {
  const s = SURFACE_DEFS[n].speckle;
  return s ? PAL[s] : null;
});
const SURF_SPECKLE_CHANCE = SURF_NAMES.map((n) => SURFACE_DEFS[n].speckleChance || 0);

/* Default ground surface per biome (areas repaint on top of this). */
const BIOME_BASE_SURFACE = {
  center: 'cobble',
  farm: 'grass',
  mine: 'gravel',
  fishing: 'grass',
  village: 'grass',
  observatory: 'grass',
};

/* Where each radial path emerges into its biome. */
const PATH_THEME = {
  farm:        { mids: ['dirt', 'dirt'], head: 'dirt' },
  mine:        { mids: ['crackedSlate', 'gravel'], head: 'gravel' },
  fishing:     { mids: ['slatePaver', 'sand'], head: 'sand' },
  village:     { mids: ['brick', 'slatePaver'], head: 'brick' },
  observatory: { mids: ['petalGrass', 'zenGravel'], head: 'petalGrass' },
};

/* Built-in radial path geometry. */
const PATH_START = 11.5;
const PATH_END = 28;
const PATH_HALF = 1.6;
const PATH_FEATHER = 1.2;
const PATH_T_SPAN = 15.5; // contract morph span: t = (r - 11.5) / 15.5

/* ===================================================================== */
export function createTerrain() {
  // Column state (flat typed arrays — queries stay allocation-free)
  const heightF = new Float32Array(GRID); // working float height
  const height = new Int16Array(GRID);    // resolved integer height
  const water = new Float32Array(GRID);   // water surface y, -1 = dry
  const surf = new Uint8Array(GRID);      // surface type index
  const mask = new Uint8Array(GRID);      // 1 = inside island circle
  const flat = new Uint8Array(GRID);      // pad / path / plaza / carve => no organic noise

  // Modifier registration list (registration order is preserved)
  const ops = [];
  let baked = false;

  // Independent deterministic noise fields (never touch the shared rng
  // stream, so world art randomness is unaffected by terrain baking).
  const noiseBiome = makeValueNoise2D(0x2b9f4e61);
  const noiseHeight = makeValueNoise2D(0x1f2e3d4c);
  const noisePath = makeValueNoise2D(0x7a3c1b5e);
  const noiseDetail = makeValueNoise2D(0x51a7c3d9);

  /* ---------------- helpers ---------------- */
  function setSurfName(i, name) {
    const s = SURF_INDEX[name];
    if (s !== undefined) surf[i] = s;
  }

  /* Biome lookup: theta perturbed ±4° by value noise. */
  function biomeAt(wx, wz) {
    const r = Math.hypot(wx, wz);
    if (r < 13) return 'center';
    const th = Math.atan2(wz, wx);
    const perturbed = (th + noiseBiome(wx * 0.05, wz * 0.05) * 4 * DEG) / DEG;
    const d = ((perturbed + 36) % 360 + 360) % 360;
    const k = Math.floor(d / 72);
    return SECTOR_IDS[k < 0 ? 0 : k > 4 ? 4 : k];
  }

  function heightAt(wx, wz) {
    const x = Math.round(wx);
    const z = Math.round(wz);
    if (x < -HALF || x > HALF || z < -HALF || z > HALF) return 0;
    const i = colIndex(x, z);
    return mask[i] ? height[i] : 0;
  }

  function isInside(wx, wz) {
    return wx * wx + wz * wz <= R_ISLAND * R_ISLAND;
  }

  function sectorAngleAt(wx, wz) {
    return Math.atan2(wz, wx);
  }

  function waterAt(wx, wz) {
    const x = Math.round(wx);
    const z = Math.round(wz);
    if (x < -HALF || x > HALF || z < -HALF || z > HALF) return null;
    const i = colIndex(x, z);
    if (!mask[i]) return null;
    return water[i] >= 0 ? water[i] : null;
  }

  function surfaceAt(wx, wz) {
    const x = Math.round(wx);
    const z = Math.round(wz);
    if (x < -HALF || x > HALF || z < -HALF || z > HALF) return null;
    const i = colIndex(x, z);
    return mask[i] ? SURF_NAMES[surf[i]] : null;
  }

  /* Closest sector ray at (r, theta) -> { perp, sector } (no allocation
     avoidance possible here: 5 cheap trig checks). */
  function nearestPathRay(r, th) {
    let bestPerp = Infinity;
    let bestSector = null;
    for (let k = 0; k < SECTOR_IDS.length; k++) {
      const a = SECTOR_CENTERS[SECTOR_IDS[k]] * DEG;
      const perp = Math.abs(r * Math.sin(normRad(th - a)));
      if (perp < bestPerp) {
        bestPerp = perp;
        bestSector = SECTOR_IDS[k];
      }
    }
    return { perp: bestPerp, sector: bestSector };
  }

  function onPath(wx, wz) {
    const r = Math.hypot(wx, wz);
    if (r < PATH_START || r > PATH_END) return null;
    const th = Math.atan2(wz, wx);
    const info = nearestPathRay(r, th);
    if (info.perp > PATH_HALF) return null;
    return {
      r,
      t: clamp((r - PATH_START) / PATH_T_SPAN, 0, 1),
      sector: info.sector,
    };
  }

  /* Surface morph along a radial path. */
  function pathSurface(sector, x, z, t) {
    const n = noisePath(x * 0.6, z * 0.6);
    const theme = PATH_THEME[sector];

    // Near the plaza: a mosaic of cobble / sandstone / slate pavers.
    if (t < 0.3) {
      if (n < -0.33) return 'cobble';
      if (n < 0.33) return 'sandstone';
      return 'slatePaver';
    }

    // Far from the plaza: full biome theme.
    if (t > 0.7) return theme.head;

    // Transition band: the cobbles thin out probabilistically and the
    // biome's own lane / stepping stones come through.
    const blend = smooth01((t - 0.3) / 0.4);
    const p = n * 0.5 + 0.5;
    if (p < blend) {
      if (sector === 'observatory') return n > 0.35 ? 'zenGravel' : 'petalGrass';
      return n < 0 ? theme.mids[0] : theme.mids[1];
    }
    return n < -0.2 ? 'cobble' : 'slatePaver';
  }

  /* ---------------- phase 1: modifiers ---------------- */
  function pad(cx, cz, radius, h, feather = 2) {
    ops.push({ p: 'pad', cx, cz, radius, h, feather });
    return api;
  }

  function rectPad(x0, z0, x1, z1, h, feather = 1.5) {
    ops.push({ p: 'rectPad', x0, z0, x1, z1, h, feather });
    return api;
  }

  function sectorPad(sectorId, r0, r1, halfWidth, h, feather = 2) {
    ops.push({ p: 'sectorPad', sectorId, r0, r1, halfWidth, h, feather });
    return api;
  }

  function bump(cx, cz, radius, amp) {
    ops.push({ p: 'bump', cx, cz, radius, amp });
    return api;
  }

  function bumpAt(sectorId, r, degOffset, radius, amp) {
    const pt = sectorPoint(sectorId, r, degOffset);
    ops.push({ p: 'bump', cx: pt.x, cz: pt.z, radius, amp });
    return api;
  }

  function carve(cx, cz, radius, depth) {
    ops.push({ p: 'carve', cx, cz, radius, depth });
    return api;
  }

  function sectorCarve(sectorId, r, degOffset, radius, depth) {
    const pt = sectorPoint(sectorId, r, degOffset);
    ops.push({ p: 'carve', cx: pt.x, cz: pt.z, radius, depth });
    return api;
  }

  function setWater(cx, cz, radius, level) {
    ops.push({ p: 'setWater', cx, cz, radius, level });
    return api;
  }

  function terraces({ sectorId, r0, r1, aSpread, steps, topH }) {
    ops.push({ p: 'terraces', sectorId, r0, r1, aSpread, steps, topH });
    return api;
  }

  function paintDisc(cx, cz, radius, surfaceType) {
    ops.push({ p: 'paintDisc', cx, cz, radius, surfaceType });
    return api;
  }

  function paintRect(x0, z0, x1, z1, surfaceType) {
    ops.push({ p: 'paintRect', x0, z0, x1, z1, surfaceType });
    return api;
  }

  function paintSector(sectorId, r0, r1, aSpreadDeg, surfaceType) {
    ops.push({ p: 'paintSector', sectorId, r0, r1, aSpreadDeg, surfaceType });
    return api;
  }

  /* ---------------- op application ---------------- */
  function applyHeightOp(op) {
    if (op.p === 'pad') {
      const fe = Math.max(0, op.feather);
      const x0 = Math.max(-HALF, Math.floor(op.cx - op.radius - fe));
      const x1 = Math.min(HALF, Math.ceil(op.cx + op.radius + fe));
      const z0 = Math.max(-HALF, Math.floor(op.cz - op.radius - fe));
      const z1 = Math.min(HALF, Math.ceil(op.cz + op.radius + fe));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const d = Math.hypot(x - op.cx, z - op.cz);
          let w;
          if (d <= op.radius) w = 1;
          else if (fe > 0 && d < op.radius + fe) w = 1 - smooth01((d - op.radius) / fe);
          else continue;
          heightF[i] += (op.h - heightF[i]) * w;
          if (w > 0.1) flat[i] = 1;
        }
      }
      return;
    }

    if (op.p === 'rectPad') {
      const fe = Math.max(0, op.feather);
      const x0 = Math.max(-HALF, Math.floor(Math.min(op.x0, op.x1) - fe));
      const x1 = Math.min(HALF, Math.ceil(Math.max(op.x0, op.x1) + fe));
      const z0 = Math.max(-HALF, Math.floor(Math.min(op.z0, op.z1) - fe));
      const z1 = Math.min(HALF, Math.ceil(Math.max(op.z0, op.z1) + fe));
      const rx0 = Math.min(op.x0, op.x1);
      const rx1 = Math.max(op.x0, op.x1);
      const rz0 = Math.min(op.z0, op.z1);
      const rz1 = Math.max(op.z0, op.z1);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const dx = x < rx0 ? rx0 - x : x > rx1 ? x - rx1 : 0;
          const dz = z < rz0 ? rz0 - z : z > rz1 ? z - rz1 : 0;
          const d = Math.hypot(dx, dz);
          let w;
          if (d <= 0) w = 1;
          else if (fe > 0 && d < fe) w = 1 - smooth01(d / fe);
          else continue;
          heightF[i] += (op.h - heightF[i]) * w;
          if (w > 0.1) flat[i] = 1;
        }
      }
      return;
    }

    if (op.p === 'sectorPad') {
      const fe = Math.max(0, op.feather);
      const a = SECTOR_CENTERS[op.sectorId] * DEG;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const lim = op.r1 + fe;
      const x0 = Math.max(-HALF, Math.floor(-lim));
      const x1 = Math.min(HALF, Math.ceil(lim));
      const z0 = Math.max(-HALF, Math.floor(-lim));
      const z1 = Math.min(HALF, Math.ceil(lim));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const r = Math.hypot(x, z);
          if (r > lim) continue;
          const perp = Math.abs(ca * z - sa * x);
          let w = 1;
          if (perp > op.halfWidth) {
            if (fe <= 0 || perp >= op.halfWidth + fe) continue;
            w = 1 - smooth01((perp - op.halfWidth) / fe);
          }
          if (r < op.r0) {
            if (fe <= 0 || r <= op.r0 - fe) continue;
            w = Math.min(w, 1 - smooth01((op.r0 - r) / fe));
          } else if (r > op.r1) {
            if (fe <= 0 || r >= op.r1 + fe) continue;
            w = Math.min(w, 1 - smooth01((r - op.r1) / fe));
          }
          if (w <= 0) continue;
          heightF[i] += (op.h - heightF[i]) * w;
          if (w > 0.1) flat[i] = 1;
        }
      }
      return;
    }

    if (op.p === 'bump' || op.p === 'carve') {
      const isBump = op.p === 'bump';
      const x0 = Math.max(-HALF, Math.floor(op.cx - op.radius));
      const x1 = Math.min(HALF, Math.ceil(op.cx + op.radius));
      const z0 = Math.max(-HALF, Math.floor(op.cz - op.radius));
      const z1 = Math.min(HALF, Math.ceil(op.cz + op.radius));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const d = Math.hypot(x - op.cx, z - op.cz);
          if (d >= op.radius) continue;
          const u = d / op.radius;
          const t = 1 - u * u;
          const fall = t * t;
          if (isBump) {
            heightF[i] += op.amp * fall;
          } else {
            heightF[i] -= op.depth * fall;
            flat[i] = 1; // keep basins coherent (no organic pinholes)
          }
        }
      }
      return;
    }

    if (op.p === 'setWater') {
      const x0 = Math.max(-HALF, Math.floor(op.cx - op.radius));
      const x1 = Math.min(HALF, Math.ceil(op.cx + op.radius));
      const z0 = Math.max(-HALF, Math.floor(op.cz - op.radius));
      const z1 = Math.min(HALF, Math.ceil(op.cz + op.radius));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          if (Math.hypot(x - op.cx, z - op.cz) <= op.radius) water[i] = op.level;
        }
      }
      return;
    }

    if (op.p === 'terraces') {
      const a = SECTOR_CENTERS[op.sectorId] * DEG;
      const spread = op.aSpread;
      const aMax = spread + 4;
      const steps = Math.max(1, op.steps | 0);
      const tread = (op.topH - H_BASE) / steps;
      const lim = op.r1 + 1.5;
      const x0 = Math.max(-HALF, Math.floor(-lim));
      const x1 = Math.min(HALF, Math.ceil(lim));
      const z0 = Math.max(-HALF, Math.floor(-lim));
      const z1 = Math.min(HALF, Math.ceil(lim));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const r = Math.hypot(x, z);
          if (r < op.r0 - 1.5 || r > lim) continue;
          const th = Math.atan2(z, x);
          const deltaDeg = Math.abs(normRad(th - a)) / DEG;
          if (deltaDeg > aMax) continue;

          const wobble = noiseDetail(x * 0.35, z * 0.35) * 0.6;
          const u = clamp((r + wobble - op.r0) / Math.max(0.001, op.r1 - op.r0), 0, 1);
          const s = Math.min(steps, Math.round(u * steps));
          const level = H_BASE + s * tread;

          let w = 1;
          if (deltaDeg > spread) w = 1 - smooth01((deltaDeg - spread) / 4);
          if (w <= 0) continue;

          heightF[i] += (level - heightF[i]) * w;
          if (w > 0.1) flat[i] = 1;
        }
      }
    }
  }

  function applyPaint(op) {
    if (op.p === 'paintDisc') {
      const x0 = Math.max(-HALF, Math.floor(op.cx - op.radius));
      const x1 = Math.min(HALF, Math.ceil(op.cx + op.radius));
      const z0 = Math.max(-HALF, Math.floor(op.cz - op.radius));
      const z1 = Math.min(HALF, Math.ceil(op.cz + op.radius));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          if (Math.hypot(x - op.cx, z - op.cz) <= op.radius) setSurfName(i, op.surfaceType);
        }
      }
      return;
    }

    if (op.p === 'paintRect') {
      const x0 = Math.max(-HALF, Math.ceil(Math.min(op.x0, op.x1)));
      const x1 = Math.min(HALF, Math.floor(Math.max(op.x0, op.x1)));
      const z0 = Math.max(-HALF, Math.ceil(Math.min(op.z0, op.z1)));
      const z1 = Math.min(HALF, Math.floor(Math.max(op.z0, op.z1)));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (mask[i]) setSurfName(i, op.surfaceType);
        }
      }
      return;
    }

    if (op.p === 'paintSector') {
      const a = SECTOR_CENTERS[op.sectorId] * DEG;
      const lim = op.r1;
      const x0 = Math.max(-HALF, Math.floor(-lim));
      const x1 = Math.min(HALF, Math.ceil(lim));
      const z0 = Math.max(-HALF, Math.floor(-lim));
      const z1 = Math.min(HALF, Math.ceil(lim));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const i = colIndex(x, z);
          if (!mask[i]) continue;
          const r = Math.hypot(x, z);
          if (r < op.r0 || r > op.r1) continue;
          const deltaDeg = Math.abs(normRad(Math.atan2(z, x) - a)) / DEG;
          if (deltaDeg <= op.aSpreadDeg) setSurfName(i, op.surfaceType);
        }
      }
    }
  }

  /* ---------------- built-in paths + plaza ---------------- */
  function applyPaths() {
    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        if (!mask[i]) continue;
        const r = Math.hypot(x, z);
        if (r < 10 || r > PATH_END + PATH_FEATHER) continue;
        const th = Math.atan2(z, x);
        const info = nearestPathRay(r, th);
        if (info.perp > PATH_HALF + PATH_FEATHER) continue;

        // Flatten toward H_BASE, feathering outward and at the far end.
        let w = 1;
        if (info.perp > PATH_HALF) w = 1 - smooth01((info.perp - PATH_HALF) / PATH_FEATHER);
        if (r > PATH_END) w = Math.min(w, 1 - smooth01((r - PATH_END) / PATH_FEATHER));
        if (r < PATH_START) w = Math.min(w, 1 - smooth01((PATH_START - r) / PATH_FEATHER));
        if (w > 0.001) heightF[i] += (H_BASE - heightF[i]) * w;
        if (w > 0.1) flat[i] = 1;

        // Surface morph only on the walkable band.
        if (info.perp <= PATH_HALF && r >= PATH_START && r <= PATH_END) {
          const t = clamp((r - PATH_START) / PATH_T_SPAN, 0, 1);
          setSurfName(i, pathSurface(info.sector, x, z, t));
        }
      }
    }
  }

  function applyPlaza() {
    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        if (!mask[i]) continue;
        if (x * x + z * z > 13.5 * 13.5) continue;
        heightF[i] = H_BASE;
        flat[i] = 1;
        setSurfName(i, 'cobble');
      }
    }
  }

  function applyOrganicNoise() {
    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        if (!mask[i] || flat[i]) continue;
        const r = Math.hypot(x, z);
        if (r <= 14) continue;
        heightF[i] += Math.round(noiseHeight(x * 0.045, z * 0.045) * 0.9);
      }
    }
  }

  function finalizeHeights() {
    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        if (!mask[i]) {
          height[i] = 0;
          continue;
        }
        let h = Math.round(heightF[i]);
        if (h < 0) h = 0;
        if (!flat[i] && h < 2) h = 2; // organic dips never punch through
        if (h > 18) h = 18;
        height[i] = h;

        // Submerged tops read as wet sand / lake stone.
        if (water[i] > h && noiseDetail(x * 0.5, z * 0.5) > 0.55) setSurfName(i, 'stone');
        else if (water[i] > h) setSurfName(i, 'sand');
      }
    }
  }

  /* ---------------- phase 2: bake ---------------- */
  function bake() {
    if (baked) return api;

    // 1. base field + per-biome base surface
    const rSq = R_ISLAND * R_ISLAND;
    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        const inside = x * x + z * z <= rSq;
        mask[i] = inside ? 1 : 0;
        heightF[i] = H_BASE;
        height[i] = 0;
        water[i] = -1;
        flat[i] = 0;
        if (inside) surf[i] = SURF_INDEX[BIOME_BASE_SURFACE[biomeAt(x, z)]] | 0;
      }
    }

    // 2. area modifiers in registration order (paints deferred to phase 5)
    const paintOps = [];
    for (let k = 0; k < ops.length; k++) {
      const op = ops[k];
      if (op.p === 'paintDisc' || op.p === 'paintRect' || op.p === 'paintSector') paintOps.push(op);
      else applyHeightOp(op);
    }

    // 3. built-in radial paths + central plaza (overrule organic ground)
    applyPaths();
    applyPlaza();

    // 4. gentle organic variation away from designed flat ground
    applyOrganicNoise();

    // 5. area paints, preserving their registration order
    for (let k = 0; k < paintOps.length; k++) applyPaint(paintOps[k]);

    // 6. resolve integers, water tint
    finalizeHeights();

    baked = true;
    return api;
  }

  /* ---------------- phase 3: mesh ---------------- */
  function buildMeshes(parent) {
    const bx = [];
    const by = [];
    const bz = [];
    const bc = [];

    const NBX = [1, -1, 0, 0];
    const NBZ = [0, 0, 1, -1];

    for (let x = -HALF; x <= HALF; x++) {
      for (let z = -HALF; z <= HALF; z++) {
        const i = colIndex(x, z);
        if (!mask[i]) continue;
        const H = height[i];
        if (H < 0) continue;

        let rim = false;
        let lower = false;
        let higher = false;
        for (let n = 0; n < 4; n++) {
          const nx = x + NBX[n];
          const nz = z + NBZ[n];
          if (nx < -HALF || nx > HALF || nz < -HALF || nz > HALF) {
            rim = true;
            continue;
          }
          const j = colIndex(nx, nz);
          if (!mask[j]) {
            rim = true;
            continue;
          }
          if (height[j] < H) lower = true;
          else if (height[j] > H) higher = true;
        }

        // Surface voxel color (matte jitter + occasional petal speckle)
        const si = surf[i];
        const pal = SURF_PAL[si];
        const hex = Array.isArray(pal) ? pal[Math.floor(rng() * pal.length)] : pal;
        let topCol = jitterRGB(hex, 0.1);
        if (SURF_SPECKLE[si] !== null && rng() < SURF_SPECKLE_CHANCE[si]) {
          topCol = jitterRGB(SURF_SPECKLE[si], 0.08);
        }
        // Legacy hollow darkening: a taller neighbour shades this top.
        if (higher) topCol.multiplyScalar(0.84);

        const r = Math.hypot(x, z);

        // Tapered underside: depth 0 at the rim -> ~2 near the center.
        const depth = clamp(
          Math.round(2 * (1 - r / R_ISLAND) + noiseDetail(x * 0.35, z * 0.35) * 0.6),
          0, 2
        );

        if (rim || lower) {
          // Exposed column: every block + the rocky underside stack.
          for (let k = 0; k < H; k++) {
            let c;
            if (k === H - 1) c = topCol;
            else if (k >= H - 3) c = jitterRGB(pick(PAL.dirt), 0.1);
            else c = jitterRGB(pick(PAL.dirtDeep), 0.1);
            if (k === 0) c.multiplyScalar(0.78);
            if (k < H - 1 && rng() < 0.05) c.multiplyScalar(0.85); // dirt speckle
            bx.push(x); by.push(k + 0.5); bz.push(z); bc.push(c);
          }

          for (let d = (H === 0 ? 2 : 1); d <= depth; d++) {
            const c = jitterRGB(pick(d % 2 ? PAL.granite : PAL.slateRock), 0.1);
            c.multiplyScalar(0.85);
            if (d === depth) c.multiplyScalar(0.7); // bottom-most is darkest
            bx.push(x); by.push(-d + 0.5); bz.push(z); bc.push(c);
          }
        } else if (H >= 1) {
          // Hidden column: just the surface + the dirt block beneath it.
          bx.push(x); by.push(H - 0.5); bz.push(z); bc.push(topCol);
          if (H >= 2) {
            const c = jitterRGB(pick(PAL.dirt), 0.1);
            bx.push(x); by.push(H - 1.5); bz.push(z); bc.push(c);
          }
        }

        // Zero-height basin floor: a cap block whose top sits exactly at
        // y = 0 keeps carved lakebeds solid (no see-through holes).
        if (H === 0) {
          const c = topCol.clone().multiplyScalar(0.9);
          bx.push(x); by.push(-0.5); bz.push(z); bc.push(c);
        }
      }
    }

    const n = bx.length;
    if (!n) return null;

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s3 = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < n; i++) {
      v.set(bx[i], by[i], bz[i]);
      m4.compose(v, q, s3);
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, bc[i]);
    }

    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = 'terrain';
    mesh.userData.instanceCount = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    parent.add(mesh);
    return mesh;
  }

  /* ---------------- public API ---------------- */
  const api = {
    // constants
    R_ISLAND,
    H_BASE,
    SECTOR_CENTERS,

    // phase 1 modifiers
    pad,
    rectPad,
    sectorPad,
    bump,
    bumpAt,
    carve,
    sectorCarve,
    setWater,
    terraces,
    paintDisc,
    paintRect,
    paintSector,

    // phase 2/3
    bake,
    buildMeshes,

    // queries
    heightAt,
    isInside,
    biomeAt,
    sectorAngleAt,
    waterAt,
    onPath,
    surfaceAt,

    get baked() {
      return baked;
    },
  };

  return api;
}
