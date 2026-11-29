# Forgotten Feline
## Standalone build plan for a 3D isometric Three.js survival game

**Build first:** A black stray cat finds food, sneaks past a shopkeeper, and waits out a rainstorm in a small harbour-town block. The browser-playable first scenario is **First Rain**. Start with milestones 0–3.

## 1. Instructions for the coding AI

Use this file as the game brief and implementation checklist. It contains the design and starting defaults needed to work without the original conversation or screenshots.

- **With workspace access:** Inspect the project and any `AGENTS.md`, `README.md`, `HANDOFF.md`, or `ROADMAP.md` that exists. Check the working tree if it is a Git repo. Reuse an existing Three.js project where appropriate. If the workspace is empty, create the web app there. If it contains an unrelated project, create a `forgotten-feline/` subdirectory.
- **With chat output only:** Return complete files with relative paths in runnable batches. The first batch should boot into the 3D scene. Include exact setup and run commands and name the next milestone at each checkpoint.
- **In either mode:** Write code and validate each milestone before building on it. Use simple meshes, flat colours, and local data. Make routine choices using the defaults below. Keep the build runnable without external art, hosted services, keys, or a backend.
- Implement milestones 0–3 for the initial handoff. If the user asks for the full demo, continue through milestones 4–6. Keep scope changes and asset polish separate from fixes to the core loop.
- Report the playable result, launch commands, which checks ran, and which remain unverified. If you can run a build but cannot open a browser, mark gameplay checks as pending.

## 2. Game brief

**Forgotten Feline** is a single-player survival game about a stray black cat in a fictional Nova Scotia harbour town. The town is fully 3D, seen from a fixed-angle orthographic isometric camera. Food takes you out into the neighbourhood. Weather sends you looking for shelter. You get better at surviving by learning which doors open, where the shadows fall, and which gaps lead somewhere dry.

### Design priorities

| Priority | What the player experiences |
| --- | --- |
| Survive by knowing the town | A hurried trip across open pavement feels different after you discover a sheltered route under a fence and along an awning. Remembered routes matter across days. |
| Play like a cat | Sneak beneath a parked car, follow food scents, hop onto a crate, and squeeze into spaces humans cannot enter. |
| Make weather change decisions | Wind, signs, and clouds warn of rain. A short exposed route becomes more costly as the cat soaks through. Temporary cover buys time, and a proper bed lets you recover. |
| Make danger readable | A light exposes the pavement, a shopkeeper turns toward the cat, and a dog sniffs at cover. The player can trace each reaction to something they saw, heard, or did. |

**Core loop:** Leave shelter → find or sniff out food → cross town using cover and shortcuts → react to the rain warning → find a dry bed and recover → set out again with a better idea of where to go.

**First Rain** is a five-to-seven-minute guided scenario with free route choice. Start in daylight or early dusk at the old garage. Eat from either of two sources and reach either bed to wait out the storm. The full demo continues into a second day and adds a neighbouring block.

## 3. Platform and project setup

| Decision | Starting default |
| --- | --- |
| Stack | **Three.js (WebGL), TypeScript, and Vite.** Use Three.js directly for a new repo. Use HTML/CSS for HUD, menus, controls, and accessibility labels. |
| Device target | Landscape mobile browser with desktop keyboard support. Keep desktop and mobile on the same simulation. Target installed web app or native wrappers only if requested later. |
| Camera | `OrthographicCamera`, 45° compass yaw and roughly 35° downward pitch, aimed at a damped follow target. Fix yaw and pitch during play. |
| Coordinates | Metres, Y-up, XZ ground plane. Treat the world as a small continuous scene with authored rooms and exterior routes. |
| Movement and collision | Kinematic player and NPCs, explicit solid volumes and walkable surfaces, authored jump destinations. Keep simulation geometry separate from visual meshes. |
| Dependencies | Start with Three.js and the TypeScript/Vite tooling. Reuse the repo's test runner or add a small TypeScript runner when testing simulation logic. Record Node and dependency versions and commit the lockfile. |

### Suggested project layout

