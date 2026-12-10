// Placeholder art drawn in code: upright chess-like figures with light from the upper left,
// so they read as 3D objects standing on the board. Replaced by real sprites at milestone M8.
import type * as Phaser from 'phaser';
import type { EnemyKind } from '../core/types';

/** Logical drawing box (art is authored in 64×80) and the texture resolution multiplier. */
export const PIECE_W = 64;
export const PIECE_H = 80;
const RES = 3;
/** Where the figure's feet are, as a fraction of its height (sprite origin). */
export const PIECE_FOOT = 0.9;

type Ctx = CanvasRenderingContext2D;
type V = [number, number];

const BONE = '#c3b79f';
const BONE_DARK = '#8a7e6c';
const EYE = '#1a0d08';
const EMBER = '#e0782a';
const STEEL = '#a9bfd6';

function poly(c: Ctx, pts: V[], color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) c.lineTo(x, y);
  c.closePath();
  c.fill();
}

function circle(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

/** Round plinth seen from above at an angle: top ellipse plus a short cylinder side. */
function plinth(c: Ctx, color: string, dark: string): void {
  ellipse(c, 32, 70, 21, 6, dark);
  c.fillStyle = dark;
  c.fillRect(11, 64, 42, 6);
  ellipse(c, 32, 64, 21, 6, color);
}

function pawnBody(c: Ctx, color: string, dark: string): void {
  plinth(c, color, dark);
  poly(c, [[19, 64], [45, 64], [40, 42], [24, 42]], color);
  ellipse(c, 32, 41, 11, 3.5, color);
}

function drawHero(c: Ctx): void {
  pawnBody(c, STEEL, '#56677a');
  // cloak tabard
  poly(c, [[29, 44], [35, 44], [37, 63], [27, 63]], EMBER);
  // helmet
  rrect(c, 21, 15, 22, 25, 8, STEEL);
  c.fillStyle = '#1b2530';
  c.fillRect(24, 25, 16, 3.5);
  c.fillRect(30.5, 25, 3, 9);
  // plume
  poly(c, [[30, 16], [34, 16], [40, 5], [27, 8]], EMBER);
}

function drawPawn(c: Ctx): void {
  pawnBody(c, BONE, '#6e6352');
  circle(c, 32, 30, 11, BONE);
  circle(c, 28, 30, 2.4, EYE);
  circle(c, 36, 30, 2.4, EYE);
  c.fillStyle = EYE;
  c.fillRect(29, 35.5, 6, 1.6);
}

function drawShield(c: Ctx): void {
  drawPawn(c);
  rrect(c, 8, 36, 22, 30, 5, '#3a2416');
  rrect(c, 10, 38, 18, 26, 4, '#8a5a30');
  circle(c, 19, 51, 3.2, '#d0a850');
}

function drawSpearman(c: Ctx): void {
  plinth(c, BONE_DARK, '#5a5044');
  // tower body (a cylinder)
  c.fillStyle = BONE_DARK;
  c.fillRect(19, 30, 26, 34);
  ellipse(c, 32, 30, 15, 4, BONE_DARK);
  c.fillRect(17, 22, 30, 8);
  // crenellations
  for (const x of [17, 28.5, 40]) c.fillRect(x, 12, 7, 11);
  c.fillStyle = EYE;
  c.fillRect(26, 38, 12, 3);
  // spear
  c.fillStyle = '#6b4a2a';
  c.fillRect(51, 10, 3, 58);
  poly(c, [[49.5, 11], [55.5, 11], [52.5, 1]], '#dcdcdc');
}

function drawCrossbow(c: Ctx): void {
  pawnBody(c, BONE, '#6e6352');
  circle(c, 32, 30, 10, BONE);
  poly(c, [[21, 32], [43, 32], [41, 18], [32, 14], [23, 18]], '#3b3328');
  circle(c, 29, 29, 1.8, '#e06a30');
  circle(c, 35, 29, 1.8, '#e06a30');
  // crossbow held across the body
  c.strokeStyle = '#6b4a2a';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(32, 62, 24, (215 * Math.PI) / 180, (325 * Math.PI) / 180);
  c.stroke();
  c.fillStyle = '#4a3220';
  c.fillRect(30, 40, 4, 20);
}

function drawHound(c: Ctx): void {
  plinth(c, '#8b7f6c', '#5a5044');
  poly(
    c,
    [
      [18, 64], [46, 64], [44, 50], [50, 42], [52, 32], [44, 22], [34, 18], [26, 20],
      [14, 30], [12, 36], [20, 38], [28, 34], [24, 48],
    ],
    '#8b7f6c',
  );
  poly(c, [[34, 18], [39, 9], [42, 20]], '#8b7f6c');
  circle(c, 30, 26, 2.6, '#e06a30');
  poly(c, [[14, 34], [17.5, 34], [15.5, 39]], '#ece4d4');
}

/** Elite: a captain of the dead guard in blackened iron with a bone crest and a greatsword. */
function drawCaptain(c: Ctx): void {
  const IRON = '#4a4640';
  const IRON_DARK = '#2a2622';
  plinth(c, IRON, IRON_DARK);
  // greatsword planted at the side
  c.fillStyle = '#5a3a22';
  c.fillRect(49, 34, 3, 10);
  c.fillStyle = '#c9a24a';
  c.fillRect(45, 33, 11, 2.5);
  poly(c, [[48.5, 32], [52.5, 32], [50.5, 2]], '#d8d8dc');
  // cloak and body
  poly(c, [[14, 64], [50, 64], [44, 36], [20, 36]], '#5a1c18');
  poly(c, [[19, 64], [45, 64], [41, 38], [23, 38]], IRON);
  // pauldrons
  ellipse(c, 19, 38, 7, 5, IRON);
  ellipse(c, 45, 38, 7, 5, IRON);
  ellipse(c, 32, 37, 12, 3.5, IRON);
  // helmet
  rrect(c, 21, 14, 22, 24, 6, IRON);
  c.fillStyle = '#e0782a';
  c.fillRect(24, 23, 16, 3);
  c.fillStyle = IRON_DARK;
  c.fillRect(31, 26, 2, 9);
  // bone crest
  poly(c, [[27, 15], [37, 15], [35, 4], [32, 1], [29, 4]], BONE);
}

const DRAW: Record<EnemyKind | 'hero', (c: Ctx) => void> = {
  hero: drawHero,
  captain: drawCaptain,
  pawn: drawPawn,
  shield: drawShield,
  spearman: drawSpearman,
  crossbow: drawCrossbow,
  hound: drawHound,
};

/** Light from the upper left: lit edge on the left, shadow on the right and at the base. */
function shade(c: Ctx): void {
  c.save();
  c.globalCompositeOperation = 'source-atop';
  const side = c.createLinearGradient(8, 0, 56, 0);
  side.addColorStop(0, 'rgba(255,250,235,0.28)');
  side.addColorStop(0.35, 'rgba(255,250,235,0.0)');
  side.addColorStop(0.6, 'rgba(0,0,0,0.0)');
  side.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = side;
  c.fillRect(0, 0, PIECE_W, PIECE_H);
  const down = c.createLinearGradient(0, 10, 0, PIECE_H);
  down.addColorStop(0, 'rgba(255,255,255,0.08)');
  down.addColorStop(0.7, 'rgba(0,0,0,0)');
  down.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = down;
  c.fillRect(0, 0, PIECE_W, PIECE_H);
  c.restore();
  // contact shadow under everything
  c.save();
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 33, 71, 25, 7, 'rgba(0,0,0,0.45)');
  c.restore();
}

export const pieceTexture = (kind: EnemyKind | 'hero'): string => `piece-${kind}`;

export function generatePieceTextures(scene: Phaser.Scene): void {
  for (const kind of Object.keys(DRAW) as (EnemyKind | 'hero')[]) {
    const key = pieceTexture(kind);
    if (scene.textures.exists(key)) continue;
    const canvas = document.createElement('canvas');
    canvas.width = PIECE_W * RES;
    canvas.height = PIECE_H * RES;
    const c = canvas.getContext('2d')!;
    c.scale(RES, RES);
    DRAW[kind](c);
    shade(c);
    scene.textures.addCanvas(key, canvas);
  }
}

/** Display scale for a piece texture so that it is `widthPx` wide on screen. */
export const pieceScale = (widthPx: number): number => widthPx / (PIECE_W * RES);
