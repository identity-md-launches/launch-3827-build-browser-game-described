// The 3D room: stone, the lantern, every mirror, prism, glass, lock, eye and
// door, and the beam itself. It draws what beam.ts decides and nothing more.
import * as THREE from 'three';
import type { Kit } from '../platform/kit/types';
import { DX, DZ, type Cell, type Room, type Trace } from './beam';
import { floorTexture, glowTexture, makeRng, mirrorTexture, wallTexture } from './textures';

/** The size of one cell in world units. */
export const S = 2.4;
/** The height the beam travels at. */
export const BEAM_Y = 1.15;
const WALL_H = 1.5;
const MAX_SEGMENTS = 96;
const BEAM_LIGHTS = 4;

export function beamColor(bits: number): THREE.Color {
  switch (bits) {
    case 1: return new THREE.Color(1.0, 0.22, 0.16);
    case 2: return new THREE.Color(0.25, 1.0, 0.38);
    case 4: return new THREE.Color(0.25, 0.5, 1.0);
    case 3: return new THREE.Color(1.0, 0.85, 0.2);
    case 5: return new THREE.Color(0.95, 0.3, 1.0);
    case 6: return new THREE.Color(0.2, 0.95, 1.0);
    default: return new THREE.Color(1.0, 0.9, 0.68);
  }
}

/**
 * Each colour also has its own shape, so a lock and the glass that tints for it
 * match by form as well as hue: white a diamond, red a pyramid, green a cube,
 * blue a ball.
 */
export function colorShape(bits: number, size: number): THREE.BufferGeometry {
  if (bits === 1) return new THREE.TetrahedronGeometry(size * 1.25, 0);
  if (bits === 2) return new THREE.BoxGeometry(size * 1.3, size * 1.3, size * 1.3);
  if (bits === 4) return new THREE.IcosahedronGeometry(size, 1);
  return new THREE.OctahedronGeometry(size, 0);
}

export function cellX(col: number): number { return (col + 0.5) * S; }
export function cellZ(row: number): number { return (row + 0.5) * S; }

interface DeviceView { cell: Cell; spin: THREE.Group; angle: number; target: number; step: number }
interface LockView { cell: Cell; shackle: THREE.Mesh; gem: THREE.MeshStandardMaterial; light: THREE.PointLight; glow: number; open: number }
interface EyeView { cell: Cell; iris: THREE.MeshStandardMaterial; glow: number }
interface DoorView { cell: Cell; bars: THREE.Group; open: number }
interface BeamPiece { core: THREE.Mesh; halo: THREE.Mesh; coreMat: THREE.MeshBasicMaterial; haloMat: THREE.MeshBasicMaterial }

export class RoomView {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly center = new THREE.Vector3();
  private readonly kit: Kit;
  private roomGroup = new THREE.Group();
  private readonly floorTex: THREE.CanvasTexture;
  private readonly wallTex: THREE.CanvasTexture;
  private readonly glow: THREE.CanvasTexture;
  private readonly mats: {
    stone: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial; bronze: THREE.MeshStandardMaterial;
    mirror: THREE.MeshStandardMaterial; crystal: THREE.MeshStandardMaterial; lens: THREE.MeshStandardMaterial;
    iron: THREE.MeshStandardMaterial; flame: THREE.MeshBasicMaterial; void: THREE.MeshStandardMaterial;
  };
  private readonly geo: {
    pedestal: THREE.CylinderGeometry; frame: THREE.BoxGeometry; glass: THREE.BoxGeometry; crystal: THREE.OctahedronGeometry;
    lens: THREE.CircleGeometry; bar: THREE.CylinderGeometry; post: THREE.BoxGeometry; beam: THREE.CylinderGeometry;
    halo: THREE.CylinderGeometry; ring: THREE.RingGeometry; sphere: THREE.SphereGeometry;
  };
  private devices: DeviceView[] = [];
  private locks: LockView[] = [];
  private eyes: EyeView[] = [];
  private doors: DoorView[] = [];
  private gateBars: THREE.Group | null = null;
  private gateGlow: THREE.MeshBasicMaterial | null = null;
  private gateOpen = 0;
  private lanternLight: THREE.PointLight | null = null;
  private lanternCore: THREE.Mesh | null = null;
  private readonly pieces: BeamPiece[] = [];
  private readonly beamLights: THREE.PointLight[] = [];
  private readonly marker: THREE.Mesh;
  private readonly markerMat: THREE.MeshBasicMaterial;
  private readonly dust: THREE.Points;
  private readonly dustPositions: Float32Array;
  private readonly hits: THREE.Sprite[] = [];
  private time = 0;
  private lastSegments = 0;
  private flicker = 0;

