// Visual teaching UI: chess-book pattern diagrams, toasts and the bottom info card.
// Principle: show, don't tell — at most one short line of text next to a picture.
import * as Phaser from 'phaser';
import { GAME_W } from './layout';
import { FONT_DISPLAY, FONT_UI } from './theme';
import type { AttackKind, Pos } from '../core/types';
import { pieceScale, pieceTexture, PIECE_FOOT } from './pieces';

export const KIND_COLOR: Record<AttackKind, number> = { melee: 0xff8a2a, projectile: 0x4a9bff, crush: 0xff2d2d };
export const SANS = FONT_UI;
export const SERIF = FONT_DISPLAY;

export interface DiagramSpec {
  piece: Parameters<typeof pieceTexture>[0];
  moves?: Pos[];
  attacks?: Pos[];
  kind?: AttackKind;
  /** Cells passed through (dotted), e.g. the spear lunge. */
  path?: Pos[];
  /** Attack continues past the drawn cells (an arrow at the end). */
  line?: boolean;
  /** Highlight colour for attacks drawn for the hero's own weapon. */
  heroAttack?: boolean;
}

/** Smallest odd board that fits everything in the diagram (3, 5 or 7; lines get one extra cell). */
export function diagramSize(spec: DiagramSpec): number {
  const cells = [...(spec.moves ?? []), ...(spec.attacks ?? []), ...(spec.path ?? [])];
  let r = Math.max(1, ...cells.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
  if (spec.line) r += 1;
  return Math.min(7, 2 * r + 1);
}

/** A small board (n×n, 0 = auto) with the piece in the middle, its moves as dots and its attacks as tiles. */
export function drawDiagram(scene: Phaser.Scene, x: number, y: number, size: number, nIn: number, spec: DiagramSpec): Phaser.GameObjects.Container {
  const n = nIn > 0 ? nIn : diagramSize(spec);
  const cell = size / n;
  const mid = Math.floor(n / 2);
  const g = scene.add.graphics();
  const at = (p: Pos) => ({ x: (mid + p.x) * cell, y: (mid + p.y) * cell });
  const inside = (p: Pos) => Math.abs(p.x) <= mid && Math.abs(p.y) <= mid;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      g.fillStyle((i + j) % 2 === 0 ? 0x2b2622 : 0x3a332c, 1);
      g.fillRect(i * cell, j * cell, cell, cell);
    }
  const attackColor = spec.heroAttack ? 0xffd070 : KIND_COLOR[spec.kind ?? 'melee'];
  for (const p of spec.attacks ?? []) {
    if (!inside(p)) continue;
    const c = at(p);
    g.fillStyle(attackColor, 0.55);
    g.fillRect(c.x + 1, c.y + 1, cell - 2, cell - 2);
    g.lineStyle(1.5, attackColor, 1);
    g.strokeRect(c.x + 1.5, c.y + 1.5, cell - 3, cell - 3);
    if (spec.kind === 'crush' && !spec.heroAttack) {
      g.lineStyle(2, 0xffffff, 0.8);
      g.lineBetween(c.x + cell * 0.28, c.y + cell * 0.28, c.x + cell * 0.72, c.y + cell * 0.72);
      g.lineBetween(c.x + cell * 0.72, c.y + cell * 0.28, c.x + cell * 0.28, c.y + cell * 0.72);
    }
  }
  if (spec.line && spec.attacks?.length) {
    // arrow beyond the last attack cell: "and so on until something stops it"
    const last = spec.attacks[spec.attacks.length - 1];
    const c = at(last);
    const cx = c.x + cell / 2;
    const top = c.y - cell * 0.1;
    g.fillStyle(attackColor, 1);
    g.fillTriangle(cx - cell * 0.3, top, cx + cell * 0.3, top, cx, top - cell * 0.45 + 0.01);
  }
  for (const p of spec.path ?? []) {
    if (!inside(p)) continue;
    const c = at(p);
    g.lineStyle(1.5, 0xe8d9b0, 0.8);
    g.strokeCircle(c.x + cell / 2, c.y + cell / 2, cell * 0.18);
  }
  for (const p of spec.moves ?? []) {
    if (!inside(p)) continue;
    const c = at(p);
    g.fillStyle(0xe8d9b0, 0.85);
    g.fillCircle(c.x + cell / 2, c.y + cell / 2, cell * 0.14);
  }
  g.lineStyle(1, 0x5a4a3a, 1);
  g.strokeRect(0, 0, size, size);
  const piece = scene.add
    .image(mid * cell + cell / 2, mid * cell + cell * 0.92, pieceTexture(spec.piece))
    .setOrigin(0.5, PIECE_FOOT)
    .setScale(pieceScale(cell * 0.95));
  return scene.add.container(x, y, [g, piece]);
}

