// Shades: knots of dark that seep out of the room's edges to drink the lamp's
// oil. Two kinds, and they are handled differently:
//
// - Wisps drift straight at the keeper. Any beam they touch burns them away at
//   once, and so does a flare. Lead them through the light.
// - Lurkers (from the fourth room) are larger and hungry for the light itself.
//   Away from the keeper they make for the nearest beam and sit in it, and
//   while one sits there it swallows the beam: everything past it goes dark,
//   locks included. The light burns a lurker slowly; a flare hurts it and
//   throws it out of the beam. Come close and it circles, then lunges.
import * as THREE from 'three';
import type { Segment } from './beam';
import { BEAM_Y, S } from './roomview';

export type ShadeKind = 'wisp' | 'lurker';

interface Shade {
  kind: ShadeKind;
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  dying: number;
  phase: number;
  lunge: number;
  hp: number;
  maxHp: number;
  stun: number;
  glow: number;
  feeding: boolean;
  mat: THREE.MeshStandardMaterial;
}

export interface ShadeEvents {
  /** A shade reached the keeper. Returns true if it landed. */
  touch(kind: ShadeKind): boolean;
  dispelled(kind: ShadeKind, at: THREE.Vector3, byFlare: boolean): void;
}

export interface ShadeRules {
  /** Metres a second for a wisp; lurkers go a little slower. */
  speed: number;
  /** Columns of the room, to find the cell a lurker stands in. */
  cols: number;
  /** Cells where a lurker swallowed the beam (Trace.struck). */
  struck: number[];
  /** True while the locks drink the light: lurkers go for the beam even near the keeper. */
  sealing: boolean;
}

export interface FlareHit {
  wisps: number;
  lurkers: number;
}

const body = new THREE.SphereGeometry(0.42, 14, 10);
const eyeGeo = new THREE.SphereGeometry(0.07, 8, 6);
const LURKER_SIZE = 1.5;

