// Shades: knots of dark that seep out of the room's edges and drift toward the
// keeper to drink the lamp's oil. Any beam they cross burns them away, so
// where the light runs is also where the keeper is safe.
//
// Two kinds: wisps drift straight in; lurkers (from the fourth room) are
// larger, circle at a distance and then lunge.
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
}

export interface ShadeEvents {
  /** A shade reached the keeper. Returns true if it landed. */
  touch(kind: ShadeKind): boolean;
  dispelled(kind: ShadeKind, at: THREE.Vector3): void;
}

const body = new THREE.SphereGeometry(0.42, 14, 10);
const eyeGeo = new THREE.SphereGeometry(0.07, 8, 6);

export class Shades {
  readonly list: Shade[] = [];
  private readonly scene: THREE.Scene;
  private readonly darkMat = new THREE.MeshStandardMaterial({ color: 0x07060c, roughness: 1, transparent: true, opacity: 0.88, emissive: 0x1a0830, emissiveIntensity: 0.6 });
  private readonly lurkMat = new THREE.MeshStandardMaterial({ color: 0x0a0410, roughness: 1, transparent: true, opacity: 0.9, emissive: 0x3a0a28, emissiveIntensity: 0.7 });
  private readonly eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.5, 1.6), toneMapped: false });
  private readonly lurkEye = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.4, 0.3), toneMapped: false });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const s of this.list) this.scene.remove(s.group);
    this.list.length = 0;
  }

  spawn(kind: ShadeKind, x: number, z: number): void {
    const group = new THREE.Group();
    const lurker = kind === 'lurker';
    const mat = lurker ? this.lurkMat : this.darkMat;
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
    group.scale.setScalar(lurker ? 1.5 : 1);
    group.position.set(x, BEAM_Y, z);
    this.scene.add(group);
    this.list.push({ kind, group, pos: new THREE.Vector3(x, BEAM_Y, z), vel: new THREE.Vector3(), age: 0, dying: 0, phase: Math.random() * 6, lunge: 0 });
  }

  /** Moves every shade; burns those in a beam; reports touches. Returns how near the closest is, 0 to 1. */
  update(dt: number, player: THREE.Vector3, segments: Segment[], speed: number, events: ShadeEvents): number {
    let danger = 0;
    const toward = new THREE.Vector3();
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const s = this.list[i];
      s.age += dt;
      if (s.dying > 0) {
        s.dying += dt;
        const k = Math.max(0, 1 - s.dying * 2.5);
        s.group.scale.setScalar((s.kind === 'lurker' ? 1.5 : 1) * (k + 0.01) * (1 + (1 - k)));
        s.group.position.y += dt * 1.5;
        if (k <= 0) { this.scene.remove(s.group); this.list.splice(i, 1); }
        continue;
      }
      toward.set(player.x - s.pos.x, 0, player.z - s.pos.z);
      const dist = toward.length();
      toward.normalize();
      let pace = speed * (s.kind === 'lurker' ? 0.8 : 1);
      if (s.kind === 'lurker') {
        // Circle at a distance, then lunge.
        s.lunge -= dt;
        if (dist < 6 && s.lunge < -3) s.lunge = 1.1;
        if (s.lunge > 0) pace *= 3.2;
        else if (dist < 5) { toward.set(-toward.z, 0, toward.x); }
      }
      const fade = Math.min(1, s.age / 1.5);
      s.vel.lerp(toward.multiplyScalar(pace * fade), Math.min(1, dt * 2));
      s.pos.addScaledVector(s.vel, dt);
      s.phase += dt * 3;
      s.group.position.set(s.pos.x, BEAM_Y + Math.sin(s.phase) * 0.18, s.pos.z);
      s.group.rotation.y = Math.atan2(s.vel.x, s.vel.z);
      danger = Math.max(danger, 1 - Math.min(1, dist / 9));

      // Burned by any beam it touches.
      const reach = s.kind === 'lurker' ? 0.75 : 0.55;
      let burned = false;
      for (const seg of segments) {
        if (distToSegment(s.pos.x, s.pos.z, seg.x0 * S, seg.z0 * S, seg.x1 * S, seg.z1 * S) < reach) { burned = true; break; }
      }
      if (burned) {
        s.dying = 0.001;
        events.dispelled(s.kind, s.pos);
        continue;
      }
      if (dist < (s.kind === 'lurker' ? 0.9 : 0.7)) {
        if (events.touch(s.kind)) { s.dying = 0.001; }
      }
    }
    return danger;
  }

  alive(): number {
    let n = 0;
    for (const s of this.list) if (s.dying === 0) n += 1;
    return n;
  }
}

export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const len = vx * vx + vz * vz;
  let t = len > 0 ? ((px - ax) * vx + (pz - az) * vz) / len : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}
