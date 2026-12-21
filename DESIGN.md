# Lantern Locks: design

The design as it is built in `src/game` (stage 3 of 3, finished), plus the platform kit
pieces it relies on. Values come from the source files named in each section.

## Overview

Lantern Locks is a 3D light-routing puzzle for anyone playing in a browser, on
keyboard and mouse, touch or a controller. The look is a dark stone vault lit
almost only by the lantern's beam. Warm white light, coloured beams and glowing
gems sit on blue-black stone. The scene carries the design, and the 2D chrome
is kept small: the kit's HUD along the edges, plus one prompt from the game.

Hierarchy in play: the beam and its targets are brightest (they are bloomed
and not tone-mapped). Next come the device under the keeper's attention (a
pulsing gold floor ring, plus the prompt), then the room's stone, which
recedes into fog.

## Colors

Kit theme, passed to the kit's screens through `gameDefinition.theme`
(`src/game/index.ts`). The kit exposes them as the CSS variables `--accent`,
`--ink` and `--surface` (`src/platform/kit/kit.ts`, `src/platform/shell.css`).

| Token | Value | Job |
| --- | --- | --- |
| `accent` | `#ffc46b` | Lantern gold: the primary button, the tagline, the objective rule, the oil meter |
| `ink` | `#f4ecdf` | Text on the kit's screens and HUD |
| `surface` | `#14121f` | Panels behind the kit's screens. Also used for the favicon and the `theme-color` |

Game prompt (`src/game/overlay.ts`): panel `rgba(14, 12, 24, 0.82)`, 1px
border `rgba(255, 196, 112, 0.55)`, title `#ffe2b0`, key line `#d8d2e6`.

HUD canvas effects (`src/game/overlay.ts`): hit edge `rgba(190, 20, 50, a)`
(a up to 0.42, or a steady 0.12 under reduced motion), low-oil edge
`rgba(4, 3, 10, a)` (a up to 0.5), and edge chevrons for shades out of sight:
wisps `rgba(225, 140, 255, 0.85)`, lurkers `rgba(255, 110, 90, 0.9)`, each with
a 1.5px outline `rgba(10, 8, 18, 0.9)`.

Light effects (`src/game/effects.ts`, `src/game/shades.ts`): flare ring and
burst `rgb(2.6, 1.8, 0.8)` (HDR, bloomed) with a `#ffc070` point light; embers
`rgb(2.4, 1.4, 0.5)`; turn pulse `rgb(1.8, 1.4, 0.7)`. A lurker's emissive runs
from `#3a0a28` to `#ff9a3a` as the light burns it.

Scene (`src/game/index.ts`, `src/game/roomview.ts`): background `#07070d`, fog
`#0a0a14` (exp2, density 0.022), hemisphere light `#5a6a9c` over `#2a2030`
(intensity 0.95), moonlight `#9fb2e4` (1.25), lantern light `#ffb060`.

Night (`src/game/atmosphere.ts`): sky gradient `#04040b`, `#0b0d22`, `#1d1a33`,
`#2a2236` at the horizon, then `#07070d`, with stars in `rgb(235,235,255)`,
`rgb(180,200,255)` and `rgb(255,220,180)` and a cloud band `rgba(90,80,130,0.1)`.
Moon disc `#e9ecf6`, tinted `rgb(1.3,1.35,1.5)`. Moonlight shafts `#8fa4e0` at
opacity 0.027 to 0.063, additive. Falling ash `#b8c4e8` at 0.55. Torch flames
tinted `rgb(1.8,1.2,0.7)` with a `#ff9a4a` glow, on bronze `#8a5a2c` brackets.

Sparks (`Effects.burst` and `Effects.ringBurst`, colours in `src/game/index.ts`):
gold `rgb(2.2,1.5,0.6)` (turns, the lantern lighting, the flare, embers, the gate,
a win), cool `rgb(0.9,1.3,2.2)` (undo, a burned wisp), violet `rgb(1.6,0.9,2.4)`
(an eye lighting, a burned lurker), shadow `rgb(0.55,0.25,0.8)` (a shade arriving,
the surge, a loss), dust `rgb(0.5,0.45,0.4)` (doors), blood `rgb(1.8,0.3,0.2)`
(a bite), and each lock's own beam colour times 2.2 (a lock lighting, the seal
filling, a wrong colour, the room opening).

