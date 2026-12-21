// Every texture is painted here, in code, when the game starts. Nothing is downloaded.
import * as THREE from 'three';
import type { Kit } from '../platform/kit/types';

export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finish(canvas: HTMLCanvasElement, repeat: boolean, color: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeat) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; }
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Worn flagstones: one tile per cell, with cracks, moss in the joints and grit. */
export function floorTexture(kit: Kit): THREE.CanvasTexture {
  const size = 256;
  const canvas = kit.canvas2d(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return finish(canvas, true, true);
  const rand = makeRng(11);
  ctx.fillStyle = '#2b2a33';
  ctx.fillRect(0, 0, size, size);
  // Four slabs per tile, each its own shade.
  const half = size / 2;
  for (let i = 0; i < 4; i += 1) {
    const x = (i % 2) * half;
    const y = Math.floor(i / 2) * half;
    const shade = 62 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgb(${shade},${shade - 4},${shade + 8})`;
    ctx.fillRect(x + 3, y + 3, half - 6, half - 6);
  }
  // Grit.
  for (let i = 0; i < 2600; i += 1) {
    const v = Math.floor(rand() * 60);
    ctx.fillStyle = `rgba(${v + 40},${v + 36},${v + 50},${0.08 + rand() * 0.18})`;
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
  // Cracks.
  ctx.strokeStyle = 'rgba(15,14,20,0.55)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 7; i += 1) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 5; j += 1) {
      x += (rand() - 0.5) * 30;
      y += (rand() - 0.5) * 30;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Moss in the joints.
  ctx.fillStyle = 'rgba(70,96,64,0.35)';
  for (let i = 0; i < 160; i += 1) {
    const along = rand() * size;
    const line = rand() < 0.5 ? 0 : half;
    const jitter = (rand() - 0.5) * 6;
    if (rand() < 0.5) ctx.fillRect(along, line + jitter, 2 + rand() * 4, 2 + rand() * 3);
    else ctx.fillRect(line + jitter, along, 2 + rand() * 3, 2 + rand() * 4);
  }
  return finish(canvas, true, true);
}

/** Rough cut blocks for the walls. */
export function wallTexture(kit: Kit): THREE.CanvasTexture {
  const size = 256;
  const canvas = kit.canvas2d(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return finish(canvas, true, true);
  const rand = makeRng(23);
  ctx.fillStyle = '#1d1b22';
  ctx.fillRect(0, 0, size, size);
  const rowH = 32;
  for (let row = 0; row < size / rowH; row += 1) {
    const offset = row % 2 === 0 ? 0 : 32;
    for (let x = -64 + offset; x < size; x += 64) {
      const shade = 70 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgb(${shade + 6},${shade},${shade - 6})`;
      ctx.fillRect(x + 2, row * rowH + 2, 60, rowH - 4);
      ctx.fillStyle = 'rgba(255,240,210,0.06)';
      ctx.fillRect(x + 2, row * rowH + 2, 60, 3);
    }
  }
  for (let i = 0; i < 1800; i += 1) {
    const v = Math.floor(rand() * 50);
    ctx.fillStyle = `rgba(${v},${v},${v + 6},${0.1 + rand() * 0.2})`;
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
  return finish(canvas, true, true);
}

/** A soft round glow for sprites and pools of light. */
export function glowTexture(kit: Kit): THREE.CanvasTexture {
  const size = 128;
  const canvas = kit.canvas2d(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return finish(canvas, false, true);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas, false, true);
}

/** Faint streaks for mirror glass. */
export function mirrorTexture(kit: Kit): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = kit.canvas2d(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return finish(canvas, false, true);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#d9e6f2');
  g.addColorStop(0.45, '#8fa6bf');
  g.addColorStop(0.55, '#eef6ff');
  g.addColorStop(1, '#7088a3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = makeRng(5);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  for (let i = 0; i < 12; i += 1) {
    const x = rand() * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 40, h);
    ctx.stroke();
  }
  return finish(canvas, false, true);
}