/** A single attack-type tile, used to explain telegraph colours. */
export function drawKindTile(scene: Phaser.Scene, x: number, y: number, size: number, kind: AttackKind): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  const color = KIND_COLOR[kind];
  g.fillStyle(0x3a332c, 1);
  g.fillRect(0, 0, size, size);
  g.fillStyle(color, 0.35);
  g.fillRect(0, 0, size, size);
  g.lineStyle(3, color, 1);
  g.strokeRect(2, 2, size - 4, size - 4);
  g.lineStyle(2, color, 0.9);
  if (kind === 'melee') for (const o of [0.25, 0.5, 0.75]) g.lineBetween(size * (o - 0.15), size * 0.8, size * (o + 0.15), size * 0.2);
  else if (kind === 'projectile') {
    g.fillStyle(color, 1);
    for (const fx of [0.3, 0.5, 0.7]) for (const fy of [0.3, 0.5, 0.7]) g.fillCircle(size * fx, size * fy, 3);
  } else {
    g.lineStyle(4, color, 1);
    g.lineBetween(size * 0.22, size * 0.22, size * 0.78, size * 0.78);
    g.lineBetween(size * 0.78, size * 0.22, size * 0.22, size * 0.78);
  }
  return scene.add.container(x, y, [g]);
}

// ------------------------------------------------------------------ toasts

export interface ToastSpec {
  /** Used to make sure a tip is shown once (stored in localStorage). */
  id: string;
  title: string;
  text: string;
  accent?: number;
  visual?: (scene: Phaser.Scene, x: number, y: number, size: number) => Phaser.GameObjects.GameObject;
}

const TIPS_KEY = 'kingfall.tips.v1';

export class Toasts {
  private queue: ToastSpec[] = [];
  private current: Phaser.GameObjects.Container | null = null;
  private timer: Phaser.Time.TimerEvent | null = null;
  private seen: Set<string>;

  constructor(
    private scene: Phaser.Scene,
    private y: number,
    private width: number,
  ) {
    const reset = new URLSearchParams(window.location.search).get('tips') === 'reset';
    if (reset) localStorage.removeItem(TIPS_KEY);
    try {
      this.seen = new Set(JSON.parse(localStorage.getItem(TIPS_KEY) ?? '[]') as string[]);
    } catch {
      this.seen = new Set();
    }
  }

  get open(): boolean {
    return this.current !== null;
  }

  hasSeen(id: string): boolean {
    return this.seen.has(id) || this.queue.some((t) => t.id === id);
  }

  /** Queues a tip unless it was already shown. */
  once(spec: ToastSpec): void {
    if (this.hasSeen(spec.id)) return;
    this.queue.push(spec);
    if (!this.current) this.showNext();
  }

  /** Shows a card regardless of history (e.g. re-opening info). */
  show(spec: ToastSpec): void {
    this.queue.unshift(spec);
    this.dismiss();
  }

  dismiss(): void {
    if (!this.current) {
      if (this.queue.length) this.showNext();
      return;
    }
    const c = this.current;
    this.current = null;
    this.timer?.remove();
    this.scene.tweens.add({
      targets: c,
      alpha: 0,
      y: c.y - 12,
      duration: 160,
      onComplete: () => {
        c.destroy();
        if (this.queue.length) this.showNext();
      },
    });
  }

  private showNext(): void {
    const spec = this.queue.shift();
    if (!spec) return;
    this.seen.add(spec.id);
    localStorage.setItem(TIPS_KEY, JSON.stringify([...this.seen]));

    const s = this.scene;
    const W = this.width;
    const x0 = (GAME_W - W) / 2;
    const accent = spec.accent ?? 0xd9a650;
    const vs = 98;
    const textX = spec.visual ? vs + 22 : 14;
    const title = s.add.text(textX, 10, spec.title, { fontFamily: SERIF, fontSize: '21px', fontStyle: '700', color: '#f0e2c0' });
    const body = s.add.text(textX, 40, spec.text, {
      fontFamily: SANS,
      fontSize: '15px',
      color: '#e8dcc0',
      wordWrap: { width: W - textX - 12, useAdvancedWrap: true },
      lineSpacing: 1,
    });
    // the card grows with its text; the close hint sits below it
    const H = Math.max(118, Math.ceil(body.y + body.height + 22));
    const bg = s.add.rectangle(0, 0, W, H, 0x15110e, 0.97).setOrigin(0).setStrokeStyle(2, accent, 0.9);
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.dismiss());
    const parts: Phaser.GameObjects.GameObject[] = [bg];
    if (spec.visual) parts.push(spec.visual(s, 10, 10, vs));
    parts.push(title, body, s.add.text(W - 10, H - 6, 'коснись, чтобы закрыть', { fontFamily: SANS, fontSize: '11px', color: '#7a705f' }).setOrigin(1, 1));
    const c = s.add.container(x0, this.y - 12, parts).setDepth(400).setAlpha(0);
    this.current = c;
    s.tweens.add({ targets: c, alpha: 1, y: this.y, duration: 200, ease: 'Quad.easeOut' });
    this.timer = s.time.delayedCall(7000, () => {
      if (this.current === c) this.dismiss();
    });
  }
}

