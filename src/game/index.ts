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
import { createSound } from './audio';
import { cellAt, fewestTurns, parseRoom, traceRoom, type Room, type Trace } from './beam';
import { buildKeeper } from './keeper';
import { clearOverlay, drawOverlay, type Prompt } from './overlay';
import { ROOMS } from './rooms';
import { BEAM_Y, RoomView, S, cellX, cellZ } from './roomview';
import { Shades, distToSegment, type ShadeKind } from './shades';

const WALK = 4.4;
const RADIUS = 0.36;
const REACH = 3.3;
const CAM_DIST = 8.5;
const REFILL = 0.09;

interface Move { device: number; delta: number }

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
  let drain = 1 / 95;
  let swarm = 1;
  let warnedColor = false;
  let inBeam = false;
  let lowWarned = false;
  let idleSpin = 0;
  const prompt: Prompt = { x: 0, y: 0, title: '', keys: '', visible: false };

  const logical = (i: number): number => ((settings[i] % 4) + 4) % 4;

  const retrace = (announce: boolean) => {
    const before = trace;
    trace = traceRoom(room, settings.map((_, i) => logical(i)));
    if (!announce) return;
    let newLock = false;
    trace.locksLit.forEach((lit, i) => { if (lit && !before.locksLit[i]) newLock = true; });
    if (newLock && !trace.allLit) sound.play('lock');
    trace.eyesLit.forEach((lit, i) => { if (lit && !before.eyesLit[i]) sound.play('eye'); });
    if (trace.doorsOpen !== before.doorsOpen) sound.play('door');
    const wrong = trace.lockColors.some((c, i) => c !== 0 && !trace.locksLit[i] && before.lockColors[i] !== c);
    if (wrong) {
      sound.play('wrong');
      if (!warnedColor) {
        warnedColor = true;
        const i = trace.lockColors.findIndex((c, j) => c !== 0 && !trace.locksLit[j]);
        const want = COLOR_WORD[room.locks[i].color] ?? 'white';
        kit.hud.say(`That lock wants ${want} light, and nothing else.`, 4);
      }
    }
    if (trace.allLit && !gateOpen) solve();
  };

  const solve = () => {
    gateOpen = true;
    solvedCount += 1;
    const par = pars[roomIndex];
    const extra = Math.max(0, roomMoves - par);
    const bonus = extra === 0 ? 400 : Math.max(0, 400 - extra * 50);
    score += 500 + roomIndex * 100 + bonus + Math.round(oil * 200);
    oil = 1;
    sound.play('solved');
    sound.play('gate');
    for (const s of shades.list) if (s.dying === 0) { s.dying = 0.001; burned += 1; }
    const left = rooms.length - solvedCount;
    const pace = extra === 0 ? 'In the fewest turns. ' : '';
    kit.hud.say(left === 0 ? `${pace}The last lock is open. Walk out through the gate.` : `${pace}Every lock is lit. The gate is open.`, 5);
    refreshHud();
  };

  const enterRoom = (index: number) => {
    roomIndex = index;
    room = rooms[index];
    view.build(room);
    settings = room.devices.map((d) => d.dir);
    history = [];
    gateOpen = false;
    warnedColor = false;
    roomMoves = 0;
    roomTime = 0;
    spawnIn = 7;
    shades.clear();
    for (let i = 0; i < room.devices.length; i += 1) view.turnTo(i, settings[i]);
    trace = traceRoom(room, settings.map((_, i) => logical(i)));
    player.set(cellX(room.start.col), 0, cellZ(room.start.row));
    const cx = (room.cols * S) / 2 - player.x;
    const cz = (room.rows * S) / 2 - player.z;
    camYaw = Math.atan2(-cx, -cz);
    facing = Math.atan2(cx, cz);
    camPitch = 0.75;
    fade = 0;
    refreshHud();
  };

  const refreshHud = () => {
    const name = room.plan.name;
    kit.hud.objective(gateOpen
      ? `Room ${roomIndex + 1} of 8, ${name}: the gate is open, walk through`
      : `Room ${roomIndex + 1} of 8, ${name}: light ${lockWords(room)}`);
    kit.hud.counter('room', 'Room', `${roomIndex + 1}/8`);
    kit.hud.counter('moves', 'Turns', `${roomMoves} (best ${pars[roomIndex]})`);
  };

  const turn = (device: number, delta: number, record: boolean) => {
    settings[device] += delta;
    view.turnTo(device, settings[device]);
    if (record) { history.push({ device, delta }); roomMoves += 1; totalMoves += 1; }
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
    sound.play('undo');
    retrace(true);
    refreshHud();
  };

  const resetRoom = () => {
    if (history.length === 0) { sound.play('deny'); return; }
    while (history.length > 0) {
      const last = history.pop();
      if (!last) break;
      settings[last.device] -= last.delta;
      view.turnTo(last.device, settings[last.device]);
      undos += 1;
    }
    roomMoves = 0;
    sound.play('undo');
    retrace(true);
    refreshHud();
    kit.hud.say('Every turn in this room undone.', 2);
  };

  // ---- movement ------------------------------------------------------------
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
        if (cell.kind === 'door' && !trace.doorsOpen) return true;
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
      sound.play('hurt');
      if (oil > 0) kit.hud.say(kind === 'lurker' ? 'A lurker drank deep from the lamp.' : 'A shade drank from the lamp. Lead them through the beam.', 3);
      return true;
    },
    dispelled(kind: ShadeKind) {
      burned += 1;
      score += kind === 'lurker' ? 60 : 25;
      sound.play('dispel');
    },
  };

  const spawnShade = () => {
    const level = roomIndex;
    const most = Math.max(1, Math.round((1 + Math.floor(level / 2)) * swarm));
    if (shades.alive() >= most) return;
    const options = room.cells.filter((c) => c.kind === 'floor' && Math.hypot(cellX(c.col) - player.x, cellZ(c.row) - player.z) > 9);
    if (options.length === 0) return;
    const at = options[Math.floor(Math.random() * options.length)];
    const kind: ShadeKind = level >= 3 && Math.random() < 0.35 ? 'lurker' : 'wisp';
    shades.spawn(kind, cellX(at.col), cellZ(at.row));
    sound.play('shade');
    if (level === 1 && burned === 0 && shades.alive() === 1) kit.hud.say('A shade. It wants your lamp oil. Any beam it touches burns it away.', 5);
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
      { label: 'Turns undone', value: `${undos}` },
      { label: 'Shades burned', value: `${burned}` },
      { label: 'Time', value: `${minutes}:${seconds < 10 ? '0' : ''}${seconds}` },
    ];
    if (won) {
      kit.end({ won: true, title: 'Every lock is open', reason: 'The lantern light ran through all eight rooms and the vault stands open.', results });
    } else {
      kit.end({ won: false, title: 'The lamp went out', reason: `The oil ran dry in room ${roomIndex + 1}, ${room.plan.name}. Stand in the beam to refill it.`, results });
    }
  };

  // ---- the camera ------------------------------------------------------------
  const placeCamera = (dt: number, snap: boolean) => {
    focus.set(player.x, 1.1, player.z);
    const cp = Math.cos(camPitch);
    scratch.set(
      focus.x + Math.sin(camYaw) * cp * CAM_DIST,
      focus.y + Math.sin(camPitch) * CAM_DIST,
      focus.z + Math.cos(camYaw) * cp * CAM_DIST,
    );
    if (snap) camera.position.copy(scratch);
    else camera.position.lerp(scratch, Math.min(1, dt * 10));
    camera.lookAt(focus);
  };

  // ---- drawing, with a glow on everything bright -----------------------------
  let composer: EffectComposer | null = null;
  const sized = new THREE.Vector2();
  let composedAt = '';
  const render = (renderer: THREE.WebGLRenderer) => {
    renderer.toneMappingExposure = 1.1 * (0.15 + 0.85 * fade);
    if (kit.quality === 'low') { renderer.render(scene, camera); return; }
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
      const many = options.shades !== 'few';
      swarm = many ? 1 : 0.6;
      drain = many ? 1 / 95 : 1 / 110;
      score = 0;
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

      // Oil: it burns down in the dark, and the beam fills it again.
      inBeam = trace.segments.some((s) => distToSegment(player.x, player.z, s.x0 * S, s.z0 * S, s.x1 * S, s.z1 * S) < 0.9);
      if (inBeam) oil = Math.min(1, oil + REFILL * dt);
      else if (!gateOpen) oil = Math.max(0, oil - drain * dt);
      safe = Math.max(0, safe - dt);
      hurt = Math.max(0, hurt - dt * 2);
      if (oil < 0.3 && !lowWarned) { lowWarned = true; kit.hud.say('The lamp is low. Stand in the beam to fill it.', 4); }
      if (oil > 0.5) lowWarned = false;

      // Shades.
      if (!gateOpen && roomIndex >= 1) {
        spawnIn -= dt;
        if (spawnIn <= 0) {
          spawnIn = Math.max(4.5, 11 - roomIndex * 0.9) / swarm;
          spawnShade();
        }
      }
      const danger = shades.update(dt, player, trace.segments, 1.15 + roomIndex * 0.08, shadeEvents);

      // Walk out through an open gate.
      if (gateOpen && Math.hypot(player.x - cellX(room.exit.col), player.z - cellZ(room.exit.row)) < S * 0.5) {
        if (roomIndex + 1 >= rooms.length) { endRun(true); return; }
        enterRoom(roomIndex + 1);
        placeCamera(0, true);
        kit.hud.say(room.plan.hint, 6);
        sound.play('enter');
      }

      if (oil <= 0) { endRun(false); return; }

      view.update(dt, trace, gateOpen);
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
      drawOverlay(kit, prompt);
    },
    idle(dt: number) {
      idleSpin += dt * 0.12;
      if (!over) {
        camYaw = idleSpin;
        camPitch = 0.8;
      }
      view.mark(-1, false);
      view.update(dt, trace, gateOpen);
      keeper.animate(dt, 0, oil, 0);
      placeCamera(dt, false);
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
        },
      };
    },
  };
  return game;
}

export const gameDefinition: GameDefinition = {
  title: 'Lantern Locks',
  tagline: 'Bend the light. Open every lock.',
  briefing: 'Eight sealed rooms, one lantern in each. Turn mirrors and prisms until the beam lights every lock. No clock, and any turn can be undone, but your lamp burns low in the dark: stand in the beam to refill it.',
  theme: { accent: '#ffc46b', ink: '#f4ecdf', surface: '#14121f' },
  actions: { primary: 'Turn', secondary: 'Back', use: 'Undo', jump: 'Reset' },
  options: [
    { id: 'shades', label: 'Shades', choices: [{ id: 'many', label: 'Restless' }, { id: 'few', label: 'Few' }] },
  ],
  setup,
};
