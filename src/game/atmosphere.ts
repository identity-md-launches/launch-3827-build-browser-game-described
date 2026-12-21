// The night around the vault: a starry sky with a low moon over the broken
// roof, shafts of moonlight slanting in, pale ash drifting down through them,
// torches guttering on the walls and rubble along their feet. None of it is
// part of the puzzle; all of it is alive. Counts scale with kit.quality, and
// kit.reducedMotion slows the drift and steadies the flames.
import * as THREE from 'three';
import type { Kit } from '../platform/kit/types';
import type { Room } from './beam';
import { S, cellX, cellZ } from './roomview';
import { makeRng } from './textures';

const SKY_R = 160;

function canvasTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** A gradient night with stars and a faint band of cloud, wrapped round a sphere. */
function skyTexture(kit: Kit, stars: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = kit.canvas2d(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas, true);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#04040b');
  g.addColorStop(0.35, '#0b0d22');
  g.addColorStop(0.5, '#1d1a33');
  g.addColorStop(0.56, '#2a2236');
  g.addColorStop(1, '#07070d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = makeRng(77);
  // A band of thin cloud near the horizon.
  for (let i = 0; i < 60; i += 1) {
    const x = rand() * w;
    const y = h * (0.4 + rand() * 0.14);
    const r = 30 + rand() * 90;
    const c = ctx.createRadialGradient(x, y, 0, x, y, r);
    c.addColorStop(0, 'rgba(90,80,130,0.10)');
    c.addColorStop(1, 'rgba(90,80,130,0)');
    ctx.fillStyle = c;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < stars; i += 1) {
    const x = rand() * w;
    const y = rand() * h * 0.52;
    const s = rand();
    const a = 0.25 + rand() * 0.75;
    ctx.fillStyle = s > 0.92 ? `rgba(255,220,180,${a})` : s > 0.8 ? `rgba(180,200,255,${a})` : `rgba(235,235,255,${a})`;
    const size = s > 0.97 ? 2 : 1;
    ctx.fillRect(x, y, size, size);
  }
  return canvasTexture(canvas, true);
}

/** The moon: a pale disc with darker seas and a soft rim. */
function moonTexture(kit: Kit): THREE.CanvasTexture {
  const size = 256;
  const canvas = kit.canvas2d(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas, true);
  const c = size / 2;
  const halo = ctx.createRadialGradient(c, c, size * 0.18, c, c, c);
  halo.addColorStop(0, 'rgba(200,215,255,0.5)');
  halo.addColorStop(1, 'rgba(200,215,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(c, c, size * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#e9ecf6';
  ctx.fill();
  const rand = makeRng(9);
  for (let i = 0; i < 9; i += 1) {
    const a = rand() * Math.PI * 2;
    const d = rand() * size * 0.13;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 4 + rand() * 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150,160,190,0.35)';
    ctx.fill();
  }
  return canvasTexture(canvas, true);
}

/** A soft vertical streak, bright in the middle, for shafts of light and flames. */
function streakTexture(kit: Kit): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = kit.canvas2d(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas, false);
  const across = ctx.createLinearGradient(0, 0, w, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  const along = ctx.createLinearGradient(0, 0, 0, h);
  along.addColorStop(0, 'rgba(0,0,0,0)');
  along.addColorStop(0.3, 'rgba(0,0,0,0.8)');
  along.addColorStop(0.85, 'rgba(0,0,0,1)');
  along.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, w, h);
  return canvasTexture(canvas, false);
}

