# Forgotten Feline — Hand-off for AI agents

Read this before changing anything. It covers the current state of the game, how to run and verify it, the rules that keep the mechanics and the look consistent, step-by-step recipes for common changes, and the prioritised work that remains.

- **Design source of truth:** `public/assets/aistudio/Forgotten-Feline-Build-Plan_f5d1279c.md`, the original game brief with milestones 0–6. When this file and the brief disagree about *design*, the brief wins. When they disagree about *how the code works*, this file wins, because the brief predates the code.
- **Visual target:** `public/assets/aistudio/file_00000000551081f598ab5848ec0a2d36_32673997.png`, the "First Rain" key art. Match its mood, not its photorealism.

---

## 1. Current state (snapshot)

**Game:** a black stray cat survives a rainstorm in a Nova Scotia harbour town. The view is a fixed isometric camera, built with Three.js inside a Next.js app (React handles the HUD only). There is one playable scenario, **First Rain**: eat at least once, then rest in a bed once the storm has cleared.

| Brief milestone | Status |
|---|---|
| 0 Boot & render | Done |
| 1 Explore the block (collision, jumps, roof reveal, touch) | Done |
| 2 First Rain end to end (needs, weather, food, beds, HUD, retry) | Done |
| 3 Shopkeeper, lamps, suspicion, scent, closing door | Done |
| 4 Save discoveries (landmark journal, settings) | Done |
| **Harbour Street & Wharf expansion** | **Done**. See below |
| 5 Make the town worth revisiting (fish shop, enterable interiors, neighbour, dog, day cycle, Day 2+) | **Done**. See §9 |
| 6 Polish (animation, audio, menus, mobile perf) | **In progress**. See §9 |

**Enterable interiors (hollow shell):** the **red house** (cellar window), **laundromat** (lint hatch), and **diner** (torn screen vent) all have full procedural interiors on the south row. The cat slips in through a camera-facing (+X) lintel gap; humans cannot. They provide dry indoor cover (no bed, no food). See §7 "Add an enterable interior (hollow shell)".

