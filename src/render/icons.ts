// Small vector pictures for rewards and stats: hearts, flasks, rings, souls, candles.
import * as Phaser from 'phaser';
import { RINGS } from '../content/rings';
import type { Reward } from '../core/campaign';
import type { RingId } from '../core/types';
import { INK } from './theme';
import { drawWeaponIcon } from './weaponIcons';

export function drawHeart(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number = INK.blood, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillCircle(x - r * 0.5, y - r * 0.2, r * 0.55);
  g.fillCircle(x + r * 0.5, y - r * 0.2, r * 0.55);
  g.fillTriangle(x - r * 1.02, y, x + r * 1.02, y, x, y + r * 1.05);
}

export function drawFlask(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, full = true): void {
  g.fillStyle(full ? 0xd9a650 : 0x3a3020, 1);
  g.fillRect(x - r * 0.28, y - r * 1.1, r * 0.56, r * 0.6);
  g.fillCircle(x, y + r * 0.15, r * 0.72);
  if (full) {
    g.fillStyle(0xfff0c0, 0.55);
    g.fillCircle(x - r * 0.25, y - r * 0.05, r * 0.2);
  }
}

export function drawRing(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, ring: RingId): void {
  const def = RINGS[ring];
  g.lineStyle(Math.max(2, r * 0.28), def.cursed ? 0x8a9aa8 : INK.gold, 1);
  g.strokeEllipse(x, y + r * 0.2, r * 1.6, r * 1.3);
  g.fillStyle(0x000000, 0.4);
  g.fillCircle(x, y - r * 0.5 + 1, r * 0.42);
  g.fillStyle(def.gem, 1);
  g.fillCircle(x, y - r * 0.5, r * 0.4);
  g.fillStyle(0xffffff, 0.5);
  g.fillCircle(x - r * 0.12, y - r * 0.62, r * 0.12);
}

export function drawSouls(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
  g.fillStyle(0xd9c48a, 0.25);
  g.fillCircle(x, y, r);
  g.fillStyle(0xe8dcb0, 1);
  g.fillCircle(x, y + r * 0.2, r * 0.5);
  g.fillTriangle(x - r * 0.5, y + r * 0.1, x + r * 0.5, y + r * 0.1, x + r * 0.15, y - r * 0.95);
}

export function drawCandle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, lit = true): void {
  g.fillStyle(lit ? 0xe6d6b4 : 0x6a5e4e, 1);
  g.fillRect(x - r * 0.3, y - r * 0.2, r * 0.6, r * 1.1);
  if (lit) {
    g.fillStyle(INK.ember, 1);
    g.fillEllipse(x, y - r * 0.55, r * 0.45, r * 0.8);
    g.fillStyle(0xffe0a0, 1);
    g.fillEllipse(x, y - r * 0.45, r * 0.2, r * 0.4);
  }
}

export function drawCrown(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number = INK.gold): void {
  g.fillStyle(color, 1);
  g.fillRect(x - r, y + r * 0.1, r * 2, r * 0.5);
  g.fillTriangle(x - r, y + r * 0.15, x - r * 0.55, y + r * 0.15, x - r, y - r * 0.6);
  g.fillTriangle(x - r * 0.4, y + r * 0.15, x + r * 0.4, y + r * 0.15, x, y - r * 0.8);
  g.fillTriangle(x + r, y + r * 0.15, x + r * 0.55, y + r * 0.15, x + r, y - r * 0.6);
}

/** A reward's picture, centred on (x, y), about 2r across. */
export function drawReward(g: Phaser.GameObjects.Graphics, reward: Reward, x: number, y: number, r: number): void {
  switch (reward.kind) {
    case 'ring':
      drawRing(g, x, y, r * 0.9, reward.ring);
      break;
    case 'weapon':
      drawWeaponIcon(g, reward.weapon, x, y + r, r * 2); // the icon stands on its foot
      break;
    case 'flask':
      drawFlask(g, x, y + r * 0.1, r);
      break;
    case 'heart':
      drawHeart(g, x, y - r * 0.1, r * 0.9);
      break;
    case 'souls':
      drawSouls(g, x, y, r);
      break;
    case 'none':
      drawCrown(g, x, y, r * 0.8);
      break;
  }
}