export class Shades {
  readonly list: Shade[] = [];
  private readonly scene: THREE.Scene;
  private readonly darkMat = new THREE.MeshStandardMaterial({ color: 0x07060c, roughness: 1, transparent: true, opacity: 0.88, emissive: 0x1a0830, emissiveIntensity: 0.6 });
  private readonly lurkMat = new THREE.MeshStandardMaterial({ color: 0x0a0410, roughness: 1, transparent: true, opacity: 0.9, emissive: 0x3a0a28, emissiveIntensity: 0.7 });
  private readonly eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.5, 1.6), toneMapped: false });
  private readonly lurkEye = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.4, 0.3), toneMapped: false });
  private readonly burnColor = new THREE.Color(0xff9a3a);
  private readonly coldColor = new THREE.Color(0x3a0a28);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const s of this.list) this.remove(s);
    this.list.length = 0;
  }

  private remove(s: Shade): void {
    this.scene.remove(s.group);
    if (s.mat !== this.darkMat) s.mat.dispose();
  }

  spawn(kind: ShadeKind, x: number, z: number, hp: number): void {
    const group = new THREE.Group();
    const lurker = kind === 'lurker';
    // Each lurker has its own material so it can glow as the light burns it.
    const mat = lurker ? this.lurkMat.clone() : this.darkMat;
    const core = new THREE.Mesh(body, mat);
    group.add(core);
    // A ragged tail of smaller blobs.
    for (let i = 0; i < 4; i += 1) {
      const puff = new THREE.Mesh(body, mat);
      puff.scale.setScalar(0.6 - i * 0.12);
      puff.position.set((Math.random() - 0.5) * 0.3, -0.25 - i * 0.18, -0.2 - i * 0.12);
      group.add(puff);
    }
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, lurker ? this.lurkEye : this.eyeMat);
      eye.position.set(side * 0.15, 0.08, 0.36);
      group.add(eye);
    }
    group.scale.setScalar(lurker ? LURKER_SIZE : 1);
    group.position.set(x, BEAM_Y, z);
    this.scene.add(group);
    this.list.push({
      kind, group, mat, pos: new THREE.Vector3(x, BEAM_Y, z), vel: new THREE.Vector3(), age: 0, dying: 0,
      phase: Math.random() * 6, lunge: 0, hp, maxHp: hp, stun: 0, glow: 0, feeding: false,
    });
  }

  /** The cells where a lurker stands solid enough to swallow light. */
  blockers(cols: number, out: Set<number>): Set<number> {
    out.clear();
    for (const s of this.list) {
      if (s.kind !== 'lurker' || s.dying > 0 || s.age < 1.2 || s.stun > 0) continue;
      out.add(Math.floor(s.pos.z / S) * cols + Math.floor(s.pos.x / S));
    }
    return out;
  }

  /** A ring of light from the keeper's lamp. Wisps in reach burn; lurkers are hurt and thrown back. */
  flare(x: number, z: number, radius: number, damage: number, events: ShadeEvents): FlareHit {
    const hit: FlareHit = { wisps: 0, lurkers: 0 };
    for (const s of this.list) {
      if (s.dying > 0) continue;
      const dx = s.pos.x - x;
      const dz = s.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (s.kind === 'wisp') {
        if (d > radius) continue;
        s.dying = 0.001;
        hit.wisps += 1;
        events.dispelled('wisp', s.pos, true);
        continue;
      }
      if (d > radius + 0.5) continue;
      hit.lurkers += 1;
      s.hp -= damage;
      s.glow = 1;
      if (s.hp <= 0) {
        s.dying = 0.001;
        events.dispelled('lurker', s.pos, true);
        continue;
      }
      s.stun = 1.8;
      s.lunge = -2;
      const len = Math.max(0.3, d);
      s.vel.set((dx / len) * 11, 0, (dz / len) * 11);
    }
    return hit;
  }

  /** Moves every shade; burns those in a beam; reports touches. Returns how near the closest is, 0 to 1. */
  update(dt: number, player: THREE.Vector3, segments: Segment[], rules: ShadeRules, events: ShadeEvents): number {
    let danger = 0;
    const toward = new THREE.Vector3();
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const s = this.list[i];
      s.age += dt;
      const size = s.kind === 'lurker' ? LURKER_SIZE : 1;
      if (s.dying > 0) {
        s.dying += dt;
        const k = Math.max(0, 1 - s.dying * 2.5);
        s.group.scale.setScalar(size * (k + 0.01) * (1 + (1 - k)));
        s.group.position.y += dt * 1.5;
        if (s.kind === 'lurker') s.mat.emissive.copy(this.burnColor);
        if (k <= 0) { this.remove(s); this.list.splice(i, 1); }
        continue;
      }
      toward.set(player.x - s.pos.x, 0, player.z - s.pos.z);
      const dist = toward.length();
      toward.normalize();
      let pace = rules.speed * (s.kind === 'lurker' ? 0.8 : 1);
      s.feeding = false;

      if (s.kind === 'lurker') {
        // Burned slowly by the light it sits in (or the light it swallows).
        const cell = Math.floor(s.pos.z / S) * rules.cols + Math.floor(s.pos.x / S);
        let lit = rules.struck.indexOf(cell) >= 0;
        if (!lit) {
          for (const seg of segments) {
            if (distToSegment(s.pos.x, s.pos.z, seg.x0 * S, seg.z0 * S, seg.x1 * S, seg.z1 * S) < 0.75) { lit = true; break; }
          }
        }
        if (lit) {
          s.hp -= dt;
          s.glow = Math.min(1, s.glow + dt * 3);
          if (s.hp <= 0) {
            s.dying = 0.001;
            events.dispelled('lurker', s.pos, false);
            continue;
          }
        } else s.glow = Math.max(0, s.glow - dt * 1.5);
        const burn = Math.max(s.glow * 0.8, 1 - s.hp / s.maxHp);
        s.mat.emissive.copy(this.coldColor).lerp(this.burnColor, burn);
        s.mat.emissiveIntensity = 0.7 + s.glow * 1.6;

        if (s.stun > 0) {
          // Thrown back by a flare: it skids and cannot bite.
          s.stun -= dt;
          s.vel.multiplyScalar(Math.max(0, 1 - dt * 3));
          s.pos.addScaledVector(s.vel, dt);
          this.place(s, dt);
          continue;
        }
        s.lunge -= dt;
        const hunting = dist < (rules.sealing ? 3.2 : 5.5) || s.lunge > 0;
        if (hunting) {
          // Circle at a distance, then lunge.
          if (dist < 6 && s.lunge < -3) s.lunge = 1.1;
          if (s.lunge > 0) pace *= 3.2;
          else if (dist < 5) toward.set(-toward.z, 0, toward.x);
        } else {
          // Go and sit in the nearest beam.
          const best = nearestOnBeam(s.pos.x, s.pos.z, segments, toward);
          if (best < 0.35) { toward.set(0, 0, 0); s.feeding = true; }
          else if (best < Infinity) toward.set(toward.x - s.pos.x, 0, toward.z - s.pos.z).normalize();
          else toward.set(player.x - s.pos.x, 0, player.z - s.pos.z).normalize();
          if (lit) pace *= 0.5;
        }
      }

      const fade = Math.min(1, s.age / 1.5);
      s.vel.lerp(toward.multiplyScalar(pace * fade), Math.min(1, dt * 2));
      s.pos.addScaledVector(s.vel, dt);
      this.place(s, dt);
      danger = Math.max(danger, 1 - Math.min(1, dist / 9));

      if (s.kind === 'wisp') {
        // Burned by any beam it touches.
        let burned = false;
        for (const seg of segments) {
          if (distToSegment(s.pos.x, s.pos.z, seg.x0 * S, seg.z0 * S, seg.x1 * S, seg.z1 * S) < 0.55) { burned = true; break; }
        }
        if (burned) {
          s.dying = 0.001;
          events.dispelled(s.kind, s.pos, false);
          continue;
        }
      }
      if (dist < (s.kind === 'lurker' ? 0.9 : 0.7)) {
        if (events.touch(s.kind)) {
          if (s.kind === 'wisp') s.dying = 0.001;
          else {
            // A lurker bites, then is thrown off by the lamp.
            s.stun = 1.2;
            s.vel.set(s.pos.x - player.x, 0, s.pos.z - player.z).normalize().multiplyScalar(8);
          }
        }
      }
    }
    return danger;
  }

  private place(s: Shade, dt: number): void {
    s.phase += dt * (s.feeding ? 6 : 3);
    s.group.position.set(s.pos.x, BEAM_Y + Math.sin(s.phase) * (s.feeding ? 0.08 : 0.18), s.pos.z);
    if (s.vel.lengthSq() > 0.01) s.group.rotation.y = Math.atan2(s.vel.x, s.vel.z);
    const size = s.kind === 'lurker' ? LURKER_SIZE : 1;
    const swell = s.feeding ? 1 + Math.sin(s.phase * 1.5) * 0.06 : 1;
    s.group.scale.setScalar(size * swell);
  }

  alive(): number {
    let n = 0;
    for (const s of this.list) if (s.dying === 0) n += 1;
    return n;
  }

  count(kind: ShadeKind): number {
    let n = 0;
    for (const s of this.list) if (s.dying === 0 && s.kind === kind) n += 1;
    return n;
  }

  /** Living shades, for the edge markers on the HUD. */
  each(fn: (kind: ShadeKind, pos: THREE.Vector3) => void): void {
    for (const s of this.list) if (s.dying === 0) fn(s.kind, s.pos);
  }
}

/** The nearest point on any beam to (x, z), written to `out`. Returns the distance, Infinity if no beam. */
function nearestOnBeam(x: number, z: number, segments: Segment[], out: THREE.Vector3): number {
  let best = Infinity;
  for (const seg of segments) {
    const ax = seg.x0 * S;
    const az = seg.z0 * S;
    const vx = seg.x1 * S - ax;
    const vz = seg.z1 * S - az;
    const len = vx * vx + vz * vz;
    if (len < 0.5) continue;
    let t = ((x - ax) * vx + (z - az) * vz) / len;
    t = Math.max(0.15, Math.min(0.85, t));
    const px = ax + vx * t;
    const pz = az + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; out.set(px, 0, pz); }
  }
  return best;
}

export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const len = vx * vx + vz * vz;
  let t = len > 0 ? ((px - ax) * vx + (pz - az) * vz) / len : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}
