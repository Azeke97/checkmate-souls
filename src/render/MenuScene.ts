// Title screen: continue, a new campaign, trials (single rooms) and the board view.
import * as Phaser from 'phaser';
import { pathOf } from '../core/campaign';
import { drawBackdrop } from './book';
import { GAME_H, GAME_W } from './layout';
import { generatePieceTextures, PIECE_FOOT, pieceScale, pieceTexture } from './pieces';
import { session } from './session';
import { fitCamera, CSS, drawGlow, fadeIn, goTo, makeTextButton, textStyle, type UiButton } from './theme';

export class MenuScene extends Phaser.Scene {
  private buttons: Phaser.GameObjects.Container[] = [];

  constructor() {
    super('menu');
  }

  create(): void {
    fitCamera(this);
    generatePieceTextures(this);
    fadeIn(this, 400);
    const bg = this.add.graphics();
    drawBackdrop(bg, GAME_W, GAME_H, 330, 300);

    // the hero, alone on the board: you are the piece
    const glow = this.add.graphics();
    drawGlow(glow, GAME_W / 2, 470, 120, 0xe0782a, 0.22);
    const hero = this.add.image(GAME_W / 2, 500, pieceTexture('hero')).setOrigin(0.5, PIECE_FOOT).setScale(pieceScale(108));
    const shadow = this.add.ellipse(GAME_W / 2, 498, 92, 22, 0x000000, 0.5);
    shadow.setDepth(-1);
    bg.setDepth(-3);
    glow.setDepth(-2);

    const title = this.add.text(GAME_W / 2, 140, 'Kingfall', textStyle(70, { display: true, fontStyle: '600', color: CSS.text })).setOrigin(0.5);
    const sub = this.add
      .text(GAME_W / 2, 198, 'Шахматная задача, в которой ты — фигура.', textStyle(18, { display: true, fontStyle: 'italic', color: CSS.dim }))
      .setOrigin(0.5);

    // the one orchestrated moment: the hero steps onto the board, then the words appear
    hero.setAlpha(0).y -= 26;
    shadow.setAlpha(0);
    title.setAlpha(0);
    sub.setAlpha(0);
    this.tweens.add({ targets: hero, alpha: 1, y: '+=26', duration: 650, ease: 'Cubic.easeOut', delay: 150 });
    this.tweens.add({ targets: shadow, alpha: 1, duration: 650, delay: 150 });
    this.tweens.add({ targets: title, alpha: 1, duration: 500, delay: 550 });
    this.tweens.add({ targets: sub, alpha: 1, duration: 500, delay: 750 });
    this.tweens.add({ targets: glow, alpha: 0.7, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.showMain();
  }

  private clearButtons(): void {
    for (const b of this.buttons) b.destroy();
    this.buttons = [];
  }

  private place(list: UiButton[], y0: number): void {
    list.forEach((b, i) => {
      b.container.y = y0 + i * 66;
      b.container.setAlpha(0);
      this.tweens.add({ targets: b.container, alpha: 1, duration: 260, delay: 60 * i });
      this.buttons.push(b.container);
    });
  }

  private showMain(): void {
    this.clearButtons();
    const saved = session.resumable;
    const list: UiButton[] = [];
    const W = 300;
    if (saved) {
      const p = pathOf(saved);
      list.push(
        makeTextButton(this, GAME_W / 2, 0, W, 56, 'Продолжить', () => goTo(this, saved.phase === 'room' ? 'game' : 'camp', { kind: 'campaign' }), {
          primary: true,
          sub: `${p.name}, комната ${Math.min(saved.step + 1, p.steps.length)} из ${p.steps.length}`,
        }),
      );
    }
    list.push(
      makeTextButton(this, GAME_W / 2, 0, W, 56, 'Новый поход', () => (saved ? this.confirmNew() : goTo(this, 'paths')), { primary: !saved }),
      makeTextButton(this, GAME_W / 2, 0, W, 56, 'Испытания', () => goTo(this, 'game', { kind: 'trial' }), { sub: 'любая комната и арсенал' }),
    );
    this.place(list, saved ? 600 : 640);

    const view = () => `Вид доски: ${session.settings.view === 'tilt' ? 'наклон' : 'изометрия'}`;
    const t = this.add.text(GAME_W / 2, GAME_H - 30, view(), textStyle(14, { color: CSS.faint })).setOrigin(0.5).setPadding(16, 8, 16, 8);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      session.setSettings({ view: session.settings.view === 'tilt' ? 'iso' : 'tilt' });
      t.setText(view());
    });
    this.buttons.push(this.add.container(0, 0, [t]));
  }

  private confirmNew(): void {
    this.clearButtons();
    const note = this.add
      .text(GAME_W / 2, 600, 'Начатый поход будет потерян.', textStyle(16, { color: CSS.text }))
      .setOrigin(0.5);
    this.buttons.push(this.add.container(0, 0, [note]));
    this.place(
      [
        makeTextButton(this, GAME_W / 2, 0, 300, 56, 'Начать новый', () => {
          session.clear();
          goTo(this, 'paths');
        }, { primary: true }),
        makeTextButton(this, GAME_W / 2, 0, 300, 56, 'Отмена', () => this.showMain()),
      ],
      650,
    );
  }
}
