# South Commons Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand *Forgotten Feline* southward (`z = 29 → 49`) with a multilayered district: dressed cut-through alleyways & a rain-slick Cobble Back Lane, Harbour Commons Park with a rain-rippled pond, timber footbridge & dry gazebo, and an enterable Victorian Botanical Greenhouse — preserving Day 1 (*First Rain*) balance while adding Day 2+ survival rewards, 2D spatial culling, subtle environmental audio, and full test + visual verification.

**Architecture:** Pure-TS gameplay/world data lives in `src/world/southCommons.ts` spread into `FIRST_BLOCK` (`src/world/firstBlock.ts`). Procedural diorama visuals live in `src/render/district/southCommons.ts`, built via `TownKit` and batched into a new south spatial culling row (`wz >= 28.0`) in `src/render/createTown.ts` so Harbour Street draw calls stay flat. The greenhouse uses the existing hollow-shell `InteriorSpec` + `kit.registerInterior` pattern.

**Tech Stack:** Next.js, TypeScript, Three.js (procedural canvas textures & custom GLSL shaders), Web Audio API, Bun / Node `node:test`, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-18-south-commons-expansion-design.md`

## Global Constraints
- First Rain's original block, Day 1 foods/beds, and shopkeeper routes stay untouched (invariant 3).
- No `Math.random` in `src/game/*` or `src/world/*`.
- All new lamps must have `castsLight: false` (no new `PointLight`s).
- Track all geometries/materials/textures/instanced meshes via `TownKit`. No per-frame allocations in `onUpdate`.
- Existing South Row cat-gaps (`diner` at `x=-5, z=24.4`, `redHouse` at `x=9.5, z=24.6`, `laundromat` at `x=18, z=24.4`) and `npc-yard-dog` patrol (`x=21..26.5, z=27.8..28.68`) must remain unobstructed.
- Minimum checks before completion: `bun test` (or `npm run test:node`), `npx tsc --noEmit`, `npx eslint src app`, `npx next build`, plus Playwright visual verification screenshots.

## Review Focus
1. Yard Dog & South Row cat-gap clearance.
2. Greenhouse perimeter sealing & cat-only `+X` vent entry (`width: 1.0`, `lintelY: 0.56`).
3. Pond water barriers vs. flush walkable timber footbridge (`x = -13.0..-10.6`).
4. Day 1 invariance & Day 2+ gating (`bed-greenhouse-cot`, `food-park-picnic`, `npc-groundskeeper`).
5. Groundskeeper storm sheltering to Park Gazebo without clipping benches or pond barriers.

---

- [ ] **Task 1:** Save design spec & plan docs + Layer 1 infrastructure (`bounds.maxZ: 49.0`, camera clamp `45.5`, `baseTerrain` extension, 2D `s`/`n` × `w`/`c`/`e` spatial batching, segmented back fence, remove lane-blocking spruces).
- [ ] **Task 2:** Create `src/world/southCommons.ts`, wire spreads into `FIRST_BLOCK`, add `"South Commons"` landmark group in `src/components/StatusModals.tsx`.
- [ ] **Task 3:** Create `src/render/district/southCommons.ts`, integrate into `src/render/createTown.ts` (+ Day 2 `food-park-picnic` mesh).
- [ ] **Task 4:** Add greenhouse glass-rain & pond-patter ambient audio hooks in `src/audio/soundEngine.ts` and `src/components/ForgottenFelineGame.tsx`.
- [ ] **Task 5:** Add comprehensive simulation tests in `src/game/simulation.test.ts`, run `test`, `tsc`, `eslint`, `next build`, and capture + inspect Playwright screenshots & draw-call stats.
