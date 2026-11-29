# Agent instructions

Read [`HANDOFF.md`](./HANDOFF.md) before making changes. It covers:

- the current state of the game and how to run and verify it
- the invariants for mechanics and rendering
- the visual style guide
- recipes for adding buildings, perches, crawl spots, lamps and interiors
- the prioritised task list (T1–T12)

The game design brief is `public/assets/aistudio/Forgotten-Feline-Build-Plan_f5d1279c.md`.

Minimum checks before committing:
- `bun test src/game/simulation.test.ts`
- `npx tsc --noEmit` (4 known errors in the test file; see HANDOFF §2)
- `npx eslint src`
- `npx next build`
