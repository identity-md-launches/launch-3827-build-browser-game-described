// What the game draws on the kit's HUD canvas: one small prompt beside the
// mirror or prism the keeper is facing, saying how to turn it. Placed from
// kit.hud.layout() every frame and kept inside the room the kit leaves free.
import type { Kit } from '../platform/kit/types';
import { hudRoom, keepClear } from './hudroom';

export interface Prompt {
  /** Where the device is on screen, in HUD canvas pixels, or null if nothing is targeted. */
  x: number;
  y: number;
  title: string;
  keys: string;
  visible: boolean;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function drawOverlay(kit: Kit, prompt: Prompt): void {
  const canvas = kit.hud.canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!prompt.visible) return;
  const layout = kit.hud.layout();
  const room = hudRoom(layout);
  const scale = canvas.width / Math.max(1, layout.width);
  ctx.save();
  ctx.scale(scale, scale);
  keepClear(ctx, layout);
  const small = room.shape !== 'wide';
  const titleSize = small ? 14 : 16;
  const keySize = small ? 12 : 14;
  ctx.font = `600 ${titleSize}px ${FONT}`;
  const w1 = ctx.measureText(prompt.title).width;
  ctx.font = `400 ${keySize}px ${FONT}`;
  const w2 = ctx.measureText(prompt.keys).width;
  const padX = 12;
  const w = Math.max(w1, w2) + padX * 2;
  const h = titleSize + keySize + 22;
  const c = room.clear;
  // Beside the device, nudged up, and always inside the clear room.
  let x = prompt.x - w / 2;
  let y = prompt.y - h - 44;
  x = Math.max(c.l, Math.min(c.r - w, x));
  y = Math.max(c.t, Math.min(c.b - h, y));
  if (c.r - c.l < w || c.b - c.t < h) { ctx.restore(); return; }
  ctx.fillStyle = 'rgba(14, 12, 24, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 196, 112, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffe2b0';
  ctx.font = `600 ${titleSize}px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText(prompt.title, x + padX, y + 9);
  ctx.fillStyle = '#d8d2e6';
  ctx.font = `400 ${keySize}px ${FONT}`;
  ctx.fillText(prompt.keys, x + padX, y + 13 + titleSize);
  ctx.restore();
}

export function clearOverlay(kit: Kit): void {
  const canvas = kit.hud.canvas;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}
