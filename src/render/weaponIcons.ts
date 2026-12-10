// Simple vector pictures of the weapons, drawn standing on a point (the base of the icon).
import type * as Phaser from 'phaser';
import type { WeaponId } from '../core/types';

const STEEL = 0xe4e4e4;
const STEEL_DARK = 0x8a8a90;
const WOOD = 0x8a5a30;
const WOOD_DARK = 0x3a2414;
const GOLD = 0xd9a650;

/** Strokes an open polyline with the current line style. */
export function polyline(g: Phaser.GameObjects.Graphics, pts: { x: number; y: number }[]): void {
  for (let i = 1; i < pts.length; i++) g.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
}

/** Draws `w` with its base at (x, y), `h` pixels tall. */
export function drawWeaponIcon(g: Phaser.GameObjects.Graphics, w: WeaponId, x: number, y: number, h: number): void {
  const t = Math.max(2, h * 0.07); // stroke thickness
  const shaft = (x0: number, y0: number, x1: number, y1: number, color = WOOD) => {
    g.lineStyle(t + 2, WOOD_DARK, 1);
    g.lineBetween(x0, y0, x1, y1);
    g.lineStyle(t, color, 1);
    g.lineBetween(x0, y0, x1, y1);
  };
  switch (w) {
    case 'sword': {
      const top = y - h;
      g.fillStyle(WOOD_DARK, 1);
      g.fillRect(x - t * 0.6, y - h * 0.22, t * 1.2, h * 0.22);
      g.fillStyle(GOLD, 1);
      g.fillRect(x - h * 0.18, y - h * 0.27, h * 0.36, t * 1.1);
      g.fillStyle(STEEL_DARK, 1);
      g.fillTriangle(x - t * 1.1, y - h * 0.27, x + t * 1.1, y - h * 0.27, x, top - 2);
      g.fillStyle(STEEL, 1);
      g.fillTriangle(x - t * 0.8, y - h * 0.27, x + t * 0.3, y - h * 0.27, x, top);
      return;
    }
    case 'spear': {
      const top = y - h;
      shaft(x, y, x + h * 0.06, top + h * 0.2);
      g.fillStyle(STEEL, 1);
      g.fillTriangle(x + h * 0.06 - h * 0.07, top + h * 0.22, x + h * 0.06 + h * 0.07, top + h * 0.22, x + h * 0.06, top);
      return;
    }
    case 'daggers': {
      // two short blades, crossed
      for (const s of [-1, 1]) {
        const bx = x + s * h * 0.22;
        const tx = x - s * h * 0.2;
        const ty = y - h * 0.75;
        g.lineStyle(t + 1, WOOD_DARK, 1);
        g.lineBetween(bx, y, bx + (tx - bx) * 0.3, y + (ty - y) * 0.3);
        g.lineStyle(t * 1.4, STEEL, 1);
        g.lineBetween(bx + (tx - bx) * 0.33, y + (ty - y) * 0.33, tx, ty);
      }
      g.fillStyle(GOLD, 1);
      g.fillCircle(x, y - h * 0.24, t * 0.9);
      return;
    }
    case 'scythe': {
      const top = { x: x - h * 0.05, y: y - h };
      shaft(x + h * 0.05, y, top.x, top.y);
      // the curved blade sweeping to the left
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 0.75;
        pts.push({ x: top.x - Math.sin(a) * h * 0.5, y: top.y + (1 - Math.cos(a)) * h * 0.22 });
      }
      g.lineStyle(t * 1.8, STEEL_DARK, 1);
      polyline(g, pts);
      g.lineStyle(t * 1.1, STEEL, 1);
      polyline(g, pts);
      return;
    }
    case 'hammer': {
      const top = y - h * 0.8;
      shaft(x, y, x, top);
      const hw = h * 0.46;
      const hh = h * 0.24;
      g.fillStyle(WOOD_DARK, 1);
      g.fillRect(x - hw / 2 - 1, top - hh / 2 - 1, hw + 2, hh + 2);
      g.fillStyle(STEEL_DARK, 1);
      g.fillRect(x - hw / 2, top - hh / 2, hw, hh);
      g.fillStyle(STEEL, 1);
      g.fillRect(x - hw / 2, top - hh / 2, hw, hh * 0.35);
      return;
    }
  }
}
