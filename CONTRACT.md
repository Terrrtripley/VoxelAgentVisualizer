# Voxel World Expansion — Module Contract (v1)

**This file is the single source of truth for the shared API.** Every module below MUST
follow these signatures exactly. Do not invent alternate names. Do not edit files you do
not own (ownership is listed per task). Zero build step: pure browser ES modules, Three.js
r160 resolved via importmap (`import * as THREE from 'three'` → `./vendor/three.module.js`).

## World coordinate system

- World is voxel columns on integer `(wx, wz)`. Column `(wx, wz)` contains unit cubes
  occupying `y ∈ [k, k+1]` for each layer `k`. A column of height `H` has its **top
  surface at `y = H`** (blocks `k = 0..H-1`).
- Island: every column with `Math.hypot(wx, wz) <= 52` exists (`R_ISLAND = 52`).
- Angle convention: `theta = Math.atan2(wz, wx)` in **radians**; sector tables use degrees.
  - Farm: `-36°..+36°` (center `0°`, i.e. the `+x` direction)
  - Mine: `+36°..+108°` (center `72°`)
  - Fishing: `+108°..+180°` (center `144°`)
  - Village: `+180°..+252°` (center `216°`)
  - Observatory: `+252°..+324°` (center `288°`)
  - Center plaza: `r < 13` (biome id `'center'`)
- Base terrain height `H_BASE = 3` everywhere unless modified (pads/bumps/carves/terraces).
- Underside: tapered rocky bottom, depth `0` at the rim growing to ~`2` near center.

## File ownership (STRICT — never touch another agent's files)

| Agent | Files it owns (write) |
| --- | --- |
| foundation | `index.html`, `main.js`, `src/utils/rng.js`, `src/utils/palette.js`, `src/utils/voxels.js`, `src/world/terrain.js` |
| centerPlaza | `src/areas/centerPlaza.js` |
| farm | `src/areas/farm.js` (reference: `reference/legacy_main_v2.js`) |
| mine | `src/areas/mine.js` |
| fishing | `src/areas/fishing.js` |
| village | `src/areas/village.js` |
| observatory | `src/areas/observatory.js` |

Reading any file is fine; writing only your own.

---

## 1. `src/utils/rng.js` (foundation)

```js
export function mulberry32(seed)            // -> () => float in [0,1)
export const rng                            // shared deterministic stream, seed 20261206
export function rand(a, b)                  // rand(n) -> [0,n);  rand(a,b) -> [a,b)
export function randInt(a, b)               // inclusive integer in [a,b]
export function pick(arr)                   // uniform element
export function makeRandom(seed)            // -> { rng, rand, randInt, pick } fresh stream
export function makeValueNoise2D(seed)      // -> fn(x, y) => float in [-1, 1], smooth
```

`makeValueNoise2D`: hash-based 2D lattice value noise with smoothstep (quintic)
interpolation between lattice corners; deterministic for a given seed. Used for biome
border perturbation and terrain detail. No `Math.random` anywhere in the project.

## 2. `src/utils/palette.js` (foundation)

```js
export const PAL = { ... }                  // see color list below
export function jitterRGB(hex, amt = 0.08)  // -> THREE.Color with per-channel jitter (uses shared rng)
```

`jitterRGB` must behave like the legacy version (main.js line ~31): multiply each channel
by small random factors, clamp to 1. Must import `rng` from `./rng.js`.

**PAL must contain every legacy entry** (copy verbatim from `reference/legacy_main_v2.js`
lines 42–91: grass, grassDry, dirt, dirtDeep, tilled, furrow, clapboard, trim, roofRed,
wingRed, siloRed, doorGreen, doorWood, siloDoor, glass, stone, stoneDark, fenceWood, straw,
wheatHead, carrotLeaf, carrotRoot, cowWhite, cowSpot, cowSnout, cowHoof, cowHorn, wool,
sheepFace, chickWhite, chickBrown, comb, beak, pigPink, pigDark, trunk, leafLime, leafOlive,
leafDark, cloudWhite, cloudCream, flowerYellow, flowerPurple, stem, gold, millGray, millDark,
millBlade) **plus these new entries** (arrays = pick-jitter variants, numbers = single):