Beam colours (`beamColor` in `src/game/roomview.ts`): three bits, red 1, green 2,
blue 4. White (7) is `rgb(1.0, 0.9, 0.68)`, red `rgb(1.0, 0.22, 0.16)`, green
`rgb(0.25, 1.0, 0.38)`, blue `rgb(0.25, 0.5, 1.0)`. The mixes 3, 5 and 6 come out
yellow, magenta and cyan. Colour is never the only cue. Each colour also has a
shape (`colorShape`): white is a diamond, red a pyramid, green a cube, blue a
ball. The lock gem and the glass that tints for it share that shape. The
objective names the colours in words ("light the red and white locks").

## Typography

- The kit's screens and HUD (`src/platform/shell.css`, protected) use the kit's
  own stack and scale. The title `h1` is `clamp(40px, 9vw, 92px)` at weight 800.
  Labels and buttons are uppercase with tracking from 0.04em to 0.14em. The game
  cannot change this.
- The game prompt (`src/game/overlay.ts`) uses `system-ui, -apple-system,
  "Segoe UI", sans-serif`. The title is 600 at 16px (14px in the upright and
  short layouts) and the key line is 400 at 14px (12px). Both use sentence case
  and no tracking.
- Copy is in sentence case and plain words. It has no em dashes and no emoji.
  The briefing is three short sentences (46 words of prose on the first screen).

## Layout

- The kit owns the screen layout and its three shapes: `wide`; `upright` (600px
  wide or less, portrait); and `short` (500px tall or less, landscape). See the
  `@media` rules in `shell.css`.
- The game draws only on `kit.hud.canvas`. It reads `kit.hud.layout()` every
  frame and turns it into boxes with `hudRoom` (`src/game/hudroom.ts`).
  `keepClear` clips drawing to the free area and the gap in the top row, so the
  prompt never covers the objective, meters, counters, notices, pause or touch
  buttons. The prompt sits above the targeted device's projected position and is
  clamped inside `room.clear`. If it does not fit, it is not drawn.
- Spacing in the prompt: 12px side padding, 9px top padding, 4px between lines,
  44px gap above the device.

## Elevation & Depth

The 2D chrome is flat: one translucent panel with a hairline gold border and no
shadow. Depth lives in the 3D scene. A shadow-casting moon covers the room (the
shadow map is 2048 on high quality and 1024 on medium, with no shadows on low).
Point lights sit at the lantern, each lit lock, each glass, and the four
longest beam runs. Unreal bloom runs on medium and high (strength 0.55, radius
0.55, threshold 0.9), plus exponential fog. Torches are sprites, not lights, so
they cost no shading. Behind the room is a 160 m sky sphere (not fogged) with
the moon placed where the moonlight comes from. Crossed, tilted planes make
the moonlight shafts. Rubble (instanced dodecahedra) along the foot of the walls
casts and receives shadows. If frames stay slower than about 28 a second for
3 s, `render` stops using the bloom pass and draws straight to the screen.

Counts by `kit.quality` (low, medium, high): stars 700, 1600, 1600; ash 220,
520, 900; rubble 40, 90, 140; torches up to 4, 7, 7; moon shafts 0, 3, 5;
spark pool 260, 500, 800 (bursts halved on low).

## Shapes

The prompt has a 10px radius. In the world, mirrors are bronze-framed panes on
round pedestals. Prisms are violet octahedral crystals with two gold lenses on
the faces the light leaves by. Locks are iron padlocks whose shackle lifts once
the room is solved. Eye crystals are pale spheres with a violet iris. Doors and
gates are iron bars that slide into the floor or up into the lintel.

## Components