// ------------------------------------------------------------------ bottom info card

export interface SheetSpec {
  title: string;
  subtitle?: string;
  /** Up to three labelled diagrams. */
  diagrams: { label: string; spec: DiagramSpec; n?: number }[];
  line?: string;
  bars?: { hp: number; maxHp: number; poise?: number; maxPoise?: number };
}

export class InfoSheet {
  private current: Phaser.GameObjects.Container | null = null;

  constructor(
    private scene: Phaser.Scene,
    private top: number,
    private height: number,
  ) {}

  get open(): boolean {
    return this.current !== null;
  }

  hide(): void {
    this.current?.destroy();
    this.current = null;
  }

  show(spec: SheetSpec): void {
    this.hide();
    const s = this.scene;
    const W = GAME_W - 16;
    const bg = s.add.rectangle(0, 0, W, 10, 0x15110e, 1).setOrigin(0).setStrokeStyle(1, 0x7a6040, 1);
    bg.setInteractive().on('pointerdown', () => this.hide());
    const parts: Phaser.GameObjects.GameObject[] = [bg];
    parts.push(s.add.text(12, 6, spec.title, { fontFamily: SERIF, fontSize: '21px', fontStyle: '700', color: '#f0e2c0' }));
    if (spec.subtitle) {
      parts.push(s.add.text(W - 12, 11, spec.subtitle, { fontFamily: SANS, fontSize: '13px', color: '#b8ac94' }).setOrigin(1, 0));
    }
    if (spec.bars) {
      const g = s.add.graphics();
      const b = spec.bars;
      const bw = 120;
      const seg = bw / b.maxHp;
      for (let i = 0; i < b.maxHp; i++) {
        g.fillStyle(i < b.hp ? 0xb8322a : 0x3a2020, 1);
        g.fillRect(W - 12 - bw + i * seg, 32, seg - 1, 6);
      }
      if (b.maxPoise) {
        const ps = bw / b.maxPoise;
        for (let i = 0; i < b.maxPoise; i++) {
          g.fillStyle(i < (b.poise ?? 0) ? 0xd8c070 : 0x2e2a20, 1);
          g.fillRect(W - 12 - bw + i * ps, 40, ps - 1, 3);
        }
      }
      parts.push(g);
    }
    const dsize = Math.min(80, (W - 24 - (spec.diagrams.length - 1) * 14) / spec.diagrams.length);
    const total = spec.diagrams.length * dsize + (spec.diagrams.length - 1) * 14;
    let dx = (W - total) / 2;
    const dy = 52;
    for (const d of spec.diagrams) {
      parts.push(drawDiagram(s, dx, dy, dsize, d.n ?? 0, d.spec));
      parts.push(s.add.text(dx + dsize / 2, dy + dsize + 4, d.label, { fontFamily: SANS, fontSize: '12px', color: '#b8ac94' }).setOrigin(0.5, 0));
      dx += dsize + 14;
    }
    // the description goes under the diagram labels; the sheet grows upward to fit it
    let bottom = dy + dsize + 22;
    if (spec.line) {
      const line = s.add
        .text(W / 2, bottom + 6, spec.line, { fontFamily: SANS, fontSize: '14px', color: '#e8dcc0', align: 'center', wordWrap: { width: W - 24 } })
        .setOrigin(0.5, 0);
      parts.push(line);
      bottom = line.y + line.height;
    }
    const H = Math.max(this.height, Math.ceil(bottom + 10));
    bg.setSize(W, H);
    bg.input?.hitArea.setSize(W, H);
    this.current = s.add.container(8, this.top + this.height - H, parts).setDepth(380);
  }
}
