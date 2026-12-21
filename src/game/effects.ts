// Light that answers the keeper: the flare ring thrown from the lamp, and the
// embers a burned shade leaves behind, which drift to the keeper and refill
// the lamp. Both are made from a ring, a sprite and one light each.
import * as THREE from 'three';
import type { Kit } from '../platform/kit/types';
import { BEAM_Y } from './roomview';
import { glowTexture } from './textures';

interface Ember {
  sprite: THREE.Sprite;
  pos: THREE.Vector3;
  value: number;
  age: number;
  life: number;
  taken: number;
}

export class Effects {
  private readonly kit: Kit;
  private readonly group = new THREE.Group();
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ring: THREE.Mesh;
  private readonly flash: THREE.PointLight;
  private ringAge = 9;
  private ringRadius = 4;
  private readonly glow: THREE.CanvasTexture;
  private readonly embers: Ember[] = [];
  private readonly pulseMat: THREE.MeshBasicMaterial;
  private readonly pulse: THREE.Mesh;
  private pulseAge = 9;

  constructor(kit: Kit, scene: THREE.Scene) {
    this.kit = kit;
    this.glow = glowTexture(kit);
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.8, 0.8), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 64).rotateX(Math.PI / 2), this.ringMat);
    this.ring.visible = false;
    this.flash = new THREE.PointLight(0xffc070, 0, 12, 2);
    this.pulseMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.4, 0.7), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.pulse = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), this.pulseMat);
    this.pulse.visible = false;
    this.group.add(this.ring, this.flash, this.pulse);
    scene.add(this.group);
  }

  /** The flare: a ring of lamp light running out to `radius` from (x, z). */
  flare(x: number, z: number, radius: number): void {
    this.ringAge = 0;
    this.ringRadius = radius;
    this.ring.position.set(x, BEAM_Y - 0.3, z);
    this.flash.position.set(x, BEAM_Y + 0.6, z);
    this.ring.visible = true;
  }

  /** A quick ring on the floor where a device was turned. */
  turned(x: number, z: number): void {
    this.pulseAge = 0;
    this.pulse.position.set(x, 0.05, z);
    this.pulse.visible = true;
  }

  /** An ember that refills `value` of the lamp when the keeper walks into it. */
  drop(at: THREE.Vector3, value: number): void {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: new THREE.Color(2.4, 1.4, 0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.scale.setScalar(0.7 + value * 3);
    const pos = new THREE.Vector3(at.x, BEAM_Y, at.z);
    sprite.position.copy(pos);
    this.group.add(sprite);
    this.embers.push({ sprite, pos, value, age: 0, life: 16, taken: 0 });
  }

  clear(): void {
    for (const e of this.embers) { this.group.remove(e.sprite); e.sprite.material.dispose(); }
    this.embers.length = 0;
    this.ringAge = 9;
    this.ring.visible = false;
    this.flash.intensity = 0;
  }

  embersLeft(): number { return this.embers.length; }

  /** Moves the light. Returns the oil gathered from embers this step. */
  update(dt: number, player: THREE.Vector3): number {
    let gathered = 0;
    // Flare ring.
    this.ringAge += dt;
    const k = Math.min(1, this.ringAge / 0.45);
    if (this.ringAge < 0.8) {
      const r = 0.4 + (this.ringRadius - 0.4) * (1 - Math.pow(1 - k, 3));
      this.ring.scale.set(r, 1, r);
      this.ringMat.opacity = (1 - Math.min(1, this.ringAge / 0.8)) * 0.95;
      this.flash.intensity = (1 - Math.min(1, this.ringAge / 0.6)) * (this.kit.reducedMotion ? 30 : 70);
    } else {
      this.ring.visible = false;
      this.flash.intensity = 0;
    }
    // Turn pulse.
    this.pulseAge += dt;
    if (this.pulseAge < 0.5) {
      const p = this.pulseAge / 0.5;
      this.pulse.scale.setScalar(0.6 + p * 1.2);
      this.pulseMat.opacity = (1 - p) * 0.8;
    } else this.pulse.visible = false;
    // Embers: they bob, drift to a keeper who comes near, and fade if left.
    for (let i = this.embers.length - 1; i >= 0; i -= 1) {
      const e = this.embers[i];
      e.age += dt;
      if (e.taken > 0) {
        e.taken += dt;
        e.pos.lerp(player, Math.min(1, dt * 14));
        e.sprite.position.set(e.pos.x, BEAM_Y + 0.2 + e.taken, e.pos.z);
        e.sprite.material.opacity = Math.max(0, 1 - e.taken * 4);
        if (e.taken > 0.25) { this.group.remove(e.sprite); e.sprite.material.dispose(); this.embers.splice(i, 1); }
        continue;
      }
      const dx = player.x - e.pos.x;
      const dz = player.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.6 && d > 0.01) {
        const pull = (2.6 - d) * 3 * dt;
        e.pos.x += (dx / d) * pull;
        e.pos.z += (dz / d) * pull;
      }
      if (d < 0.8) { e.taken = 0.001; gathered += e.value; continue; }
      const bob = this.kit.reducedMotion ? 0 : Math.sin(e.age * 4 + i) * 0.12;
      e.sprite.position.set(e.pos.x, BEAM_Y - 0.4 + bob, e.pos.z);
      const fade = Math.min(1, (e.life - e.age) / 3);
      e.sprite.material.opacity = Math.max(0, fade) * (0.75 + Math.sin(e.age * 9) * 0.25);
      if (e.age > e.life) { this.group.remove(e.sprite); e.sprite.material.dispose(); this.embers.splice(i, 1); }
    }
    return gathered;
  }
}