```js
cobble:      [0x9b968c, 0x8e8a80, 0xa5a096],
sandstone:   [0xd8b98a, 0xcfae7c, 0xe0c496],
slatePaver:  [0x6f7a85, 0x66707b, 0x7a8590],
brick:       [0xa85f45, 0x9c563d, 0xb26a4e],
gravel:      [0x9a958c, 0x8d8880, 0xa6a199],
crackedSlate:[0x77808a, 0x6d7680, 0x818a94],
sand:        [0xe8d29b, 0xdfc78e, 0xecd9a8],
waterShallow:0x4ecdc4,
waterDeep:   0x2b7da8,
foam:        0xeafcfb,
granite:     [0x8d8d95, 0x82828a, 0x98989f],
slateRock:   [0x5f666e, 0x565d64, 0x6a7178],
basalt:      [0x43454c, 0x3a3c42, 0x4c4e56],
rockLight:   [0xa9a49a, 0x9d988e],
oreGold:     0xf2c14e, oreRuby: 0xe03c53, oreEmerald: 0x2ecc71,
oreSapphire: 0x3498db, oreAmethyst: 0xa55eea, oreCopper: 0xd97a4a,
oreDiamond:  0x5ce1e6,
iron:        [0x5b6168, 0x52585e], ironDark: 0x3e434a,
brass:       [0xc9a227, 0xd4af37, 0xb8942a],
copperPatina:[0x4ea898, 0x3b877a],
whiteStone:  [0xe8e4da, 0xdfdbd0, 0xf0ece2],
stuccoCream: [0xf2e9d8, 0xefe5d1], stuccoSage: [0xb8c4a8, 0xaebba0],
stuccoTerracotta: [0xd9a184, 0xcf9678], honeyTimber: [0xb98a4e, 0xac7f45],
roofTerracotta: [0xc06a4a, 0xb56042], roofSlateBlue: [0x5f7488, 0x566a7d],
roofCedar: [0x7d6a4f, 0x72604a],
lanternGlow: 0xffc46b, ember: 0xff7b39, smoke: 0xd8d4cc,
blossomPink: 0xf7a8b8, blossomBlush: 0xffd1dc, blossomMagenta: 0xe06c9f,
moss:        [0x6f9e4a, 0x649243], mossDark: 0x557d38,
koiOrange:   0xe8722f, koiWhite: 0xf7f4ec,
petalPink:   0xf9b8c8,
zenGravel:   [0xd9d4c8, 0xcfc9bc],
driftwood:   [0x9c8468, 0x8f7960], pierWood: [0x8a6f4d, 0x7f6647],
wagonWood:   [0x8a6544, 0x7d5b3d], hayBale: [0xd9b44a, 0xc9a83f],
pumpkin:     [0xe08a2e, 0xd67f26], melon: [0x7fae4f, 0x74a246],
appleRed:    0xc9402e,
canvasRed:   0xc0392b, canvasCream: 0xf5ecd7,
villagerSkin:[0xe8b48c, 0xd9a06f], villagerShirt: [0x5b8bd9, 0xc06a4a, 0x6fae6a, 0xb85f8a],
villagerPants:[0x5a5148, 0x4a4456],
fishDark:    0x2f4858, fishSilver: 0xb8c4cc,
seagullWhite:0xf5f2ea, seagullGray: 0x9aa4ac
```

(Every palette entry above is a number or an array of numbers.)

## 3. `src/utils/voxels.js` (foundation)

```js
export function box(w, h, d, x, y, z, color, opts = {})   // -> THREE.Mesh (single mesh)
// opts: { cast = true, receive = true, emissive = null, emissiveIntensity = 0.4,
//         opacity = 1, transparent = false }
// MeshLambertMaterial. If opts.emissive != null set material.emissive = new Color(emissive)
// and material.emissiveIntensity. If opacity < 1 or transparent: material.transparent = true,
// material.opacity, material.depthWrite = false.

export class Voxels {
  add(x, y, z, color, sx = 1, sy = sx, sz = sx)   // color: hex number OR THREE.Color; returns this
  build(parent, opts = {})                        // -> InstancedMesh | null (null if empty)
  // opts: { cast = true, receive = true, name = '',
  //         emissive = null, emissiveIntensity = 0.45,   // material-level glow
  //         transparent = false, opacity = 1 }           // water/glass modes
  // InstancedMesh with unit BoxGeometry, per-instance matrix (pos+scale) and color.
  // mesh.frustumCulled = false; set castShadow/receiveShadow from opts; parent.add(mesh).
}
```

