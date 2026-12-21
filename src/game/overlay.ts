// What the game draws on the kit's HUD canvas: one small prompt beside the
// mirror or prism the keeper is facing, saying how to turn it; a red edge when
// a shade drinks from the lamp and a dimming edge while the oil runs low; and
// a small mark at the edge of the view pointing to each shade out of sight.
// Placed from kit.hud.layout() every frame and kept inside the room the kit
// leaves free.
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

export interface Mark {
  /** Where the shade is on screen, in HUD canvas pixels; may be outside the view. */
  x: number;
  y: number;
  /** True when the shade is behind the camera. */
  behind: boolean;
  lurker: boolean;
}

export interface OverlayFx {
  /** 0 to 1, fades after a shade lands a hit. */
  hurt: number;
  /** 0 to 1, how low the oil is (0 above a third). */
  low: number;
  marks: Mark[];
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function drawOverlay(kit: Kit, prompt: Prompt, fx: OverlayFx): void {
  const canvas = kit.hud.canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const layout = kit.hud.layout();
  const room = hudRoom(layout);
  const scale = canvas.width / Math.max(1, layout.width);
  ctx.save();
  ctx.scale(scale, scale);
  keepClear(ctx, layout);
  drawEdges(ctx, layout.width, layout.height, fx, kit.reducedMotion);
  drawMarks(ctx, room.clear, fx.marks);
  if (!prompt.visible) { ctx.restore(); return; }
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

function drawEdges(ctx: CanvasRenderingContext2D, w: number, h: number, fx: OverlayFx, calm: boolean): void {
  // With reduced motion the edge is a steady, faint tint rather than a flash.
  const hurt = calm ? Math.min(0.12, fx.hurt * 0.12) : fx.hurt * 0.42;
  const low = fx.low * 0.5;
  if (hurt < 0.01 && low < 0.01) return;
  const r = Math.hypot(w, h) / 2;
  const g = ctx.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r);
  if (hurt >= low) {
    g.addColorStop(0, 'rgba(190, 20, 50, 0)');
    g.addColorStop(1, `rgba(190, 20, 50, ${hurt.toFixed(3)})`);
  } else {
    g.addColorStop(0, 'rgba(4, 3, 10, 0)');
    g.addColorStop(1, `rgba(4, 3, 10, ${low.toFixed(3)})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** A small chevron at the edge of the clear room for each shade out of sight. */
function drawMarks(ctx: CanvasRenderingContext2D, c: { l: number; t: number; r: number; b: number }, marks: Mark[]): void {
  const pad = 14;
  const l = c.l + pad;
  const t = c.t + pad;
  const r = c.r - pad;
  const b = c.b - pad;
  if (r - l < 40 || b - t < 40) return;
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;
  for (const m of marks) {
    let dx = m.x - cx;
    let dy = m.y - cy;
    if (m.behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = 1; }
    const inside = !m.behind && m.x > l && m.x < r && m.y > t && m.y < b;
    if (inside) continue;
    const k = Math.min(Math.abs((r - cx) / (dx || 0.001)), Math.abs((b - cy) / (dy || 0.001)));
    const x = cx + dx * k;
    const y = cy + dy * k;
    const angle = Math.atan2(dy, dx);
    const size = m.lurker ? 11 : 8;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, -size * 0.8);
    ctx.lineTo(-size * 0.3, 0);
    ctx.lineTo(-size * 0.7, size * 0.8);
    ctx.closePath();
    ctx.fillStyle = m.lurker ? 'rgba(255, 110, 90, 0.9)' : 'rgba(225, 140, 255, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 8, 18, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}