| Path | Responsibility |
| --- | --- |
| `index.html`, `src/main.ts` | Mount the app, check rendering support, and bootstrap menus and gameplay. |
| `src/game/Game.ts`, `src/game/Simulation.ts` | Manage the run, pause, restart, fixed updates, and render interpolation. Own the authoritative mutable run state. |
| `src/world/firstBlock.ts`, `src/world/types.ts` | Author stable IDs, building and room bounds, obstacles, cover, food, shelters, lights, jumps, and NPC routes. Keep data in plain TypeScript structures. |
| `src/game/cat.ts`, `src/game/collision.ts` | Perform movement, surface and clearance checks, perch selection, and ordered interaction targeting. |
| `src/game/weather.ts`, `src/game/survival.ts`, `src/game/stealth.ts`, `src/game/npc.ts` | Advance the clock and storm, needs and rest, exposure and detection, and routine-based actor behaviour. Add these when their milestone calls for them. |
| `src/render/createTown.ts`, `src/render/camera.ts` | Render the world and characters, manage lighting and roofs, and follow the cat. |
| `src/input/controls.ts`, `src/ui/` | Combine keyboard and pointer state into a common input snapshot. Render HUD, prompts, and menus. |
| `src/save/progress.ts`, `tests/`, `README.md` | Add persistence in milestone 4, regression checks as mechanics land, and setup and controls documentation. |

Keep the gameplay functions usable without a canvas or DOM. Use the same authored distances and positions for rendering and gameplay, with visual-only geometry excluded from collision. As the project grows, move related files together when it improves readability.

### Game loop

1. Sample held actions and queue pressed edges. Use `requestAnimationFrame` with a **60 Hz fixed simulation step**. Cap backlog after slow frames and consume each edge once. Interpolate visuals for rendering.
2. In a tick, advance world time and schedules, move the cat and resolve collision, update shelter/exposure and resolve interactions, update NPCs, then advance needs and check outcomes. Re-evaluate shelter immediately when a rest interaction succeeds.
3. Clear held inputs and pause the simulation on visibility loss. Resume through a clear prompt. Restart resets time, NPCs, food, cues, controls, and player state. Reuse renderer resources or dispose old objects and listeners when the app is torn down.
4. Use one simulation clock for food, schedules, needs, cycle time, and UI hints. Keep ambience and visual rain particles separate so a change in rendering quality cannot alter survival.

## 4. Controls, cat, and camera

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | WASD or arrows | Left virtual stick |
| Sneak | Hold Shift | Hold **Sneak** |
| Sniff | Hold Q | Hold **Sniff** |
| Interact | E | Context button showing **Eat**, **Jump**, **Squeeze**, or **Rest** |
| Jump shortcut | Space | Use the context button when a reachable perch is selected |
| Pause / resume | Esc | Pause icon |

- Project movement onto camera-relative ground axes. Start at **2.6 m/s walk** and **1.3 m/s sneak**. Preserve analogue stick magnitude and clamp diagonal speed. Start with a collision footprint around **0.22 m radius** and **0.38 m height**, then tune against doorways, cars, and the porch gap.
- Use a small dead zone and direction smoothing on the virtual stick. Give the stick and each button separate pointer tracking. Handle release, cancel, and focus loss. Verify movement and Sneak or Sniff can be held together. Keep touch targets clear of display cutouts and browser gestures within the game area.
- Select a reachable interaction in front of the cat using distance, facing, and a clear path. Prioritize nearby food or a bed over an overlapping jump prompt. Use the same selection for the label and its action. Show legal jump landings with a subtle shape on the surface.
- Move across a walkable surface with horizontal collision and wall sliding. Use height and clearance checks for under-car and under-porch gaps. Doors and solids block movement. Secure the map boundary. Recovery from an invalid cat position should use its last valid grounded position.
- Start with authored floor → crate → loading ledge and floor → low fence → yard routes. Choose one nearby perch at a time. Test a short jump arc for clearance and confirm a legal landing before committing. Use the same collision volumes while advancing the arc. Give every ledge a safe route down. Squeeze passages can be physical gaps in the first scenario. Use **Squeeze** only when a passage needs an assisted transition later.
- Dampen camera movement and clamp it to the block. Frame the cat with enough space ahead to read the next crossing and keep control labels clear of the play area. Give the black coat a subtle edge light and a restrained silhouette cue behind occluders.
- Give each enterable building a roof group, a camera-facing wall group, and an authored interior volume. When the cat enters, fade or hide those visual groups and expose the interior. Restore the shell on exit. Keep collision, cover, rain protection, and NPC sight independent of this presentation.

## 5. Town design and first scenario

### First playable block