**The Harbour Street & Milestone 5 expansion** added:
- **West end:** a police station with a parked cruiser the cat can climb/crawl under, and a firehall whose open bays the cat can enter, with a fire engine to crawl under.
- **East end:** a yellow saltbox house, and a three-storey hospital with an emergency canopy and an ambulance to crawl under.
- **South side of the street:** a post office, diner (enterable), sage saltbox, red house (enterable + Day 2 porch crawlspace bed + neighbour's Day 2 fish bowl nearby), laundromat (enterable), duplex (with Day 2 yard dog), corner mart, white house, bus shelter, and back yards.
- **North wharf:** Fisherman's Wharf & Fish Shop with a covered walkway, crates perch, and harbour water barriers.
- **Totals:** 16 landmarks, 20 cover zones, 21 walkable surfaces, 60 jump links, 17 lamp zones (13 switched), 3 food sources, 3 beds, and 3 NPCs (shopkeeper + Day 2 neighbour & yard dog).
- **First Rain balance preserved:** Day 2 foods (`food-neighbour-bowl`), beds (`bed-red-house-porch`), and extra NPCs (`npc-neighbour`, `npc-yard-dog`) are gated to `day >= 2` so First Rain runs keep their original routes and tuning.

---

## 2. Run & verify

```sh
bun install                         # bun.lock is the lockfile (npm also works)
npm run dev                         # next dev → http://localhost:3000
bun test src/game/simulation.test.ts   # 30 tests (or `npm run test:node` via Node 22)
npx tsc --noEmit                    # 0 errors
npx eslint src app
npx next build                      # production build (standalone locally, static export with GITHUB_PAGES=true)
```

- **`tsc`:** clean (0 errors). Any error is yours.
- **Production server:** `next.config.ts` uses `output: 'standalone'` locally and `output: 'export'` when `GITHUB_PAGES=true` (used by `.github/workflows/deploy-pages.yml`). If you rebuild standalone while a server is running, **kill the old `next-server` process first**. Otherwise it serves stale chunk names and the page never boots.
- **`?autostart=1`:** skips the title screen.

### Browser verification (Playwright; Chromium is pre-installed in the cloud container)

The game exposes an invisible test handle at `window.__FORGOTTEN_FELINE__`:

| Call | Use |
|---|---|
| `getState()` | `{ screen, simTime, weatherPhase, cat, needs, shopkeeper, outcome, interaction }` |
| `getRenderScale()` | `{ pixelRatio, adaptiveStep }`: drawing-buffer pixel ratio and adaptive-resolution step (0 = full) |
| `teleportCat(x, z)` | Puts the cat at ground level and snaps the camera to it |
| `advanceTime(seconds)` | Steps the simulation with idle input (e.g. jump to the storm with `advanceTime(185)`) |

- **Renderer stats:** set `window.__THREE_DEVTOOLS__ = new EventTarget()` in `addInitScript` and collect its `observe` events. That gives you the `WebGLRenderer` (`info.render.calls`, `info.render.triangles`) and the `Scene` (`getObjectByName('FirehallShell')`, and so on).
- **Headless speed:** headless SwiftShader runs the game at roughly **¼ real-time**. Wait at least 3.5 s after a teleport before screenshotting, or fades will be caught mid-transition.
- **Ignorable warnings:** `GL Driver Message … GPU stall due to ReadPixels` comes from screenshots.
- **Don't trust teleport points blindly.** Check the target isn't inside a solid. `isPositionValid` in `src/game/collision.ts` tells you.

---

## 3. Architecture map

The simulation is **pure TypeScript with no DOM or three.js**. The renderer only *reads* the simulation state. Keep it that way: tests run the simulation headless.

| Path | Responsibility |
|---|---|
| `src/world/types.ts` | Shared types + actor constants (`CAT_RADIUS`, `CAT_HEIGHT`, `HUMAN_RADIUS`, `HUMAN_HEIGHT`, `DOG_RADIUS`, `DOG_HEIGHT`, `BuildingFootprint`, `WorldDef`, `SimulationState`, …) |
| `src/world/firstBlock.ts` | `FIRST_BLOCK: WorldDef`, the original block. Harbour Street arrays are spread into the end of each list |
| `src/world/interiors.ts` | `InteriorSpec` (walls, cat gaps, props) → `interiorWorldData()` gives solids, perch surfaces and jump links, indoor cover, interior volumes and landmark. `wallSlabs`/`gapRects`/`innerRect` are also used by the renderer |
| `src/world/harbourStreet.ts` | Expansion data. `HARBOUR_STREET_FOOTPRINTS` is the **single source of truth** for building boxes, used by both collision and rendering. Also vehicle spots, canopy/bay/shelter/porch/wharf extents, solids, surfaces, cover, interiors, lamps, jumps, Day 2 beds/foods/NPCs, and landmarks |
| `src/game/simulation.ts` | `createInitialSimulationState`, `stepSimulation` (fixed 60 Hz), `advanceToNextDay`, goal banner text |
| `src/game/titleShowcase.ts` | Title screen visual showcase state and sidewalk prowl animation |
| `src/game/cat.ts` | Movement, jump-link selection, interaction targeting, shelter refresh |
| `src/game/collision.ts` | `isPositionValid`, sliding movement, surfaces, `isJumpPathClear`, `getCoverZoneAt`, `getInsideBuildingIds`, line of sight |
| `src/game/weather.ts` | Deterministic storm schedule |
| `src/game/survival.ts` | Hunger, warmth, wetness, food availability (`isFoodAvailable`), outcome |
| `src/game/stealth.ts` | Exposure, hidden state, shopkeeper sight, unified `deriveStealthState`, scent range |
| `src/game/npc.ts` | Shopkeeper state machine (`ROUTINE → ALERT → APPROACH → RETURN`) + `stepExtraNpcs` (neighbour feeding, yard dog scent/chase) |
| `src/save/progress.ts` | Versioned `localStorage` record `forgotten-feline:progress` (v2 with v1 migration) |
| `src/input/controls.ts` | Keyboard and touch input combined into one `InputSnapshot` |
| `src/render/createTown.ts` | Builds the whole town and runs the per-frame visual update. Owns lights, shared materials, geometry helpers, the fade registry, lamps, rain, leaves, scent wisps, and static batching. Builds the **`TownKit`** and calls the district builders |
| `src/render/townKit.ts` | The `TownKit` interface: every helper and shared material a district module may use |
| `src/render/district/archetypes.ts` | Shared district materials (`districtMats`), `buildGableHouse`, `buildFlatBlock`, `addSign`, `windowFor` |
| `src/render/district/{streetscape,civicWest,civicEast,southRow,wharf}.ts` | The Harbour Street & Fisherman's Wharf builders |
| `src/render/district/interiors.ts` | `buildInterior(kit, spec, contents)`: layered passes (surfaces → windows → furniture → grounding → life). Procedural seeded textures (floorboards, wallpaper, beadboard, gingham, night view, rain glass, art atlas), `InteriorSpec.windows`, and one instanced FX draw call (steam, dust motes, drip ring) |
| `src/render/occlusion.ts` | `isOccludedByBox`: an exact, three.js-free camera-occlusion test (see §4) |
| `src/render/textures.ts` | All procedural `CanvasTexture`s. **There are no external image assets** |
| `src/render/camera.ts` | Ortho iso rig. The follow clamp is x −43..44, z −19.5..26 |
| `src/render/createCat.ts` | The player cat: **one skinned coat mesh** over a bone rig (see invariant 16). Loft, sculpt and hair generators, fur-rim and pupil shader hooks, pose animation and foot planting |
| `src/render/createExtraNpcs.ts` | Lightweight procedural diorama visuals for Day 2+ NPCs (`neighbour` and `dog`) |
| `src/render/characterTextures.ts` | Procedural cat fur / iris and shopkeeper fabric textures |
| `createShopkeeper.ts`, `renderer.ts` | Shopkeeper mesh and the WebGL renderer setup |
| `src/components/*.tsx` | React HUD, title and modals. `ForgottenFelineGame.tsx` owns the loop and the test handle |
| `src/game/simulation.test.ts` | `node:test`-style tests, run with `bun test` or `npm run test:node` |

---

## 4. Invariants: don't break these

**World and simulation**
1. **Coordinates:** metres, Y-up, XZ ground. The camera sits at target + (22, 22, 22), so it looks toward −X −Z from the south-east. **+Z is toward the camera.**
2. **One source per position.** Gameplay data goes in `src/world/*`. The renderer reads it, so it never duplicates a number. For new buildings, add a footprint to `HARBOUR_STREET_FOOTPRINTS` (or an equivalent table) and use it in both places.
3. **Don't move First Rain's original entries** (food, beds, the shopkeeper route, the garage, store, porch and so on). Its timing and route distances are tuned. The reachability test will catch broken access, but it won't catch a broken *feel*.
4. **The simulation stays deterministic and DOM-free.** No `Math.random` in `src/game/*`.
5. **Collision recipes:**
   - **Crawl-under spot** (car, porch, vehicle): a solid with `minY > CAT_HEIGHT (0.38)` (use 0.48–0.62) plus `blocksHuman: true`. Add wheel or post solids from y 0 to just above `minY`.
   - **Cat-only gap in a wall:** a lintel solid with `minY ≈ 0.56–0.58`, `blocksHuman: true` and `occludesSight: false`. See the garage siding gap.
   - **Glass:** a solid without `occludesSight`.
   - **Overhead visuals don't need solids.** Door headers above head height are visual-only. A solid with `occludesSight` blocks sight in 2D regardless of height, so a header solid would wrongly block the shopkeeper's view.
6. **Every perch is a pair of `JumpLink`s** (up and down) **plus a `WalkableSurface`** whose elevation equals the solid's `maxY`. `perchLinks()` in `src/world/interiors.ts` does this for you. The test checks that every link's arc is clear and every elevated landing hits a matching surface.
7. **Cover ordering:** `getCoverZoneAt` keeps `'indoor'` over `'awning'`, and breaks same-kind ties by lowest `shadeFactor`. Listing tight zones (under a vehicle) before larger zones is still good practice, though the tie-breaker enforces it automatically.
8. **Lamps:** every `LampZone` affects stealth exposure. Set `castsLight: false` on new lamps. They still glow (pool, halo, bulb, reflection) but add **no `PointLight`**: each real light costs shader time on every lit material. Only the original four lamps cast real light.
9. **NPCs:** `WorldDef.shopkeeper` drives the Corner Store clerk, while `WorldDef.npcs` holds generalised Day 2+ NPCs (`npc-neighbour`, `npc-yard-dog`), rendered by `src/render/createExtraNpcs.ts`.

**Rendering**
10. **Track every resource.** Create geometry, materials, textures, and `InstancedMesh`es through the kit (`trackGeo`, `trackMat`, `trackInstanced`, `std`, `additive`, `makeSignTexture`, `trackTexture`) so `dispose()` frees them.
11. **No per-frame allocation** in `update()` or `kit.onUpdate` hooks. Reuse the module-scope scratch objects. Closures created once at build time are fine.
12. **Static batching:** after building, `mergeStatic` merges every non-instanced mesh by material, shadow flags and render order. Root batches are split into three street cells: west (x < −21.5), centre, and east (x > 21.5).
    - Anything that **moves or animates** must be a direct child of `root` registered with `kit.markDynamic(obj)`. Otherwise it gets baked into a batch and freezes.
    - Animate it with `kit.onUpdate(fn)`.
13. **Fades:** `kit.fade(key, mat)` returns a fadeable clone. Register the group that uses those clones:
    - **Interiors:** `kit.registerFade({ key, group, minAlpha: 0.12, hideWhenFaded: true, isActive: st => st.cat.insideBuildings.includes(id) })`. This also needs an `InteriorVolume` with a matching `buildingId`.
    - **Occluders:** `kit.registerOccluderFade(key, group, [box])`. All main buildings (including original block buildings and Harbour Street buildings) fade to `OCCLUDER_MIN_ALPHA` (`0.065`) when they would hide the cat.
    - **Occlusion maths:** the view ray is exactly (1, 1, 1), so a point P is hidden by box B iff `[B.min−P, B.max−P]` intersected across all three axes and with `[0, ∞)` is non-empty. A padding of 0.5–0.8 m starts the fade a little early.
14. **World-scale UVs:** a material made with `std(params, tile)` gets planar UVs of `tile` metres per repeat whenever it is used with `addBox` or `addPlane`. Never set `texture.repeat` for those textures.
15. **Wet reflections** (`kit.addReflection`) land at about (x + h, z + h) from the light. Only add them where that point is wet asphalt or pavement.
16. **The cat is one skinned mesh.** Every coat part (torso+neck loft, sculpted head, ear shells, lids, one continuous loft per leg, paws, tail) is merged by `SkinnedGeometryBuilder` into a single `SkinnedMesh`, bound to the rig that `update()` animates (`bodyGroup`, `chestGroup`, `legFL.pivot`, `tailJoints`, … are `THREE.Bone`s). Inner ears, eyes, nose and hairs are four more skinned meshes on the same skeleton, and the x-ray ghost is one skinned twin of the coat: about 7 draw calls in all.
    - **Adding a part:** build its geometry in a bone's bind frame and `coatB.add(geo, mat(bone), weights, shade)`. Don't add loose child meshes to bones; each costs a draw call plus a ghost and a shadow pass.
    - **Rest transforms are the bind pose.** Changing a bone's constructed position or an offset constant (`FORE_ELBOW`, `HIND_HOCK`, …) moves the geometry with it; changing a pose number in `update()` does not.
    - **Foot planting:** after posing, `update()` shifts `bodyGroup` so the lowest paw contact (heel/pad/toe per paw) sits at `state.y`. Standing poses are pinned both ways; `rest` is only pushed up; `jump` is skipped. New poses therefore need plausible leg angles, not an exact body height.
    - **Pupil and eyeshine:** `uPupil` follows `state.exposure` (slit under lamps, round in the dark, wide when alarmed). Night eyeshine shows through dilated pupils only.

---

## 5. Mechanics reference (current tuning)

Every value lives in plain config objects: `SURVIVAL_CONFIG`, `WEATHER_SCHEDULE`, `STEALTH_CONFIG`, `CAT_CONFIG`, and the constants at the top of `npc.ts`.

| System | Values |
|---|---|
| Cat | Walk 2.6 m/s, sneak 1.3 m/s, 25% slower at zero hunger. Radius 0.22 m, height 0.38 m. Jump 0.36–0.48 s |
| Human | Radius 0.32 m, height 1.75 m. Routine 1.45 m/s, approach 1.85 m/s, 5.5 s approach timeout |
| Weather | Dry 0:00 → warning 2:00 (lamps on) → stockroom door shuts 2:30 → storm 3:00 → clearing 5:00 |
| Hunger | Starts 45, drains 0.15/s, each portion restores 35 |
| Warmth | Starts 85. Exposed in the storm it drains 0.15 + 0.70 × wetness /s. Soaked under an awning it drains 0.25 × wetness /s. A bed restores 3/s. At zero the run fails ("frozen") |
| Wetness | Gains +0.025/s outdoors in the storm. Dries −0.015/s under cover, −0.08/s in a bed, −0.01/s outdoors while clearing |
| Sight | 7 m range, 100° cone. Alert at suspicion 0.35, approach at 1.0. Sneaking multiplies gain by 0.56. Decays 0.48/s |
| Scent | 10.5 m when dry, 5 m outdoors in the storm |
| Win | Storm cleared **and** has eaten **and** resting in a bed |

`shelterStatus` is one of `exposed | awning | indoor | bed`. Every non-exposed status stops wetting and dries the coat slowly. Warmth is only *restored* while resting in a bed. An `indoor` shelter stops the warmth drain; an `awning` still drains 0.25 × wetness /s during the storm. Outdoors after the storm, a wet cat (wetness > 0.15) keeps losing 0.12 × wetness /s. All 16 landmarks feed the area-grouped journal in the pause panel (`StatusModals.tsx`, which scrolls).

---

## 6. Style guide (keep new work in this look)

- **Mood:** rainy autumn dusk in a Nova Scotia harbour town, like a handcrafted miniature diorama.
  - Cool blue-violet ambience: sky `#1c2340`, fog `#2c3248`, hemisphere light `#a3abc4`.
  - Warm amber practicals: windows, lamps `#ffb357` to `#ffc27a`.
  - Wet, reflective asphalt with puddles, and red/orange maple leaves scattered on curbs and yards.
- **Materials:** procedural canvas textures (`textures.ts`) plus offline **Bob-modeled GLB assets** authored in `assets/bob/*.pipe` and exported via `bob eval --scene --out public/models/<name>.glb` (loaded progressively via `src/render/bobModels.ts` with procedural fallback and `NEXT_PUBLIC_BASE_PATH` support). No runtime CDNs, no API keys, no downloaded external assets.
  - **Buildings:** clapboard (blue, sage, yellow, red, grey, white, all from `makeClapboard`), weathered brick (tint `brickMap` via `color`), precast concrete (`concretePanelMap`), weathered grey boards, asphalt shingles, tar roofs with puddles.
  - **Trim:** white (`trimWhite`) on houses, stone coping on civic and commercial buildings.
- **Shapes:** simple boxes, cylinders and extrusions with chunky trim (cased windows with sill and header, corner boards, parapets with coping). Gable ends face the street, with the ridge along Z.
- **Windows sell the night.** Mix warm, cool and dark panes; `windowFor(kit, i)` varies them deterministically.
- **Signage:** canvas text via `addSign`. Use serif for old civic signs, sans-serif for modern ones. Low glow (0.35–0.8) except neon (about 1.6).
  - From this camera you see the **+Z and +X faces and the roofs** of anything.
  - Buildings south of the street therefore show their backs. Put signs on +X walls, rooftops, or double-sided frames.
- **Readability beats realism.** Gameplay objects must read at gameplay zoom:
  - **Crawl spots:** dark AO decal underneath, clear gap.
  - **Perches:** flat tops at cat-jump height (0.45–1.25 m).
  - **Light hazards:** visible pool and halo.
  - **Cover:** a roof or awning you can see.
- **Palette accents in use:** fire red `#b3201c`, police navy `#1d2b4a` and blue `#7aa6ff`, hospital blue `#1f5fa8`, diner neon `#ff5a8a`, teal canvas `#2f6b66`, safety yellow `#d9b23a`.
- **Animated props** (flag, laundry, steam) respond to `state.windIntensity` and `state.rainIntensity`. That keeps the weather cue consistent; do the same for new ones.

---

## 7. Recipes

**Add a building**
1. Add a footprint to `HARBOUR_STREET_FOOTPRINTS` (or a new `src/world/<block>.ts` with its own table).
2. Add `footprintSolid(f)` plus any detail solids.
3. In a district module, create a `Group` and a `MatMap` (`m = mat => kit.fade(key, mat)`), then call `buildGableHouse` or `buildFlatBlock`.
4. If it can hide the cat (anything south of where the cat walks, or tall), call `kit.registerOccluderFade`.
5. Run the tests. The reachability flood-fill fails if you sealed off a landmark, bed or food.

**Add a crawl spot:** follow invariant 5. Add a `CoverZone` (`awning`, shadeFactor around 0.15–0.2) listed *before* any enclosing zone, plus an `addAO` decal underneath, and assert it in the crawl-spot test.

**Add a perch:** a solid, a `WalkableSurface` at the same height, and `perchLinks(id, label, floorPoint, topPoint)`. Keep the top point at least the cat radius (0.22 m) inside the surface edges.

**Add a lamp:** add a `LampZone` with `castsLight: false` and a `turnsOnAt`. Build its fixture in a district module using `kit.lampBulbMat(id)`, so it brightens on schedule. Add `kit.addReflection(..., id)` only if the reflection lands on pavement.

**Add a landmark:** append it to the landmarks array. The journal and title count read the list's length. Persisted IDs survive, so **never rename existing landmark IDs**.

**Add an enterable interior:**
1. Add an `InteriorVolume` (`buildingId`).
2. Put the camera-facing walls (+Z and +X) and the roof in a fade group registered with `isActive: st => st.cat.insideBuildings.includes(buildingId)`.
3. Keep the back and west walls, floor and furniture permanent.
4. The firehall is the reference implementation.

**Add an enterable interior (hollow shell)** — supersedes the firehall pattern for south-row and other buildings whose *street front is the −Z wall*:
1. Write an `InteriorSpec` (see `RED_HOUSE_INTERIOR`): footprint, `wallT` 0.25, a `CatGap` on a camera-facing (+X/+Z) wall with **width ≥ 0.8** (the 0.25 m flood-fill grid fails below ~0.7), props (tall ones only against −X/−Z), shade factor and a landmark. Add it to `INTERIOR_SPECS` in `harbourStreet.ts`: its solids, perches, cover, volumes and landmark are spread in for you, and the building's old `footprintSolid` is dropped automatically.
2. In the district module make **three groups** and call `buildGableHouse({ hollow: { spec, far, mFar } })`:
   - `near` (key `K`): +Z/+X walls, roof, chimney. Ghosts when inside or occluded; hidden only when inside.
   - `far` (key `K-far`): −Z/−X walls and street-side trim (porch, awning). Ghosts when occluded and *not* inside; stays solid as the backdrop when inside.
   - `contents`: `buildInterior(kit, spec, contents)`. Plain materials, drawn only while inside.
   Then call `kit.registerInterior({...})`. **Do not also call `shell()`/`registerOccluderFade` for the same key.**
3. A permanent far wall would hide the cat on the sidewalk: never skip the near/far split.
4. Contents are never `markDynamic` (one draw call per mesh) and never left loose in `root` (merged into the never-culled centre cell); `registerInterior` batches them as their own container.
5. Rain streaks are suppressed inside the room volume while the cat is indoors; the indoor `CoverZone` must be the inner rectangle only.
6. Tests: copy the `red house` tests (gap passable by cat / blocked for human, sealed perimeter, flood fill for cat and human, walk-in). `floodReachable` takes an actor.
**Roadmap:** P1 laundromat & diner interiors (**done**) · P1.5 painted "peek" window textures for non-enterable buildings (static iso image, no extra geometry) · P2 police ground floor and saltbox · leave the hose tower, blue house, second house and store alone (invariant 3). Interiors are *dry, not warm*: they stop the warmth drain but never restore it, and add no beds or food.

**Add a vehicle:** create a `VehicleSpot` and spread `vehicleSolids(v)` into the solids. For the visual, use `kit.buildHatchback` (cars) or copy `buildFireEngine` / `buildAmbulance`. Keep everything below `chassisMinY` empty except the wheels.

---

## 8. Performance budget

**Target (from the brief):** 30 fps on a midrange Android phone, 60 fps on desktop.

**Measured** with `renderer.info`, desktop 1280×720, headless SwiftShader. These counts are real, but frame times from this setup are not meaningful:

| Spot | Calls before → after expansion | Triangles before → after |
|---|---|---|
| Garage spawn | 156 → 165 | 31k → 56k |
| Store alley | 213 → 259 | 36k → 67k |
| Porch | 176 → 216 | 32k → 62k |
| Side passage | 129 → 187 | 30k → 63k |
| New areas (firehall, hospital, south sidewalk) | n/a → 183–222 | n/a → 59–63k |

**Display targets (desktop 1080p and a high-DPI phone in landscape):**
- **Pixel ratio:** high and medium render at up to 2× (`renderer.ts`), low at 1×; every post-processed tier uses 4× MSAA. A phone in landscape (~832×384 CSS) at 2× is ~1.3 MP, fewer pixels than a 1080p desktop frame.
- **Adaptive resolution:** `reportFrame` drops the pixel ratio in steps (1 → 0.85 → 0.72 → 0.6 of the tier's ratio) after two 1.5 s windows under 45 fps, and climbs back after eight vsync-bound windows. Disabled on software GL, so headless tests always see step 0.
- **Framing:** `IsometricCameraRig.frustumFor(aspect)` shows 10 m tall but never more than 18 m across (and at least 8 m across on tall screens), so wide, short phone screens zoom in instead of shrinking the cat.
- **UI:** `.touch-only` (stick, Sneak/Sniff) shows on any touch-capable device; `.desktop-only` (key legend) on mouse + keyboard. `.ui-scale` zooms HUD, title and modals 1.25× at ≥1600×880 and 1.6× at ≥2400×1300. Tapping Play on a touch device requests fullscreen and a landscape lock (`src/components/immersive.ts`).
- **Untested on hardware:** all of this was verified in headless Chromium with emulated viewports; real-device fps is still task T2.

Things that keep this budget:
- No new `PointLight`s.
- Instanced fences, leaves and berries.
- Spatial batch cells.
- Each fade group is batched internally and frustum-culled as a unit.

Before adding much more:
- **Measure on a real phone first** (T2).
- **Long instanced runs are never culled.** Their bounds span their whole length; the 93 m back-yard picket fence is one example.
- **Shrubs are the triangle hogs** (4 × 80-triangle icospheres each).

---

**Cat cost (same setup, calls / triangles, old segmented cat → skinned cat):** spawn 229 / 54k → 106 / 64k; walk 224 / 56k → 101 / 66k; storm 355 / 76k → 232 / 86k; porch bed 321 / 73k → 198 / 83k. The old cat was ~60 coat meshes, each with an x-ray twin and a shadow pass; the skinned cat is ~7 calls. Tessellation is tuned for ~60 px on screen; raise loft samples / sphere segments only if the cat is ever shown much closer.

**Interior cost (headless SwiftShader, 1280×720, calls / triangles):** red-house room centre 247 (solid house) → 286 / 60k after the detail passes; storm inside 288 / 68k; sidewalk ≈ +9. The detail layers (textured floor/walls, windows, art, decals, FX) cost ~+19 calls over the bare room: each distinct material is one batch. **Measure on a phone (T2) before adding more rooms; if it misses, merge materials first** (e.g. one shared decal/glow atlas, fold `slicker`/`frame`/`upholstery` into one vertex-coloured material).

## 9. Task list (prioritised)

Each task has an acceptance check. Do them in order unless the user says otherwise.

### Completed (archived)
- **T1. Test and typecheck scripts** — **Done** (`package.json` has `test`, `test:node`, `typecheck`; `tsc` is clean; unused template packages removed).
- **T4. Fish shop with covered walkway** — **Done** (`wharf.ts`, `HARBOUR_STREET_FOOTPRINTS.fishShop`, `surface-wharf-deck`, `cover-fish-shop-walkway`).
- **T5. Enterable interiors** — **Done** (Red House, Laundromat, and Diner hollow shells + interiors).
- **T6. Generalised NPCs (`npc-neighbour`, `npc-yard-dog`)** — **Done** (`WorldDef.npcs`, `stepExtraNpcs`, `createExtraNpcs.ts`).
- **T7. Day 2 fallback bed** — **Done** (`bed-red-house-porch`, gated to `day >= 2`).
- **T8. Day/night cycle & Day 2+** — **Done** (`advanceToNextDay`, v2 `ProgressRecord` migration).
- **T9. Occlusion-fade consistency** — **Done** (original block buildings and Harbour Street buildings occlusion-fade consistently).
- **T12. Landmark journal grouping** — **Done** (`LANDMARK_GROUPS` in `StatusModals.tsx`).

### Remaining tasks
- **T2. Real-device performance pass.**
  - Play the storm (`advanceTime(185)`) on a midrange Android phone and on desktop. Record device, browser, rain toggle, fps, and calls/triangles at the spawn, store, firehall and south sidewalk.
  - If mobile misses 30 fps, try these first:
    - cut the shrubs' icosphere detail
    - split the back fence into segments
    - lower the shadow map size on phones
  - **Check:** numbers recorded in this file.
- **T3. Manual First Rain & Day 2 regression.**
  - Play full runs that end at the garage bed and at the porch bed, plus a detour to the firehall during the storm and a Day 1 → Day 2 continuation.
  - **Check:** the run completes, retry resets cleanly, Day 2 entities/bed/bowl appear, and the journal updates.
- **T10. Environmental audio** (`src/audio/soundEngine.ts`): a firehall bay echo, hospital HVAC hum, laundromat dryer, diner neon buzz, and a flag flap that scales with `windIntensity`.
  - Audio must be distance-based from the cat and respect the existing volume settings.
- **T11. Cat animation, menu and settings, and a mobile safe-area pass**, per brief milestone 6.

### Known gaps and small issues (pick up opportunistically)
- **Visual-only props without collision** (the cat walks through them): shrubs, spruces, the hedge blobs above the hedge box, flagpoles at the post office, mailbox posts, the woodpile, the clothesline, and the shed roof overhang. That matches the original block's habit with spruces and shrubs. Add solids only if a prop should block or shelter the cat.
- **South-row street facades** are modelled but never seen from this camera, except through a fade.
- **No wet reflections for south streetlamps.** Their mirrored point lands on grass.
- **The bus-shelter panels block movement but not sight** (glass). The shelter roof is decorative; cover comes from its cover zone.
- **Back yards end at the world boundary** (z = 29) with a picket fence. There are no lot-dividing fences, on purpose, so yards don't become dead ends.
- **The hospital penthouse sits north of normal walk paths** (`hose-tower` fades via `civicWest.ts`).