**Rules for all area modules:**
- ALL static geometry (buildings, trees, fences, paths, props) goes through `Voxels`
  → one `InstancedMesh` per builder pass = minimal draw calls. `Voxels.build(group)` works
  inside any `THREE.Group`, so you can bake sub-assemblies into animated groups too.
- Use `box()` / plain Groups ONLY for things that move or animate independently
  (windmill wheel, cow tail, minecart bodies, boat, dome, villagers, water droplet meshes).
- Emissive passes: one `Voxels` per glow color family, `build(parent, { emissive: 0x..., emissiveIntensity: 0.35..0.55 })`.
- Translucent water: `build(parent, { transparent: true, opacity: 0.78 })` (depthWrite false).
- Never call `Math.random`; use `rand/randInt/pick/jitterRGB` from utils.
- Determinism: only use the shared `rng` stream (module import order is fixed in main.js).

## 4. `src/world/terrain.js` (foundation)

```js
export const R_ISLAND = 52;
export const H_BASE = 3;
export const SECTOR_CENTERS = { farm: 0, mine: 72, fishing: 144, village: 216, observatory: 288 };
export function sectorPoint(sectorId, r, degOffset = 0)  // -> { x, z } exact floats
   // theta = (SECTOR_CENTERS[sectorId] + degOffset) * PI/180; x = cos*r, z = sin*r

export function createTerrain()
```

`createTerrain()` returns an object with **two phases**. Area modules call modifiers in
`planTerrain(terrain)` (phase 1, before heights are resolved), then query and build in
`build(ctx)` (phase 2, after `terrain.bake()`), then foundation calls
`terrain.buildMeshes(world)` (phase 3).

### Phase 1 modifiers (call during `planTerrain`)

```js
pad(cx, cz, radius, height, feather = 2)        // smooth-disk flatten to integer `height`
rectPad(x0, z0, x1, z1, height, feather = 1.5)  // axis-aligned rect pad (feathered edges)
sectorPad(sectorId, r0, r1, halfWidth, height, feather = 2)
   // flatten the radial corridor between radii r0..r1 within ±halfWidth (perpendicular
   // distance from the sector center ray) around the sector center angle
bump(cx, cz, radius, amp)                       // add smooth rounded hill (amp at center)
bumpAt(sectorId, r, degOffset, radius, amp)     // same, polar convenience
carve(cx, cz, radius, depth)                    // lower terrain (basin); min height 0
sectorCarve(sectorId, r, degOffset, radius, depth)
setWater(cx, cz, radius, level)                 // mark columns water (for cove/pond)
terraces({ sectorId, r0, r1, aSpread, steps, topH })
   // stepped quarry rings: within the sector (±aSpread degrees of center ray) and radii
   // r0..r1, raise height in `steps` quantized treads from H_BASE at r0 to topH at r1.
   // Tread height = (topH - H_BASE) / steps, quantized per step with slight deterministic
   // radial noise (±0.6) on the radius before quantizing for organic edges.
paintDisc(cx, cz, radius, surfaceType)          // set top-block surface color type
paintRect(x0, z0, x1, z1, surfaceType)
paintSector(sectorId, r0, r1, aSpreadDeg, surfaceType)
   // surfaceType ∈ 'grass' | 'moss' | 'sand' | 'cobble' | 'gravel' | 'crackedSlate' |
   //            'brick' | 'flagstone' | 'tilled' | 'dirt' | 'petalGrass' | 'zenGravel' | 'stone'
```

### Phase 2/3 API

```js
bake()                        // resolve final integer heights + water flags + surface types
heightAt(wx, wz)              // -> int top-surface y (0 if outside island)
isInside(wx, wz)              // -> boolean (hypot <= R)
biomeAt(wx, wz)               // -> 'center'|'farm'|'mine'|'fishing'|'village'|'observatory'
sectorAngleAt(wx, wz)         // -> theta radians
waterAt(wx, wz)               // -> water surface y (float) if water column, else null
onPath(wx, wz)                // -> { r, t, sector } | null   (t = blend 0..1 along path)
surfaceAt(wx, wz)             // -> surface type string of the top block
bake done: terrain.baked === true
buildMeshes(world)            // build culled InstancedMesh terrain; add to world; return mesh
```

### Terrain generation rules (foundation implements)

