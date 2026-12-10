# Integration & Verification Plan (orchestrator-owned)

Server: `python3 -m http.server 8347 --bind 127.0.0.1` (running, serving project root).
URL: http://127.0.0.1:8347/index.html

## Phase A — Land all module files (7 subagents, parallel)
- [x] CONTRACT.md written (binding API)
- [x] reference/legacy_main_v2.js saved (farm port reference)
- [x] foundation: rng.js, palette.js, voxels.js, terrain.js, main.js, index.html
- [x] centerPlaza.js / farm.js / fishing.js / village.js / observatory.js reported done
- [ ] mine.js — agent STILL ITERATING at last check (file mtime moving); hold edits until report

## Phase B — Static integration checks
- [x] `node --input-type=module --check` passes for ALL 11 JS files
- [x] No `Math.random(` anywhere in main.js / src/
- [x] Every area file exports exactly `planTerrain` + `build`
- [x] Imports restricted to 'three' + ../utils/* + ../world/terrain.js (+ area imports in main.js)

## Phase C — Runtime verification (in-app browser)
- [x] Zero console errors, zero warnings on load
- [x] Scene audit: terrain baked, 43,206 instances, 104 InstancedMeshes, 152 draw calls
      (incl. shadow pass), 522k triangles, 10 programs
- [x] Terrain queries sane: plaza h=3, mine rim h=11 (terraces), cove water 1.8, onPath works
- [x] 21 animators registered; 63/222 objects' LOCAL transforms change over 1.5s (animations live)
- [x] HUD buttons wired: clicking MINE moves camera to (9.3,3,28.5) zoom 2 + pill highlights
- [x] PERF: 129 FPS on selected tab (Apple M5 Pro / ANGLE Metal). The ~1 FPS seen on a
      non-selected tab is the embedded browser's BeginFrame throttling (control: blank tab
      144fps selected; CPU profile 98.8% idle; direct render 0.8ms). NOT a page defect.
- [x] Adaptive dynamic-resolution safety net added to main.js (steps dpr down <45fps, up >57fps)
- [x] Overview + 5 area presets + fountain/village close-ups screenshotted and reviewed

## Visual findings & fixes applied
- [x] Fishing wedge was all-sand (BIOME_BASE_SURFACE.fishing='sand') -> now 'grass'
      (fishing module paints its own beach ring around the cove)
- [x] Clouds sat visually on top of lighthouse/observatory -> moved to a sky ring OUTSIDE
      the island rim (r 62-78, y 8.5-17)
- [x] #tag collided with HUD hint at narrow viewports -> moved to top-left
- [x] terrain.js buildMeshes: H<=0 `continue` made the zero-height lakebed cap unreachable
      (see-through holes) -> fixed to H<0 + underside de-dup for H=0
- [ ] MINE DRESSING TUNING (waiting on mine agent to finish): slope reads as dark rubble +
      ore confetti. Planned numeric edits in mine.js:
      riser accents 0.86->0.5, second block 0.55->0.3, strata fleck 0.35->0.18,
      talus 0.55->0.3, tread pebbles 0.62->0.18, gravel scatter 520->240,
      boulders 120->55, boulder-ore 0.4->0.22, ore seeds 74->40 (bias to risers),
      outcrops 18->10.

## Phase D — Close
- [x] Mine dressing tuning applied by mine agent (riser bias + density calming);
      re-screenshotted: terraces read clean, veins cluster on risers. 143.9 FPS, 0 errors.
- [x] Final full-file syntax audit (11/11 OK, no Math.random, no CDN refs)
- [x] git commit 2f0b80c (clean tree)

## Result
Circular 104-wide floating island, 5 themed 72° realms + central fountain plaza,
5 morphing transition paths, ~43k instanced voxels / 152 draw calls, 21 frame-rate-
independent animators, 129-144 FPS on Apple M5 Pro, zero console errors.