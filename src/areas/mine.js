import * as THREE from 'three';
import { rand, randInt, pick } from '../utils/rng.js';
import { PAL, jitterRGB } from '../utils/palette.js';
import { Voxels, box } from '../utils/voxels.js';
import { sectorPoint } from '../world/terrain.js';

/* =====================================================================
   SECTOR 2 / 5 — CRYSTAL & ORE MINE
   Wedge: +36 deg .. +108 deg (center 72 deg), radii 13..52.
   - Stepped quarry terraces climbing to the outer cliff face
   - Timber-framed tunnel mouth cut into a bench in the cliff
   - Seven emissive ore families in clustered veins & amethyst spires
   - Voxel rail line from the tunnel down to a bumper beside the shop
   - A shuttle of three ore carts (shared eased phase, loading pauses)
   - Prospector's outpost: cobble/timber shop, striped awning, smithy,
     glowing firebox, chimney smoke and lanterns along the path
   Static geometry: 10 instanced passes (1 opaque, 1 lantern, 1 ember,
   7 ore families). Carts/smoke are animated meshes.
   ===================================================================== */

const SECTOR = 'mine';
const SECTOR_DEG = 72;
const DEG = Math.PI / 180;

// Layout anchors (polar around the sector center ray).
const ANCHORS = {
  mouth: { r: 47.15, deg: 0 },      // tunnel portal face on the cliff bench
  chute: { r: 36.0, deg: -7.4 },    // ore-loading gantry over the rails
  bumper: { r: 31.6, deg: -9.6 },   // end-stop just outside the shop
  shop: { r: 26.2, deg: -15.5 },    // prospector's outpost & smithy
};

// Console-report anchors (handy for the integration pass).
const OUT = {
  mouth: sectorPoint(SECTOR, ANCHORS.mouth.r, ANCHORS.mouth.deg),
  chute: sectorPoint(SECTOR, ANCHORS.chute.r, ANCHORS.chute.deg),
  bumper: sectorPoint(SECTOR, ANCHORS.bumper.r, ANCHORS.bumper.deg),
  shop: sectorPoint(SECTOR, ANCHORS.shop.r, ANCHORS.shop.deg),
};

const SINC = Math.sin(SECTOR_DEG * DEG);
const COSC = Math.cos(SECTOR_DEG * DEG);

// palette entries can be a number or an array of variants
function one(v) {
  return Array.isArray(v) ? pick(v) : v;
}

// perpendicular distance from the sector-center path ray
function pathPerp(x, z) {
  return Math.abs(x * SINC - z * COSC);
}

// solid props must stay off the walkable path corridor
function onPathCorridor(x, z, margin = 1.15) {
  const r = Math.hypot(x, z);
  return r > 10.8 && r < 29.0 && pathPerp(x, z) < margin;
}

// ring/sector test (angles measured in degrees off the sector center)
function inWedge(x, z, rMin, rMax, aSpread) {
  const r = Math.hypot(x, z);
  if (r < rMin || r > rMax) return false;
  let d = Math.atan2(z, x) / DEG - SECTOR_DEG;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return Math.abs(d) <= aSpread;
}

function groundAt(terrain, x, z) {
  return terrain.heightAt(Math.round(x), Math.round(z));
}

// ---------------------------------------------------------------------
// PHASE 1 — terrain: quarry terraces, floor pads, tunnel bench
// ---------------------------------------------------------------------
export function planTerrain(terrain) {
  // Stepped quarry rings: 1-unit treads from H=3 at r=30 to H=12 at the
  // island rim. aSpread 30 deg keeps them clear of the two side edges.
  terrain.terraces({
    sectorId: SECTOR,
    r0: 30,
    r1: 52,
    aSpread: 30,
    steps: 9,
    topH: 12,
  });

  // Broad quarry floor / shop forecourt, all flat at H=3.
  terrain.sectorPad(SECTOR, 27, 34, 9.0, 3, 2);   // rails + chute + sorting lean-to
  terrain.sectorPad(SECTOR, 22, 32, 9.0, 3, 2);   // outpost + bumper apron

  // Flat bench cut into the cliff for the tunnel mouth (H=10).
  terrain.sectorPad(SECTOR, 43.4, 48.7, 4.8, 10, 1.1);

  // Surfaces: gravel floor, cobbled forecourt, slate bench.
  terrain.paintSector(SECTOR, 27, 34.1, 17, 'gravel');
  terrain.paintSector(SECTOR, 22, 26.8, 9, 'cobble');
  terrain.paintSector(SECTOR, 43.4, 48.8, 7, 'crackedSlate');
}

