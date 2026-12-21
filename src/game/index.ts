// Lantern Locks.
//
// A keeper walks through eight sealed rooms of an old lighthouse vault. In each,
// a lantern shines one beam; turn the mirrors and prisms so the beam, tinted by
// coloured glass and let through doors that open only while an eye crystal is
// lit, falls on every lock at once. Then the gate opens to the next room.
// There is no clock, and any turn can be undone. What presses the keeper is the
// lamp's oil, which burns down in the dark, and the shades that seep in to drink
// it: standing in the beam refills the lamp, and any beam burns a shade away.
//
// Stage 2 adds what makes a run: once every lock is lit, the seal must fill
// while the light holds (longer in each room); lurkers make for the beam and
// swallow it, so the locks go dark until they are burned or driven off; the
// keeper can spend oil on a flare that burns wisps and throws lurkers back; and
// burned shades leave embers that refill the lamp. The last room wakes the
// vault: a surge of shades comes while its seal fills. A difficulty option sets
// the burn of the oil, the swarm, the seal, the flare's cost and the lurkers.
//
// This file is the rules of the run. The rooms are in rooms.ts, the light in
// beam.ts, the 3D room in roomview.ts, the keeper in keeper.ts, the shades in
// shades.ts, the sound in audio.ts and the HUD prompt in overlay.ts.
//
// The game has no items: items.json is an empty list, nothing asks kit.owns,
// and there is no resume() and no preview.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Game, GameDefinition, InputState, Kit, RunOptions } from '../platform/kit/types';
import { Atmosphere } from './atmosphere';
import { createSound } from './audio';
import { cellAt, fewestTurns, parseRoom, traceRoom, type Room, type Trace } from './beam';
import { buildKeeper } from './keeper';
import { Effects } from './effects';
import { clearOverlay, drawOverlay, type Mark, type OverlayFx, type Prompt } from './overlay';
import { ROOMS } from './rooms';
import { BEAM_Y, RoomView, S, beamColor, cellX, cellZ } from './roomview';
import { Shades, distToSegment, type ShadeKind } from './shades';

const WALK = 4.4;
const RADIUS = 0.36;
const REACH = 3.3;
const CAM_DIST = 8.5;
const REFILL = 0.09;

const FLARE_RADIUS = 4.4;

interface Move { device: number; delta: number }

/** What the difficulty option changes. */
interface Tuning {
  /** Oil burned a second in the dark, in the first room. */
  drain: number;
  /** How many shades and how often. */
  swarm: number;
  /** How long the seal takes to fill, times the room's own. */
  seal: number;
  /** Oil a flare costs. */
  flareCost: number;
  /** A lurker's life: seconds in the light. */
  lurkerHp: number;
  /** What a flare takes from a lurker. */
  flareDamage: number;
  /** How fast the shades move, times the room's own. */
  speed: number;
  /** Oil in the ember a flared wisp leaves; a lurker leaves 2.5 times this. */
  ember: number;
}

const TUNING = new Map<string, Tuning>([
  ['steady', { drain: 1 / 95, swarm: 1, seal: 1, flareCost: 0.14, lurkerHp: 2.6, flareDamage: 1.4, speed: 1, ember: 0.06 }],
  ['gentle', { drain: 1 / 115, swarm: 0.6, seal: 0.7, flareCost: 0.1, lurkerHp: 1.8, flareDamage: 2, speed: 0.85, ember: 0.08 }],
  ['harrowing', { drain: 1 / 80, swarm: 1.4, seal: 1.3, flareCost: 0.18, lurkerHp: 3.4, flareDamage: 1.2, speed: 1.15, ember: 0.05 }],
]);
const STEADY: Tuning = { drain: 1 / 95, swarm: 1, seal: 1, flareCost: 0.14, lurkerHp: 2.6, flareDamage: 1.4, speed: 1, ember: 0.06 };

function flareKey(device: InputState['device']): string {
  if (device === 'touch') return 'Flare';
  if (device === 'gamepad') return 'B';
  return 'Shift';
}

// Colours for sparks, bright enough to bloom.
const GOLD = new THREE.Color(2.2, 1.5, 0.6);
const COOL = new THREE.Color(0.9, 1.3, 2.2);
const VIOLET = new THREE.Color(1.6, 0.9, 2.4);
const SHADOW = new THREE.Color(0.55, 0.25, 0.8);
const DUST = new THREE.Color(0.5, 0.45, 0.4);
const BLOOD = new THREE.Color(1.8, 0.3, 0.2);

function bright(bits: number): THREE.Color {
  return beamColor(bits).multiplyScalar(2.2);
}