Use a compact block of roughly **50 × 42 m**. Start the cat near the garage entrance. Place both food sources about 12–25 m of travel away along ordinary walking routes. Place one sheltered crossing and one exposed shortcut between the store and the blue house. Validate distances on foot before adding decoration.

| Location | Build for First Rain | What the player learns |
| --- | --- | --- |
| Corner store | Brick shop, service door to one explorable stockroom, loading lane, dumpster, crates, and a lamp. Food source A is a scrap by the bin. An employee carries a box between the stockroom and loading bay. | The lamp reveals the shortest approach. The cat can go under the parked car or behind crates, then cross when the employee turns away. |
| Blue house | Porch with a crawlspace entrance, backyard, and fence gap. Food source B is a bowl by the back steps. A dry bed sits under the porch behind the entry. | The sheltered route and cat-sized gap give a closer alternative to the garage. The yard can be reached from the lane or via the low fence. |
| Second house | Exterior, covered side passage and yard linked to the blue house through a fence gap. | Connect the houses without requiring the player to step into the brightly lit street. |
| Old garage | One-room interior, a permanent gap in the siding, dry bed, and open gravel lot. | A reliable fallback. Approaching across the lot exposes the cat to rain for the final stretch. |

Provide a continuous route between the food sources and both beds after closing, even when the stockroom door shuts. Give the stockroom a cat-only exit and keep it visible from inside. Buildings with closed doors still need an obvious route around them. Include shade below the car, cover behind the dumpster, and a dry passage beneath the awning. Each should have a clear silhouette and a reason to use it.

### Expand once the block works

Add a **fish shop** with a covered walkway, **one enterable house** with a basement-window route, and one additional sleeping spot in the next block. Add a neighbour who leaves food out on a readable schedule and a yard dog behind a fence. The dog should make one route temporarily risky without taking both shelters away. Reuse the same doors, food, lighting, and cover rules as the first block.

## 6. Survival, weather, and stealth

All numbers below are initial tuning values. Keep them in plain configuration and adjust after testing the first run.

### Needs and shelter

| Stat | First Rain rules |
| --- | --- |
| **Hunger** | 0–100, where a full bar means fed. Start at 45, drain about 0.15/s while active or resting, and restore 35 per consumed portion up to the cap. At zero, the cat tires and moves about 25% slower. Hunger stays recoverable by eating. |
| **Warmth** | 0–100, start at 85. Outside during the storm, it declines as the coat gets wet. Use `0.15 + 0.70 × wetness` points/s while exposed. At zero, end the first scenario and offer **Retry**. |
| **Wetness** | Internal 0–1 value. Start dry. During the storm gain about 0.025/s outdoors. Under an awning, stop gaining wetness and dry slowly, about 0.015/s. In a bed, dry about 0.08/s and restore about 3 Warmth/s. During the storm, a soaked cat under a simple awning still loses some warmth, about `0.25 × wetness` points/s. Keep wetness readable through the cat's coat and an optional **Soaked** cue. |
| **Food** | Consume one portion only when the cat can reach it and the player presses **Eat**. Start with two available portions, one per source. Restock once per new day in the expanded demo according to each source's schedule. |
| **Bed** | Use **Rest** inside an active dry bed zone. Weather and time continue during rest. Movement or another press cancels rest. The first scenario ends when the storm has cleared, the cat is resting in a bed, and the cat ate at least once during the run. Show **Find food** if the rain has cleared and the player still needs to eat. |

Temporary cover blocks the rain but provides less protection than a bed. The player can use it to reassess the route. Make both beds active throughout the first scenario so a failed approach always leaves another possibility.

### Weather and time

Use a deterministic schedule for First Rain so a player can learn the route and testers can repeat it. Let players finish after the clearing if they need more time to find food or locate a bed.

| Elapsed active time | State | Player cue and effects |
| --- | --- | --- |
| 0:00–2:00 | Dry | Shopkeeper starts a routine. Learn the cat's controls and discover food or cover. |
| 2:00–3:00 | Storm warning | Wind picks up, signs rattle, and **Storm approaching** appears in the HUD. Porch and shop lamps switch on at the start of the warning. The stockroom closes 30 seconds into the warning. |
| 3:00–5:00 | Storm | Steady rain adds wetness outdoors. Cover zones stop the increase. Outdoor food scents weaken. Use lighting and puddle sheen to sell the storm. |
| 5:00 onward | Clearing | Rain stops, the cat begins drying outside at about 0.01/s, and the player can complete the run from either bed if all conditions are met. |

