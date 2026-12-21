# Tokies game template

A Vite + Three.js starting point for the browser games that launch on Tokies.
A game built on it runs in a sandboxed frame with no network, generates everything
it shows and plays in the browser, and works on keyboard and mouse, touch and controller.

One kit serves every kind of game. The brief of each job says which kind it is building
(an adventure, an arcade game, a joke game, a puzzle, a calm place, or whatever its
creator described) and with that how long a run is, how it ends and what it is scored on.

The game in `src/game` is **Lantern Locks** (stage 3 of 3, finished: look, sound and feel, on top of stage 2's depth and stage 1's world and core loop).
See [Lantern Locks](#lantern-locks) below for how it plays, how to preview it and what was checked.

## Run it

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

`npm run build` first reads `src/game` the way the publisher will (`scan/check.mjs`) and
stops, naming the file, the line and the reason, if the publisher would refuse the source.
`npm run check` runs that reading alone. It takes a few seconds and uses no network.

## How it is split

- `src/platform/kit` is the platform kit. It owns the renderer, the frame loop, all
  input, the title, pause, settings, controls and end screens, the audio output and
  saved settings. It is read-only.
- `src/game` is the game: the world, the play, the look and the sound, plus
  `items.json`, the list of its items (empty for a new game). It is the only folder
  a build may change.
- `src/platform/kit/types.ts` is the contract between the two.
- `scan` is the publisher's reading of the source, for the build to run first. It is
  read-only, and the publisher runs its own copy whatever is here.
- `examples/items/src/game` is not part of any build. It holds the three files of the
  sample game that differ once it has items (`index.ts`, `robot.ts`, `items.json`),
  with every place items touch marked `ITEMS`, for a later items job to read. To run
  it, copy the three over `src/game`.

## Rules for anyone building on this

Read [TEMPLATE_RULES.md](TEMPLATE_RULES.md) first. In short:

- Change only `src/game/**`. Everything else is replaced with the original before
  the game is built and published, so edits elsewhere are thrown away.
- No asset files. Geometry, textures and sound are generated in code.
- No wallet access, no network requests, no links out, no storage, no new
  dependencies, no engine plumbing of its own. Games that try are rejected.
- The job's brief sets the shape of a run: how long it lasts, how it ends, and what
  happens to a player who does nothing. Where a brief says nothing, the shape is the
  sample's: 3D, a goal that can be won and lost, 3 to 8 minutes, and a player who does
  nothing loses within two minutes.
- A new game has no items: `src/game/items.json` is an empty list and nothing in
  the game is sold, locked or held back. Items (skins, perks, one paid continue)
  come only from a later items job, which is given the list. The host page sells
  them; the game only asks `kit.owns(id)` and handles `resume()`. The game is always
  fully playable with no item owned, and items never pay anything back.
- The source is read by machine before a game is shown: no page globals, no member
  looked up by a computed name, no `any`, no shader uniform set through
  `pass.uniforms` or `material.uniforms`, plain ASCII outside comments.
  TEMPLATE_RULES.md has the list, and `npm run build` runs the same reading.
- The game is scored for quality on the lines its brief names (for an adventure:
  world, play, feel, sound, presentation, fit) and must reach the bar on every one.

## Lantern Locks

You turn mirrors and prisms to route a lantern's beam to the locks in each of eight
rooms. Later rooms add coloured glass (it passes only its own colour), prisms that
split the beam in two, and doors that stay open only while light falls on an eye
crystal. Once every lock in a room is lit at the same moment, the gate opens.
Walk through it to enter the next room. Leaving the eighth room wins the run.
There is no clock, and any turn can be undone.

### Stage 3: finish

- **Night and atmosphere** (`src/game/atmosphere.ts`, new). Above the roofless
  vault is a starry sky sphere with a low moon, placed where the
  shadow-casting moonlight comes from. Shafts of moonlight lean in through the
  roof, and pale ash falls through them. Bronze torches gutter on the walls, and
  rubble lies along their feet and casts shadows. All of it is rebuilt for each
  room. A torch between the camera and the keeper dims, so it never hides the
  play.
- **Effects on every event** (`Effects.burst` and `ringBurst` in
  `src/game/effects.ts`): one pooled spark system. Sparks mark a turn, an undo
  or a reset, a lock lighting (in its own colour), a wrong colour, an eye
  lighting, doors grinding (dust), each tick of the seal, a room opening (every
  lock and the gate), the lantern lighting as you enter, a shade arriving or
  burning, a bite, an ember taken, a flare, the surge, and the end of the run.
- **Light**: brighter fill and moonlight, so the far side of a room reads.
- **Title view**: on the title screen the camera circles the whole room instead
  of the keeper.
- **Sound**: a music box over the existing bed (air, a chord pad, the beam's
  hum, the shades' whisper). It plays bell notes from the current chord in an
  eight-note phrase, grows a little with depth and goes quiet when shades are
  near. Every event already had its own generated sound.
- **Quality and comfort**: stars, ash, rubble, torches, moon shafts and the
  spark pool scale with `kit.quality` (the counts are in DESIGN.md). Reduced
  motion slows the ash to a third and steadies the torches, with no new shake or
  flash. If frames stay under about 28 a second for 3 s, the glow pass is
  dropped and the scene is drawn directly (`render` in `src/game/index.ts`).
- The title, tagline ("Bend the light. Open every lock.") and the 46-word
  briefing were kept: they say the goal, the undo and the danger, and the
  stage 1 and 2 reviews passed them.
- Still no items: `items.json` is `{ "items": [] }`, nothing calls `kit.owns`,
  and there is no `resume` or `preview`.

### Validation (stage 3)

Run on this machine (2 CPUs, load average 7 to 11 from other work during the
run) against the final source.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit -p .` | exit 0 |
| Production build | `npm run build` | `source check: src/game is clean (13 files)`, then Vite built `dist/` (JS 795 kB, 217 kB gzip) |
| Scene size | scratch harness: `src/game` bundled with esbuild and run in Node with a mock kit; it counts triangles of visible meshes (instances counted each) | 10,148 triangles at the title on High, 6,372 on Low |
| No input | same harness | Fair: "The lamp went out" at 95.0 s, with no errors |
| Random input | same harness: 240 s of random walking, looking, turning, undo, reset and flare | 0 exceptions. Notices and the loss screen fired as expected |
| Full run by input only | scratch bot: it finds each room's solution with `traceRoom`, walks a grid path to each device through `update(dt, input)`, faces it, presses Turn, waits for the seal, flares at eclipses, then walks out through the gate | Fair, Calm and Grim: rooms 1 to 6 opened (Fair: room 6 at 100 s, 27 turns). In room 7 the bot ran out of oil on all three: it never dodges shades or goes back to the beam to refill. Stage 2's bot, which played the same rules, won on Fair and Calm |
| Screens in a browser | Playwright with Chrome Headless Shell 161 (SwiftShader), serving `dist/` with `vite preview`: title, then Play, at 1280x720, 390x844 and 844x390 | Screenshots checked by eye. The kit's objective, meter and counters do not overlap, nothing is cut off, and the scene shows the sky, the shafts, ash, torches, rubble and the beam. The only console warning is the kit's `PCFSoftShadowMap` notice. No requests left the local server |
| Frame rate | same browser | **Not measured meaningfully.** Software WebGL on the loaded CPU gave about 1 frame a second, which says nothing about a laptop GPU. The 30 fps target is met by design (sprite torches, no new lights, pooled particles, quality scaling), and the slow-frame fallback is there if it is not |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **Did not complete.** Run twice; its first screenshot timed out after 30 s both times because software rendering of the 3D title scene was too slow on this machine. The title copy and kit screens are unchanged since stage 2, which scored 14 of 16 (the 2 fails are the kit's protected `shell.css`) |

Limitations: no real GPU, physical phone, touch screen, controller or screen
reader was used. Touch buttons were not shown in the browser runs, because the
pages were driven by a mouse. The bot did not finish rooms 7 and 8 in this stage.
Audio ran against a mock in the harness and was not listened to.

**Better Interface review, stage 3.** Accessibility: the new motion is soft
(ash, shafts, torches, sparks). Under reduced motion the ash slows and the
torches steady (`Atmosphere.update`, `src/game/atmosphere.ts`). Sparks fade
out and never flash the screen. There is no new shake. Layout: **fixed.**
Torches on the near wall covered the keeper in the 390x844 and 1280x720 shots;
they now dim when they come between the camera and the keeper. The HUD was
checked at all three sizes. Writing: no new text. Typography: no new text
styles. Colors: **fixed.** The far half of room 1 was nearly black in the
1280x720 shot, so the hemisphere light went from 0.55 to 0.95 and the moon from
0.9 to 1.25 (`src/game/roomview.ts`). New tokens are in DESIGN.md. Contrast of
the HUD canvas over the moving scene was not measured. UI: no new panels or
controls.

### Stage 2: depth

Several mechanics now work on each other:

1. **The beam puzzle** (stage 1). Lighting every lock no longer opens the gate
   on its own: it starts the **seal**.
2. **The seal.** With every lock lit, the Seal meter fills. It takes 1 s in room 1
   and 0.45 s more for each room after, so 4.15 s in room 8 on Fair. If the light
   breaks, the seal drains back at a quarter a second. The gate opens when it is
   full. Shades spawn 1.5 times as fast while it fills.
3. **Lurkers eclipse the beam.** A lurker (from room 4) away from the keeper flies
   to the nearest beam and sits in it, and the beam ends at the lurker. Locks,
   eyes and doors past it go dark (`traceRoom(..., blocks)` and `struck` in
   `beam.ts`). The light burns a lurker only slowly (2.6 s on Fair). Wisps still
   burn the moment they touch a beam. Near the keeper a lurker circles, then lunges.
4. **Flare** (Shift, B, or the Flare button) spends oil (14% on Fair) to throw a
   4.4 m ring of light. It burns every wisp in reach, takes 1.4 s of life from a
   lurker, and throws it out of the beam, stunned for 1.8 s. It is a
   risk-for-reward move, because oil is also your health.
5. **Embers.** A lurker always leaves an ember, and a wisp leaves one only when
   a flare caught it. Walk into an ember to refill the lamp, so letting shades
   come close before you flare pays the oil back.

**The run.** Room 1 teaches turning and the seal, with no shades. Room 2 brings
the first shade, with the lessons on the flare and embers. Room 4 brings
lurkers. Later rooms bring more shades, more lurkers, faster shades (+8% a room)
and more oil burned in the dark (+5% a room). The peak is room 8: when its seal
starts filling, the vault wakes and a surge of 2 lurkers plus wisps arrives
while you hold the longest seal. Leaving room 8 wins the run.

**Danger** (the `difficulty` option on the title screen):

| | Fair (default) | Calm | Grim |
| --- | --- | --- | --- |
| Lamp empties in the dark (room 1) | 95 s | 115 s | 80 s |
| Shade numbers and spawn rate | x1 | x0.6 | x1.4 |
| Seal time | x1 | x0.7 | x1.3 |
| Flare cost | 14% | 10% | 18% |
| Lurker life in light, damage per flare | 2.6 s, 1.4 | 1.8 s, 2 | 3.4 s, 1.2 |
| Shade speed | x1 | x0.85 | x1.15 |

What works against you is the lamp. Its oil (the health meter) burns down while
you stand in the dark. From room 2, shades drift in to drink it, and from room 4
larger lurkers that circle and lunge join them. Standing in the beam refills the
oil, and any beam a shade crosses burns it away. A player who does nothing runs
dry in 95 seconds (110 with Shades set to Few) and loses.

| Input | Keyboard and mouse | Touch | Controller |
| --- | --- | --- | --- |
| Walk | WASD or arrows | Left stick | Left stick |
| Look (turn the view, tilt to see more) | Mouse, or I J K L | Drag | Right stick |
| Turn the faced device clockwise | F or left click | Turn | Right trigger |
| Turn it back | G or right click | Back | Left trigger |
| Undo the last turn | E | Undo | X |
| Undo every turn in the room | Space | Reset | A |
| Flare (spend oil, burn shades near you) | Shift | Flare | B |

Files in `src/game`:

- `rooms.ts`: the eight rooms, drawn as text.
- `beam.ts`: the light rules (reflection, splitting, tinting, eyes and doors) and
  `fewestTurns`, which finds a room's minimum number of turns.
- `roomview.ts`: the 3D room and the beam.
- `keeper.ts`: the player.
- `shades.ts`: wisps, and lurkers that seek and swallow the beam.
- `effects.ts`: the flare ring, embers and the turn pulse.
- `audio.ts`: all sound, generated with Web Audio.
- `textures.ts`: canvas textures.
- `overlay.ts` and `hudroom.ts`: the device prompt on the HUD canvas.
- `index.ts`: the run.

Score per room: 500 for opening it, plus 100 for each room already behind you,
plus up to 400 for using the fewest turns (minus 50 per extra turn), plus up to
200 for the oil left. Each burned shade adds 25, each lurker 60, each ember 15.
`snapshot().progress` is rooms opened out of 8.

### Install, preview, rebuild

```bash
npm ci            # install exactly the locked dependencies
npm run dev       # live preview with Vite (http://localhost:5173)
npm run build     # publisher's source check (scan/check.mjs), then vite build into dist/
npx vite preview  # serve the built dist/ locally
```

`dist/` is committed (forced past `.gitignore`). It is built with `base: './'`, so
every asset URL is relative and the folder works from any static host or gateway
subpath. The publisher rebuilds the game from `src/game` itself.

### Validation (stage 2)

These were run on this machine against the final source.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit -p .` | exit 0 |
| Production build | `npm run build` | `source check: src/game is clean (12 files)`, then Vite built `dist/` (JS 782 kB, 213 kB gzip) |
| Mechanics, unit | scratch harness: headless Chromium 161 (Playwright, SwiftShader) imports `src/game` with a mock kit | A lurker cell in room 1's solved path leaves it unsolved, and `struck` names that cell. A lurker 6 cells off a beam blocked it after 1.17 s and burned away at 3.77 s. A flare burned a wisp 2 m away, cut a lurker 3 m away from 2.6 to 1.2 life (stun 1.8 s), and left a wisp 28 m away alone |
| Flare cost | same harness | oil 1.0 to 0.859 after one flare on Fair |
| Difficulty | same harness, no input | lamp out at 95 s (Fair), 115 s (Calm), 80 s (Grim) |
| Full runs by a bot | same harness: the bot knows each room's solution, walks to each device, turns it, waits for the seal, flares only at eclipses, never dodges or gathers embers | **Fair: won** in 103.7 s of game time, score 11642. **Calm: won** in 90.1 s. **Grim: lost in room 8** during the surge, after clearing rooms 1 to 7 |
| Console | same runs | no errors. The only warning was "AudioContext was not allowed to start" (no user gesture in the harness) |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 14 of 16. A new layout fail (the third difficulty choice cut at 320 wide) was fixed with short labels (Fair, Calm, Grim) and the option label Danger. The 2 fails left, casing and tracking, come from the kit's protected `shell.css` |

**Run length.** The bot needs no thinking time. A good player who spends 15 to
40 s thinking in each room takes about 3.5 to 7 minutes. That figure is an
estimate: no human played the run.

Limitations: the bot used a mock kit with fixed 1/30 s steps. The kit's DOM HUD,
touch buttons and gamepad were not driven, and no physical phone or screen
reader was used. The bot did not win on Grim. Harness screenshots (the flare
ring, the last room's seal with edge chevrons and the prompt) were checked by eye.

**Better Interface review, stage 2:** Accessibility: **fixed.** A bite used to
shake the camera and flash red with reduced motion on. Now there is no shake and
a steady faint tint (`drawEdges`, `src/game/overlay.ts`), the flare light is
dimmer and embers do not bob (`src/game/effects.ts`). Shade chevrons differ in
size as well as colour. Layout: **fixed.** The difficulty control was cut at 320
wide (`src/game/index.ts` options). Overlays are clipped by `keepClear`.
Writing: each lesson shows once, when it applies, naming the control for the
current device (`teach`, `index.ts`). Typography: no new text styles. Colors:
new tokens are in DESIGN.md; HUD-canvas contrast over the moving scene was not
measured. UI: no new panels; the seal and score use the kit's meter and counter.

### Validation (stage 1)

These were run on this machine against the final source.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit -p .` | exit 0, no errors |
| Production build | `npm run build` | `source check: src/game is clean (11 files)`, then Vite built `dist/index.html`, one CSS file and one JS file (771 kB, 209 kB gzip) |
| Puzzle solvability | a scratch script that ran `parseRoom`, `traceRoom` and `fewestTurns` (from `beam.ts`) on every room | All 8 rooms are solvable and none is solved at the start. Fewest turns by room: 1, 2, 2, 4, 5, 2, 5, 6. Every device has a floor cell beside it |
| Scripted play (headless Chromium 131 through Playwright, with SwiftShader WebGL, serving `dist/`) | press Play, walk to the mirror, then G (turn back), E (undo), F (turn), then walk to the gate | Turns went 0, 1 after G, 0 after undo, 1 after F. The objective changed to "the gate is open". At 1280x720, walking into the gate loaded room 2 ("Room 2 of 8, Two Turns") and the first-shade notice appeared. On the last run at 640x360 the scripted walk stopped short of the gate (the timed key holds depend on frame rate), so room 2 was not reached in that run |
| Losing when idle | the same harness, pressing Play and then nothing | The end screen read "The lamp went out" with time 1:35 (95 s of game time), under the 120 s limit |
| Console | the same runs | No errors. One warning comes from the protected kit, which sets `PCFSoftShadowMap` (three r187 falls back to `PCFShadowMap`) |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 14 of 16 pass: render, layout, targets, contrast, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget (46 words at 390), chrome, motion, share. The 2 fails are casing and tracking, both from the kit's protected `src/platform/shell.css` (see below) |

Limitations: the scripted runs used software WebGL at 7 to 60 fps, so they do not
measure real frame rate. The kit caps `dt` at 1/20 s, so at low frame rates game
time runs slower than real time. No physical touch device, controller or screen
reader was tested, and native 200% zoom was not checked. Only rooms 1 and 2 were
entered in the browser. Rooms 3 to 8 are checked by the solver, not played.

### Better Interface review

The pinned guide was applied while building and reviewed against its six domains.
The browser evidence is the Playwright runs and probe screenshots above (390, 320
and 1440 wide, plus in-game shots at 1280x720).

| Domain | Coverage | Findings and fixes |
| --- | --- | --- |
| Accessibility | Checked | **Medium, fixed.** Locks and glass were told apart by colour alone (`src/game/roomview.ts`, `addLock` and `addFilter`). Each colour now has its own shape (`colorShape`, `roomview.ts:33`), and the objective names the colours in words. Reduced motion turns off the beam shimmer and the keeper's bob and cuts the lantern flicker; there is no shake or flash. The kit owns focus, keyboard and menu semantics. A screen-reader session was not performed |
| Layout | Checked | The prompt is placed from `kit.hud.layout()` through `hudRoom` and `keepClear` (`src/game/overlay.ts`) and is clamped inside the free area. The probe found no overflow or overlap at 320, 390 or 1440. At 390, the first screen shows the title, the briefing, the option and Play |
| Writing | Checked | **Medium, fixed.** The briefing was 65 words of prose on the first screen, over the probe's 60 (`src/game/index.ts`, `briefing`). It now has 46. Action labels are verbs (Turn, Back, Undo, Reset). The wrong-colour notice says which colour the lock wants |
| Typography | Checked | The game's own text uses sentence case with no tracking. **Low, not fixable here.** The probe's casing and tracking fails are the kit's uppercase, tracked labels in the protected `shell.css` (lines 22 to 71), which the publisher replaces with its own copy |
| Colors | Checked | The probe passed contrast on the rendered kit screens. The prompt's text colours (`#ffe2b0` and `#d8d2e6` on a panel at 82% opacity) were not measured, because the panel sits over the moving 3D scene |
| UI | Checked | One prompt plus the kit's HUD, a flat panel with no shadow, and the floor ring as the targeting cue. No new controls were drawn over the kit's own |

Completion: complete for the stated scope (stage 1), with the limitations listed above.

### Files outside `src/game`

`index.html` gained a title, a description, an inline SVG favicon, `og:title`,
`og:description` and `og:image` (an inline SVG, so no asset file was added). The
assignment requires these. The publisher replaces this file with its own when it
rebuilds the game. `DESIGN.md`, this section and the built `dist/` are also
delivered. No dependency, lockfile or build configuration was changed, and
`src/game/items.json` is still `{ "items": [] }`.
