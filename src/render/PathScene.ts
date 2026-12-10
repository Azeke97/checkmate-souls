// Choosing a path (the difficulty, as three different walks) and then the starting weapon.
import * as Phaser from 'phaser';
import { WEAPON_ORDER, WEAPONS } from '../content/weapons';
import { newCampaign, PATH_ORDER, PATHS, type PathDef, type PathId } from '../core/campaign';
import type { Pos, WeaponId } from '../core/types';
import { drawBackdrop, drawInkBoard, type InkBoard } from './book';
import { drawCandle, drawCrown } from './icons';
import { GAME_H, GAME_W } from './layout';
import { generatePieceTextures } from './pieces';
import { session } from './session';
import { fitCamera, CSS, drawShade, drawVellum, fadeIn, goTo, INK, makeTextButton, textStyle, type UiButton } from './theme';
import { drawWeaponIcon } from './weaponIcons';

const P = (x: number, y: number): Pos => ({ x, y });
const AROUND: Pos[] = [P(-1, -1), P(0, -1), P(1, -1), P(-1, 0), P(1, 0), P(-1, 1), P(0, 1), P(1, 1)];

/** Each path is pictured by its piece: the pawn's single step, the knight's leap, the king surrounded. */
const PICTURE: Record<PathId, InkBoard> = {
  pawn: { n: 3, at: P(1, 2), dots: [P(0, -1), P(0, -2)], piece: 'pawn' },
  knight: { n: 5, dots: [P(1, -2), P(2, -1), P(2, 1), P(1, 2), P(-1, 2), P(-2, 1), P(-2, -1), P(-1, -2)], piece: 'hound' },
  gambit: { n: 3, marks: AROUND, piece: 'hero' },
};

export class PathScene extends Phaser.Scene {
  private chosen: PathId = 'pawn';
  private layer: Phaser.GameObjects.Container | null = null;
  private go: UiButton | null = null;

  constructor() {
    super('paths');
  }

  init(data: { path?: PathId; weapon?: boolean }): void {
    this.chosen = data?.path ?? 'pawn';
    this.layer = null;
    this.go = null;
    this.registry.set('pickWeapon', !!data?.weapon);
  }

  create(): void {
    fitCamera(this);
    generatePieceTextures(this);
    fadeIn(this);
    const bg = this.add.graphics();
    drawBackdrop(bg, GAME_W, GAME_H, 700, 120);
    if (this.registry.get('pickWeapon')) this.showWeapons();
    else this.showPaths();
  }

  private back(onTap: () => void): void {
    const t = this.add.text(14, 18, '‹ Назад', textStyle(16, { color: CSS.dim })).setPadding(8, 8, 16, 8);
    t.setInteractive({ useHandCursor: true }).on('pointerup', onTap);
    this.layer!.add(t);
  }

  private reset(): Phaser.GameObjects.Container {
    this.layer?.destroy();
    this.go?.container.destroy();
    this.layer = this.add.container(0, 0);
    return this.layer;
  }

  // ------------------------------------------------------------ paths