In milestone 5, add a new-day phase after resting through a storm. Advance day count and restock schedules exactly once, keeping discovered shelters and routes. Keep a reliably reachable shelter in each block.

### Shadows, scent, and NPCs

- **Exposure:** Use authored ambient and lamp zones with a value from 0 to 1. Link each switched lamp's gameplay zone to the same schedule as its visible light. An occluded or covered cat can be less exposed even within a lamp zone. Keep solid cover for blocking line of sight. Use Sneak to reduce detection gain and widen the margin for crossing dim areas.
- **Human sight:** Check range, horizontal field of view, and occlusion to the cat. Start with a 7 m maximum range and a 100° cone. Accumulate suspicion while visible, faster in light or up close. Aim for a warning after roughly half a second in strong light and a confirmed sighting after about 1–2 seconds, with extra time in shadow. Decay suspicion promptly after breaking sight. A nearby human can still spot a cat in shadow when the view is clear.
- **Human behaviour:** Use `ROUTINE → ALERT → APPROACH → RETURN`. Follow short authored waypoint routes. Show a head turn or question icon when alert. Approach the last seen location, with a time limit and a return path. Stopping for at most a few seconds to look around creates time to choose a new route. Keep humans out of cat-only passages. While the human is actively approaching the cat, block eating from the store scrap when the human is within 1.5 m and has clear sight. Show **Wait for an opening**. The cat can retreat to cover and try again. The human has no capture action.
- **Food scent:** While Sniff is held, reveal a local trail for available portions within about 10 m using short wisps. Shrink effective outdoor range to roughly 5 m during heavy rain. Keep indoor and covered trails useful. Use authored path points between a source and nearby approaches so scent cues lead toward an accessible route or a relatable landmark. Remove the cue when consumed. A closed door can end a trail at the entrance.
- **Dogs, after the first scenario:** Use a yard waypoint loop and a short-range scent check. A dog may notice movement behind visual cover if the cat is nearby and there is an open route through the yard. Fences and cat-only exits keep the escape readable.

## 7. HUD, visual direction, and browser performance

### Screen layout

- Top left: **Hunger** and **Warmth** with distinct icons and fills. Use labels and shape changes as well as colour to indicate low stats.
- Top centre: weather alert and concise goal text when action is needed, such as **Find shelter**, **Find food**, or **Rest through the storm**.
- Top right: pause button. Bottom left: stick. Bottom right: Sneak, Sniff, and the context action when available. Use mobile safe-area insets and reserve an unobstructed central view. In portrait, show a compact rotate prompt and pause until playable.
- Keep the first scenario's onboarding brief. Teach Sneak as the cat nears the store, Sniff when food is nearby, and Rest in the first bed. Pair rain audio and NPC sounds with visible cues. Offer a rain-effect toggle and separate volume controls during polish.

### Visual and technical targets

The rain-soaked harbour town should feel like a handcrafted 3D miniature. Use cool blue shadows, lit shop windows, wet asphalt, weathered clapboard, and a black cat with a short reflective edge against dark surfaces. Keep doors, ledges, fence gaps, and the approach to the porch readable at gameplay zoom. Prioritize cat poses for idle, walk, sneak, jump, and curl-up before extra props.

Start with shared materials and reused geometry. Instance repeated fences, crates, and rain particles when profiling shows a benefit. Cap pixel ratio on mobile, pool the rain particles, reuse scratch math objects, and avoid per-frame HUD layout updates. Keep the main shadow map local and use inexpensive materials for most surroundings. Use simple opaque or lightly glossy puddle meshes for the demo. Aim for **30 fps on a midrange Android device** and **60 fps on desktop** at the chosen render settings. Record device, browser, and rain settings with any measured result.

## 8. Build milestones