| Component | Source | Use and states |
| --- | --- | --- |
| Device prompt | `drawOverlay` in `src/game/overlay.ts` | Names the faced device ("Mirror" or "Prism") and the controls for the current input device (keyboard, touch or gamepad). Hidden when nothing is in reach or the device is behind the camera |
| Target ring | `RoomView.mark` in `src/game/roomview.ts` | A gold ring on the floor under the device that Turn and Back will affect. It pulses, and the pulse is not removed under reduced motion because it is slow and small |
| HUD objective | `refreshHud` in `src/game/index.ts` | "Room n of 8, name: light the ... locks", then "the gate is open, walk through" |
| HUD objective, phases | `refreshHud` in `src/game/index.ts` | Also "hold the light while the seal fills" while every lock is lit, and "the light broke, light ... again" when a lurker or a turn breaks it mid-seal |
| HUD meters | `kit.hud.meter('oil', 'Lamp oil')`, `kit.hud.meter('seal', 'Seal')` | Lamp oil, which is also health. The seal shows only while it is above zero and the gate is shut |
| HUD counters | `room`, `moves`, `score` | Room n/8, turns this room with the fewest possible ("best", from `fewestTurns` in `src/game/beam.ts`), and the score |
| Notices | `kit.hud.say` through `teach` | The room's hint on arrival, then one-time lessons as each thing first happens: shade, flare, ember, lurker, eclipse, seal, and the last room's surge. Also wrong colour, low oil, too little oil to flare, and solved |
| Flare ring | `Effects.flare` | A gold ring that runs out to 4.4 m in 0.45 s, with a point-light burst |
| Embers | `Effects.drop` | Glowing motes left by burned shades. They bob, drift toward a keeper within 2.6 m, and fade after 16 s |
| Turn pulse | `Effects.turned` | A gold ring that widens on the floor under a device as it turns |
| Spark bursts | `Effects.burst`, `Effects.ringBurst` in `src/game/effects.ts` | One pooled point cloud. Bursts fly out, slow, fall and fade to black (additive). Thrown on every event: turn, undo, reset, lock lit, wrong colour, eye lit, door moving, seal tick, room opened, room entered, shade arriving or burned, bite, ember taken, flare, surge, end of run |
| Night dressing | `Atmosphere` in `src/game/atmosphere.ts` | Sky, moon, shafts, falling ash, wall torches and rubble, rebuilt for each room. A torch between the camera and the keeper dims to 12% so it never hides the play |
| Title view | `placeCamera(dt, snap, wide)` in `src/game/index.ts` | On the title and before a run, the camera circles the whole room at a wide distance. In play it follows the keeper |
| Edge chevrons | `drawMarks` in `src/game/overlay.ts` | One per shade out of sight, at the edge of the clear area and pointing at it. Lurkers are larger and red |
| Hit and low-oil edges | `drawEdges` in `src/game/overlay.ts` | A red edge after a bite, and a darkening edge below a third of the oil. Both are clipped to the free area |

The actions declared to the kit: `primary` Turn, `secondary` Back, `use` Undo,
`jump` Reset (undo every turn in the room) and `dash` Flare. The one title-screen
option is `difficulty`, labelled Danger, with the choices Fair (default), Calm and Grim.
The labels are short so that the segmented control fits beside its label at 320px wide.

## Motion

Ash falls through the moon shafts, the shafts breathe slowly, torches gutter,
and sparks mark every event. Under reduced motion the ash falls at a third of
its speed and the torches barely move. The beam shimmers, the dust drifts, the keeper bobs and the lantern flickers.
Under `kit.reducedMotion`, the beam shimmer and the keeper's bob are off and the
lantern flicker is cut to a sixth. A bite shakes the camera briefly (0.22 to
0.35 m, fading over about 0.3 s) and flashes a red edge. Under reduced motion
there is no shake, and the edge is a steady faint tint. The flare's light burst
is less than half as strong, and embers do not bob.

## Do's and Don'ts

- Do keep every colour cue paired with a shape (`colorShape`) and a word.
- Do place any new HUD drawing through `hudRoom` and `keepClear`, read from
  `kit.hud.layout()` each frame.
- Do add a room by appending a `RoomPlan` to `src/game/rooms.ts` in the grid
  language documented at the top of that file. Then check it is solvable and not
  solved at the start with `fewestTurns`, which returns -1 for an unsolvable room.
- Don't add 2D panels for things the kit already shows (objective, meters,
  counters, notices), and don't copy sizes out of `shell.css`.
- Don't add uppercase or tracked text in the game's own drawing.

## Sound

All of it is generated in `src/game/audio.ts` and connected to `kit.audio.out`.
The bed has four layers: low filtered air, a four-voice pad that moves through
A minor chords every 9 s, a hum that rises with the beam, and a whisper that
swells as shades come near. A music box plays over them: sine bells from the
current chord in an eight-note phrase, about one every 2 to 4 s. It grows a
little louder room by room and thins out or stops when shades are close. Each
event has its own sound, and all of them go through a generated convolution reverb.