/** A teardrop flame. */
function flameTexture(kit: Kit): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = kit.canvas2d(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvasTexture(canvas, false);
  const g = ctx.createRadialGradient(w / 2, h * 0.68, 2, w / 2, h * 0.6, h * 0.5);
  g.addColorStop(0, 'rgba(255,250,220,1)');
  g.addColorStop(0.25, 'rgba(255,190,90,0.9)');
  g.addColorStop(0.6, 'rgba(230,90,30,0.35)');
  g.addColorStop(1, 'rgba(120,30,10,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w / 2, 4);
  ctx.quadraticCurveTo(w * 0.95, h * 0.62, w / 2, h - 6);
  ctx.quadraticCurveTo(w * 0.05, h * 0.62, w / 2, 4);
  ctx.fill();
  return canvasTexture(canvas, false);
}

interface Torch { flame: THREE.Sprite; glow: THREE.Sprite; phase: number; base: number; seen: number }
interface Shaft { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }

export class Atmosphere {
  private readonly kit: Kit;
  private readonly group = new THREE.Group();
  private roomGroup = new THREE.Group();
  private readonly sky: THREE.Mesh;
  private readonly moon: THREE.Sprite;
  private readonly ash: THREE.Points;
  private readonly ashPos: Float32Array;
  private readonly ashSpeed: Float32Array;
  private readonly streak: THREE.CanvasTexture;
  private readonly flameTex: THREE.CanvasTexture;
  private readonly glowTex: THREE.CanvasTexture;
  private readonly stone: THREE.MeshStandardMaterial;
  private readonly bronze: THREE.MeshStandardMaterial;
  private torches: Torch[] = [];
  private shafts: Shaft[] = [];
  private readonly center = new THREE.Vector3();
  private span = 10;
  private time = 0;

  constructor(kit: Kit, scene: THREE.Scene, glow: THREE.CanvasTexture, stone: THREE.MeshStandardMaterial) {
    this.kit = kit;
    this.glowTex = glow;
    this.stone = stone;
    this.bronze = new THREE.MeshStandardMaterial({ color: 0x8a5a2c, roughness: 0.45, metalness: 0.8 });
    this.streak = streakTexture(kit);
    this.flameTex = flameTexture(kit);
    const q = kit.quality;

    const sky = new THREE.MeshBasicMaterial({ map: skyTexture(kit, q === 'low' ? 700 : 1600), side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), sky);
    this.sky.renderOrder = -10;
    this.group.add(this.sky);

    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(kit), fog: false, depthWrite: false, transparent: true, color: new THREE.Color(1.3, 1.35, 1.5) }));
    this.moon.scale.setScalar(34);
    this.group.add(this.moon);

    // Ash falling through the open roof.
    const count = q === 'low' ? 220 : q === 'medium' ? 520 : 900;
    this.ashPos = new Float32Array(count * 3);
    this.ashSpeed = new Float32Array(count);
    const rand = makeRng(31);
    for (let i = 0; i < count; i += 1) {
      this.ashPos[i * 3] = (rand() - 0.5) * 30;
      this.ashPos[i * 3 + 1] = rand() * 12;
      this.ashPos[i * 3 + 2] = (rand() - 0.5) * 30;
      this.ashSpeed[i] = 0.25 + rand() * 0.5;
    }
    const ashGeo = new THREE.BufferGeometry();
    ashGeo.setAttribute('position', new THREE.BufferAttribute(this.ashPos, 3));
    this.ash = new THREE.Points(ashGeo, new THREE.PointsMaterial({ map: glow, size: 0.11, color: 0xb8c4e8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.ash.frustumCulled = false;
    this.group.add(this.ash);

    this.group.add(this.roomGroup);
    scene.add(this.group);
  }

  /** Dress a new room: torches on the walls that face the floor, rubble at their feet, shafts of moonlight. */
  build(room: Room, moonFrom: THREE.Vector3): void {
    this.group.remove(this.roomGroup);
    this.roomGroup.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geom = o.geometry as THREE.BufferGeometry;
      geom.dispose();
    });
    this.roomGroup = new THREE.Group();
    this.group.add(this.roomGroup);
    this.torches = [];
    this.shafts = [];
    const w = room.cols * S;
    const d = room.rows * S;
    this.center.set(w / 2, 0, d / 2);
    this.span = Math.max(w, d);
    const rand = makeRng(500 + room.index * 13);
    const q = this.kit.quality;

    // The sky and moon sit around the room, the moon where the moonlight comes from.
    this.sky.position.copy(this.center);
    const dir = moonFrom.clone().sub(this.center).normalize();
    this.moon.position.copy(this.center).addScaledVector(dir, SKY_R * 0.8);

    // Torches: on wall cells with floor on their inner side, spaced out.
    const at = (r: number, c: number) => (r < 0 || c < 0 || r >= room.rows || c >= room.cols ? null : room.cells[r * room.cols + c]);
    const bracketGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.5, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.2, 0.1, 0.18, 10, 1, true);
    const maxTorches = q === 'low' ? 4 : 7;
    const candidates: Array<{ x: number; z: number; nx: number; nz: number }> = [];
    for (const cell of room.cells) {
      if (cell.kind !== 'wall') continue;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = at(cell.row + dr, cell.col + dc);
        if (n && n.kind === 'floor') candidates.push({ x: cellX(cell.col), z: cellZ(cell.row), nx: dc, nz: dr });
      }
    }
    const step = Math.max(1, Math.floor(candidates.length / maxTorches));
    const offset = Math.floor(rand() * step);
    for (let i = offset; i < candidates.length && this.torches.length < maxTorches; i += step) {
      const c = candidates[i];
      const x = c.x + c.nx * (S / 2 + 0.12);
      const z = c.z + c.nz * (S / 2 + 0.12);
      const bracket = new THREE.Mesh(bracketGeo, this.bronze);
      bracket.position.set(x, 1.75, z);
      bracket.rotation.set(c.nz * 0.5, 0, -c.nx * 0.5);
      bracket.castShadow = q === 'high';
      const bowl = new THREE.Mesh(bowlGeo, this.bronze);
      bowl.position.set(x + c.nx * 0.12, 2.02, z + c.nz * 0.12);
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flameTex, color: new THREE.Color(1.8, 1.2, 0.7), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      flame.position.set(bowl.position.x, 2.32, bowl.position.z);
      flame.scale.set(0.42, 0.75, 1);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff9a4a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.copy(flame.position);
      glow.scale.setScalar(2.2);
      this.roomGroup.add(bracket, bowl, flame, glow);
      this.torches.push({ flame, glow, phase: rand() * 10, base: 0.75, seen: 1 });
    }

    // Rubble and fallen stones along the foot of the walls.
    const stones = new THREE.DodecahedronGeometry(0.22, 0);
    const n = q === 'low' ? 40 : q === 'medium' ? 90 : 140;
    const rubble = new THREE.InstancedMesh(stones, this.stone, n);
    const m = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const pos = new THREE.Vector3();
    let placed = 0;
    for (let tries = 0; tries < n * 4 && placed < n; tries += 1) {
      const c = candidates[Math.floor(rand() * candidates.length)];
      if (!c) break;
      const along = (rand() - 0.5) * S;
      const x = c.x + c.nx * (S / 2 + 0.15 + rand() * 0.25) + (c.nz !== 0 ? along : 0);
      const z = c.z + c.nz * (S / 2 + 0.15 + rand() * 0.25) + (c.nx !== 0 ? along : 0);
      const sz = 0.35 + rand() * 0.9;
      pos.set(x, 0.08 * sz, z);
      euler.set(rand() * 3, rand() * 3, rand() * 3);
      quat.setFromEuler(euler);
      scale.set(sz, sz * (0.5 + rand() * 0.4), sz);
      m.compose(pos, quat, scale);
      rubble.setMatrixAt(placed, m);
      placed += 1;
    }
    rubble.count = placed;
    rubble.castShadow = q !== 'low';
    rubble.receiveShadow = true;
    this.roomGroup.add(rubble);

    // Shafts of moonlight through the roof, leaning away from the moon.
    if (q !== 'low') {
      const shaftGeo = new THREE.PlaneGeometry(1, 1);
      const lean = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      const shafts = q === 'high' ? 5 : 3;
      for (let i = 0; i < shafts; i += 1) {
        const mat = new THREE.MeshBasicMaterial({ map: this.streak, color: 0x8fa4e0, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
        const width = 1.6 + rand() * 2.2;
        const height = 11;
        // Two crossed planes, so the shaft reads from every side.
        const mesh = new THREE.Mesh(shaftGeo, mat);
        mesh.scale.set(width, height, 1);
        const cross = new THREE.Mesh(shaftGeo, mat);
        cross.scale.set(width, height, 1);
        cross.rotation.y = Math.PI / 2;
        const shaft = new THREE.Group();
        shaft.add(mesh, cross);
        const up = new THREE.Vector3(lean.x * 0.35, 0.94, lean.z * 0.35).normalize();
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
        const fx = this.center.x + (rand() - 0.5) * w * 0.8;
        const fz = this.center.z + (rand() - 0.5) * d * 0.8;
        shaft.position.set(fx, 0, fz).addScaledVector(up, height / 2);
        this.roomGroup.add(shaft);
        this.shafts.push({ mesh, mat, phase: rand() * 6 });
      }
    }

    // Ash starts spread over the room.
    for (let i = 0; i < this.ashSpeed.length; i += 1) {
      this.ashPos[i * 3] = this.center.x + (rand() - 0.5) * (this.span + 10);
      this.ashPos[i * 3 + 2] = this.center.z + (rand() - 0.5) * (this.span + 10);
    }
  }

  /**
   * Moves the night. `eye` is the camera and `focus` what it looks at: a torch
   * between the two dims, so a flame on the near wall never hides the keeper.
   */
  update(dt: number, eye: THREE.Vector3, focus: THREE.Vector3): void {
    this.time += dt;
    const t = this.time;
    const calm = this.kit.reducedMotion;
    const toFocus = eye.distanceTo(focus);
    for (const torch of this.torches) {
      const f = calm ? 0.04 * Math.sin(t * 2 + torch.phase) : Math.sin(t * 11 + torch.phase) * 0.12 + Math.sin(t * 23 + torch.phase * 2) * 0.08;
      const near = eye.distanceTo(torch.flame.position) < toFocus - 1.5 ? 0.12 : 1;
      torch.seen += (near - torch.seen) * Math.min(1, dt * 6);
      torch.flame.scale.set(0.42 + f * 0.3, 0.75 + f, 1);
      torch.flame.material.opacity = torch.seen;
      torch.glow.material.opacity = (0.36 + f * 0.6) * torch.seen;
    }
    for (const s of this.shafts) s.mat.opacity = 0.045 + Math.sin(t * 0.4 + s.phase) * 0.018;
    const fall = calm ? 0.35 : 1;
    const half = (this.span + 10) / 2;
    const p = this.ashPos;
    for (let i = 0; i < this.ashSpeed.length; i += 1) {
      const k = i * 3;
      p[k + 1] -= this.ashSpeed[i] * dt * fall;
      p[k] += Math.sin(t * 0.5 + i * 1.7) * dt * 0.25 * fall;
      p[k + 2] += Math.cos(t * 0.4 + i * 0.9) * dt * 0.2 * fall;
      if (p[k + 1] < 0) {
        p[k + 1] = 10 + (i % 7) * 0.3;
        p[k] = this.center.x + ((i * 7919) % 1000 / 1000 - 0.5) * half * 2;
        p[k + 2] = this.center.z + ((i * 104729 + Math.floor(t)) % 1000 / 1000 - 0.5) * half * 2;
      }
    }
    this.ash.geometry.getAttribute('position').needsUpdate = true;
  }
}