  constructor(kit: Kit, scene: THREE.Scene) {
    this.kit = kit;
    this.floorTex = floorTexture(kit);
    this.wallTex = wallTexture(kit);
    this.glow = glowTexture(kit);
    const mirrorTex = mirrorTexture(kit);
    this.mats = {
      stone: new THREE.MeshStandardMaterial({ map: this.wallTex, roughness: 0.92, color: 0xb8b0c4 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.8, metalness: 0.2 }),
      bronze: new THREE.MeshStandardMaterial({ color: 0xa8743a, roughness: 0.38, metalness: 0.85 }),
      mirror: new THREE.MeshStandardMaterial({ map: mirrorTex, roughness: 0.08, metalness: 0.55, emissive: 0x5a6f88, emissiveIntensity: 0.35 }),
      crystal: new THREE.MeshStandardMaterial({ color: 0xd8ccff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.72, emissive: 0x6a4fd0, emissiveIntensity: 0.45 }),
      lens: new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc870, emissiveIntensity: 1.4, side: THREE.DoubleSide }),
      iron: new THREE.MeshStandardMaterial({ color: 0x3b3a44, roughness: 0.55, metalness: 0.8 }),
      flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.2), toneMapped: false }),
      void: new THREE.MeshStandardMaterial({ color: 0x0d0c14, roughness: 1 }),
    };
    this.geo = {
      pedestal: new THREE.CylinderGeometry(0.32, 0.44, 0.62, 12),
      frame: new THREE.BoxGeometry(1.72, 1.36, 0.14),
      glass: new THREE.BoxGeometry(1.56, 1.2, 0.17),
      crystal: new THREE.OctahedronGeometry(0.55, 0),
      lens: new THREE.CircleGeometry(0.2, 20),
      bar: new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6),
      post: new THREE.BoxGeometry(0.3, 2.4, 0.3),
      beam: new THREE.CylinderGeometry(0.045, 0.045, 1, 8, 1, true).rotateX(Math.PI / 2),
      halo: new THREE.CylinderGeometry(0.2, 0.2, 1, 10, 1, true).rotateX(Math.PI / 2),
      ring: new THREE.RingGeometry(0.95, 1.12, 40).rotateX(-Math.PI / 2),
      sphere: new THREE.SphereGeometry(0.22, 16, 12),
    };

    this.group.add(this.roomGroup);
    scene.add(this.group);

    // The moon through an open roof: the one light that casts shadows.
    this.sun = new THREE.DirectionalLight(0x9fb2e4, 1.25);
    this.sun.castShadow = kit.quality !== 'low';
    const map = kit.quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(map, map);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.group.add(this.sun, this.sun.target);
    this.group.add(new THREE.HemisphereLight(0x5a6a9c, 0x2a2030, 0.95));

    for (let i = 0; i < MAX_SEGMENTS; i += 1) {
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
      const core = new THREE.Mesh(this.geo.beam, coreMat);
      const halo = new THREE.Mesh(this.geo.halo, haloMat);
      core.visible = false;
      halo.visible = false;
      core.frustumCulled = false;
      halo.frustumCulled = false;
      this.group.add(core, halo);
      this.pieces.push({ core, halo, coreMat, haloMat });
    }
    for (let i = 0; i < BEAM_LIGHTS; i += 1) {
      const light = new THREE.PointLight(0xffffff, 0, 9, 2);
      this.group.add(light);
      this.beamLights.push(light);
    }
    for (let i = 0; i < 24; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sprite.visible = false;
      this.group.add(sprite);
      this.hits.push(sprite);
    }

    this.markerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.2, 0.5), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
    this.marker = new THREE.Mesh(this.geo.ring, this.markerMat);
    this.marker.visible = false;
    this.group.add(this.marker);

    const count = kit.quality === 'low' ? 150 : kit.quality === 'medium' ? 350 : 600;
    this.dustPositions = new Float32Array(count * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: this.glow, size: 0.09, color: 0xffd9a0, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
  }

  build(room: Room): void {
    this.group.remove(this.roomGroup);
    const shared = new Set<THREE.BufferGeometry>([this.geo.pedestal, this.geo.frame, this.geo.glass, this.geo.crystal, this.geo.lens, this.geo.bar, this.geo.post, this.geo.sphere]);
    this.roomGroup.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geom = o.geometry as THREE.BufferGeometry;
      if (!shared.has(geom)) geom.dispose();
    });
    this.roomGroup = new THREE.Group();
    this.group.add(this.roomGroup);
    this.devices = [];
    this.locks = [];
    this.eyes = [];
    this.doors = [];
    this.gateOpen = 0;
    const g = this.roomGroup;
    const w = room.cols * S;
    const d = room.rows * S;
    this.center.set(w / 2, 0, d / 2);
    const rand = makeRng(100 + room.index * 7);

    // Ground beyond the room, and the floor of the room.
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(w + 140, d + 140).rotateX(-Math.PI / 2), this.mats.void);
    outer.matrixAutoUpdate = true;
    outer.position.set(w / 2, -0.02, d / 2);
    outer.receiveShadow = true;
    g.add(outer);
    const floorTex = this.floorTex.clone();
    floorTex.repeat.set(room.cols, room.rows);
    floorTex.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, color: 0xc8c0d0 }));
    floor.matrixAutoUpdate = true;
    floor.position.set(w / 2, 0, d / 2);
    floor.receiveShadow = true;
    g.add(floor);

    // Walls.
    const walls = room.cells.filter((c) => c.kind === 'wall');
    const wallGeo = new THREE.BoxGeometry(S, WALL_H, S);
    const wallMesh = new THREE.InstancedMesh(wallGeo, this.mats.stone, walls.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    walls.forEach((c, i) => {
      const h = 1 + rand() * 0.12 + (((c.row + c.col) % 3 === 0) ? 0.1 : 0);
      scale.set(1, h, 1);
      m.compose(new THREE.Vector3(cellX(c.col), (WALL_H * h) / 2, cellZ(c.row)), q, scale);
      wallMesh.setMatrixAt(i, m);
    });
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    g.add(wallMesh);

    // Tall ruined columns outside, for a sense of a hall around the rooms.
    const columnGeo = new THREE.CylinderGeometry(0.8, 1, 14, 10);
    const columns = new THREE.InstancedMesh(columnGeo, this.mats.stone, 14);
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.2;
      const r = Math.max(w, d) * 0.5 + 8 + rand() * 10;
      const tall = 0.4 + rand() * 0.8;
      scale.set(1, tall, 1);
      m.compose(new THREE.Vector3(w / 2 + Math.cos(a) * r, 7 * tall, d / 2 + Math.sin(a) * r), q, scale);
      columns.setMatrixAt(i, m);
    }
    g.add(columns);

    for (const cell of room.cells) {
      const x = cellX(cell.col);
      const z = cellZ(cell.row);
      if (cell.kind === 'lantern') this.addLantern(g, cell, x, z);
      else if (cell.kind === 'mirror' || cell.kind === 'prism') this.addDevice(g, cell, x, z);
      else if (cell.kind === 'filter') this.addFilter(g, cell, x, z);
      else if (cell.kind === 'lock') this.addLock(g, cell, x, z, room);
      else if (cell.kind === 'eye') this.addEye(g, cell, x, z);
      else if (cell.kind === 'door') this.addDoor(g, cell, x, z, room);
      else if (cell.kind === 'exit') this.addGate(g, cell, x, z, room);
    }

    // The moon covers the whole room.
    const span = Math.max(w, d) * 0.75 + 4;
    this.sun.position.set(w / 2 - 14, 26, d / 2 - 10);
    this.sun.target.position.set(w / 2, 0, d / 2);
    const cam = this.sun.shadow.camera;
    cam.left = -span; cam.right = span; cam.top = span; cam.bottom = -span;
    cam.near = 1; cam.far = 80;
    cam.updateProjectionMatrix();

    for (let i = 0; i < this.dustPositions.length; i += 3) {
      this.dustPositions[i] = rand() * w;
      this.dustPositions[i + 1] = 0.2 + rand() * 3.5;
      this.dustPositions[i + 2] = rand() * d;
    }
    this.lastSegments = 0;
  }

  private pedestal(g: THREE.Group, x: number, z: number): void {
    const p = new THREE.Mesh(this.geo.pedestal, this.mats.dark);
    p.position.set(x, 0.31, z);
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);
  }

  private addLantern(g: THREE.Group, cell: Cell, x: number, z: number): void {
    this.pedestal(g, x, z);
    const cage = new THREE.Group();
    cage.position.set(x, BEAM_Y, z);
    for (let i = 0; i < 4; i += 1) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), this.mats.bronze);
      post.position.set(i < 2 ? -0.24 : 0.24, 0, i % 2 === 0 ? -0.24 : 0.24);
      post.castShadow = true;
      cage.add(post);
    }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 4).rotateY(Math.PI / 4), this.mats.bronze);
    cap.position.y = 0.52;
    cap.castShadow = true;
    cage.add(cap);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.6), this.mats.bronze);
    base.position.y = -0.36;
    cage.add(base);
    const core = new THREE.Mesh(this.geo.sphere, this.mats.flame);
    core.scale.set(1, 1.3, 1);
    cage.add(core);
    this.lanternCore = core;
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.4, 12).rotateZ(Math.PI / 2), this.mats.bronze);
    spout.position.set(DX[cell.dir] * 0.4, 0, DZ[cell.dir] * 0.4);
    spout.rotation.y = -Math.atan2(DZ[cell.dir], DX[cell.dir]);
    spout.position.set(DX[cell.dir] * 0.42, 0, DZ[cell.dir] * 0.42);
    cage.add(spout);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(2.4);
    cage.add(halo);
    g.add(cage);
    const light = new THREE.PointLight(0xffb060, 26, 13, 2);
    light.position.set(x, BEAM_Y + 0.4, z);
    g.add(light);
    this.lanternLight = light;
  }

  private addDevice(g: THREE.Group, cell: Cell, x: number, z: number): void {
    this.pedestal(g, x, z);
    const spin = new THREE.Group();
    spin.position.set(x, BEAM_Y, z);
    if (cell.kind === 'mirror') {
      const frame = new THREE.Mesh(this.geo.frame, this.mats.bronze);
      frame.castShadow = true;
      const glass = new THREE.Mesh(this.geo.glass, this.mats.mirror);
      spin.add(frame, glass);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), this.mats.bronze);
      axle.position.y = -0.75;
      spin.add(axle);
    } else {
      const crystal = new THREE.Mesh(this.geo.crystal, this.mats.crystal);
      crystal.scale.set(1, 1.45, 1);
      crystal.castShadow = true;
      spin.add(crystal);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 24).rotateX(Math.PI / 2), this.mats.bronze);
      spin.add(collar);
      // The two faces light leaves by: local +x and +z.
      for (const [lx, lz, ry] of [[0.62, 0, Math.PI / 2], [0, 0.62, 0]]) {
        const lens = new THREE.Mesh(this.geo.lens, this.mats.lens);
        lens.position.set(lx, 0, lz);
        lens.rotation.y = ry;
        spin.add(lens);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 20), this.mats.bronze);
        rim.position.copy(lens.position);
        rim.rotation.y = ry;
        spin.add(rim);
      }
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), this.mats.bronze);
      axle.position.y = -0.75;
      spin.add(axle);
    }
    g.add(spin);
    const step = cell.kind === 'mirror' ? Math.PI / 4 : Math.PI / 2;
    const angle = -cell.dir * step;
    spin.rotation.y = angle;
    this.devices.push({ cell, spin, angle, target: angle, step });
  }

  private addFilter(g: THREE.Group, cell: Cell, x: number, z: number): void {
    this.pedestal(g, x, z);
    const c = beamColor(cell.color);
    const mat = new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.55, roughness: 0.1, emissive: c, emissiveIntensity: 0.6, depthWrite: false });
    const glass = new THREE.Mesh(colorShape(cell.color, 0.62), mat);
    glass.matrixAutoUpdate = true;
    glass.position.set(x, BEAM_Y, z);
    glass.rotation.y = Math.PI / 4;
    g.add(glass);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 1.15), this.mats.bronze);
    frame.matrixAutoUpdate = true;
    frame.position.set(x, BEAM_Y + 0.56, z);
    frame.rotation.y = Math.PI / 4;
    g.add(frame);
    const light = new THREE.PointLight(c, 2.5, 4, 2);
    light.position.set(x, BEAM_Y, z);
    g.add(light);
  }

  private addLock(g: THREE.Group, cell: Cell, x: number, z: number, room: Room): void {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 1.2), this.mats.dark);
    plinth.matrixAutoUpdate = true;
    plinth.position.set(x, 0.25, z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);
    const holder = new THREE.Group();
    holder.position.set(x, BEAM_Y - 0.1, z);
    holder.lookAt(this.center.x, BEAM_Y - 0.1, this.center.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 0.45), this.mats.iron);
    body.matrixAutoUpdate = true;
    body.castShadow = true;
    holder.add(body);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 8, 20, Math.PI), this.mats.iron);
    shackle.matrixAutoUpdate = true;
    shackle.position.y = 0.42;
    holder.add(shackle);
    const c = beamColor(cell.color);
    const gem = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, roughness: 0.2 });
    const jewel = new THREE.Mesh(colorShape(cell.color, 0.2), gem);
    jewel.matrixAutoUpdate = true;
    jewel.position.z = 0.25;
    holder.add(jewel);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 6, 20), this.mats.bronze);
    ring.matrixAutoUpdate = true;
    ring.position.z = 0.24;
    holder.add(ring);
    g.add(holder);
    const light = new THREE.PointLight(c, 0, 7, 2);
    light.position.set(x, BEAM_Y + 0.6, z);
    g.add(light);
    this.locks.push({ cell, shackle, gem, light, glow: 0, open: 0 });
  }

  private addEye(g: THREE.Group, cell: Cell, x: number, z: number): void {
    this.pedestal(g, x, z);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 14), new THREE.MeshStandardMaterial({ color: 0xe8e4f0, roughness: 0.25 }));
    ball.matrixAutoUpdate = true;
    ball.position.set(x, BEAM_Y, z);
    g.add(ball);
    const iris = new THREE.MeshStandardMaterial({ color: 0x40308a, emissive: 0x9a7cff, emissiveIntensity: 0.1 });
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14, 0, Math.PI * 2, 0, 0.5), iris);
    pupil.matrixAutoUpdate = true;
    pupil.position.set(x, BEAM_Y, z);
    pupil.lookAt(this.center.x, BEAM_Y + 2, this.center.z);
    pupil.rotateX(Math.PI / 2);
    g.add(pupil);
    this.eyes.push({ cell, iris, glow: 0 });
  }

  private addDoor(g: THREE.Group, cell: Cell, x: number, z: number, room: Room): void {
    // Bars run across the cell, between whichever neighbours are open.
    const left = room.cells[cell.row * room.cols + cell.col - 1];
    const alongX = left !== undefined && left.kind !== 'wall';
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = alongX ? Math.PI / 2 : 0;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(this.geo.post, this.mats.stone);
      post.position.set(side * (S / 2 - 0.15), 1.2, 0);
      post.castShadow = true;
      holder.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(S, 0.3, 0.34), this.mats.stone);
    lintel.matrixAutoUpdate = true;
    lintel.position.y = 2.4;
    holder.add(lintel);
    const bars = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const bar = new THREE.Mesh(this.geo.bar, this.mats.iron);
      bar.position.set(-0.85 + i * 0.34, 1.1, 0);
      bar.castShadow = true;
      bars.add(bar);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2, 0.1, 0.1), this.mats.iron);
    cross.matrixAutoUpdate = true;
    cross.position.y = 1.4;
    bars.add(cross);
    holder.add(bars);
    g.add(holder);
    this.doors.push({ cell, bars, open: 0 });
  }

  private addGate(g: THREE.Group, cell: Cell, x: number, z: number, room: Room): void {
    const sideways = cell.col === 0 || cell.col === room.cols - 1;
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = sideways ? Math.PI / 2 : 0;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.2, S), this.mats.stone);
      post.matrixAutoUpdate = true;
      post.position.set(side * (S / 2 - 0.1), 1.6, 0);
      post.castShadow = true;
      holder.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(S + 0.4, 0.5, S), this.mats.stone);
    lintel.matrixAutoUpdate = true;
    lintel.position.y = 3.3;
    holder.add(lintel);
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.62, 0.32), transparent: true, opacity: 0.02, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
    const doorway = new THREE.Mesh(new THREE.PlaneGeometry(S - 0.6, 3), glowMat);
    doorway.matrixAutoUpdate = true;
    doorway.position.set(0, 1.5, (cell.row === 0 || cell.col === 0) ? -S * 0.45 : S * 0.45);
    if (sideways) doorway.position.z = cell.col === 0 ? S * 0.45 : -S * 0.45;
    holder.add(doorway);
    const bars = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const bar = new THREE.Mesh(this.geo.bar, this.mats.iron);
      bar.scale.y = 1.35;
      bar.position.set(-0.85 + i * 0.34, 1.5, 0);
      bars.add(bar);
    }
    holder.add(bars);
    g.add(holder);
    this.gateBars = bars;
    this.gateGlow = glowMat;
  }

  /** Turn a device to its new setting. `spin` counts quarter or eighth steps, unwrapped, so it never jumps. */
  turnTo(device: number, setting: number): void {
    const v = this.devices[device];
    if (!v) return;
    v.target = -setting * v.step;
  }

  /** The highlighted device, or -1. */
  mark(device: number, prompt: boolean): void {
    const v = this.devices[device];
    this.marker.visible = !!v && prompt;
    if (v) this.marker.position.set(v.spin.position.x, 0.03, v.spin.position.z);
  }

  devicePosition(device: number, out: THREE.Vector3): THREE.Vector3 {
    const v = this.devices[device];
    if (v) out.copy(v.spin.position);
    return out;
  }

  update(dt: number, trace: Trace, gateOpen: boolean, seal = 0): void {
    this.time += dt;
    const t = this.time;
    for (const v of this.devices) {
      v.angle += (v.target - v.angle) * Math.min(1, dt * 12);
      v.spin.rotation.y = v.angle;
    }
    this.locks.forEach((l, i) => {
      const lit = trace.locksLit[i] || gateOpen;
      l.glow += ((lit ? 1 : 0) - l.glow) * Math.min(1, dt * 5);
      l.open += ((gateOpen ? 1 : 0) - l.open) * Math.min(1, dt * 3);
      l.gem.emissiveIntensity = 0.25 + l.glow * 3.2 + (trace.lockColors[i] && !trace.locksLit[i] ? 0.4 + Math.sin(t * 20) * 0.3 : 0);
      l.light.intensity = l.glow * 9 + (gateOpen ? 0 : seal * 10 * (0.75 + Math.sin(t * (8 + seal * 14)) * 0.25));
      l.shackle.position.y = 0.42 + l.open * 0.3;
      l.shackle.rotation.y = l.open * 1.2;
    });
    this.eyes.forEach((e, i) => {
      e.glow += ((trace.eyesLit[i] ? 1 : 0) - e.glow) * Math.min(1, dt * 6);
      e.iris.emissiveIntensity = 0.1 + e.glow * 2.4;
    });
    for (const door of this.doors) {
      door.open += ((trace.doorsOpen ? 1 : 0) - door.open) * Math.min(1, dt * 4);
      door.bars.position.y = -door.open * 2.3;
      door.bars.visible = door.open < 0.98;
    }
    this.gateOpen += ((gateOpen ? 1 : 0) - this.gateOpen) * Math.min(1, dt * 1.5);
    if (this.gateBars) {
      this.gateBars.position.y = this.gateOpen * 3.2;
      this.gateBars.visible = this.gateOpen < 0.98;
    }
    if (this.gateGlow) this.gateGlow.opacity = 0.02 + Math.max(this.gateOpen * 0.4, gateOpen ? 0 : seal * 0.3) + Math.sin(t * 2) * 0.04 * this.gateOpen;

    // The lantern breathes.
    this.flicker = Math.sin(t * 7.3) * 0.5 + Math.sin(t * 13.1) * 0.3 + Math.sin(t * 2.1) * 0.2;
    if (this.lanternLight) this.lanternLight.intensity = 24 + this.flicker * (this.kit.reducedMotion ? 0.5 : 3);
    if (this.lanternCore) this.lanternCore.scale.set(1, 1.3 + this.flicker * 0.06, 1);

    // The beam.
    const segs = trace.segments;
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const shimmer = this.kit.reducedMotion ? 0 : 0.1;
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      const s = segs[i];
      if (!s) { p.core.visible = false; p.halo.visible = false; continue; }
      from.set(s.x0 * S, BEAM_Y, s.z0 * S);
      to.set(s.x1 * S, BEAM_Y, s.z1 * S);
      const len = from.distanceTo(to);
      if (len < 0.01) { p.core.visible = false; p.halo.visible = false; continue; }
      const c = beamColor(s.color);
      p.coreMat.color.copy(c).multiplyScalar(2.0);
      p.haloMat.color.copy(c);
      p.haloMat.opacity = 0.13 + Math.sin(t * 9 + i) * shimmer * 0.5;
      p.core.position.copy(from).lerp(to, 0.5);
      p.halo.position.copy(p.core.position);
      p.core.lookAt(to);
      p.halo.lookAt(to);
      p.core.scale.set(1, 1, len);
      p.halo.scale.set(1 + Math.sin(t * 6 + i * 0.7) * shimmer, 1 + Math.sin(t * 6 + i * 0.7) * shimmer, len);
      p.core.visible = true;
      p.halo.visible = true;
    }
    // Sparks where the beam strikes something.
    for (let i = 0; i < this.hits.length; i += 1) {
      const s = segs[i];
      const sprite = this.hits[i];
      if (!s) { sprite.visible = false; continue; }
      sprite.visible = true;
      sprite.position.set(s.x1 * S, BEAM_Y, s.z1 * S);
      sprite.material.color.copy(beamColor(s.color));
      sprite.scale.setScalar(0.9 + Math.sin(t * 11 + i) * 0.15);
    }
    // A few lights along the longest stretches of beam.
    const order = segs.map((s, i) => ({ i, len: Math.abs(s.x1 - s.x0) + Math.abs(s.z1 - s.z0) })).sort((a, b) => b.len - a.len);
    for (let i = 0; i < this.beamLights.length; i += 1) {
      const light = this.beamLights[i];
      const pick = order[i];
      if (!pick || pick.len < 1) { light.intensity = 0; continue; }
      const s = segs[pick.i];
      light.color.copy(beamColor(s.color));
      light.position.set(((s.x0 + s.x1) / 2) * S, BEAM_Y + 0.3, ((s.z0 + s.z1) / 2) * S);
      light.distance = Math.min(14, pick.len * S + 4);
      light.intensity = 7;
    }
    this.lastSegments = segs.length;

    // Dust drifting through the light, and the marker's pulse.
    const pos = this.dustPositions;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 1] += dt * (0.05 + ((i * 13) % 7) * 0.01);
      pos[i] += Math.sin(t * 0.3 + i) * dt * 0.05;
      if (pos[i + 1] > 4) pos[i + 1] = 0.2;
    }
    const attr = this.dust.geometry.getAttribute('position');
    attr.needsUpdate = true;
    this.markerMat.opacity = 0.55 + Math.sin(t * 5) * 0.25;
    this.marker.rotation.y = t * 0.6;
  }

  beamCount(): number { return this.lastSegments; }

  /** The wall stone, shared with the rubble outside this file. */
  stoneMaterial(): THREE.MeshStandardMaterial { return this.mats.stone; }

  /** The soft glow sprite texture. */
  glowMap(): THREE.CanvasTexture { return this.glow; }
}
