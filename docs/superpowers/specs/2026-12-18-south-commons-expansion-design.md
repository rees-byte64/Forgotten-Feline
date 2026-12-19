# Design: South Commons — Alleyways, Harbour Park & Botanical Greenhouse

## 1. Intent & Why
Transform *Forgotten Feline*'s town from a single east–west street strip into a **multilayered coastal neighbourhood** where slipping off Harbour Street through rain-slick alleyways rewards curiosity with quiet back-lane atmosphere, a sheltered town park with a rain-rippled pond, and a glowing Victorian glass greenhouse. Every layer prioritizes handcrafted diorama mood, verticality, and tactile cat-scale storytelling.

## 2. Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Add three distinct, connected experiential layers south of the existing South Row: **Cut-Through Alleyways & Back Lane**, **Harbour Commons Park & Pond**, and an **Enterable Botanical Greenhouse**.
  - Deliver rich cat-scale interaction in every zone: crawl-unders, perches, dry shelter, stealth shortcuts, warm practical lighting, and weather-reactive micro-details.
  - Keep **Day 1 (*First Rain*)** balance untouched while rewarding **Day 2+** exploration with a cozy greenhouse bed, a park food spot, and a gentle park caretaker.
  - Maintain mobile/desktop rendering budgets via 2D spatial culling and strict batching/instancing.
- **Non-Goals:**
  - No changes to First Rain's original block, Day 1 food/bed positions, or shopkeeper routes.
  - No external image/model assets or new real `PointLight`s.
- **Anti-Goals:**
  - Flat, empty grass sprawl with sparse props.
  - Draw-call spikes on Harbour Street caused by unculled south geometry.
  - Dead-end yards or blocked flood-fill paths that trap the cat or break existing NPC routes (notably `npc-yard-dog` behind the Duplex).

## 3. Approaches Considered
- **Approach A — Southward Depth *(Chosen)*:** Extend `maxZ` from `29` to `49` behind the South Row, creating a front-street → back-alley → park/greenhouse hierarchy with a dedicated south spatial batch cell.
- **Approach B — East/West Street Extensions:** Rejected because it stretches the town into a ~120 m corridor rather than adding depth.
- **Approach C — Pocket Infill (`z ≤ 29`):** Rejected because a pond and enterable greenhouse would feel cramped inside the existing gaps.

## 4. Spatial Layout & Coordinates
- **World bounds:** `minX: -46, maxX: 47, minZ: -24.5, maxZ: 49.0`.
- **Camera clamp (`src/render/camera.ts`):** `tz` extended from `26.0` to `45.5`.
- **2D Spatial Batching (`src/render/createTown.ts`):** Split `root` static batches into `(w | c | e) × (n | s)` at `wz = 28.0`. When the player is on Harbour Street, the entire South Commons is frustum-culled.
- **Segmented Back Fence (`src/render/district/streetscape.ts`):** Replace the single 93 m picket line at `z = 28.88` with lot-back segments aligned to each South Row building, opening every alley cut-through into the Back Lane.
- **New data & render modules:**
  - `src/world/southCommons.ts` — footprints, solids, surfaces, jump links, cover zones, greenhouse `InteriorSpec`, lamps, landmarks, and Day 2+ bed/food/NPC (spread into `FIRST_BLOCK`).
  - `src/render/district/southCommons.ts` — procedural builder for alleys, back lane, park, pond, footbridge, gazebo, and greenhouse.

## 5. Multilayered Build Plan
1. **Layer 1 — Infrastructure & Culling:** Bounds, camera clamp, `baseTerrain` extension, 2D spatial batching, segmented back fences.
2. **Layer 2 — Cut-Through Alleyways & Cobble Back Lane:** West Alley & Diner Service Alley crawl-under dumpsters, crate/milk-crate/pallet perches, clotheslines, puddles, wall-mounted alley sconces (`castsLight: false`), and rain-slick cobblestone Back Lane (`z = 29.2..32.8`).
3. **Layer 3 — Harbour Commons Park, Pond & Gazebo:** Rain-rippled sunken pond (`y = -0.18`), flush timber footbridge, stepping boulder perch, dry timber gazebo with occluder-fade roof, 2 crawl-under park benches, 3 park lanterns (`castsLight: false`), weeping willow, autumn maples, spruces, and fallen maple leaves.
4. **Layer 4 — Enterable Botanical Greenhouse & Day 2+ Rewards:** Hollow-shell iron-and-glass conservatory (`x = 10..23, z = 34.5..43.5`) with `+X` cat-gap vent (`width: 1.0`, `lintelY: 0.56`), potting bench / seedling table / fern planter perches, terracotta pots, hanging grow-lights, mist motes, Day 2+ cedar cot (`bed-greenhouse-cot`), gazebo picnic tin (`food-park-picnic`), and Day 2+ groundskeeper (`npc-groundskeeper`).
5. **Layer 5 — Immersion & Verification:** Distance-attenuated greenhouse glass-rain and pond-patter audio hooks in `soundEngine.ts`, `"South Commons"` landmark group in `StatusModals.tsx`, simulation & reachability tests in `simulation.test.ts`, and Playwright visual verification screenshots.

## 6. Calls Made
- Existing South Row back yards (`z = 26.5..29.0`) remain intact so `npc-yard-dog` and existing props stay untouched.
- Timber footbridge is flush-walkable over the sunken pond (`y = -0.18`) for fluid crossing without a jump prompt.
- Day 2+ park groundskeeper reuses the existing `citizen` rig/behavior.
- 4 new landmarks grouped under `"South Commons"`: *Back-Alley Lane*, *Harbour Commons Pond*, *Park Gazebo*, and *Botanical Greenhouse*.