1. Base: all columns inside R get `H = 3`. Outside R: no column (heightAt returns 0).
2. Apply modifiers in registration order (pads/paints are stored and applied at bake).
3. Gentle organic variation: add `round(valueNoise2D(wx*0.045, wz*0.045) * 0.9)` ONLY to
   columns that are NOT inside any pad/path/plaza (r > 14) and biome-eligible; clamp `>= 2`.
   (Areas that want flat ground always use pads, so this is safe.)
4. Underside: `depth = clamp(round(2 * (1 - r/R) + noise*0.6), 0, 2)` bottom blocks below 0.
5. **Biome borders**: `biomeAt` perturbs theta by `valueNoise2D(wx*0.05, wz*0.05) * 4°`
   before sector lookup; `r < 13` always `'center'`.
6. **Radial paths** (built-in, one per sector): straight rays from `r = 11.5` to `r = 28`
   along each sector center angle, width 3.2 (perp distance ≤ 1.6). Path columns:
   - height flattened to `3` (feather 1.2 at edges),
   - surface morphs with `t = clamp((r - 11.5) / 15.5, 0, 1)`:
     - `t < 0.3`: cobble (alternate cobble/sandstone/slatePaver via noise)
     - `0.3..0.7`: probabilistic thinning `rng-like noise > t` → biome base surface
       (farm: dirt, mine: crackedSlate→gravel, fishing: flagstone→sand, village: brick/flagstone,
       observatory: petalGrass/zenGravel stepping stones)
     - `t > 0.7`: full biome theme (farm: dirt lane, mine: gravel, fishing: sand,
       village: brick, observatory: petalGrass)
   - `onPath()` returns info for these columns so areas can decorate edges & avoid blocking.
7. **Plaza**: `r <= 13.5` flattened to 3, surface `'cobble'` (centerPlaza may repaint).
8. **Culling (CRITICAL)** — when building meshes emit per column:
   - always: top block `k = H-1` (surface-type color w/ jitterRGB) and `k = H-2` (dirt),
   - if the column touches the rim (any 4-neighbor outside R) OR any 4-neighbor column has
     lower height: emit ALL blocks `k = 0..H-1` plus the full underside stack (strata:
     `k >= H-3` dirt, deeper dirtDeep, `k = 0` ×0.78 darker; underside: granite/slateRock
     darkened, bottom-most ×0.7),
   - water columns: also paint submerged top blocks sand/stone (fishing adds water mesh).
   - Strata sides use dirt/dirtDeep as legacy. Grass top gets slight hollow-darkening when
     a neighbor is higher (legacy AO feel ×0.84).
9. Total terrain budget ≈ 20–26k instances — fine for one InstancedMesh (or split
   opaque/translucent if needed; keep ≤ 3 terrain draw calls).

## 5. Area module interface (ALL area files)

```js
// src/areas/<name>.js
export function planTerrain(terrain) { /* phase 1: pads, bumps, carves, paints. May be empty. */ }
export function build(ctx)           { /* phase 2: geometry + animation registration */ }
```

`ctx` (provided by main.js):

```js
{
  world,    // THREE.Group — the bobbing island root. Add ALL static/dynamic world geometry here.
  scene,    // THREE.Scene (only if you need scene-level helpers; prefer world)
  terrain,  // fully baked terrain API (see above)
  anims,    // Array<(t: number, dt: number) => void> — push frame updaters here.
            //         t = seconds since start (accumulated), dt = clamped frame delta.
}
```

### Placement rules (ZERO floating / clipped structures)

- Ground base y for anything at `(x, z)` is `terrain.heightAt(Math.round(x), Math.round(z))`.
  Query it; never assume 3.
- Buildings/props must sit fully inside the island: `terrain.isInside(x, z)` for every
  footprint voxel (piers/piers-over-water and bridges are the only exceptions — they may
  overhang water columns which ARE inside the island).
- Do NOT place solid structures on `onPath()` columns (keep ≥ 1.0 clearance from the path
  center ray) — paths must stay walkable. Decorative edge props (lanterns, fences, boulders)
  beside the path are encouraged.
- Water: query `terrain.waterAt(x, z)`; do not place dry-ground props in water.
- Flatten your own footprint with pads in `planTerrain` so heights are uniform under
  buildings (e.g. `terrain.rectPad` or `terrain.sectorPad`).
- All animation must be frame-rate independent: use `dt` and/or absolute `t`. No timers.

### Style rules (match the golden-hour diorama)