  private showPaths(): void {
    const L = this.reset();
    this.back(() => goTo(this, 'menu'));
    L.add(this.add.text(GAME_W / 2, 74, 'Выбери путь', textStyle(34, { display: true, fontStyle: '600' })).setOrigin(0.5));
    L.add(this.add.text(GAME_W / 2, 108, 'Все три ведут к одним воротам.', textStyle(15, { color: CSS.dim })).setOrigin(0.5));

    const cards: { id: PathId; g: Phaser.GameObjects.Graphics; shade: Phaser.GameObjects.Graphics; y: number }[] = [];
    const H = 176;
    const redraw = () => {
      for (const c of cards) {
        c.g.clear();
        drawVellum(c.g, 20, c.y, GAME_W - 40, H, c.id === this.chosen);
        c.shade.clear();
        if (c.id !== this.chosen) drawShade(c.shade, 20, c.y, GAME_W - 40, H);
      }
    };
    PATH_ORDER.forEach((id, i) => {
      const y = 140 + i * (H + 14);
      const g = this.add.graphics();
      L.add(g);
      this.pathCard(L, PATHS[id], y, H);
      const shade = this.add.graphics();
      L.add(shade);
      cards.push({ id, g, shade, y });
      const zone = this.add.zone(20, y, GAME_W - 40, H).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => {
        if (this.chosen === id) return this.confirmPath();
        this.chosen = id;
        redraw();
        this.go?.setLabel(this.startLabel());
      });
      L.add(zone);
    });
    redraw();
    this.go = makeTextButton(this, GAME_W / 2, 790, GAME_W - 40, 58, this.startLabel(), () => this.confirmPath(), { primary: true });
  }

  private startLabel(): string {
    return PATHS[this.chosen].chooseWeapon ? 'Выбрать оружие' : 'В путь';
  }

  private pathCard(L: Phaser.GameObjects.Container, p: PathDef, y: number, H: number): void {
    const g = this.add.graphics();
    L.add(g);
    const pic = 96;
    const px = 38;
    const py = y + (H - pic) / 2;
    const img = drawInkBoard(this, g, px, py, pic, PICTURE[p.id]);
    if (img) L.add(img);

    const tx = px + pic + 20;
    L.add(this.add.text(tx, y + 18, p.name, textStyle(27, { display: true, fontStyle: '700', color: CSS.ink })));
    const motto = this.add.text(tx, y + 52, p.motto, textStyle(16, { display: true, fontStyle: 'italic', color: CSS.inkDim, wordWrap: { width: GAME_W - tx - 34 } }));
    L.add(motto);

    // the walk itself: one square per room, candles where you can rest, the crown at the gate
    const n = p.steps.length;
    const sq = Math.min(14, (GAME_W - tx - 36) / n - 4);
    const ry = Math.max(y + 104, motto.y + motto.height + 14);
    for (let i = 0; i < n; i++) {
      const x = tx + i * (sq + 4);
      if (i === n - 1) drawCrown(g, x + sq / 2, ry + sq / 2, sq * 0.55, INK.ink);
      else {
        g.fillStyle(INK.ink, i < p.fixed.length ? 0.35 : 0.8);
        g.fillRect(x, ry, sq, sq);
      }
      if (p.candlesAfter.includes(i)) drawCandle(g, x + sq + 2, ry - 7, 8);
    }
    L.add(this.add.text(tx, ry + sq + 10, p.facts.slice(1).join('\n'), textStyle(14, { color: CSS.ink, lineSpacing: 3 })));
  }

  private confirmPath(): void {
    if (PATHS[this.chosen].chooseWeapon) this.showWeapons();
    else this.begin('sword');
  }

  // ------------------------------------------------------------ weapon

  private showWeapons(): void {
    const L = this.reset();
    this.back(() => this.showPaths());
    L.add(this.add.text(GAME_W / 2, 74, 'Чем ты войдёшь?', textStyle(34, { display: true, fontStyle: '600' })).setOrigin(0.5));
    L.add(this.add.text(GAME_W / 2, 108, 'Второе оружие найдёшь за дверями.', textStyle(15, { color: CSS.dim })).setOrigin(0.5));
    const H = 108;
    WEAPON_ORDER.forEach((id: WeaponId, i) => {
      const w = WEAPONS[id];
      const y = 136 + i * (H + 10);
      const g = this.add.graphics();
      L.add(g);
      drawVellum(g, 20, y, GAME_W - 40, H);
      drawWeaponIcon(g, id, 60, y + H / 2 + 30, 60);
      L.add(this.add.text(102, y + 16, w.name, textStyle(24, { display: true, fontStyle: '700', color: CSS.ink })));
      L.add(this.add.text(102, y + 48, `${w.moveText}\n${w.guardShort}`, textStyle(13, { color: CSS.inkDim, lineSpacing: 1, wordWrap: { width: 152 } })));
      const n = Math.max(3, 2 * Math.max(...w.diagrams.moves.map((m) => Math.max(Math.abs(m.x), Math.abs(m.y)))) + 1);
      const img = drawInkBoard(this, g, GAME_W - 40 - 82, y + 13, 82, { n, dots: w.diagrams.moves, piece: 'hero' });
      if (img) L.add(img);
      const zone = this.add.zone(20, y, GAME_W - 40, H).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this.begin(id));
      L.add(zone);
    });
  }

  private begin(weapon: WeaponId): void {
    session.save(newCampaign(this.chosen, (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0, weapon));
    goTo(this, 'camp');
  }
}
