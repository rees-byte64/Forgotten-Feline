# Agent instructions

Read [`HANDOFF.md`](./HANDOFF.md) before making changes. It covers:

- the current state of the game and how to run and verify it
- the invariants for mechanics and rendering
- the visual style guide
- recipes for adding buildings, perches, crawl spots, lamps and interiors
- the prioritised task list (T1–T12)

The game design brief is `public/assets/aistudio/Forgotten-Feline-Build-Plan_f5d1279c.md`.

Minimum checks before committing:
- `bun test` (or `npm run test:node` when Bun is unavailable)
- `npx tsc --noEmit`
- `npx eslint src app`
- `npx next build`
