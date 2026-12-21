// The keeper: a small hooded figure carrying a hand lamp whose flame is the
// run's oil. Built from primitives; it bobs as it walks and leans into turns.
import * as THREE from 'three';
import type { Kit } from '../platform/kit/types';

export interface Keeper {
  group: THREE.Group;
  /** step: 0 to 1, how fast it is walking. oil: 0 to 1. hurt: 0 to 1, fades after a hit. */
  animate(dt: number, step: number, oil: number, hurt: number): void;
}

export function buildKeeper(kit: Kit): Keeper {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3d4f7a, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc89a4a, roughness: 0.4, metalness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe2b48c, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15131c, roughness: 0.9 });

  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 14, 1, true), cloth);
  cloak.position.y = 0.62;
  cloak.castShadow = true;
  body.add(cloak);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.03, 6, 20).rotateX(Math.PI / 2), trim);
  hem.position.y = 0.08;
  body.add(hem);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin);
  head.position.y = 1.28;
  head.castShadow = true;
  body.add(head);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth);
  hood.position.set(0, 1.3, -0.03);
  hood.rotation.x = -0.35;
  hood.castShadow = true;
  body.add(hood);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 10), cloth);
  tip.position.set(0, 1.52, -0.17);
  tip.rotation.x = -0.9;
  body.add(tip);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), dark);
    eye.position.set(side * 0.07, 1.3, 0.18);
    body.add(eye);
  }

  // The hand lamp, held out on the right.
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 8), cloth);
  arm.position.set(0.3, 0.95, 0.12);
  arm.rotation.z = -0.9;
  arm.rotation.x = 0.4;
  body.add(arm);
  const lamp = new THREE.Group();
  lamp.position.set(0.5, 0.72, 0.22);
  body.add(lamp);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), trim);
  handle.position.y = 0.16;
  lamp.add(handle);
  const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.2, 6, 1, true), trim);
  lamp.add(frame);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1), toneMapped: false });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), flameMat);
  lamp.add(flame);
  const light = new THREE.PointLight(0xffb45a, 5, 6, 2);
  light.position.y = 0.05;
  lamp.add(light);

  let clock = 0;
  const full = new THREE.Color(3, 2.1, 1);
  const weak = new THREE.Color(1.4, 0.5, 0.25);
  return {
    group,
    animate(dt, step, oil, hurt) {
      clock += dt * (4 + step * 8);
      const bob = kit.reducedMotion ? 0 : Math.abs(Math.sin(clock)) * 0.07 * step;
      body.position.y = bob;
      body.rotation.z = Math.sin(clock) * 0.05 * step;
      lamp.rotation.z = Math.sin(clock * 0.5) * 0.25 * step;
      const flick = 0.85 + Math.sin(clock * 3.1) * 0.08 + Math.sin(clock * 7.7) * 0.05;
      light.intensity = (1.5 + oil * 5) * flick;
      light.distance = 3 + oil * 4;
      flameMat.color.copy(weak).lerp(full, oil);
      flame.scale.setScalar(0.5 + oil * 0.7);
      cloth.emissive.setRGB(hurt * 0.6, hurt * 0.1, hurt * 0.2);
    },
  };
}