// ---------------------------------------------------------------------
// PHASE 2 — geometry + animation
// ---------------------------------------------------------------------
export function build(ctx) {
  const { world, terrain, anims } = ctx;

  // ---- instanced passes -------------------------------------------------
  const vox = new Voxels();     // ALL opaque static geometry (one draw call)
  const glow = new Voxels();    // lantern light boxes
  const ember = new Voxels();   // forge firebox

  const ORE = [
    { key: 'gold',     hex: PAL.oreGold,     int: 0.45, spire: false },
    { key: 'ruby',     hex: PAL.oreRuby,     int: 0.50, spire: false },
    { key: 'emerald',  hex: PAL.oreEmerald,  int: 0.45, spire: false },
    { key: 'sapphire', hex: PAL.oreSapphire, int: 0.50, spire: false },
    { key: 'amethyst', hex: PAL.oreAmethyst, int: 0.52, spire: true },
    { key: 'copper',   hex: PAL.oreCopper,   int: 0.38, spire: false },
    { key: 'diamond',  hex: PAL.oreDiamond,  int: 0.55, spire: false },
  ];
  for (const o of ORE) o.vox = new Voxels();

  // ---- small collectors -------------------------------------------------
  const addV = (x, y, z, c, sx = 1, sy = sx, sz = sx, amt = 0.08) =>
    vox.add(x, y, z, jitterRGB(one(c), amt), sx, sy, sz);

  const addGlow = (x, y, z, sx = 0.3, sy = 0.42, sz = 0.3) =>
    glow.add(x, y, z, jitterRGB(PAL.lanternGlow, 0.03), sx, sy, sz);

  const addEmber = (x, y, z, sx = 0.5, sy = 0.5, sz = 0.22) =>
    ember.add(x, y, z, jitterRGB(PAL.ember, 0.06), sx, sy, sz);

  const rockCol = () => one(pick([PAL.granite, PAL.granite, PAL.rockLight, PAL.rockLight, PAL.slateRock, PAL.basalt]));

  // =====================================================================
  // 1. RAIL TRACK — spline through the tunnel, down the quarry, to the shop
  // =====================================================================
  const TRACK = [
    [47.30, 0, 10.00],
    [46.20, 0, 10.00],
    [44.80, -0.3, 10.00],
    [43.60, -0.8, 9.94],
    [42.00, -2.2, 9.40],
    [39.50, -4.6, 8.35],
    [37.20, -6.9, 7.20],
    [35.20, -7.9, 6.20],
    [33.40, -8.4, 5.20],
    [32.30, -8.8, 4.30],
    [31.80, -9.3, 3.50],
    [31.60, -9.6, 3.05],
  ];
  const ctrl = TRACK.map(([r, d, y]) => {
    const p = sectorPoint(SECTOR, r, d);
    return new THREE.Vector3(p.x, y, p.z);
  });
  const trackCurve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const trackLen = trackCurve.getLength();

  const NS = Math.max(30, Math.ceil(trackLen / 0.44));
  const samples = [];
  for (let i = 0; i <= NS; i++) {
    const u = i / NS;
    const p = trackCurve.getPointAt(u);
    const t = trackCurve.getTangentAt(u).normalize();
    const g = groundAt(terrain, p.x, p.z);
    const y = Math.max(p.y, g + 0.06); // safety: never sink the railbed
    samples.push({ u, p: new THREE.Vector3(p.x, y, p.z), t, ground: g });
  }

  // interpolated track frame for the animated carts
  function trackAt(u) {
    const f = Math.min(0.999999, Math.max(0, u)) * NS;
    const i = Math.floor(f);
    const k = f - i;
    const a = samples[i];
    const b = samples[Math.min(NS, i + 1)];
    return {
      pos: a.p.clone().lerp(b.p, k),
      tan: a.t.clone().lerp(b.t, k).normalize(),
    };
  }

  function distToTrack(x, z) {
    let best = Infinity;
    for (let i = 0; i < samples.length; i += 2) {
      const dx = samples[i].p.x - x;
      const dz = samples[i].p.z - z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // rails, ties, ballast, timber trestles
  for (let i = 0; i <= NS; i++) {
    const s = samples[i];
    let hx = s.t.x, hz = s.t.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const px = -hz, pz = hx; // horizontal perpendicular

    // ballast only where the bed is on the ground
    if (i % 3 === 0 && s.p.y - s.ground < 0.45) {
      addV(s.p.x, s.p.y + 0.02, s.p.z, PAL.gravel, 1.04, 0.18, 1.04, 0.12);
    }
    // wooden sleepers (3 voxels wide, stacked into a tie)
    if (i % 2 === 0) {
      for (const o of [-0.55, 0, 0.55]) {
        addV(s.p.x + px * o, s.p.y + 0.10, s.p.z + pz * o, PAL.wagonWood, 0.34, 0.14, 0.34, 0.12);
      }
    }
    // twin iron rails
    for (const o of [-0.52, 0.52]) {
      addV(s.p.x + px * o, s.p.y + 0.26, s.p.z + pz * o, PAL.iron, 0.5, 0.16, 0.5, 0.06);
    }
    // light timber deck on the elevated stretches
    if (s.p.y - s.ground > 0.25) {
      addV(s.p.x, s.p.y - 0.06, s.p.z, PAL.fenceWood, 1.35, 0.14, 0.62, 0.1);
    }
  }

  // trestle bents under the elevated railbed
  for (let i = 2; i < NS - 1; i += 3) {
    const s = samples[i];
    const drop = s.p.y - s.ground;
    if (drop < 0.5) continue;
    let hx = s.t.x, hz = s.t.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const px = -hz, pz = hx;

    for (const o of [-0.72, 0.72]) {
      addV(s.p.x + px * o, s.ground + drop / 2, s.p.z + pz * o, PAL.wagonWood, 0.22, drop, 0.22, 0.10);
    }
    addV(s.p.x, s.ground + drop * 0.55, s.p.z, PAL.wagonWood, 1.5, 0.14, 0.14, 0.10);
    addV(s.p.x, s.p.y - 0.10, s.p.z, PAL.fenceWood, 1.55, 0.14, 0.22, 0.10);
    // taller bents get a diagonal brace
    if (drop > 1.6) {
      addV(s.p.x + px * 0.36, s.ground + drop * 0.72, s.p.z + pz * 0.36, PAL.wagonWood, 0.16, 0.16, 0.16, 0.10);
    }
    // short safety rail on the downhill (inner) side of the trestle
    if (i % 7 === 0 && drop > 0.9) {
      const side = (px * (s.p.x / (Math.hypot(s.p.x, s.p.z) || 1)) +
        pz * (s.p.z / (Math.hypot(s.p.x, s.p.z) || 1))) > 0 ? -1 : 1;
      const rx = s.p.x + px * 1.05 * side;
      const rz = s.p.z + pz * 1.05 * side;
      addV(rx, (s.ground + s.p.y) / 2 + 0.35, rz, PAL.fenceWood, 0.16, drop + 0.7, 0.16, 0.1);
      addV(s.p.x + px * 1.05 * side, s.p.y + 0.65, s.p.z + pz * 1.05 * side,
        PAL.fenceWood, 0.4, 0.12, 0.4, 0.1);
    }
  }

  // bumper stop just beyond the curve start (the track ends at u = 0)
  {
    const s0 = samples[0];
    let hx = s0.t.x, hz = s0.t.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const px = -hz, pz = hx;
    const bx = s0.p.x - hx * 0.88;
    const bz = s0.p.z - hz * 0.88;
    const by = s0.p.y;
    for (const o of [-0.8, 0.8]) {
      addV(bx + px * o, by + 0.55, bz + pz * o, PAL.wagonWood, 0.24, 1.1, 0.24, 0.1);
    }
    addV(bx, by + 1.0, bz, PAL.wagonWood, 1.95, 0.28, 0.34, 0.1);
    addV(bx, by + 0.52, bz, PAL.iron, 1.1, 0.5, 0.16, 0.06);
    addV(bx, by + 0.2, bz, PAL.stoneDark, 1.4, 0.26, 0.7, 0.08);
  }

  // =====================================================================
  // 2. MINE MOUTH — timber portal set in the cliff bench
  // =====================================================================
  const mouthP = sectorPoint(SECTOR, ANCHORS.mouth.r, ANCHORS.mouth.deg);
  const mouthGround = groundAt(terrain, mouthP.x, mouthP.z);
  const outDx = Math.cos(SECTOR_DEG * DEG);
  const outDz = Math.sin(SECTOR_DEG * DEG);
  const portalTh = Math.atan2(outDx, outDz);
  const cth = Math.cos(portalTh);
  const sth = Math.sin(portalTh);

  const portal = new THREE.Group();
  portal.position.set(mouthP.x, mouthGround, mouthP.z);
  portal.rotation.y = portalTh;
  world.add(portal);

  function portalToWorld(lx, ly, lz) {
    return {
      x: mouthP.x + lx * cth + lz * sth,
      y: mouthGround + ly,
      z: mouthP.z - lx * sth + lz * cth,
    };
  }

  {
    const pv = new Voxels();
    const timber = PAL.honeyTimber;
    const dark = PAL.doorWood;

    // dark tunnel curtain (sits just inside the frame)
    pv.add(0, 1.85, 0.55, new THREE.Color(0x14110e), 3.5, 3.72, 0.45);

    // frame posts + double lintel
    for (const sx of [-1.95, 1.95]) {
      pv.add(sx, 2.05, 0.05, jitterRGB(one(timber), 0.08), 0.38, 4.2, 0.55);
      pv.add(sx, 0.55, -0.12, jitterRGB(one(dark), 0.08), 0.5, 1.1, 0.3); // foot block
    }
    pv.add(0, 4.02, 0.06, jitterRGB(one(dark), 0.07), 4.7, 0.42, 0.58);
    pv.add(0, 4.44, 0.02, jitterRGB(one(timber), 0.07), 5.25, 0.34, 0.62);

    // stepped braces (small voxels forming diagonals)
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const f = k / 5;
        pv.add(sx * (1.95 - 0.72 * f), 0.85 + 2.75 * f, -0.2,
          jitterRGB(one(dark), 0.08), 0.2, 0.2, 0.24);
      }
    }

    // shed roof sloping away from the cliff
    pv.add(0, 4.70, -0.55, jitterRGB(one(PAL.roofCedar), 0.08), 5.7, 0.26, 1.7);
    pv.add(0, 5.02, 0.55, jitterRGB(one(PAL.roofCedar), 0.08), 5.7, 0.28, 1.5);
    pv.add(0, 5.34, 1.55, jitterRGB(one(PAL.slateRock), 0.10), 5.6, 0.32, 1.3);
    pv.add(0, 5.62, 2.35, jitterRGB(one(PAL.slateRock), 0.10), 5.4, 0.42, 1.1);

    // rock buttresses flanking the opening
    for (const sx of [-1, 1]) {
      for (let a = 2.15; a <= 4.55; a += 0.55) {
        for (let y = 0.35; y <= 4.4; y += 0.72) {
          const inset = y > 3.4 ? 0.45 : 0;
          pv.add(sx * (a + rand(-0.06, 0.06)), y, 0.95 + rand(0, 0.85) + inset,
            jitterRGB(rockCol(), 0.12), 0.64, 0.78, 0.95);
        }
      }
    }
    // rock crown above the lintel
    for (let a = -3.3; a <= 3.3; a += 0.66) {
      for (let y = 4.7; y <= 6.1; y += 0.62) {
        if (Math.abs(a) < 1.3 && y < 5.35) continue;
        pv.add(a + rand(-0.05, 0.05), y, 1.05 + rand(0, 0.7),
          jitterRGB(rockCol(), 0.12), 0.72, 0.7, 0.95);
      }
    }

    // hanging lanterns on the posts (glow pass is world-space)
    for (const sx of [-1.82, 1.82]) {
      pv.add(sx, 3.42, -0.34, jitterRGB(PAL.ironDark, 0.05), 0.5, 0.08, 0.5);
      pv.add(sx, 3.12, -0.34, jitterRGB(PAL.ironDark, 0.05), 0.12, 0.5, 0.12);
      const wp = portalToWorld(sx, 2.95, -0.48);
      addGlow(wp.x, wp.y, wp.z, 0.3, 0.44, 0.3);
      pv.add(sx, 2.7, -0.48, jitterRGB(PAL.ironDark, 0.05), 0.34, 0.08, 0.34);
    }

    // weathered plank sign above the mouth
    pv.add(0, 4.62, -0.72, jitterRGB(PAL.doorWood, 0.06), 2.5, 0.6, 0.12);
    for (let k = 0; k < 5; k++) {
      pv.add(-0.96 + k * 0.48, 4.62, -0.8, jitterRGB(one(PAL.brass), 0.05), 0.18, 0.26, 0.06);
    }

    // spare timber stacked on the bench (both flanks)
    for (let k = 0; k < 3; k++) {
      pv.add(3.15 + k * 0.28, 0.18, -1.1, jitterRGB(one(PAL.trunk), 0.1), 0.26, 0.26, 1.6);
      pv.add(-3.25 - k * 0.26, 0.18, -1.0, jitterRGB(one(PAL.trunk), 0.1), 0.26, 0.26, 1.5);
    }
    // ore sacks waiting at the portal
    for (let k = 0; k < 4; k++) {
      pv.add(-2.55 + rand(-0.2, 0.2), 0.3, -0.85 + rand(-0.2, 0.2),
        jitterRGB(PAL.canvasCream, 0.08), 0.5, 0.52, 0.5);
    }
    // guard fence along the bench rim, gap left for the rails
    for (const sx of [-1, 1]) {
      for (let a = 1.5; a <= 4.4; a += 0.72) {
        pv.add(sx * a, 0.56, -3.62, jitterRGB(PAL.fenceWood, 0.1), 0.16, 1.15, 0.16);
      }
      pv.add(sx * 2.95, 1.02, -3.62, jitterRGB(PAL.fenceWood, 0.1), 3.1, 0.12, 0.14);
      pv.add(sx * 2.95, 0.62, -3.62, jitterRGB(PAL.fenceWood, 0.1), 3.1, 0.1, 0.12);
    }
    // hand winch on the bench
    for (const sx of [-1, 1]) {
      pv.add(-3.35 + sx * 0.55, 0.8, -2.25, jitterRGB(one(timber), 0.08), 0.18, 1.6, 0.18);
    }
    pv.add(-3.35, 1.55, -2.25, jitterRGB(PAL.ironDark, 0.05), 1.3, 0.16, 0.16);
    pv.add(-3.35, 1.55, -2.25, jitterRGB(one(PAL.brass), 0.05), 0.5, 0.38, 0.38);
    pv.add(-3.95, 1.3, -2.25, jitterRGB(one(timber), 0.08), 0.1, 0.62, 0.1);
    pv.add(-3.95, 1.6, -2.55, jitterRGB(one(timber), 0.08), 0.1, 0.1, 0.55);

    pv.build(portal, { name: 'mine-portal' });
  }

  // ore crystals at the foot of the portal buttresses
  {
    const mo = [
      [2.65, -0.2, 0],
      [-2.85, -0.35, 3],
      [3.55, -0.55, 4],
      [-3.45, -0.5, 6],
    ];
    for (const [lx, lz, fi] of mo) {
      const fam = ORE[fi];
      const s = rand(0.28, 0.42);
      const wp = portalToWorld(lx, 0.06 + s * 0.5, lz);
      fam.vox.add(wp.x, wp.y, wp.z, jitterRGB(fam.hex, 0.08), s, s * 1.4, s);
      const wp2 = portalToWorld(lx + 0.24, 0.06 + s * 0.3, lz - 0.12);
      fam.vox.add(wp2.x, wp2.y, wp2.z, jitterRGB(fam.hex, 0.1), s * 0.58, s * 0.8, s * 0.58);
    }
  }

  // =====================================================================
  // 3. PROSPECTOR'S OUTPOST & SMITHY
  // =====================================================================
  const shopP = sectorPoint(SECTOR, ANCHORS.shop.r, ANCHORS.shop.deg);
  const shopY = groundAt(terrain, shopP.x, shopP.z);
  const pathRef = sectorPoint(SECTOR, ANCHORS.shop.r, 0);
  let fx = pathRef.x - shopP.x;
  let fz = pathRef.z - shopP.z;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl; fz /= fl;
  const shopTh = Math.atan2(fx, fz);
  const shopC = Math.cos(shopTh);
  const shopS = Math.sin(shopTh);

  const shop = new THREE.Group();
  shop.position.set(shopP.x, shopY, shopP.z);
  shop.rotation.y = shopTh;
  world.add(shop);

  // shop-local -> world
  function shopToWorld(lx, ly, lz) {
    return {
      x: shopP.x + lx * shopC + lz * shopS,
      y: shopY + ly,
      z: shopP.z - lx * shopS + lz * shopC,
    };
  }

  const SW = 3.2;  // half width
  const SD = 2.4;  // half depth
  let forgeTop = null;

  {
    const sv = new Voxels();
    const timber = PAL.honeyTimber;

    // plinth / deck / soft ground skirt
    sv.add(0, 0.28, 0, jitterRGB(one(PAL.cobble), 0.08), 7.0, 0.56, 5.3);
    sv.add(0, 0.60, 0, jitterRGB(one(PAL.wagonWood), 0.08), 6.85, 0.14, 5.15);
    sv.add(0, 0.42, 3.05, jitterRGB(one(PAL.stone), 0.08), 2.3, 0.28, 0.7);
    sv.add(0, 0.22, 3.55, jitterRGB(one(PAL.stoneDark), 0.08), 2.7, 0.24, 0.6);

    // cobble lower walls (blocky, back + both sides)
    const cob = [PAL.cobble, PAL.stone, PAL.brick];
    for (let x = -SW + 0.3; x <= SW - 0.29; x += 0.6) {
      for (const y of [0.98, 1.6]) {
        sv.add(x, y, -SD, jitterRGB(one(pick(cob)), 0.1), 0.58, 0.62, 0.36);
      }
    }
    for (const sx of [-SW, SW]) {
      for (let z = -SD + 0.3; z <= SD - 0.29; z += 0.6) {
        for (const y of [0.98, 1.6]) {
          sv.add(sx, y, z, jitterRGB(one(pick(cob)), 0.1), 0.36, 0.62, 0.58);
        }
      }
    }

    // plaster / timber upper walls
    sv.add(0, 2.65, -SD, jitterRGB(one(PAL.stuccoCream), 0.04), 6.5, 1.45, 0.22);
    sv.add(-SW, 2.65, 0, jitterRGB(one(PAL.stuccoCream), 0.04), 0.22, 1.45, 4.9);
    sv.add(SW, 2.65, 0, jitterRGB(one(PAL.stuccoCream), 0.04), 0.22, 1.45, 4.9);

    // frame: corner posts, mid studs, horizontal beams
    for (const sx of [-SW, SW]) {
      for (const sz of [-SD, SD]) {
        sv.add(sx, 1.95, sz, jitterRGB(one(timber), 0.07), 0.34, 3.1, 0.34);
      }
    }
    for (const sx of [-1.05, 1.05]) {
      sv.add(sx, 2.65, -SD, jitterRGB(one(PAL.doorWood), 0.07), 0.24, 1.5, 0.3);
    }
    for (const sz of [-1.2, 0.9]) {
      sv.add(-SW, 2.65, sz, jitterRGB(one(PAL.doorWood), 0.07), 0.3, 1.5, 0.24);
      sv.add(SW, 2.65, sz, jitterRGB(one(PAL.doorWood), 0.07), 0.3, 1.5, 0.24);
    }
    sv.add(0, 1.95, -SD, jitterRGB(one(timber), 0.07), 6.7, 0.24, 0.32);
    sv.add(-SW, 1.95, 0, jitterRGB(one(timber), 0.07), 0.32, 0.24, 4.95);
    sv.add(SW, 1.95, 0, jitterRGB(one(timber), 0.07), 0.32, 0.24, 4.95);
    sv.add(0, 3.38, -SD, jitterRGB(one(timber), 0.06), 6.75, 0.28, 0.36);
    sv.add(0, 3.38, SD, jitterRGB(one(timber), 0.06), 6.75, 0.28, 0.36);

    // stepped cedar roof
    sv.add(0, 3.64, 0, jitterRGB(one(PAL.roofCedar), 0.08), 7.5, 0.3, 5.7);
    sv.add(0, 3.98, -0.1, jitterRGB(one(PAL.roofCedar), 0.08), 6.2, 0.3, 4.3);
    sv.add(0, 4.28, -0.2, jitterRGB(one(PAL.roofCedar), 0.08), 4.4, 0.28, 2.8);
    sv.add(0, 4.52, -0.25, jitterRGB(one(PAL.roofCedar), 0.08), 2.4, 0.24, 1.4);

    // red & cream striped canvas awning across the open front
    let stripe = 0;
    for (let x = -3.3; x <= 3.3; x += 0.82) {
      const c = (stripe++ % 2 === 0) ? PAL.canvasRed : PAL.canvasCream;
      sv.add(x, 3.36, 2.92, jitterRGB(c, 0.05), 0.8, 0.12, 1.05);
      sv.add(x, 3.08, 3.82, jitterRGB(c, 0.05), 0.8, 0.12, 0.95);
      sv.add(x, 2.84, 4.28, jitterRGB(c, 0.05), 0.8, 0.36, 0.1);
    }
    // awning poles
    for (const sx of [-3.4, 3.4]) {
      sv.add(sx, 1.5, 4.2, jitterRGB(PAL.fenceWood, 0.08), 0.16, 3.0, 0.16);
      sv.add(sx, 2.96, 3.9, jitterRGB(PAL.fenceWood, 0.08), 0.14, 0.14, 0.9);
    }

    // open front counter + top
    sv.add(0, 0.74, 2.08, jitterRGB(one(PAL.wagonWood), 0.08), 5.0, 0.78, 0.55);
    sv.add(0, 1.16, 2.12, jitterRGB(one(PAL.fenceWood), 0.08), 5.3, 0.14, 0.82);
    sv.add(0, 0.34, 1.86, jitterRGB(PAL.doorWood, 0.08), 4.5, 0.08, 0.5);
    // counter front slats
    for (let x = -2.2; x <= 2.2; x += 0.55) {
      sv.add(x, 0.74, 2.37, jitterRGB(PAL.fenceWood, 0.1), 0.12, 0.7, 0.06);
    }

    // warm lanterns on the front posts
    for (const sx of [-3.36, 3.36]) {
      sv.add(sx, 1.4, 2.92, jitterRGB(PAL.fenceWood, 0.08), 0.16, 2.8, 0.16);
      sv.add(sx, 2.82, 2.92, jitterRGB(PAL.ironDark, 0.05), 0.5, 0.08, 0.5);
      const wp = shopToWorld(sx, 2.56, 2.92);
      addGlow(wp.x, wp.y, wp.z, 0.3, 0.44, 0.3);
    }
    // two more lanterns hanging beneath the awning
    for (const sx of [-1.9, 1.9]) {
      const wp = shopToWorld(sx, 2.95, 3.1);
      addGlow(wp.x, wp.y, wp.z, 0.26, 0.38, 0.26);
      sv.add(sx, 3.24, 3.1, jitterRGB(PAL.ironDark, 0.05), 0.07, 0.24, 0.07);
      sv.add(sx, 3.12, 3.1, jitterRGB(PAL.ironDark, 0.05), 0.3, 0.07, 0.3);
    }

    // front wall stubs frame the open shopfront
    for (const sx of [-1, 1]) {
      const mx = sx * 2.86;
      for (const y of [0.98, 1.6, 2.22]) {
        sv.add(mx, y, SD, jitterRGB(one(pick(cob)), 0.1), 0.66, 0.62, 0.34);
      }
      sv.add(mx, 2.86, SD, jitterRGB(one(timber), 0.07), 0.7, 0.7, 0.34);
    }

    // sign board above the counter
    sv.add(0, 2.98, 2.32, jitterRGB(PAL.doorWood, 0.06), 2.5, 0.55, 0.14);
    for (let k = 0; k < 4; k++) {
      sv.add(-0.78 + k * 0.52, 2.98, 2.22, jitterRGB(one(PAL.brass), 0.05), 0.2, 0.24, 0.06);
    }

    // ---- smithy: brick forge + chimney ----
    const fgx = 4.4;
    const fgz = -1.2;
    sv.add(fgx, 0.16, fgz, jitterRGB(one(PAL.cobble), 0.1), 2.2, 0.32, 2.4);
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        for (const y of [0.62, 1.24]) {
          sv.add(fgx + gx * 0.64, y, fgz + gz * 0.64,
            jitterRGB(one(PAL.brick), 0.12), 0.62, 0.6, 0.62);
        }
      }
    }
    sv.add(fgx, 1.86, fgz, jitterRGB(one(PAL.stoneDark), 0.08), 2.1, 0.26, 2.05);
    // chimney
    sv.add(fgx, 2.52, fgz - 0.5, jitterRGB(one(PAL.stone), 0.1), 1.15, 1.1, 1.05);
    sv.add(fgx, 3.5, fgz - 0.5, jitterRGB(one(PAL.stone), 0.1), 1.0, 0.95, 0.92);
    sv.add(fgx, 4.42, fgz - 0.5, jitterRGB(one(PAL.stone), 0.1), 0.86, 0.9, 0.82);
    sv.add(fgx, 5.2, fgz - 0.5, jitterRGB(one(PAL.stoneDark), 0.1), 0.72, 0.7, 0.7);
    sv.add(fgx, 5.62, fgz - 0.5, jitterRGB(PAL.ironDark, 0.05), 0.92, 0.16, 0.92);
    forgeTop = shopToWorld(fgx, 5.78, fgz - 0.5);
    // firebox set into the front face: dark recess + ember pass + iron surround
    sv.add(fgx, 0.92, fgz + 0.92, new THREE.Color(0x1b120c), 1.5, 1.1, 0.14);
    const fe = shopToWorld(fgx, 0.86, fgz + 1.02);
    addEmber(fe.x, fe.y, fe.z, 1.05, 0.78, 0.14);
    sv.add(fgx, 1.54, fgz + 0.98, jitterRGB(PAL.ironDark, 0.05), 1.5, 0.14, 0.16);
    sv.add(fgx, 0.3, fgz + 0.98, jitterRGB(PAL.ironDark, 0.05), 1.5, 0.14, 0.16);
    // glowing coals spilling onto the apron
    for (let k = 0; k < 5; k++) {
      const ce = shopToWorld(fgx + rand(-0.6, 0.6), 0.12, fgz + 1.3 + rand(0, 0.35));
      addEmber(ce.x, ce.y, ce.z, rand(0.12, 0.22), 0.1, rand(0.12, 0.2));
    }

    // anvil
    sv.add(2.15, 0.94, 1.05, jitterRGB(PAL.ironDark, 0.05), 0.46, 0.62, 0.46);
    sv.add(2.15, 1.3, 1.02, jitterRGB(one(PAL.iron), 0.05), 1.0, 0.26, 0.5);
    sv.add(2.62, 1.3, 1.02, jitterRGB(one(PAL.iron), 0.05), 0.24, 0.14, 0.2);

    // tool rack hung on the left front stub
    sv.add(-2.86, 2.2, 2.6, jitterRGB(PAL.doorWood, 0.06), 1.15, 1.05, 0.1);
    for (let k = 0; k < 3; k++) {
      const hx2 = -3.14 + k * 0.31;
      sv.add(hx2, 1.88, 2.68, jitterRGB(PAL.fenceWood, 0.1), 0.09, 1.25, 0.09);
      if (k === 2) {
        sv.add(hx2, 1.32, 2.68, jitterRGB(one(PAL.iron), 0.06), 0.26, 0.34, 0.08);
      } else {
        sv.add(hx2, 2.46, 2.68, jitterRGB(one(PAL.iron), 0.06), 0.58, 0.1, 0.1);
        sv.add(hx2 - 0.26, 2.36, 2.68, jitterRGB(one(PAL.iron), 0.06), 0.1, 0.18, 0.1);
        sv.add(hx2 + 0.26, 2.36, 2.68, jitterRGB(one(PAL.iron), 0.06), 0.1, 0.18, 0.1);
      }
    }

    // stacked crates beside the shop
    const crateAt = (cx, cy, cz) => {
      sv.add(cx, cy, cz, jitterRGB(one(PAL.wagonWood), 0.1), 0.95, 0.9, 0.95);
      sv.add(cx, cy + 0.34, cz, jitterRGB(PAL.fenceWood, 0.1), 0.98, 0.1, 0.98);
      sv.add(cx, cy - 0.34, cz, jitterRGB(PAL.fenceWood, 0.1), 0.98, 0.1, 0.98);
      sv.add(cx, cy, cz, jitterRGB(PAL.doorWood, 0.1), 0.14, 0.9, 0.98);
    };
    crateAt(-4.0, 0.45, 0.3);
    crateAt(-4.0, 1.36, 0.28);
    crateAt(-4.05, 0.45, 1.4);
    crateAt(-3.95, 0.45, -0.85);
    // spare barrels / timber pile
    for (let k = 0; k < 3; k++) {
      sv.add(-4.5 + k * 0.34, 0.15, 2.0 + rand(-0.1, 0.1),
        jitterRGB(one(PAL.trunk), 0.1), 0.3, 0.3, 1.2);
    }

    // little cobble path / apron in front of the shop
    for (let x = -3.0; x <= 3.0; x += 0.62) {
      sv.add(x, 0.06, 2.85 + rand(-0.1, 0.1), jitterRGB(one(PAL.cobble), 0.12), 0.55, 0.16, 0.55);
    }

    sv.build(shop, { name: 'mine-outpost' });
  }

  // ore samples displayed along the shop counter (emissive passes)
  {
    const sampleFams = [0, 1, 2, 3, 5, 4, 6];
    for (let i = 0; i < sampleFams.length; i++) {
      const fam = ORE[sampleFams[i]];
      const wp = shopToWorld(-2.1 + i * 0.7, 1.33, 2.12);
      const s = 0.21;
      fam.vox.add(wp.x, wp.y, wp.z, jitterRGB(fam.hex, 0.06), s, s * 1.2, s);
      fam.vox.add(wp.x - 0.07, wp.y - 0.12, wp.z + 0.08,
        jitterRGB(fam.hex, 0.1), s * 0.7, s * 0.8, s * 0.7);
    }
  }

  // sorted ore heaps & spare sleepers around the outpost
  {
    const heaps = [
      [2.9, 3.0, 0], [-2.2, 3.1, 1], [4.9, 1.4, 5], [-4.9, 2.7, 2], [1.2, 3.4, 6],
    ];
    for (const [hx, hz, fi] of heaps) {
      const wp = shopToWorld(hx, 0, hz);
      if (onPathCorridor(wp.x, wp.z, 1.2)) continue;
      if (distToTrack(wp.x, wp.z) < 1.7) continue;
      const gy = groundAt(terrain, wp.x, wp.z);
      for (let k = 0; k < 10; k++) {
        const fam = ORE[fi];
        const sc = rand(0.22, 0.42);
        fam.vox.add(wp.x + rand(-0.6, 0.6), gy + sc * 0.4 + rand(0, 0.3),
          wp.z + rand(-0.6, 0.6), jitterRGB(fam.hex, 0.12), sc, sc * 0.9, sc);
      }
      // rock base under each heap
      for (let k = 0; k < 3; k++) {
        const sc = rand(0.4, 0.7);
        addV(wp.x + rand(-0.5, 0.5), gy + sc * 0.3, wp.z + rand(-0.5, 0.5),
          rockCol(), sc, sc * 0.6, sc, 0.14);
      }
    }
    // stack of spare sleepers by the chute
    const sp = sectorPoint(SECTOR, 34.9, -4.4);
    if (terrain.isInside(sp.x, sp.z)) {
      const gy = groundAt(terrain, sp.x, sp.z);
      if (distToTrack(sp.x, sp.z) > 1.8) {
        for (let k = 0; k < 6; k++) {
          addV(sp.x, gy + 0.1 + k * 0.13, sp.z + (k % 2) * 0.12,
            PAL.wagonWood, 1.5, 0.14, 0.34, 0.12);
        }
      }
    }
  }

  // chimney smoke puffs (animated translucent meshes, registered via anims)
  const smokeBase = forgeTop || shopToWorld(3.9, 4.8, -0.9);
  const smoke = [];
  for (let i = 0; i < 5; i++) {
    const m = box(0.5, 0.5, 0.5, smokeBase.x, smokeBase.y, smokeBase.z, PAL.smoke, {
      opacity: 0.5, transparent: true, cast: false,
    });
    m.material.depthWrite = false;
    world.add(m);
    smoke.push(m);
  }

  // =====================================================================
  // 4. ORE-LOADING GANTRY over the rails (near r=36)
  // =====================================================================
  {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const r = Math.hypot(samples[i].p.x, samples[i].p.z);
      const d = Math.abs(r - ANCHORS.chute.r);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    const s = samples[bestI];
    let hx = s.t.x, hz = s.t.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const px = -hz, pz = hx;
    const g = groundAt(terrain, s.p.x, s.p.z);

    // four posts + top beams
    for (const o of [-1.55, 1.55]) {
      for (const back of [-0.55, 0.55]) {
        const x = s.p.x + px * o + hx * back;
        const z = s.p.z + pz * o + hz * back;
        addV(x, (g + s.p.y + 2.45) / 2, z, PAL.wagonWood, 0.24, s.p.y + 2.45 - g, 0.24, 0.1);
      }
    }
    for (const back of [-0.55, 0.55]) {
      for (let o = -1.55; o <= 1.55; o += 0.42) {
        addV(s.p.x + px * o + hx * back, s.p.y + 2.5, s.p.z + pz * o + hz * back,
          PAL.fenceWood, 0.46, 0.2, 0.46, 0.1);
      }
    }
    // hopper with ore, feeding a short chute to the carts
    addV(s.p.x + px * 0.9, s.p.y + 2.15, s.p.z + pz * 0.9, PAL.wagonWood, 1.05, 0.75, 1.05, 0.1);
    addV(s.p.x + px * 0.9, s.p.y + 2.55, s.p.z + pz * 0.9, PAL.doorWood, 1.15, 0.12, 1.15, 0.08);
    for (let k = 0; k < 5; k++) {
      const fam = ORE[pick([0, 1, 5, 6])];
      const o = rand(0.45, 1.35);
      fam.vox.add(
        s.p.x + px * o + hx * rand(-0.3, 0.3),
        s.p.y + 2.62 + rand(0, 0.15),
        s.p.z + pz * o + hz * rand(-0.3, 0.3),
        jitterRGB(fam.hex, 0.1), rand(0.2, 0.32), rand(0.2, 0.3), rand(0.2, 0.32));
    }
    // stepped chute planks sloping toward the track (clear of the cart loads)
    for (let k = 0; k < 4; k++) {
      const o = 0.72 - k * 0.22;
      addV(s.p.x + px * o, s.p.y + 2.16 - k * 0.12, s.p.z + pz * o,
        PAL.fenceWood, 0.55, 0.12, 0.55, 0.1);
    }
    // spilled ore pile at the foot of the gantry
    for (let k = 0; k < 8; k++) {
      const fam = ORE[pick([0, 1, 5, 6])];
      const o = rand(1.7, 2.6);
      const sc = rand(0.24, 0.42);
      fam.vox.add(
        s.p.x + px * o + hx * rand(-0.5, 0.5),
        g + sc * 0.22,
        s.p.z + pz * o + hz * rand(-0.5, 0.5),
        jitterRGB(fam.hex, 0.12), sc, sc * 0.9, sc);
    }
  }

  // =====================================================================
  // 5. PATH LAMPS (beside the walkway, never blocking it)
  // =====================================================================
  {
    const tanX = -Math.sin(SECTOR_DEG * DEG);
    const tanZ = Math.cos(SECTOR_DEG * DEG);
    for (const [r, side] of [[14.6, -1], [16.5, 1], [20.5, -1], [24.5, 1], [27.2, 1]]) {
      const base = sectorPoint(SECTOR, r, 0);
      const x = base.x + tanX * 2.5 * side;
      const z = base.z + tanZ * 2.5 * side;
      if (!terrain.isInside(x, z)) continue;
      const gy = groundAt(terrain, x, z);
      addV(x, gy + 1.15, z, PAL.fenceWood, 0.18, 2.3, 0.18, 0.1);
      addV(x, gy + 2.36, z, PAL.ironDark, 0.5, 0.1, 0.5, 0.05);
      addV(x, gy + 2.5, z, PAL.ironDark, 0.12, 0.18, 0.12, 0.05);
      addGlow(x, gy + 2.14, z, 0.32, 0.46, 0.32);
      // small stone footing
      addV(x, gy + 0.1, z, PAL.stoneDark, 0.42, 0.22, 0.42, 0.1);
    }
  }

  // =====================================================================
  // 6. QUARRY DRESSING — terrace rock accents, rubble, boulders
  // =====================================================================
  {
    // riser / tread accents that reveal layered rock colour
    for (let wx = -18; wx <= 44; wx++) {
      for (let wz = 0; wz <= 52; wz++) {
        if (!inWedge(wx, wz, 30.5, 51.3, 29)) continue;
        if (!terrain.isInside(wx, wz)) continue;
        if (onPathCorridor(wx, wz, 1.3)) continue;
        if (Math.hypot(wx - mouthP.x, wz - mouthP.z) < 4.0) continue;
        if (distToTrack(wx, wz) < 1.3) continue;
        const rr = Math.hypot(wx, wz);
        const ux = wx / rr;
        const uz = wz / rr;
        const H = terrain.heightAt(wx, wz);
        const H2 = terrain.heightAt(Math.round(wx + ux * 1.6), Math.round(wz + uz * 1.6));

        if (H2 > H) {
          if (rand(1) < 0.50) {
            // hug the riser face with a chunky, partially embedded block
            const sc = rand(0.48, 0.86);
            addV(wx + ux * 0.34, H + sc * 0.42, wz + uz * 0.34, rockCol(), sc, sc, sc, 0.13);
            if (rand(1) < 0.30) {
              const sc2 = sc * rand(0.55, 0.8);
              addV(wx + ux * 0.26, H + sc * 1.12, wz + uz * 0.26, rockCol(), sc2, sc2, sc2, 0.13);
            }
            // darker strata fleck on the riser
            if (rand(1) < 0.18) {
              addV(wx + ux * 0.42, H + rand(0.15, 0.45), wz + uz * 0.42,
                PAL.slateRock, 0.4, 0.22, 0.4, 0.16);
            }
            // talus at the foot of the riser
            if (rand(1) < 0.30) {
              const ts = sc * rand(0.45, 0.75);
              addV(wx - ux * 0.3, H + ts * 0.35, wz - uz * 0.3, rockCol(),
                ts, ts * 0.8, ts, 0.15);
            }
          }
        } else if (rand(1) < 0.18) {
          // flat tread pebble / slab (partially embedded)
          const sc = rand(0.5, 0.9);
          addV(wx + rand(-0.18, 0.18), H + 0.12, wz + rand(-0.18, 0.18), rockCol(),
            sc, rand(0.22, 0.4), sc, 0.13);
        }
      }
    }

    // gravel scatter on the quarry floor / shop apron
    for (let k = 0; k < 240; k++) {
      const r = rand(27.5, 34);
      const d = rand(-24, 24);
      const p = sectorPoint(SECTOR, r, d);
      if (!terrain.isInside(p.x, p.z)) continue;
      if (onPathCorridor(p.x, p.z, 1.3)) continue;
      if (distToTrack(p.x, p.z) < 1.0) continue;
      const H = groundAt(terrain, p.x, p.z);
      const sc = rand(0.2, 0.5);
      addV(p.x, H + sc * 0.2, p.z, pick([PAL.gravel, PAL.slateRock, PAL.cobble]),
        sc, sc * 0.5, sc, 0.14);
    }

    // chunky boulders on terraces and the floor
    const boulder = (cx, cz) => {
      const H = groundAt(terrain, cx, cz);
      if (H < 3) return;
      const n = randInt(3, 6);
      const s = rand(0.8, 1.35);
      for (let i = 0; i < n; i++) {
        const sc = s * rand(0.55, 1.05) * (1 - i * 0.12);
        const ox = rand(-0.55, 0.55) * s;
        const oz = rand(-0.55, 0.55) * s;
        const cy = H + sc * 0.42 + i * 0.38 * s;
        addV(cx + ox, cy, cz + oz, rockCol(), sc, sc * rand(0.8, 1.2), sc, 0.13);
      }
      // some boulders carry a small ore cluster
      if (rand(1) < 0.22) {
        const fam = pick(ORE);
        for (let k = 0; k < 3; k++) {
          const s2 = rand(0.22, 0.36);
          fam.vox.add(
            cx + rand(-0.35, 0.35),
            H + rand(0.55, 1.15),
            cz + rand(-0.35, 0.35),
            jitterRGB(fam.hex, 0.1), s2, s2 * 1.2, s2);
        }
      }
    };

    let placed = 0;
    for (let i = 0; i < 220 && placed < 55; i++) {
      const r = rand(31.5, 50.2);
      const d = rand(-27.5, 27.5);
      const p = sectorPoint(SECTOR, r, d);
      if (!terrain.isInside(p.x, p.z)) continue;
      if (distToTrack(p.x, p.z) < 2.2) continue;
      if (Math.hypot(p.x - mouthP.x, p.z - mouthP.z) < 4.2) continue;
      if (Math.hypot(p.x - shopP.x, p.z - shopP.z) < 5.0) continue;
      boulder(p.x, p.z);
      placed++;
    }

    // rugged outcrops along the crest of the outer cliff
    for (let a = -28.5; a <= 28.5; a += 1.15) {
      const r = rand(50.2, 51.2);
      const p = sectorPoint(SECTOR, r, a);
      if (!terrain.isInside(p.x, p.z)) continue;
      const H = groundAt(terrain, p.x, p.z);
      for (let k = 0; k < 2; k++) {
        const sc = rand(0.6, 1.15);
        addV(p.x + rand(-0.4, 0.4), H + sc * 0.3, p.z + rand(-0.4, 0.4),
          rockCol(), sc, sc * rand(0.7, 1.1), sc, 0.14);
      }
    }

    // scree fans at the foot of the terraces
    for (let k = 0; k < 42; k++) {
      const r = rand(32, 49.5);
      const d = rand(-28, 28);
      const p = sectorPoint(SECTOR, r, d);
      if (!terrain.isInside(p.x, p.z)) continue;
      if (distToTrack(p.x, p.z) < 1.6) continue;
      if (onPathCorridor(p.x, p.z, 1.3)) continue;
      if (Math.hypot(p.x - mouthP.x, p.z - mouthP.z) < 4.2) continue;
      const H = groundAt(terrain, p.x, p.z);
      const n = randInt(9, 15);
      for (let j = 0; j < n; j++) {
        const sc = rand(0.2, 0.55);
        addV(p.x + rand(-1.2, 1.2), H + sc * 0.25, p.z + rand(-1.2, 1.2),
          rockCol(), sc, sc * rand(0.5, 0.9), sc, 0.15);
      }
    }

    // timber maintenance stair climbing the eastern quarry wall
    {
      const tanX = -Math.sin(SECTOR_DEG * DEG);
      const tanZ = Math.cos(SECTOR_DEG * DEG);
      for (let r = 32.0; r <= 49.5; r += 1.15) {
        const base = sectorPoint(SECTOR, r, 26.5);
        if (!terrain.isInside(base.x, base.z)) continue;
        const H = groundAt(terrain, base.x, base.z);
        addV(base.x, H + 0.09, base.z, PAL.wagonWood, 1.3, 0.18, 0.55, 0.1);
        // outer hand posts every third step
        if (Math.round(r * 2) % 6 === 0) {
          const px = base.x + tanX * 0.62;
          const pz = base.z + tanZ * 0.62;
          addV(px, H + 0.7, pz, PAL.fenceWood, 0.14, 1.4, 0.14, 0.1);
        }
      }
    }

    // amethyst geode landmark on a mid terrace
    {
      const p = sectorPoint(SECTOR, 40.5, 22);
      if (terrain.isInside(p.x, p.z)) {
        const H = groundAt(terrain, p.x, p.z);
        for (let j = 0; j < 7; j++) {
          const sc = rand(0.6, 1.15);
          addV(p.x + rand(-1.1, 1.1), H + sc * 0.3, p.z + rand(-1.1, 1.1),
            rockCol(), sc, sc, sc, 0.14);
        }
        const am = ORE[4];
        for (let j = 0; j < 3; j++) {
          let bottom = H + 0.35;
          let s = rand(0.4, 0.55);
          for (let i = 0; i < 3; i++) {
            const cy = bottom + s * 0.8;
            am.vox.add(p.x + rand(-0.4, 0.4), cy, p.z + rand(-0.4, 0.4),
              jitterRGB(am.hex, 0.07), s, s * 1.7, s);
            bottom = cy + s * 0.8 - 0.05;
            s *= 0.76;
          }
        }
      }
    }

    // ore-sorting lean-to beside the chute
    {
      const p = sectorPoint(SECTOR, 33.2, -14.5);
      if (terrain.isInside(p.x, p.z) && distToTrack(p.x, p.z) > 2.8) {
        const H = groundAt(terrain, p.x, p.z);
        // posts
        for (const ox of [-1.6, 1.6]) {
          for (const oz of [-1.1, 1.1]) {
            addV(p.x + ox, H + 0.95, p.z + oz, PAL.wagonWood, 0.22, 1.9, 0.22, 0.1);
          }
        }
        // back wall
        for (let x = -1.5; x <= 1.5; x += 0.5) {
          addV(p.x + x, H + 1.0, p.z - 1.15, PAL.doorWood, 0.46, 1.8, 0.16, 0.1);
        }
        // stepped roof sloping to the front
        addV(p.x, H + 1.95, p.z - 0.6, PAL.roofCedar, 3.7, 0.18, 1.6, 0.1);
        addV(p.x, H + 1.72, p.z + 0.6, PAL.roofCedar, 3.7, 0.18, 1.3, 0.1);
        addV(p.x, H + 1.52, p.z + 1.4, PAL.roofCedar, 3.7, 0.16, 0.9, 0.1);
        // sorting table + crates
        addV(p.x, H + 0.75, p.z - 0.1, PAL.fenceWood, 2.0, 0.14, 1.1, 0.1);
        addV(p.x - 0.7, H + 0.4, p.z - 0.1, PAL.wagonWood, 0.18, 0.7, 0.18, 0.1);
        addV(p.x + 0.7, H + 0.4, p.z - 0.1, PAL.wagonWood, 0.18, 0.7, 0.18, 0.1);
        addV(p.x + 1.9, H + 0.45, p.z + 0.7, PAL.wagonWood, 0.85, 0.85, 0.85, 0.1);
        for (let k = 0; k < 6; k++) {
          const fam = ORE[k % ORE.length];
          fam.vox.add(p.x + rand(-0.7, 0.7), H + 0.95 + rand(0, 0.12), p.z + rand(-0.35, 0.35),
            jitterRGB(fam.hex, 0.1), rand(0.2, 0.34), rand(0.2, 0.3), rand(0.2, 0.34));
        }
      }
    }
  }

  // rail-side footbridge and claim marker near the outpost
  {
    let bi = 0;
    let bd = Infinity;
    const target = sectorPoint(SECTOR, 33.0, -5.0);
    for (let i = 0; i < samples.length; i++) {
      const d = Math.hypot(samples[i].p.x - target.x, samples[i].p.z - target.z);
      if (d < bd) { bd = d; bi = i; }
    }
    const s = samples[bi];
    let hx = s.t.x, hz = s.t.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const px2 = -hz, pz2 = hx;
    const g = groundAt(terrain, s.p.x, s.p.z);
    // plank deck spanning the rails, high enough for carts to pass beneath
    addV(s.p.x, s.p.y + 2.0, s.p.z, PAL.fenceWood, 0.9, 0.14, 2.4, 0.1);
    for (const o of [-1.25, 1.25]) {
      addV(s.p.x + px2 * o, (g + s.p.y + 2.07) / 2, s.p.z + pz2 * o,
        PAL.wagonWood, 0.2, s.p.y + 2.07 - g, 0.2, 0.1);
      addV(s.p.x + px2 * o, s.p.y + 2.55, s.p.z + pz2 * o, PAL.fenceWood, 0.14, 1.0, 0.14, 0.1);
    }
    addV(s.p.x, s.p.y + 2.55, s.p.z, PAL.fenceWood, 0.12, 0.12, 2.3, 0.1);

    // claim marker by the path
    const cm = sectorPoint(SECTOR, 28.2, 4.6);
    if (terrain.isInside(cm.x, cm.z) && pathPerp(cm.x, cm.z) > 1.6) {
      const cg = groundAt(terrain, cm.x, cm.z);
      addV(cm.x, cg + 1.0, cm.z, PAL.fenceWood, 0.16, 2.0, 0.16, 0.1);
      addV(cm.x, cg + 1.75, cm.z, PAL.doorWood, 1.1, 0.6, 0.1, 0.08);
      addV(cm.x, cg + 1.75, cm.z + 0.06, PAL.brass, 0.5, 0.2, 0.05, 0.06);
    }
  }

  // =====================================================================
  // 7. ORE VEINS — seven families, each its own emissive pass
  // =====================================================================
  {
    // connected crystal cluster hugging a rock face
    function oreCluster(fam, x, z, baseY, spread = 0.72) {
      const v = fam.vox;
      const n = randInt(4, 7);
      let bottom = baseY - 0.06;
      let s = rand(0.44, 0.58);
      for (let i = 0; i < 3; i++) {
        const cy = bottom + s * 0.5;
        v.add(x + rand(-0.05, 0.05), cy, z + rand(-0.05, 0.05),
          jitterRGB(fam.hex, 0.08), s, s * 1.2, s);
        bottom = cy + s * 0.5 - 0.05;
        s *= 0.8;
      }
      for (let i = 0; i < n; i++) {
        const cs = rand(0.26, 0.46);
        v.add(x + rand(-spread, spread), baseY + cs * 0.4 + rand(0, 0.18),
          z + rand(-spread, spread), jitterRGB(fam.hex, 0.1),
          cs, cs * rand(0.85, 1.1), cs);
      }
      for (let i = 0; i < 2; i++) {
        const cs = rand(0.24, 0.36);
        v.add(x + rand(-0.2, 0.2), baseY + 0.62 + rand(0, 0.28),
          z + rand(-0.2, 0.2), jitterRGB(fam.hex, 0.1), cs, cs * 1.3, cs);
      }
    }

    // amethyst-style spire: stacked shrinking crystals
    function oreSpire(fam, x, z, baseY) {
      const v = fam.vox;
      let bottom = baseY - 0.05;
      let s = rand(0.52, 0.64);
      const steps = randInt(3, 4);
      for (let i = 0; i < steps; i++) {
        const cy = bottom + s * 0.8;
        v.add(x + rand(-0.08, 0.08), cy, z + rand(-0.08, 0.08),
          jitterRGB(fam.hex, 0.07), s, s * 1.7, s);
        bottom = cy + s * 0.8 - 0.06;
        s *= 0.74;
      }
      for (let i = 0; i < 4; i++) {
        const cs = rand(0.24, 0.4);
        v.add(x + rand(-0.55, 0.55), baseY + cs * 0.4,
          z + rand(-0.55, 0.55), jitterRGB(fam.hex, 0.1), cs, cs, cs);
      }
    }

    // veins seeded around the quarry (avoid rails, path, bench, portal)
    let seeds = 0;
    for (let i = 0; i < 180 && seeds < 40; i++) {
      const fam = ORE[i % ORE.length];
      const r = rand(31.2, 49.6);
      const d = rand(-27.5, 27.5);
      const p = sectorPoint(SECTOR, r, d);
      if (!terrain.isInside(p.x, p.z)) continue;
      if (distToTrack(p.x, p.z) < 2.0) continue;
      if (onPathCorridor(p.x, p.z, 1.4)) continue;
      if (Math.hypot(p.x - mouthP.x, p.z - mouthP.z) < 4.5) continue;
      if (Math.hypot(p.x - shopP.x, p.z - shopP.z) < 4.6) continue;
      const H = groundAt(terrain, p.x, p.z);
      if (H < 3) continue;

      const th = Math.atan2(p.z, p.x);
      const ux = Math.cos(th);
      const uz = Math.sin(th);
      const H2 = groundAt(terrain, p.x + ux * 1.6, p.z + uz * 1.6);
      // keep veins on exposed risers / cliff faces rather than open treads
      if (H2 <= H && rand(1) < 0.55) continue;
      // sink the cluster a touch into a riser when one is behind it
      const baseY = H2 > H ? H + 0.15 : H;

      if (fam.spire || rand(1) < 0.12) {
        oreSpire(fam, p.x + ux * 0.25, p.z + uz * 0.25, baseY);
      } else {
        oreCluster(fam, p.x + ux * 0.2, p.z + uz * 0.2, baseY);
      }
      seeds++;
    }

    // low outcrops on the quarry floor with ore bursting out
    for (let k = 0; k < 10; k++) {
      const r = rand(31.5, 37.5);
      const d = rand(-22, 22);
      const p = sectorPoint(SECTOR, r, d);
      if (!terrain.isInside(p.x, p.z)) continue;
      if (distToTrack(p.x, p.z) < 1.8) continue;
      if (onPathCorridor(p.x, p.z, 1.4)) continue;
      const H = groundAt(terrain, p.x, p.z);
      // rock base
      for (let j = 0; j < 4; j++) {
        const s = rand(0.45, 0.8);
        addV(p.x + rand(-0.6, 0.6), H + s * 0.35 + rand(0, 0.25),
          p.z + rand(-0.6, 0.6), rockCol(), s, s * 0.8, s, 0.13);
      }
      const fam = ORE[k % ORE.length];
      oreCluster(fam, p.x, p.z, H + 0.55, 0.55);
    }
  }

  // =====================================================================
  // 8. STATIC PASSES
  // =====================================================================
  vox.build(world, { name: 'mine-static' });
  const glowMesh = glow.build(world, {
    name: 'mine-lanterns', emissive: PAL.lanternGlow, emissiveIntensity: 0.52,
  });
  const emberMesh = ember.build(world, {
    name: 'mine-ember', emissive: PAL.ember, emissiveIntensity: 0.55,
  });
  for (const o of ORE) {
    o.vox.build(world, {
      name: 'mine-ore-' + o.key, emissive: o.hex, emissiveIntensity: o.int,
    });
  }

  // =====================================================================
  // 9. MINECARTS — detailed voxel bodies, gliding as a coupled shuttle
  // =====================================================================
  const CARTS = 3;
  const CART_SPACING = 2.05;
  const spacingU = CART_SPACING / trackLen;
  const trainSpan = spacingU * (CARTS - 1);

  const cartOre = [PAL.oreGold, PAL.oreRuby, PAL.oreDiamond];

  function makeCart(colorHex) {
    const g = new THREE.Group();
    const cv = new Voxels();

    // iron body shell
    cv.add(0, 0.42, 0, jitterRGB(PAL.ironDark, 0.05), 0.94, 0.12, 1.46);          // floor
    cv.add(0, 0.30, 0, jitterRGB(PAL.ironDark, 0.05), 0.5, 0.14, 0.92);            // undercarriage
    for (const sx of [-0.44, 0.44]) {
      cv.add(sx, 0.74, 0, jitterRGB(one(PAL.iron), 0.05), 0.09, 0.56, 1.4);             // sides
      cv.add(sx, 1.04, 0, jitterRGB(PAL.ironDark, 0.05), 0.07, 0.09, 1.46);        // top rim
    }
    for (const sz of [-0.71, 0.71]) {
      cv.add(0, 0.74, sz, jitterRGB(one(PAL.iron), 0.05), 0.86, 0.56, 0.09);            // ends
      cv.add(0, 1.04, sz, jitterRGB(PAL.ironDark, 0.05), 0.94, 0.09, 0.07);        // end rim
    }
    for (const sx of [-0.44, 0.44]) {
      for (const sz of [-0.71, 0.71]) {
        cv.add(sx, 0.8, sz, jitterRGB(one(PAL.brass), 0.05), 0.1, 0.62, 0.1);           // corner posts
      }
    }
    // packed ore bed so the heaped chunks sit on something solid
    cv.add(0, 0.74, 0, jitterRGB(colorHex, 0.12), 0.8, 0.5, 1.28);
    // heaped ore chunks
    for (let i = 0; i < 8; i++) {
      const c = (i % 3 === 0) ? colorHex : (i % 3 === 1 ? PAL.oreGold : PAL.oreDiamond);
      cv.add(rand(-0.32, 0.32), 1.08 + rand(0, 0.14), rand(-0.5, 0.5),
        jitterRGB(c, 0.1), rand(0.22, 0.38), rand(0.2, 0.34), rand(0.22, 0.38));
    }
    // hitch
    cv.add(0, 0.5, -0.82, jitterRGB(PAL.ironDark, 0.05), 0.12, 0.12, 0.3);
    cv.build(g, { name: 'minecart-body' });

    // 4 wheels on local X axles
    const wheels = [];
    for (const wx of [-0.5, 0.5]) {
      for (const wz of [-0.46, 0.46]) {
        const w = box(0.12, 0.36, 0.36, wx, 0.18, wz, PAL.ironDark);
        w.castShadow = true;
        g.add(w);
        wheels.push(w);
      }
    }
    world.add(g);
    return { g, wheels };
  }

  const carts = [];
  for (let j = 0; j < CARTS; j++) carts.push(makeCart(cartOre[j % cartOre.length]));

  // eased ping-pong with a hold window at each end (frame-rate independent)
  const MOVE = 8.2;   // seconds of travel each way
  const HOLD = 1.3;   // seconds paused at each end
  const PERIOD = 2 * (MOVE + HOLD);
  const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);

  function phaseU(t) {
    const x = ((t % PERIOD) + PERIOD) % PERIOD;
    if (x < MOVE) return smoother(x / MOVE);
    if (x < MOVE + HOLD) return 1;
    if (x < 2 * MOVE + HOLD) return 1 - smoother((x - MOVE - HOLD) / MOVE);
    return 0;
  }

  const basisM = new THREE.Matrix4();
  const upV = new THREE.Vector3(0, 1, 0);
  const rightV = new THREE.Vector3();
  const up2V = new THREE.Vector3();

  function updateCarts(t) {
    const baseU = phaseU(t) * (1 - trainSpan);
    for (let j = 0; j < carts.length; j++) {
      // j = 0 is the lead cart at the tunnel end
      const u = Math.min(1, Math.max(0, baseU + (carts.length - 1 - j) * spacingU));
      const { pos, tan } = trackAt(u);
      const c = carts[j];
      c.g.position.set(pos.x, pos.y + 0.34, pos.z);

      rightV.crossVectors(upV, tan);
      if (rightV.lengthSq() < 1e-5) rightV.set(1, 0, 0);
      rightV.normalize();
      up2V.crossVectors(tan, rightV).normalize();
      basisM.makeBasis(rightV, up2V, tan);
      c.g.quaternion.setFromRotationMatrix(basisM);

      const wheelAngle = -(u * trackLen) / 0.18;
      for (const w of c.wheels) w.rotation.x = wheelAngle;
    }
  }
  updateCarts(0);
  anims.push((t) => updateCarts(t));

  // =====================================================================
  // 10. LOOPING SMOKE + FIRE / LANTERN FLICKER
  // =====================================================================
  anims.push((t) => {
    for (let i = 0; i < smoke.length; i++) {
      const p = ((t * 0.22) + i / smoke.length) % 1;
      const m = smoke[i];
      m.position.y = smokeBase.y + 0.25 + p * 3.0;
      m.position.x = smokeBase.x + Math.sin(t * 0.9 + i * 1.7) * (0.12 + p * 0.45);
      m.position.z = smokeBase.z + Math.cos(t * 0.7 + i * 1.3) * (0.1 + p * 0.4);
      m.scale.setScalar(0.45 + p * 1.15);
      const fadeIn = p < 0.08 ? p / 0.08 : 1;
      m.material.opacity = 0.5 * (1 - p) * fadeIn;
    }
    if (emberMesh) {
      emberMesh.material.emissiveIntensity = 0.5 + Math.sin(t * 3.1) * 0.06 + Math.sin(t * 7.7) * 0.03;
    }
    if (glowMesh) {
      glowMesh.material.emissiveIntensity = 0.5 + Math.sin(t * 1.7) * 0.035;
    }
  });

  // Expose anchors for the integration pass / debug console.
  world.userData.mine = OUT;
}