const COLOR_WORD: Record<number, string> = { 7: 'white', 1: 'red', 2: 'green', 4: 'blue' };

function lockWords(room: Room): string {
  const words = room.locks.map((l) => COLOR_WORD[l.color] ?? 'white');
  if (words.length === 1) return `the ${words[0]} lock`;
  return `the ${words.slice(0, -1).join(', ')} and ${words[words.length - 1]} locks`;
}

function setup(kit: Kit): Game {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07070d);
  scene.fog = new THREE.FogExp2(0x0a0a14, 0.022);
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 300);
  kit.renderer.toneMappingExposure = 1.1;

  const rooms: Room[] = ROOMS.map((plan, i) => parseRoom(plan, i));
  const pars: number[] = rooms.map((r) => fewestTurns(r));
  const view = new RoomView(kit, scene);
  const keeper = buildKeeper(kit);
  scene.add(keeper.group);
  const shades = new Shades(scene);
  const effects = new Effects(kit, scene);
  const atmosphere = new Atmosphere(kit, scene, view.glowMap(), view.stoneMaterial());
  const sound = createSound(kit);

  // ---- the run -------------------------------------------------------------
  let roomIndex = 0;
  let room = rooms[0];
  let settings: number[] = [];
  let history: Move[] = [];
  let trace: Trace = traceRoom(room, room.devices.map((d) => d.dir));
  let gateOpen = false;
  const player = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const scratch = new THREE.Vector3();
  let facing = 0;
  let camYaw = 0;
  let camPitch = 0.72;
  let walkSpeed = 0;
  let oil = 1;
  let hurt = 0;
  let safe = 0;
  let score = 0;
  let solvedCount = 0;
  let roomMoves = 0;
  let totalMoves = 0;
  let undos = 0;
  let burned = 0;
  let time = 0;
  let roomTime = 0;
  let spawnIn = 6;
  let target = -1;
  let fade = 1;
  let stepClock = 0;
  let over = false;
  let tuning: Tuning = STEADY;
  let seal = 0;
  let sealTick = 0;
  let blocks = new Set<number>();
  let nextBlocks = new Set<number>();
  let blockKey = '';
  let flareCool = 0;
  let shake = 0;
  let flares = 0;
  let embers = 0;
  let surged = false;
  let device: InputState['device'] = 'keyboard';
  const taught = new Set<string>();
  let lastObjective = '';
  let lastScore = -1;
  const marks: Mark[] = [];
  const overlayFx: OverlayFx = { hurt: 0, low: 0, marks };
  let warnedColor = false;
  let inBeam = false;
  let lowWarned = false;
  let idleSpin = 0;
  let idleSeen = false;
  const prompt: Prompt = { x: 0, y: 0, title: '', keys: '', visible: false };

  const logical = (i: number): number => ((settings[i] % 4) + 4) % 4;

  const retrace = (announce: boolean) => {
    const before = trace;
    trace = traceRoom(room, settings.map((_, i) => logical(i)), blocks);
    if (!announce) return;
    if (trace.struck.length > before.struck.length) {
      sound.play('eclipse');
      teach('eclipse', `A lurker is swallowing the beam. Flare (${flareKey(device)}) to throw it out, or let the light burn it.`, 6);
    }
    let newLock = false;
    trace.locksLit.forEach((lit, i) => {
      if (!lit || before.locksLit[i]) return;
      newLock = true;
      const l = room.locks[i];
      effects.burst(cellX(l.col), BEAM_Y, cellZ(l.row), bright(l.color), 46, 3.6, 1.6);
    });
    if (newLock && !trace.allLit) sound.play('lock');
    trace.eyesLit.forEach((lit, i) => {
      if (!lit || before.eyesLit[i]) return;
      sound.play('eye');
      const e = room.eyes[i];
      effects.burst(cellX(e.col), BEAM_Y, cellZ(e.row), VIOLET, 30, 2.6, 1);
    });
    if (trace.doorsOpen !== before.doorsOpen) {
      sound.play('door');
      for (const d of room.doors) {
        effects.burst(cellX(d.col), 0.4, cellZ(d.row), DUST, 26, 2.2, -0.3);
        effects.burst(cellX(d.col), 2.3, cellZ(d.row), DUST, 14, 1.4, -0.6);
      }
    }
    const wrong = trace.lockColors.some((c, i) => c !== 0 && !trace.locksLit[i] && before.lockColors[i] !== c);
    if (wrong) {
      sound.play('wrong');
      trace.lockColors.forEach((c, i) => {
        if (c === 0 || trace.locksLit[i] || before.lockColors[i] === c) return;
        const l = room.locks[i];
        effects.burst(cellX(l.col), BEAM_Y, cellZ(l.row), bright(c), 18, 2.4, -0.4);
      });
      if (!warnedColor) {
        warnedColor = true;
        const i = trace.lockColors.findIndex((c, j) => c !== 0 && !trace.locksLit[j]);
        const want = COLOR_WORD[room.locks[i].color] ?? 'white';
        kit.hud.say(`That lock wants ${want} light, and nothing else.`, 4);
      }
    }
  };

  /** A message the run shows once, the first time it applies. */
  const teach = (key: string, text: string, seconds: number) => {
    if (taught.has(key)) return;
    taught.add(key);
    kit.hud.say(text, seconds);
  };

  const sealNeed = (): number => (1 + roomIndex * 0.45) * tuning.seal;

  const solve = () => {
    gateOpen = true;
    solvedCount += 1;
    const par = pars[roomIndex];
    const extra = Math.max(0, roomMoves - par);
    const bonus = extra === 0 ? 400 : Math.max(0, 400 - extra * 50);
    score += 500 + roomIndex * 100 + bonus + Math.round(oil * 200);
    oil = 1;
    seal = 1;
    kit.hud.meter('seal', 'Seal', null);
    sound.play('solved');
    sound.play('gate');
    for (const s of shades.list) if (s.dying === 0) { s.dying = 0.001; burned += 1; }
    effects.flare(cellX(room.exit.col), cellZ(room.exit.row), 6);
    effects.ringBurst(cellX(room.exit.col), 0.3, cellZ(room.exit.row), 2.2, GOLD, 60);
    for (const l of room.locks) effects.burst(cellX(l.col), BEAM_Y + 0.3, cellZ(l.row), bright(l.color), 60, 4.2, 2.2);
    const left = rooms.length - solvedCount;
    const pace = extra === 0 ? 'In the fewest turns. ' : '';
    kit.hud.say(left === 0 ? `${pace}The last lock is open. Walk out through the gate.` : `${pace}Every lock is lit. The gate is open.`, 5);
    refreshHud();
  };

  const enterRoom = (index: number) => {
    roomIndex = index;
    room = rooms[index];
    view.build(room);
    atmosphere.build(room, view.sun.position);
    settings = room.devices.map((d) => d.dir);
    history = [];
    gateOpen = false;
    warnedColor = false;
    roomMoves = 0;
    roomTime = 0;
    spawnIn = 7;
    seal = 0;
    sealTick = 0;
    surged = false;
    blocks = new Set<number>();
    blockKey = '';
    shades.clear();
    effects.clear();
    kit.hud.meter('seal', 'Seal', null);
    for (let i = 0; i < room.devices.length; i += 1) view.turnTo(i, settings[i]);
    trace = traceRoom(room, settings.map((_, i) => logical(i)), blocks);
    player.set(cellX(room.start.col), 0, cellZ(room.start.row));
    const cx = (room.cols * S) / 2 - player.x;
    const cz = (room.rows * S) / 2 - player.z;
    camYaw = Math.atan2(-cx, -cz);
    facing = Math.atan2(cx, cz);
    camPitch = 0.75;
    fade = 0;
    effects.burst(cellX(room.lantern.col), BEAM_Y, cellZ(room.lantern.row), GOLD, 50, 3, 1.4);
    refreshHud();
  };

  const refreshHud = () => {
    const name = room.plan.name;
    let text = `Room ${roomIndex + 1} of 8, ${name}: light ${lockWords(room)}`;
    if (gateOpen) text = `Room ${roomIndex + 1} of 8, ${name}: the gate is open, walk through`;
    else if (trace.allLit) text = `Room ${roomIndex + 1} of 8: hold the light while the seal fills`;
    else if (seal > 0) text = `Room ${roomIndex + 1} of 8: the light broke, light ${lockWords(room)} again`;
    if (text !== lastObjective) { lastObjective = text; kit.hud.objective(text); }
    kit.hud.counter('room', 'Room', `${roomIndex + 1}/8`);
    kit.hud.counter('moves', 'Turns', `${roomMoves} (best ${pars[roomIndex]})`);
    const shown = Math.max(0, Math.round(score));
    if (shown !== lastScore) { lastScore = shown; kit.hud.counter('score', 'Score', `${shown}`); }
  };

  const turn = (device: number, delta: number, record: boolean) => {
    settings[device] += delta;
    view.turnTo(device, settings[device]);
    if (record) { history.push({ device, delta }); roomMoves += 1; totalMoves += 1; }
    view.devicePosition(device, scratch);
    effects.turned(scratch.x, scratch.z);
    effects.burst(scratch.x, BEAM_Y + 0.4, scratch.z, GOLD, 14, 2.2, 1);
    sound.play(delta > 0 ? 'turn' : 'turnBack');
    retrace(true);
    refreshHud();
  };

  const undo = () => {
    const last = history.pop();
    if (!last) { sound.play('deny'); kit.hud.say('Nothing to undo in this room.', 2); return; }
    settings[last.device] -= last.delta;
    view.turnTo(last.device, settings[last.device]);
    roomMoves = Math.max(0, roomMoves - 1);
    undos += 1;
    view.devicePosition(last.device, scratch);
    effects.turned(scratch.x, scratch.z);
    effects.burst(scratch.x, BEAM_Y + 0.4, scratch.z, COOL, 18, 1.8, 0.6);
    sound.play('undo');
    retrace(true);
    refreshHud();
  };

  const resetRoom = () => {
    if (history.length === 0) { sound.play('deny'); kit.hud.say('No turns to reset in this room.', 2); return; }
    while (history.length > 0) {
      const last = history.pop();
      if (!last) break;
      settings[last.device] -= last.delta;
      view.turnTo(last.device, settings[last.device]);
      undos += 1;
      view.devicePosition(last.device, scratch);
      effects.burst(scratch.x, BEAM_Y + 0.4, scratch.z, COOL, 14, 1.8, 0.6);
    }
    roomMoves = 0;
    sound.play('undo');
    retrace(true);
    refreshHud();
    kit.hud.say('Every turn in this room undone.', 2);
  };

  // ---- movement ------------------------------------------------------------
  /** True if the keeper's footprint now overlaps this cell (so a door shutting on them does not trap them). */
  const standingIn = (row: number, col: number): boolean => {
    const c0 = Math.floor((player.x - RADIUS) / S);
    const c1 = Math.floor((player.x + RADIUS) / S);
    const r0 = Math.floor((player.z - RADIUS) / S);
    const r1 = Math.floor((player.z + RADIUS) / S);
    return row >= r0 && row <= r1 && col >= c0 && col <= c1;
  };

  const blocked = (x: number, z: number): boolean => {
    const c0 = Math.floor((x - RADIUS) / S);
    const c1 = Math.floor((x + RADIUS) / S);
    const r0 = Math.floor((z - RADIUS) / S);
    const r1 = Math.floor((z + RADIUS) / S);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const cell = cellAt(room, r, c);
        if (!cell || cell.kind === 'wall') return true;
        if (cell.kind === 'exit' && !gateOpen) return true;
        if (cell.kind === 'door' && !trace.doorsOpen && !standingIn(r, c)) return true;
      }
    }
    // Furniture: a round footprint in the middle of its cell.
    const rc = Math.floor(z / S);
    const cc = Math.floor(x / S);
    for (let r = rc - 1; r <= rc + 1; r += 1) {
      for (let c = cc - 1; c <= cc + 1; c += 1) {
        const cell = cellAt(room, r, c);
        if (!cell) continue;
        const k = cell.kind;
        if (k === 'floor' || k === 'wall' || k === 'exit' || k === 'door') continue;
        const reach = k === 'lock' ? 0.85 : 0.62;
        if (Math.hypot(x - cellX(c), z - cellZ(r)) < reach + RADIUS) return true;
      }
    }
    return false;
  };

  const shadeEvents = {
    touch(kind: ShadeKind): boolean {
      if (over || safe > 0) return false;
      oil = Math.max(0, oil - (kind === 'lurker' ? 0.3 : 0.18));
      safe = 1;
      hurt = 1;
      shake = kind === 'lurker' ? 0.35 : 0.22;
      sound.play('hurt');
      effects.burst(player.x, 1.2, player.z, BLOOD, 22, 2.5, 0.4);
      if (oil > 0) kit.hud.say(kind === 'lurker' ? 'A lurker drank deep from the lamp.' : 'A shade drank from the lamp. Lead them through the beam.', 3);
      return true;
    },
    dispelled(kind: ShadeKind, at: THREE.Vector3, byFlare: boolean) {
      burned += 1;
      score += kind === 'lurker' ? 60 : 25;
      sound.play('dispel');
      effects.burst(at.x, BEAM_Y, at.z, kind === 'lurker' ? VIOLET : COOL, kind === 'lurker' ? 50 : 28, kind === 'lurker' ? 3.8 : 2.8, 1.2);
      // A lurker always leaves an ember; a wisp only when a flare caught it.
      if (kind === 'lurker' || byFlare) {
        effects.drop(at, kind === 'lurker' ? tuning.ember * 2.5 : tuning.ember);
        teach('ember', 'Burned shades leave embers. Walk into them to refill the lamp.', 4);
      }
    },
  };

  const spawnAt = (kind: ShadeKind, far: number): boolean => {
    const options = room.cells.filter((c) => c.kind === 'floor' && Math.hypot(cellX(c.col) - player.x, cellZ(c.row) - player.z) > far);
    if (options.length === 0) return false;
    const at = options[Math.floor(Math.random() * options.length)];
    shades.spawn(kind, cellX(at.col), cellZ(at.row), tuning.lurkerHp);
    effects.burst(cellX(at.col), BEAM_Y, cellZ(at.row), SHADOW, kind === 'lurker' ? 34 : 20, 1.6, -0.2);
    return true;
  };

  const spawnShade = (sealing: boolean) => {
    const level = roomIndex;
    const most = Math.max(1, Math.round((1 + Math.floor(level / 2) + (sealing ? 1 : 0)) * tuning.swarm));
    if (shades.alive() >= most) return;
    // The first lurker of a room comes early, so the player meets it before the seal.
    const lurkers = shades.count('lurker');
    const chance = level >= 6 ? 0.45 : 0.35;
    const kind: ShadeKind = level >= 3 && lurkers < 2 && (Math.random() < chance || (lurkers === 0 && roomTime > 8)) ? 'lurker' : 'wisp';
    if (!spawnAt(kind, 9)) return;
    sound.play('shade');
    if (kind === 'wisp') teach('wisp', `A shade. It drinks lamp oil. Lead it through the beam, or Flare (${flareKey(device)}) to burn it: a flare costs oil.`, 6);
    else teach('lurker', 'A lurker. It hungers for the beam, and the light burns it only slowly.', 5);
  };

  const flare = () => {
    if (flareCool > 0) return;
    if (oil <= tuning.flareCost + 0.03) {
      sound.play('deny');
      kit.hud.say('Too little oil to flare. Stand in the beam to fill the lamp.', 2.5);
      return;
    }
    oil -= tuning.flareCost;
    flares += 1;
    flareCool = 0.6;
    hurt = Math.max(hurt, 0);
    effects.flare(player.x, player.z, FLARE_RADIUS);
    effects.ringBurst(player.x, BEAM_Y - 0.3, player.z, FLARE_RADIUS, GOLD, 56);
    sound.play('flare');
    const hit = shades.flare(player.x, player.z, FLARE_RADIUS, tuning.flareDamage, shadeEvents);
    if (hit.lurkers > 0) shake = Math.max(shake, 0.18);
    if (hit.wisps === 0 && hit.lurkers === 0) teach('miss', 'The flare reaches about two strides. Let shades come close first.', 3);
  };

  const keysFor = (input: InputState): string => {
    if (input.device === 'touch') return 'Turn or Back to rotate, Undo to take it back';
    if (input.device === 'gamepad') return 'RT turn, LT turn back, X undo';
    return 'F or click to turn, G back, E undo';
  };

  const endRun = (won: boolean) => {
    if (over) return;
    over = true;
    clearOverlay(kit);
    sound.play(won ? 'win' : 'lose');
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    const results = [
      { label: 'Rooms opened', value: `${solvedCount} of 8` },
      { label: 'Turns made', value: `${totalMoves}` },
      { label: 'Shades burned', value: `${burned}` },
      { label: 'Flares, embers', value: `${flares}, ${embers}` },
      { label: 'Time', value: `${minutes}:${seconds < 10 ? '0' : ''}${seconds}` },
    ];
    effects.burst(player.x, 1.4, player.z, won ? GOLD : SHADOW, 70, 3.5, 1.5);
    if (won) {
      kit.end({ won: true, title: 'Every lock is open', reason: 'The lantern light ran through all eight rooms and the vault stands open.', results });
    } else {
      kit.end({ won: false, title: 'The lamp went out', reason: `The oil ran dry in room ${roomIndex + 1}, ${room.plan.name}. Stand in the beam to refill it.`, results });
    }
  };

  // ---- the camera ------------------------------------------------------------
  const placeCamera = (dt: number, snap: boolean, wide = false) => {
    // On the title screen the view circles the whole room; in play it follows the keeper.
    const dist = wide ? Math.max(room.cols, room.rows) * S * 0.62 + 5 : CAM_DIST;
    if (wide) focus.set(view.center.x, 0.6, view.center.z);
    else focus.set(player.x, 1.1, player.z);
    const cp = Math.cos(camPitch);
    scratch.set(
      focus.x + Math.sin(camYaw) * cp * dist,
      focus.y + Math.sin(camPitch) * dist,
      focus.z + Math.cos(camYaw) * cp * dist,
    );
    if (snap) camera.position.copy(scratch);
    else camera.position.lerp(scratch, Math.min(1, dt * 10));
    camera.lookAt(focus);
    // A short shake when a shade bites; none with reduced motion.
    if (shake > 0 && !kit.reducedMotion) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
    }
  };

  // ---- drawing, with a glow on everything bright -----------------------------
  let composer: EffectComposer | null = null;
  const sized = new THREE.Vector2();
  let composedAt = '';
  // If frames keep running slow (under about 30 a second for three seconds), drop
  // the glow pass and draw straight to the screen: the game stays smooth on a weak GPU.
  let lastFrame = 0;
  let frameAvg = 1 / 60;
  let slowFor = 0;
  let plain = kit.quality === 'low';
  const render = (renderer: THREE.WebGLRenderer) => {
    renderer.toneMappingExposure = 1.1 * (0.15 + 0.85 * fade);
    const now = performance.now() / 1000;
    if (lastFrame > 0) {
      const step = now - lastFrame;
      // A single long gap (a hidden tab, a pause) counts once and little.
      frameAvg += (Math.min(0.25, step) - frameAvg) * 0.05;
      slowFor = frameAvg > 1 / 28 ? slowFor + Math.min(1, step) : 0;
      if (slowFor > 3 && !plain) {
        plain = true;
        console.info('Lantern Locks: frames are slow, drawing without the glow pass');
      }
    }
    lastFrame = now;
    if (plain) { renderer.render(scene, camera); return; }
    renderer.getDrawingBufferSize(sized);
    if (!composer) {
      const rt = new THREE.WebGLRenderTarget(sized.x, sized.y, { type: THREE.HalfFloatType, samples: kit.quality === 'high' ? 4 : 0 });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(sized.x / 2, sized.y / 2), 0.55, 0.55, 0.9));
      composer.addPass(new OutputPass());
    }
    const key = `${sized.x}x${sized.y}`;
    if (key !== composedAt) { composedAt = key; composer.setSize(sized.x, sized.y); }
    composer.render();
  };

  enterRoom(0);
  fade = 1;
  placeCamera(0, true);

  const game: Game = {
    scene,
    camera,
    render,
    start(options: RunOptions) {
      tuning = TUNING.get(options.difficulty ?? 'steady') ?? STEADY;
      score = 0;
      flares = 0;
      embers = 0;
      flareCool = 0;
      shake = 0;
      taught.clear();
      lastObjective = '';
      lastScore = -1;
      solvedCount = 0;
      totalMoves = 0;
      undos = 0;
      burned = 0;
      time = 0;
      oil = 1;
      hurt = 0;
      safe = 0;
      over = false;
      lowWarned = false;
      kit.hud.crosshair(false);
      kit.hud.meter('oil', 'Lamp oil', 1);
      enterRoom(0);
      placeCamera(0, true);
      kit.hud.say(room.plan.hint, 6);
      sound.play('enter');
    },
    update(dt: number, input: InputState) {
      if (over) return;
      device = input.device;
      time += dt;
      roomTime += dt;
      fade = Math.min(1, fade + dt * 1.4);

      // Look: turn the view around the keeper, tilt to see more of the room.
      camYaw -= input.look.x;
      camPitch = Math.max(0.28, Math.min(1.3, camPitch - input.look.y));

      // Walk relative to the view.
      const fx = -Math.sin(camYaw);
      const fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw);
      const rz = -Math.sin(camYaw);
      let mx = fx * input.move.y + rx * input.move.x;
      let mz = fz * input.move.y + rz * input.move.x;
      const amount = Math.min(1, Math.hypot(mx, mz));
      if (amount > 0.05) {
        const len = Math.hypot(mx, mz);
        mx /= len;
        mz /= len;
        const step = WALK * amount * dt;
        if (!blocked(player.x + mx * step, player.z)) player.x += mx * step;
        if (!blocked(player.x, player.z + mz * step)) player.z += mz * step;
        const want = Math.atan2(mx, mz);
        let diff = want - facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        facing += diff * Math.min(1, dt * 12);
        stepClock += dt * amount * 2.6;
        if (stepClock > 1) { stepClock = 0; sound.play('step'); }
      }
      walkSpeed += (amount - walkSpeed) * Math.min(1, dt * 10);
      keeper.group.position.copy(player);
      keeper.group.rotation.y = facing;

      // The device the keeper is facing: nearest to a point just ahead, within reach.
      const aheadX = player.x + Math.sin(facing) * 1.2 * 0.5 + fx * 0.8;
      const aheadZ = player.z + Math.cos(facing) * 1.2 * 0.5 + fz * 0.8;
      target = -1;
      let bestD = Infinity;
      room.devices.forEach((d, i) => {
        const dx = cellX(d.col) - player.x;
        const dz = cellZ(d.row) - player.z;
        if (Math.hypot(dx, dz) > REACH) return;
        const score2 = Math.hypot(cellX(d.col) - aheadX, cellZ(d.row) - aheadZ);
        if (score2 < bestD) { bestD = score2; target = i; }
      });
      view.mark(target, true);

      // Actions.
      if (input.pressed('primary')) {
        if (target >= 0) turn(target, 1, true);
        else { sound.play('deny'); kit.hud.say('Walk up to a mirror or a prism to turn it.', 2); }
      }
      if (input.pressed('secondary')) {
        if (target >= 0) turn(target, -1, true);
        else sound.play('deny');
      }
      if (input.pressed('use')) undo();
      if (input.pressed('jump')) resetRoom();
      flareCool = Math.max(0, flareCool - dt);
      if (input.pressed('dash')) flare();

      // Lurkers standing in the light swallow it: trace again when they move between cells.
      shades.blockers(room.cols, nextBlocks);
      const key = Array.from(nextBlocks).sort((a, b) => a - b).join(',');
      if (key !== blockKey) {
        blockKey = key;
        const swap = blocks;
        blocks = nextBlocks;
        nextBlocks = swap;
        retrace(true);
        refreshHud();
      }

      // The seal: with every lock lit, it fills while the light holds, and drains when it breaks.
      const sealing = trace.allLit && !gateOpen;
      if (sealing) {
        if (seal === 0) {
          teach('seal', 'Every lock is lit. Hold the light while the seal fills.', 4);
          if (roomIndex === rooms.length - 1 && !surged) {
            surged = true;
            sound.play('surge');
            kit.hud.say('The vault wakes. Shades pour in. Hold the light!', 5);
            effects.ringBurst(view.center.x, 0.4, view.center.z, 5, SHADOW, 80);
            const wave = Math.max(2, Math.round(3 * tuning.swarm));
            for (let i = 0; i < wave; i += 1) spawnAt(i < 2 ? 'lurker' : 'wisp', 7);
          }
        }
        seal = Math.min(1, seal + dt / sealNeed());
        if (seal - sealTick >= 0.2) {
          sealTick = seal - (seal % 0.2);
          sound.play('seal');
          for (const l of room.locks) effects.burst(cellX(l.col), BEAM_Y + 0.5, cellZ(l.row), bright(l.color), 10, 1.2, 1.8);
        }
        if (seal >= 1) solve();
      } else if (!gateOpen && seal > 0) {
        seal = Math.max(0, seal - dt * 0.25);
        sealTick = Math.min(sealTick, seal);
      }
      if (!gateOpen) kit.hud.meter('seal', 'Seal', seal > 0 ? seal : null);
      refreshHud();

      // Oil: it burns down in the dark, and the beam fills it again. Deeper rooms burn faster.
      inBeam = trace.segments.some((s) => distToSegment(player.x, player.z, s.x0 * S, s.z0 * S, s.x1 * S, s.z1 * S) < 0.9);
      if (inBeam) oil = Math.min(1, oil + REFILL * dt);
      else if (!gateOpen) oil = Math.max(0, oil - tuning.drain * (1 + roomIndex * 0.05) * dt);
      const gathered = effects.update(dt, player);
      if (gathered > 0) {
        oil = Math.min(1, oil + gathered);
        embers += 1;
        score += 15;
        sound.play('ember');
        effects.burst(player.x, 1.3, player.z, GOLD, 20, 1.6, 1.8);
      }
      safe = Math.max(0, safe - dt);
      hurt = Math.max(0, hurt - dt * 2);
      shake = Math.max(0, shake - dt * 1.2);
      if (oil < 0.3 && !lowWarned) { lowWarned = true; kit.hud.say('The lamp is low. Stand in the beam to fill it.', 4); }
      if (oil > 0.5) lowWarned = false;

      // Shades.
      if (!gateOpen && roomIndex >= 1) {
        spawnIn -= dt * (sealing ? 1.5 : 1);
        if (spawnIn <= 0) {
          spawnIn = Math.max(4, 11 - roomIndex * 0.9) / tuning.swarm;
          spawnShade(sealing);
        }
      }
      const danger = shades.update(dt, player, trace.segments, {
        speed: (1.15 + roomIndex * 0.08) * tuning.speed,
        cols: room.cols,
        struck: trace.struck,
        sealing,
      }, shadeEvents);

      // Walk out through an open gate.
      if (gateOpen && Math.hypot(player.x - cellX(room.exit.col), player.z - cellZ(room.exit.row)) < S * 0.5) {
        if (roomIndex + 1 >= rooms.length) { endRun(true); return; }
        enterRoom(roomIndex + 1);
        placeCamera(0, true);
        kit.hud.say(room.plan.hint, 6);
        sound.play('enter');
      }

      if (oil <= 0) { endRun(false); return; }

      view.update(dt, trace, gateOpen, seal);
      atmosphere.update(dt, camera.position, focus);
      keeper.animate(dt, walkSpeed, oil, hurt);
      placeCamera(dt, false);
      sound.update(dt, { depth: solvedCount / 8, beam: Math.min(1, trace.segments.length / 8), danger, low: 1 - oil });
      kit.hud.meter('oil', 'Lamp oil', oil);

      // The prompt beside the targeted device.
      if (target >= 0) {
        view.devicePosition(target, scratch);
        scratch.y = BEAM_Y + 0.9;
        scratch.project(camera);
        const layout = kit.hud.layout();
        prompt.x = (scratch.x * 0.5 + 0.5) * layout.width;
        prompt.y = (-scratch.y * 0.5 + 0.5) * layout.height;
        prompt.title = room.devices[target].kind === 'mirror' ? 'Mirror' : 'Prism';
        prompt.keys = keysFor(input);
        prompt.visible = scratch.z < 1;
      } else prompt.visible = false;
      // Marks at the edge of the view for shades out of sight.
      marks.length = 0;
      const layout = kit.hud.layout();
      shades.each((kind, pos) => {
        scratch.set(pos.x, BEAM_Y, pos.z).project(camera);
        marks.push({ x: (scratch.x * 0.5 + 0.5) * layout.width, y: (-scratch.y * 0.5 + 0.5) * layout.height, behind: scratch.z > 1, lurker: kind === 'lurker' });
      });
      overlayFx.hurt = hurt;
      overlayFx.low = oil < 0.33 ? (0.33 - oil) / 0.33 : 0;
      drawOverlay(kit, prompt, overlayFx);
    },
    idle(dt: number) {
      idleSpin += dt * 0.12;
      if (!over) {
        camYaw = idleSpin;
        camPitch = 0.62;
      }
      view.mark(-1, false);
      view.update(dt, trace, gateOpen, 0);
      atmosphere.update(dt, camera.position, focus);
      effects.update(dt, player);
      keeper.animate(dt, 0, oil, 0);
      placeCamera(dt, !idleSeen, !over);
      idleSeen = true;
      sound.update(dt, { depth: solvedCount / 8, beam: Math.min(1, trace.segments.length / 8), danger: 0, low: 0 });
      fade = Math.min(1, fade + dt);
    },
    snapshot() {
      return {
        score: Math.max(0, Math.round(score)),
        progress: Math.min(1, solvedCount / rooms.length),
        health: oil,
        stats: {
          room: roomIndex + 1,
          oil: Math.round(oil * 100),
          walkSpeed: WALK,
          reach: REACH,
          turns: totalMoves,
          undos,
          shadesBurned: burned,
          beamSegments: trace.segments.length,
          inBeam: inBeam ? 1 : 0,
          seal: Math.round(seal * 100),
          sealSeconds: Math.round(sealNeed() * 10) / 10,
          flareCost: Math.round(tuning.flareCost * 100),
          flares,
          embers,
          lurkers: shades.count('lurker'),
          wisps: shades.count('wisp'),
          eclipsed: trace.struck.length,
        },
      };
    },
  };
  return game;
}

export const gameDefinition: GameDefinition = {
  title: 'Lantern Locks',
  tagline: 'Bend the light. Open every lock.',
  briefing: 'Eight sealed rooms, one lantern in each. Turn mirrors and prisms until the beam lights every lock, then hold it while the seal fills. Any turn can be undone. Your lamp burns low in the dark: stand in the beam to refill it.',
  theme: { accent: '#ffc46b', ink: '#f4ecdf', surface: '#14121f' },
  actions: { primary: 'Turn', secondary: 'Back', use: 'Undo', jump: 'Reset', dash: 'Flare' },
  options: [
    { id: 'difficulty', label: 'Danger', choices: [{ id: 'steady', label: 'Fair' }, { id: 'gentle', label: 'Calm' }, { id: 'harrowing', label: 'Grim' }] },
  ],
  setup,
};
