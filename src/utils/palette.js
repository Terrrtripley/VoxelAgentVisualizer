import * as THREE from 'three';
import { rng } from './rng.js';

/* =====================================================================
   Palette — every legacy voxel-farm entry verbatim (reference line 42-91)
   plus the expanded-island materials. Arrays = pick() variants.
   ===================================================================== */
export const PAL = {
  // --- terrain / ground ------------------------------------------------
  grass:      [0x84c24f, 0x79b747, 0x92cd5c, 0x6cab41],
  grassDry:   [0xa3c455, 0xb5cf62],
  dirt:       [0x8a5a34, 0x7e5130, 0x97663d, 0x86563a],
  dirtDeep:   [0x63402a, 0x573722, 0x6d4830],
  tilled:     0x7a4e2c,
  furrow:     0x5f3d22,

  // --- farmstead --------------------------------------------------------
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

  // --- livestock --------------------------------------------------------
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

  // --- foliage / flora --------------------------------------------------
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

  // --- new: path / plaza surfaces --------------------------------------
  cobble:      [0x9b968c, 0x8e8a80, 0xa5a096],
  sandstone:   [0xd8b98a, 0xcfae7c, 0xe0c496],
  slatePaver:  [0x6f7a85, 0x66707b, 0x7a8590],
  brick:       [0xa85f45, 0x9c563d, 0xb26a4e],
  gravel:      [0x9a958c, 0x8d8880, 0xa6a199],
  crackedSlate:[0x77808a, 0x6d7680, 0x818a94],
  sand:        [0xe8d29b, 0xdfc78e, 0xecd9a8],

  // --- new: water -------------------------------------------------------
  waterShallow: 0x4ecdc4,
  waterDeep:    0x2b7da8,
  foam:         0xeafcfb,

  // --- new: rock / ore --------------------------------------------------
  granite:     [0x8d8d95, 0x82828a, 0x98989f],
  slateRock:   [0x5f666e, 0x565d64, 0x6a7178],
  basalt:      [0x43454c, 0x3a3c42, 0x4c4e56],
  rockLight:   [0xa9a49a, 0x9d988e],
  oreGold:     0xf2c14e,
  oreRuby:     0xe03c53,
  oreEmerald:  0x2ecc71,
  oreSapphire: 0x3498db,
  oreAmethyst: 0xa55eea,
  oreCopper:   0xd97a4a,
  oreDiamond:  0x5ce1e6,
  iron:        [0x5b6168, 0x52585e],
  ironDark:    0x3e434a,
  brass:       [0xc9a227, 0xd4af37, 0xb8942a],
  copperPatina:[0x4ea898, 0x3b877a],

  // --- new: architecture ------------------------------------------------
  whiteStone:  [0xe8e4da, 0xdfdbd0, 0xf0ece2],
  stuccoCream: [0xf2e9d8, 0xefe5d1],
  stuccoSage:  [0xb8c4a8, 0xaebba0],
  stuccoTerracotta: [0xd9a184, 0xcf9678],
  honeyTimber: [0xb98a4e, 0xac7f45],
  roofTerracotta: [0xc06a4a, 0xb56042],
  roofSlateBlue:  [0x5f7488, 0x566a7d],
  roofCedar:   [0x7d6a4f, 0x72604a],
  lanternGlow: 0xffc46b,
  ember:       0xff7b39,
  smoke:       0xd8d4cc,

  // --- new: garden / blossom -------------------------------------------
  blossomPink:   0xf7a8b8,
  blossomBlush:  0xffd1dc,
  blossomMagenta:0xe06c9f,
  moss:        [0x6f9e4a, 0x649243],
  mossDark:    0x557d38,
  koiOrange:   0xe8722f,
  koiWhite:    0xf7f4ec,
  petalPink:   0xf9b8c8,
  zenGravel:   [0xd9d4c8, 0xcfc9bc],

  // --- new: props / harvest --------------------------------------------
  driftwood:   [0x9c8468, 0x8f7960],
  pierWood:    [0x8a6f4d, 0x7f6647],
  wagonWood:   [0x8a6544, 0x7d5b3d],
  hayBale:     [0xd9b44a, 0xc9a83f],
  pumpkin:     [0xe08a2e, 0xd67f26],
  melon:       [0x7fae4f, 0x74a246],
  appleRed:    0xc9402e,
  canvasRed:   0xc0392b,
  canvasCream: 0xf5ecd7,

  // --- new: life / water life ------------------------------------------
  villagerSkin: [0xe8b48c, 0xd9a06f],
  villagerShirt:[0x5b8bd9, 0xc06a4a, 0x6fae6a, 0xb85f8a],
  villagerPants:[0x5a5148, 0x4a4456],
  fishDark:    0x2f4858,
  fishSilver:  0xb8c4cc,
  seagullWhite:0xf5f2ea,
  seagullGray: 0x9aa4ac,
};

/* Per-channel jitter for matte, hand-placed voxel variety.
   Same math as the legacy build: each channel multiplied by two small
   random factors, clamped to 1. Uses the shared deterministic stream. */
export function jitterRGB(hex, amt = 0.08) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * (1 + (rng() - 0.5) * amt * 2) * (1 + (rng() - 0.5) * amt));
  c.g = Math.min(1, c.g * (1 + (rng() - 0.5) * amt * 2));
  c.b = Math.min(1, c.b * (1 + (rng() - 0.5) * amt * 2));
  return c;
}