- Matte voxel look: `MeshLambertMaterial` + per-voxel `jitterRGB` color variation everywhere.
- Emissive only for glow accents (windows, lanterns, ore, forge, beacon) at low intensity.
- Deterministic randomness only (shared `rng` stream).
- Keep each area's static instance count reasonable (~2–6k voxels/area).
- Comments in code should mark sections, like the legacy file.

## 6. `main.js` (foundation) — orchestration

```js
import { createTerrain } from './src/world/terrain.js';
import * as centerPlaza from './src/areas/centerPlaza.js';
// ... farm, mine, fishing, village, observatory

const AREAS = [centerPlaza, farm, mine, fishing, village, observatory];
const terrain = createTerrain();
for (const a of AREAS) a.planTerrain(terrain);
terrain.bake();
const ctx = { world, scene, terrain, anims: [] };
for (const a of AREAS) a.build(ctx);
terrain.buildMeshes(world);
```

Camera/lighting/HUD/controls (foundation implements per spec §6):
- `OrthographicCamera(-1, 1, 1, -1, 1, 1500)` (far raised from 500 so free flight never
  clips the isle); `orbit.r = 120`; `frameCamera()` half-extent
  ≈ 58 (fit island + margin); zoom clamps `0.45..4.5`.
- Controls (v1.3.0, Roblox Studio flycam spec): first-person noclip rig on a **perspective**
  camera (FOV 70) — `orbit.target` is an invisible body and the camera sits at its eyes.
  RMB drag = yaw/pitch (roll locked 0, pitch clamped ±89° via pol 1°..179°) with the cursor
  **pointer-locked** while held (raw movementX/Y; raw client deltas as fallback). WASD/arrows
  thrust along the camera basis (W/S include pitch), Q/E on global ±Y; the combined direction
  is normalized (diagonals never exceed `MOVE_SPEED` = 32) and scaled by deltaTime. Wheel =
  dolly along the view vector (zoom = camera closer/farther). No collision, no bounds;
  `orbit.target` is NEVER clamped or snapped back. Presets drop the body into a realm at eye
  height (`terrain.heightAt + 1.7`) facing outward, or hover at the postcard vantage
  (0 Overview); then you fly off freely. Fog near/far slide with the body's 3D distance past
  ~120 so the isle stays visible anywhere; camera far = 1500.
- Quick-focus keys `0..5` + HUD pill buttons: smoothly damp `orbit.target/tAz/tZoom`
  (and a sensible `tPol`) per preset:
  - 0 Overview: target (0,3,0), zoom 1, az π/4, pol 1.0647
  - 1..5: target = sectorPoint(sector, 30) with y≈3, zoom ≈ 2.0, azimuth facing the area
    from the plaza side (camera positioned between plaza and area, looking outward is
    fine; pick whichever frames the area best — presets live in main.js).
- Lights: keep legacy hemi/sun/fill/amb setup; `sun.shadow.camera` bounds ±68, near 5,
  far 240; `shadow.mapSize` 4096 if `renderer.capabilities.maxTextureSize >= 4096` else 2048;
  keep bias/normalBias. `scene.fog = new THREE.Fog(0xffcf9e, 125, 290)`, with near/far sliding
  outward together with the body's 3D distance to the isle once past ~120, so the isle stays
  visible wherever free flight takes you.
- Sky: keep legacy gradient canvas texture + sun glow. Keep CSS vignette/fade. (The old CSS
  DOF `backdrop-filter` layer was REMOVED: it warped/smeared the scene during fast camera
  motion — do not re-add it.)
- Island bob: `world.position.y = sin(t*0.55)*0.14`. Clouds: port 3 legacy cloud groups,
  scaled/repositioned for the bigger island (y ≈ 16–22, spread r ≈ 30–55).
- Loop: `clock.getDelta()` clamped 0.1; damp camera; run `ctx.anims`; render.
- HUD (`index.html`): bottom-center glassmorphic pill bar, buttons
  `Overview · Farm · Mine · Fishing · Village · Observatory`, hint line
  `WASD Fly · Hold RMB to Look · Scroll Zoom · Keys 0–5`. Update `#tag` to
  `Voxel Isle · Five Realms Diorama`. Match golden-hour typography (Avenir Next stack).

## 7. Verification (every agent)

- Syntax: `node --input-type=module --check < <yourfile>` must pass.
- Foundation additionally: `node --input-type=module --check` each src file.
- Do NOT run a browser (integration agent does that later). Do NOT edit other files.
- Report back: files written, exports provided, any contract deviations (should be none),
  instance-count estimates.