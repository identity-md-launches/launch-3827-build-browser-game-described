// The rules of light, with no drawing in them: a room read from its text, and
// the path the lantern's beam takes through it for a given setting of the
// mirrors and prisms. The 3D room, the sound and the run all read from here.
import type { RoomPlan } from './rooms';

/** 0 east (+x), 1 south (+z), 2 west, 3 north. */
export const DX: number[] = [1, 0, -1, 0];
export const DZ: number[] = [0, 1, 0, -1];

/** Colours are three bits: red 1, green 2, blue 4. White is 7. */
export const WHITE = 7;

export type CellKind = 'wall' | 'floor' | 'exit' | 'lantern' | 'mirror' | 'prism' | 'filter' | 'lock' | 'eye' | 'door';

export interface Cell {
  kind: CellKind;
  row: number;
  col: number;
  /** Lantern: the way it shines. Mirror and prism: the starting turn (0 to 3). */
  dir: number;
  /** Filter: the colour it passes. Lock: the colour it wants. */
  color: number;
  /** Index into Room.devices for a mirror or a prism, otherwise -1. */
  device: number;
}

export interface Room {
  plan: RoomPlan;
  index: number;
  rows: number;
  cols: number;
  cells: Cell[];
  start: { row: number; col: number };
  lantern: Cell;
  devices: Cell[];
  locks: Cell[];
  eyes: Cell[];
  doors: Cell[];
  exit: Cell;
}

export interface Segment {
  /** Ends in cell units: column, row (0.5 is the middle of the first cell). */
  x0: number; z0: number; x1: number; z1: number;
  color: number;
}

export interface Trace {
  segments: Segment[];
  /** Per lock, in Room.locks order: lit with the colour it wants. */
  locksLit: boolean[];
  /** Per lock: the colours that reached it, wanted or not (0 for none). */
  lockColors: number[];
  eyesLit: boolean[];
  doorsOpen: boolean;
  allLit: boolean;
  /** Cells (row * cols + col) where a lurker stood in the light and swallowed it. */
  struck: number[];
}

const LOCK_COLOR: Record<string, number> = { K: 7, X: 1, Y: 2, Z: 4 };
const FILTER_COLOR: Record<string, number> = { R: 1, G: 2, B: 4 };
const LANTERN_DIR: Record<string, number> = { '>': 0, v: 1, '<': 2, '^': 3 };
const MIRROR_TURN: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };
const PRISM_TURN: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3 };

export function parseRoom(plan: RoomPlan, index: number): Room {
  const rows = plan.rows.length;
  const cols = plan.rows[0].length;
  const cells: Cell[] = [];
  const devices: Cell[] = [];
  const locks: Cell[] = [];
  const eyes: Cell[] = [];
  const doors: Cell[] = [];
  let start = { row: 1, col: 1 };
  let lantern: Cell | null = null;
  let exit: Cell | null = null;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const ch = plan.rows[r].charAt(c);
      const cell: Cell = { kind: 'floor', row: r, col: c, dir: 0, color: 0, device: -1 };
      if (ch === '#' || ch === '') cell.kind = 'wall';
      else if (ch === 'E') { cell.kind = 'exit'; exit = cell; }
      else if (ch === 'P') start = { row: r, col: c };
      else if (ch === 'o') { cell.kind = 'eye'; eyes.push(cell); }
      else if (ch === 'D') { cell.kind = 'door'; doors.push(cell); }
      else if (ch in LANTERN_DIR) { cell.kind = 'lantern'; cell.dir = LANTERN_DIR[ch]; cell.color = WHITE; lantern = cell; }
      else if (ch in MIRROR_TURN) { cell.kind = 'mirror'; cell.dir = MIRROR_TURN[ch]; cell.device = devices.length; devices.push(cell); }
      else if (ch in PRISM_TURN) { cell.kind = 'prism'; cell.dir = PRISM_TURN[ch]; cell.device = devices.length; devices.push(cell); }
      else if (ch in FILTER_COLOR) { cell.kind = 'filter'; cell.color = FILTER_COLOR[ch]; }
      else if (ch in LOCK_COLOR) { cell.kind = 'lock'; cell.color = LOCK_COLOR[ch]; locks.push(cell); }
      cells.push(cell);
    }
  }
  if (!lantern || !exit) throw new Error(`Room ${plan.name} needs a lantern and an exit`);
  return { plan, index, rows, cols, cells, start, lantern, devices, locks, eyes, doors, exit };
}

export function cellAt(room: Room, row: number, col: number): Cell | null {
  if (row < 0 || col < 0 || row >= room.rows || col >= room.cols) return null;
  return room.cells[row * room.cols + col];
}

/** Where a beam travelling `dir` leaves a mirror turned `turn` (0 -, 1 \, 2 |, 3 /). */
export function reflect(turn: number, dir: number): number {
  if (turn === 0) return dir === 1 || dir === 3 ? (dir + 2) % 4 : dir;
  if (turn === 2) return dir === 0 || dir === 2 ? (dir + 2) % 4 : dir;
  if (turn === 1) return [1, 0, 3, 2][dir];
  return [3, 2, 1, 0][dir];
}