| Milestone | Build | Acceptance check |
| --- | --- | --- |
| **0. Boot and render** | Minimal Vite project with Three.js and TypeScript. Add camera, lights, ground, primitive cat, and a clean startup path. Set up scripts for build and type checking. | A fresh install starts the dev server, renders the scene in a browser, and passes the production build. |
| **1. Explore the block** | Graybox the store, two houses, and garage. Add cat controls, collisions, two simple jumps, roof reveal, and camera framing. Add the virtual stick and initial touch layout. | Walk from the garage to the stockroom and under the porch. Use a cat-only gap and one perch. Walls stop movement and the cat stays visible indoors. Run the path on keyboard and touch. |
| **2. Play First Rain end to end** | Add needs, deterministic weather, two consumable food sources, both beds, HUD, and win, failure, pause, and retry. Add an easy way in development to advance the simulation for testing. | Clear one run with each shelter. Hunger restores once per portion, exposure causes wetness, cover protects, resting warms the cat, and retry resets all state. |
| **3. Read and avoid the shopkeeper** | Add a repeatable routine, lamp schedules and occlusion, suspicion, investigation, scent cues, and final touch actions. Add the closing door and usable cat exit. | A lit crossing causes detection, while a shaded path and timed crossing can work. You can lose the human by breaking sight and still complete the scenario. A player can locate food, reach shelter, and retry with only the HUD. This is the first playable handoff. |
| **4. Save discoveries** | Save settings, First Rain completion, and discovered food and shelter IDs. Add a simple landmark journal once there are enough locations to benefit. | Progress survives reload. Pausing and retrying retain discoveries. Broken or missing saved data loads a fresh playable state. |
| **5. Make the town worth revisiting** | Add the fish shop, house interior, adjacent route, neighbour feeding routine, and yard dog. Add one repeatable day-to-night cycle, food restocks, and a second storm. | Two consecutive days work without a reload. Doors and schedules change the route, new food appears once per day, and every block has an accessible fallback bed. |
| **6. Polish the demo** | Finish cat animation, landmark silhouettes, environmental audio, weather cues, menu and settings, and mobile performance passes. | A first-time player completes the first storm on mobile, can explain where to go next time, and can resume exploring the second day. Confirm the build on desktop and touch devices. |

### Persistence

Use a small versioned `localStorage` record under `forgotten-feline:progress`. Start with settings, discovered landmark IDs, and completion flags. Write only on a discovery, settings change, or completed run/day. Validate parsed data and handle disabled storage gracefully. Each new First Rain run starts at the garage with a reset schedule. Saving a live cat position, remaining food, or NPC state mid-run can wait until the multi-day loop needs it.

## 9. Run and verify

For a new repo, provide these scripts and equivalent instructions in the README. Choose a supported Node release for the installed Vite toolchain.

```sh
npm install
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

Use `npm ci` for repeat installs once the lockfile exists. Introduce `npm test` when the first simulation checks land in milestone 2. Test the production preview as well as the dev server before handing off a milestone. A build succeeding by itself leaves gameplay checks pending.

- [ ] Startup renders the level without unexpected console errors. Pause and resume work after switching tabs, rotating the phone, or losing focus.
- [ ] Keyboard and touch use the same movement rules. Hold the stick and Sneak or Sniff together, then lift either finger and confirm the remaining action still responds.
- [ ] Walk through the garage and stockroom, through the yard, under the car, and beneath the porch. Verify every legal jump has an exit and the closing shop cannot leave the cat trapped.
- [ ] Eat both portions in a single run. Each can be consumed once, Hunger clamps to 0–100, and both food cues disappear after their respective portion is eaten.
- [ ] Verify phase boundaries with a simulated clock. Compare the same storm interval outdoors, under an awning, and resting in bed. Confirm warmth failure after sustained exposure and that shelter remains usable during the storm.
- [ ] Complete First Rain using the garage and again using the porch. Test the case where the cat eats after the rain clears and then returns to rest.
- [ ] Approach the clerk in bright light, behind an occluder, and through a dim route. Check that the visible suspicion cue matches the response. Lose line of sight and confirm the clerk returns to the routine.
- [ ] Retry while it is raining, after eating, while resting, and from both outcome screens. Confirm world state resets cleanly without duplicate listeners or input.
- [ ] For the full demo, reload with valid and corrupt save data, play two days, and record one desktop and one mobile performance check during the storm.

## 10. Paste-ready kickoff prompt

> Build **Forgotten Feline** from this Markdown brief. Inspect the workspace, then implement milestones 0–3 in order using Three.js, TypeScript, and Vite. Deliver a runnable landscape mobile and desktop browser graybox of **First Rain**. I should be able to control a stray black cat from a 3D isometric view, find and eat one of two food portions, evade a shopkeeper using shadows and cover, and survive the storm in either of two beds. Use primitive assets first. Verify the build and the core loop with the checklist. If the workspace already contains a playable version, resume at the first incomplete milestone. If you can only answer in chat, provide full files with relative paths in runnable batches and include the launch commands.
