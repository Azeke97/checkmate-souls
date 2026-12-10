// Chess-book furniture: ink diagrams printed on vellum, the stone backdrop, reward wording.
import * as Phaser from 'phaser';
import { RINGS } from '../content/rings';
import { WEAPONS } from '../content/weapons';
import type { Reward } from '../core/campaign';
import type { EnemyKind, Pos } from '../core/types';
import { pieceScale, pieceTexture, PIECE_FOOT } from './pieces';
import { INK } from './theme';

export interface InkBoard {
  /** n×n board; the piece stands at `at` (default: the middle). */
  n: number;
  at?: Pos;
  dots?: Pos[];
  /** Cells struck, drawn as hatched red. */
  marks?: Pos[];
  piece?: EnemyKind | 'hero';
}

/** A printed diagram: light and dark squares in ink, moves as dots, blows as red cells. */
export function drawInkBoard(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, b: InkBoard): Phaser.GameObjects.Image | null {
  const cell = size / b.n;
  const mid = Math.floor(b.n / 2);
  const at = b.at ?? { x: mid, y: mid };
  for (let r = 0; r < b.n; r++)
    for (let c = 0; c < b.n; c++) {
      g.fillStyle((r + c) % 2 ? INK.vellumShade : 0xf0e4c8, 1);
      g.fillRect(x + c * cell, y + r * cell, cell, cell);
    }
  for (const m of b.marks ?? []) {
    const cx = x + (at.x + m.x) * cell;
    const cy = y + (at.y + m.y) * cell;
    g.fillStyle(INK.blood, 0.75);
    g.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
  }
  for (const d of b.dots ?? []) {
    const cx = x + (at.x + d.x + 0.5) * cell;
    const cy = y + (at.y + d.y + 0.5) * cell;
    g.fillStyle(INK.ink, 0.85);
    g.fillCircle(cx, cy, Math.max(2.5, cell * 0.16));
  }
  g.lineStyle(1.5, INK.ink, 0.9);
  g.strokeRect(x, y, size, size);
  if (!b.piece) return null;
  const img = scene.add
    .image(x + (at.x + 0.5) * cell, y + (at.y + 0.5) * cell + cell * 0.38, pieceTexture(b.piece))
    .setOrigin(0.5, PIECE_FOOT)
    .setScale(pieceScale(cell * 1.05));
  return img;
}

export function rewardText(r: Reward): { name: string; text: string } {
  switch (r.kind) {
    case 'ring':
      return { name: RINGS[r.ring].name, text: RINGS[r.ring].text };
    case 'weapon': {
      const w = WEAPONS[r.weapon];
      return { name: w.name, text: `${w.moveText}. ${w.guardShort}.` };
    }
    case 'flask':
      return { name: 'Фляга', text: 'Ещё одна фляга, и все полны.' };
    case 'heart':
      return { name: 'Сердце', text: '+2 к здоровью, и лечит 4.' };
    case 'souls':
      return { name: `${r.amount} душ`, text: 'Потратишь у свечи на силу.' };
    case 'none':
      return { name: 'Ворота', text: 'За ними — конец пути.' };
  }
}

/**
 * The stone backdrop shared by the menu screens: a dark room with one candle-lit
 * chessboard receding into the dark. `boardTop` is the far edge of the board.
 */
export function drawBackdrop(g: Phaser.GameObjects.Graphics, w: number, h: number, boardTop: number, glowY: number): void {
  g.fillStyle(INK.stone, 1);
  g.fillRect(0, 0, w, h);
  // warm light falling from the candle
  for (let i = 14; i >= 1; i--) {
    g.fillStyle(0x3a2414, 0.05 + (14 - i) * 0.004);
    g.fillEllipse(w / 2, glowY, (w * 1.7 * i) / 14, (h * 0.75 * i) / 14);
  }
  // receding board: rows get taller toward the viewer
  const rows = 9;
  const cols = 8;
  const bottom = h + 40;
  const farW = w * 0.62;
  const nearW = w * 2.1;
  const yAt = (t: number) => boardTop + (bottom - boardTop) * Math.pow(t, 1.7);
  const wAt = (t: number) => farW + (nearW - farW) * Math.pow(t, 1.7);
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows;
    const t1 = (r + 1) / rows;
    const y0 = yAt(t0);
    const y1 = yAt(t1);
    const w0 = wAt(t0);
    const w1 = wAt(t1);
    const fade = 0.25 + 0.6 * Math.sin(Math.PI * Math.min(1, t0 * 1.25));
    for (let c = 0; c < cols; c++) {
      const xa0 = w / 2 - w0 / 2 + (w0 * c) / cols;
      const xb0 = xa0 + w0 / cols;
      const xa1 = w / 2 - w1 / 2 + (w1 * c) / cols;
      const xb1 = xa1 + w1 / cols;
      g.fillStyle((r + c) % 2 ? 0x2a221c : 0x3a3027, fade);
      g.fillTriangle(xa0, y0, xb0, y0, xb1, y1);
      g.fillTriangle(xa0, y0, xb1, y1, xa1, y1);
    }
  }
  // the dark eats the far edge and the bottom of the screen (where the buttons sit)
  for (let i = 0; i < 12; i++) {
    g.fillStyle(INK.stone, 0.09);
    g.fillRect(0, boardTop - 2, w, 6 + i * 4);
  }
  for (let i = 0; i < 16; i++) {
    g.fillStyle(INK.stone, 0.07);
    g.fillRect(0, h - 300 + i * 18, w, 300 - i * 18);
  }
}
