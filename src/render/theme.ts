// Visual language shared by every screen (docs/05-modes-and-ui.md, "Оформление").
//
// Idea: a chess-problem book read by candlelight in a ruined keep. Dark stone for the world,
// vellum pages for choices (paths, doors, rewards), ink and ember for accents.
import * as Phaser from 'phaser';
import { GAME_H, GAME_W, RENDER_SCALE } from './layout';

export const FONT_DISPLAY = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
export const FONT_UI = '"Alegreya Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const INK = {
  stone: 0x14100d, // the world
  soot: 0x211a15, // dark panels
  sootLine: 0x4a3a2c,
  vellum: 0xe6d6b4, // choice pages
  vellumShade: 0xcbb68e,
  ink: 0x2b1d13, // text on vellum
  ember: 0xe0782a, // the one accent: candle, selection, "your move"
  blood: 0xa82a22,
  bone: 0xc9bba0,
  gold: 0xc9a24a,
  stamina: 0x6fb37a,
};

export const CSS = {
  text: '#e8dcc0',
  dim: '#9a8c76',
  faint: '#6a5e4e',
  ink: '#2b1d13',
  inkDim: '#6b5640',
  ember: '#f09a50',
  blood: '#d0483c',
  gold: '#e0c070',
};

export function textStyle(size: number, opts: Partial<Phaser.Types.GameObjects.Text.TextStyle> & { display?: boolean } = {}): Phaser.Types.GameObjects.Text.TextStyle {
  const { display, ...rest } = opts;
  return {
    fontFamily: display ? FONT_DISPLAY : FONT_UI,
    fontSize: `${size}px`,
    color: CSS.text,
    // crisp on phone screens (the canvas is scaled up to the device)
    resolution: RENDER_SCALE,
    ...rest,
  };
}

/** A dark stone panel with a hairline edge and a faint top light. */
export function drawPanel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r = 10, fill: number = INK.soot, edge: number = INK.sootLine): void {
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(x, y + 2, w, h, r);
  g.fillStyle(fill, 1);
  g.fillRoundedRect(x, y, w, h, r);
  g.lineStyle(1, edge, 1);
  g.strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, r);
  g.lineStyle(1, 0xffffff, 0.05);
  g.lineBetween(x + r, y + 1.5, x + w - r, y + 1.5);
}

/** A vellum page: warm paper, darker deckled edge, ink border. Used for every choice. */
export function drawVellum(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, selected = false): void {
  if (selected) {
    // the chosen page glows like it is held to the candle
    for (let i = 4; i >= 1; i--) {
      g.lineStyle(i * 3, INK.ember, 0.1);
      g.strokeRoundedRect(x - i, y - i, w + i * 2, h + i * 2, 8 + i);
    }
    g.lineStyle(3, INK.ember, 1);
    g.strokeRoundedRect(x - 2, y - 2, w + 4, h + 4, 8);
  }
  g.fillStyle(0x000000, 0.45);
  g.fillRoundedRect(x + 2, y + 4, w, h, 6);
  g.fillStyle(INK.vellumShade, 1);
  g.fillRoundedRect(x, y, w, h, 6);
  g.fillStyle(INK.vellum, 1);
  g.fillRoundedRect(x + 3, y + 3, w - 6, h - 6, 4);
  g.lineStyle(selected ? 2 : 1, selected ? INK.ember : INK.ink, selected ? 1 : 0.55);
  g.strokeRoundedRect(x + 6.5, y + 6.5, w - 13, h - 13, 3);
}

/** Dims a page that is not chosen, so the chosen one stands out. */
export function drawShade(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(INK.stone, 0.5);
  g.fillRoundedRect(x, y, w, h, 6);
}

/** Small stamina diamond. */
export function drawDiamond(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillTriangle(x, y - r, x + r * 0.8, y, x - r * 0.8, y);
  g.fillTriangle(x, y + r, x + r * 0.8, y, x - r * 0.8, y);
}

export interface UiButton {
  container: Phaser.GameObjects.Container;
  zone: Phaser.GameObjects.Zone;
  setEnabled(on: boolean): void;
  setLabel(text: string): void;
}

/**
 * A calm, full-width action button. `primary` lights it with the ember accent; one per screen.
 * Fires on pointerup inside the button, so a drag off it cancels.
 */
export function makeTextButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onTap: () => void,
  opts: { primary?: boolean; sub?: string } = {},
): UiButton {
  const g = scene.add.graphics();
  const t = scene.add.text(0, opts.sub ? -8 : 0, label, textStyle(19, { display: true, fontStyle: '600', color: opts.primary ? '#1c120b' : CSS.text })).setOrigin(0.5);
  const sub = scene.add.text(0, 12, opts.sub ?? '', textStyle(12, { color: opts.primary ? '#4a2e18' : CSS.dim })).setOrigin(0.5);
  const draw = (pressed: boolean) => {
    g.clear();
    if (opts.primary) {
      g.fillStyle(0x000000, 0.4);
      g.fillRoundedRect(-w / 2, -h / 2 + 3, w, h, 8);
      g.fillStyle(pressed ? 0xc86420 : INK.ember, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
      g.lineStyle(1, 0xffc890, 0.7);
      g.lineBetween(-w / 2 + 8, -h / 2 + 1.5, w / 2 - 8, -h / 2 + 1.5);
    } else {
      drawPanel(g, -w / 2, -h / 2, w, h, 8, pressed ? 0x2e241d : INK.soot);
    }
  };
  draw(false);
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  const container = scene.add.container(x, y, [g, t, sub, zone]);
  let enabled = true;
  zone.on('pointerdown', () => enabled && draw(true));
  zone.on('pointerout', () => draw(false));
  zone.on('pointerup', () => {
    draw(false);
    if (enabled) onTap();
  });
  return {
    container,
    zone,
    setEnabled(on: boolean) {
      enabled = on;
      container.setAlpha(on ? 1 : 0.4);
    },
    setLabel(text: string) {
      t.setText(text);
    },
  };
}

/** A soft candle glow: concentric ellipses fading out. */
export function drawGlow(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number = INK.ember, strength = 0.18): void {
  for (let i = 10; i >= 1; i--) {
    g.fillStyle(color, (strength * (11 - i)) / 30);
    g.fillEllipse(x, y, (r * 2 * i) / 10, (r * 1.6 * i) / 10);
  }
}

/** Shows the 390×844 world on the full-resolution canvas. Call first in every scene's create(). */
export function fitCamera(scene: Phaser.Scene): void {
  scene.cameras.main.setZoom(RENDER_SCALE).centerOn(GAME_W / 2, GAME_H / 2);
}

/** Fades the camera in: the one orchestrated moment on each screen change. */
export function fadeIn(scene: Phaser.Scene, ms = 260): void {
  scene.cameras.main.fadeIn(ms, 20, 16, 13);
}

export function goTo(scene: Phaser.Scene, key: string, data?: object): void {
  scene.cameras.main.fadeOut(180, 20, 16, 13);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data));
}