/** Follows the light once, with the doors held open or shut. */
function follow(room: Room, turns: number[], doorsOpen: boolean, blocks: ReadonlySet<number> | null): Trace {
  const segments: Segment[] = [];
  const locksLit = room.locks.map(() => false);
  const lockColors = room.locks.map(() => 0);
  const eyesLit = room.eyes.map(() => false);
  const seen = new Set<number>();
  const struck: number[] = [];
  const stack: Array<{ row: number; col: number; dir: number; color: number; x: number; z: number }> = [];
  const l = room.lantern;
  stack.push({ row: l.row, col: l.col, dir: l.dir, color: WHITE, x: l.col + 0.5 + DX[l.dir] * 0.3, z: l.row + 0.5 + DZ[l.dir] * 0.3 });
  let guard = 0;
  while (stack.length > 0 && guard < 400) {
    guard += 1;
    const beam = stack.pop();
    if (!beam) break;
    let { row, col } = beam;
    const { dir, color, x, z } = beam;
    let steps = 0;
    for (;;) {
      row += DZ[dir];
      col += DX[dir];
      steps += 1;
      const cell = cellAt(room, row, col);
      const cx = col + 0.5;
      const cz = row + 0.5;
      const edgeX = cx - DX[dir] * 0.5;
      const edgeZ = cz - DZ[dir] * 0.5;
      if (!cell || cell.kind === 'wall' || cell.kind === 'exit' || cell.kind === 'lantern' || (cell.kind === 'door' && !doorsOpen) || steps > 60) {
        segments.push({ x0: x, z0: z, x1: edgeX, z1: edgeZ, color });
        break;
      }
      if (cell.kind === 'floor' || cell.kind === 'door') {
        // A lurker standing in the light swallows it: the beam ends at the lurker.
        const at = row * room.cols + col;
        if (blocks && blocks.has(at)) {
          segments.push({ x0: x, z0: z, x1: cx, z1: cz, color });
          if (struck.indexOf(at) < 0) struck.push(at);
          break;
        }
        continue;
      }
      segments.push({ x0: x, z0: z, x1: cx, z1: cz, color });
      const key = ((row * room.cols + col) * 4 + dir) * 8 + color;
      if (seen.has(key)) break;
      seen.add(key);
      if (cell.kind === 'lock') {
        const i = room.locks.indexOf(cell);
        lockColors[i] |= color;
        if (color === cell.color) locksLit[i] = true;
        break;
      }
      if (cell.kind === 'eye') {
        eyesLit[room.eyes.indexOf(cell)] = true;
        break;
      }
      if (cell.kind === 'filter') {
        const tinted = color & cell.color;
        if (tinted !== 0) stack.push({ row, col, dir, color: tinted, x: cx, z: cz });
        break;
      }
      if (cell.kind === 'mirror') {
        const out = reflect(turns[cell.device], dir);
        stack.push({ row, col, dir: out, color, x: cx, z: cz });
        break;
      }
      if (cell.kind === 'prism') {
        const o = turns[cell.device];
        const back = (dir + 2) % 4;
        for (const out of [o, (o + 1) % 4]) {
          if (out !== back) stack.push({ row, col, dir: out, color, x: cx, z: cz });
        }
        break;
      }
      break;
    }
  }
  const doorsNow = room.eyes.length > 0 && eyesLit.every((v) => v);
  return { segments, locksLit, lockColors, eyesLit, doorsOpen: doorsNow, allLit: locksLit.every((v) => v), struck };
}

/**
 * The beam for this setting of the turns. Doors start shut; if the light then
 * reaches every eye they open and the light is followed again, until it settles.
 */
export function traceRoom(room: Room, turns: number[], blocks: ReadonlySet<number> | null = null): Trace {
  let open = false;
  let trace = follow(room, turns, open, blocks);
  for (let i = 0; i < 4 && trace.doorsOpen !== open; i += 1) {
    open = trace.doorsOpen;
    trace = follow(room, turns, open, blocks);
  }
  // Report the doors as they are while this light stands.
  trace.doorsOpen = open && trace.doorsOpen;
  if (room.eyes.length > 0 && !open) trace.doorsOpen = false;
  return trace;
}

/** The fewest turns (each a quarter step either way) that light every lock. -1 if none. */
export function fewestTurns(room: Room): number {
  const n = room.devices.length;
  const start = room.devices.map((d) => d.dir);
  let best = -1;
  const total = Math.pow(4, n);
  const turns = start.slice();
  for (let code = 0; code < total; code += 1) {
    let rest = code;
    let cost = 0;
    for (let i = 0; i < n; i += 1) {
      turns[i] = rest % 4;
      rest = Math.floor(rest / 4);
      const diff = Math.abs(turns[i] - start[i]);
      cost += Math.min(diff, 4 - diff);
    }
    if (best >= 0 && cost >= best) continue;
    if (traceRoom(room, turns).allLit) best = cost;
  }
  return best;
}
