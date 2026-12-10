import * as Phaser from 'phaser';
import { ENEMIES } from '../content/enemies';
import { HERO_BASE, WEAPON_ORDER, WEAPONS } from '../content/weapons';
import { applyAction, previewHeroAction } from '../core/engine';
import { eq, key } from '../core/geom';
import { activeWeapon, attackOptions, moveOptions, type AttackOption } from '../core/hero';
import { nextRoom, restartRoom, ROOM_COUNT, roomHint, startRun, startTestRun, type Run } from '../core/run';
import { FINAL_ROOMS, roomById, TEST_ROOMS } from '../content/rooms';
import { loseRoom, pathOf, roomState, winRoom } from '../core/campaign';
import { RINGS } from '../content/rings';
import { session } from './session';
import { drawFlask, drawHeart, drawRing, drawSouls } from './icons';
import { drawDiamond, fitCamera, FONT_DISPLAY, FONT_UI, goTo, fadeIn, makeTextButton, textStyle, CSS as TCSS } from './theme';
import type { Action, AttackKind, Enemy, EnemyKind, GameEvent, GameState, Pos, WeaponId } from '../core/types';
import { HERO_ID } from '../core/types';
import { enemyAt, isInCheck, threatMap, type Threat } from '../core/world';
import { generatePieceTextures, PIECE_FOOT, pieceScale, pieceTexture } from './pieces';
import { inPolygon, lerp, makeProjection, type Projection, type Vec, type ViewKind } from './projection';
import { drawDiagram, drawKindTile, InfoSheet, KIND_COLOR, Toasts } from './ui';
import { drawWeaponIcon, polyline } from './weaponIcons';
import { enemyMoves } from '../core/ai';
import { intentCells } from '../core/world';

// ---------------------------------------------------------------- layout (portrait, 390×844)

import { GAME_H, GAME_W } from './layout';
export { GAME_H, GAME_W };
const BOARD_TOP = 96;
const BOARD_MAX_H = 562;
const BOARD_MAX_W = 378;
const HINT_Y = 668;
const WEAPON_Y = 736;
const ACTIONS_Y = 798;

const SERIF = FONT_DISPLAY;
const SANS = FONT_UI;

const C = {
  bg: 0x14100d,
  floorA: 0x2b2622,
  floorB: 0x3a332c,
  slab: 0x1a1512,
  slabSide: 0x120f0d,
  wallTop: 0x6e5f4f,
  wallFront: 0x4a3f35,
  wallSide: 0x3a3129,
  pit: 0x030202,
  pitWall: 0x1d1714,
  doorLocked: 0x4a2d16,
  doorOpen: 0xd99a40,
  text: '#e8dcc0',
  dim: '#9a8f7c',
  ember: 0xe0782a,
  melee: 0xff8a2a,
  projectile: 0x4a9bff,
  crush: 0xff2d2d,
  move: 0xe8d9b0,
  hp: 0xb8322a,
  stamina: 0x5fb36a,
  button: 0x2a2420,
  buttonOn: 0x5a3a1c,
  buttonOff: 0x1a1715,
};

const KIND_RANK: Record<AttackKind, number> = { melee: 0, projectile: 1, crush: 2 };

type Mode = 'move' | 'light' | 'heavy';
type ButtonAction = 'guard' | 'flask' | 'wait';
type Pending =
  | { type: 'move'; to: Pos }
  | { type: 'attack'; heavy: boolean; option: AttackOption }
  | { type: 'button'; action: ButtonAction }
  | null;

/** 'urge': the one sensible thing to press right now (an ember edge, not pressed). */
type ButtonLook = 'off' | 'on' | 'active' | 'urge';

interface Button {
  id: string;
  g: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
  x: number;
  y: number;
  w: number;
  h: number;
  look: ButtonLook;
  pressed: boolean;
}

interface PieceView {
  container: Phaser.GameObjects.Container;
  image: Phaser.GameObjects.Image;
  bars: Phaser.GameObjects.Graphics;
  badge: Phaser.GameObjects.Text;
  intentG: Phaser.GameObjects.Graphics;
  intentT: Phaser.GameObjects.Text;
  grid: Pos;
}

export class GameScene extends Phaser.Scene {
  private run!: Run;
  private mode: Mode = 'move';
  private pending: Pending = null;
  private selectedEnemy: number | null = null;
  private message: string | null = null;
  private busy = false;
  private finished = false;

  private view: ViewKind = 'tilt';
  private proj!: Projection;
  private blocks: { g: Phaser.GameObjects.Graphics; at: Pos }[] = [];

  private boardG!: Phaser.GameObjects.Graphics;
  private overlayG!: Phaser.GameObjects.Graphics;
  private hudG!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private pieces = new Map<number, PieceView>();
  private ghost!: Phaser.GameObjects.Image;

  private roomText!: Phaser.GameObjects.Text;
  private checkText!: Phaser.GameObjects.Text;
  private statsText!: Phaser.GameObjects.Text;
  private soulsText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private weaponText!: Phaser.GameObjects.Text;
  private weaponSub!: Phaser.GameObjects.Text;
  private buttons = new Map<string, Button>();
  private overlay: Phaser.GameObjects.Container | null = null;
  private toasts!: Toasts;
  private sheet!: InfoSheet;
  private arrowG!: Phaser.GameObjects.Graphics;
  private ringG!: Phaser.GameObjects.Graphics;
  private trailG!: Phaser.GameObjects.Graphics;
  private phaseText!: Phaser.GameObjects.Text;
  private heroSelected = false;
  private pickupG!: Phaser.GameObjects.Graphics;
  private markG!: Phaser.GameObjects.Graphics;

  /** 'campaign': a room of the saved campaign; 'trial': free play with the room picker. */
  private kind: 'campaign' | 'trial' = 'trial';

  constructor() {
    super('game');
  }

  init(data: { kind?: 'campaign' | 'trial' }): void {
    this.kind = data?.kind === 'campaign' ? 'campaign' : 'trial';
    // the scene object is reused between starts: forget everything from the last visit
    this.busy = false;
    this.finished = false;
    this.overlay = null;
    this.menu = null;
    this.pieces = new Map();
    this.labels = [];
    this.buttons = new Map();
    this.blocks = [];
    this.mode = 'move';
    this.pending = null;
  }

  get state(): GameState {
    return this.run.state;
  }

  create(): void {
    generatePieceTextures(this);
    fitCamera(this);
    this.cameras.main.setBackgroundColor(C.bg);
    this.boardG = this.add.graphics().setDepth(0);
    this.overlayG = this.add.graphics().setDepth(1);
    this.fxG = this.add.graphics().setDepth(20);
    this.hudG = this.add.graphics().setDepth(30);
    this.arrowG = this.add.graphics().setDepth(150);
    this.trailG = this.add.graphics().setDepth(2);
    this.ringG = this.add.graphics();
    this.pickupG = this.add.graphics();
    this.markG = this.add.graphics().setDepth(140);
    this.tweens.add({ targets: this.ringG, alpha: 0.45, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.toasts = new Toasts(this, 100, GAME_W - 20);
    this.sheet = new InfoSheet(this, 586, 178);
    this.ghost = this.add.image(0, 0, pieceTexture('hero')).setOrigin(0.5, PIECE_FOOT).setAlpha(0.45).setVisible(false);

    this.createHud();
    this.phaseText = this.add
      .text(GAME_W / 2, BOARD_TOP + 4, 'Ход врагов', {
        fontFamily: SERIF,
        fontSize: '18px',
        color: '#ffb080',
        backgroundColor: '#000000aa',
        padding: { x: 12, y: 4 },
      })
      .setOrigin(0.5, 0)
      .setDepth(300)
      .setAlpha(0);
    this.createButtons();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) this.onBoardTap(p.worldX, p.worldY);
    });
    this.createKeys();

    this.view = session.settings.view;
    const viewParam = new URLSearchParams(window.location.search).get('view');
    if (viewParam === 'iso' || viewParam === 'tilt') this.view = viewParam;
    fadeIn(this);
    (window as unknown as { __kf: GameScene }).__kf = this;
    if (this.kind === 'campaign') {
      const c = session.campaign;
      if (!c || c.phase !== 'room' || !c.current) {
        this.scene.start('camp');
        return;
      }
      const state = roomState(c);
      this.run = { roomIndex: -1, state, entry: structuredClone(state), test: roomById(c.current.roomId) };
      this.enterRoom();
      this.banner(state.roomName);
      return;
    }
    // ?room=N (1-based) opens a room directly: handy for testing a single room.
    const roomParam = Number(new URLSearchParams(window.location.search).get('room'));
    const startIndex = Number.isInteger(roomParam) && roomParam >= 1 && roomParam <= ROOM_COUNT ? roomParam - 1 : 0;
    this.startAt(startIndex);
    if (!roomParam) this.time.delayedCall(0, () => this.openRoomMenu());
  }

  /** Starts a fresh run at the given room. From room 3 on the hero already owns the spear. */
  private startAt(index: number): void {
    const weapons = this.loadout ?? (index >= 2 ? (['sword', 'spear'] as WeaponId[]) : undefined);
    this.run = startRun(index, weapons);
    this.enterRoom();
  }

  /** Weapons chosen in the room menu for testing; null = the room's usual loadout. */
  private loadout: WeaponId[] | null = null;

  // ------------------------------------------------------------ room picker (for testing)

  private menu: Phaser.GameObjects.Container | null = null;

  private openRoomMenu(): void {
    if (this.busy || this.overlay || this.menu) return;
    this.sheet.hide();
    this.toasts.dismiss();
    const parts: Phaser.GameObjects.GameObject[] = [];
    const bg = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x0c0a08, 0.97).setOrigin(0).setInteractive();
    bg.on('pointerup', () => this.closeRoomMenu());
    parts.push(bg);
    parts.push(
      this.add.text(GAME_W / 2, 40, 'Выбор комнаты', { fontFamily: SERIF, fontSize: '24px', color: '#e8dcc0' }).setOrigin(0.5),
      this.add.text(GAME_W / 2, 66, 'Испытание: комнаты без похода', { fontFamily: SANS, fontSize: '13px', color: C.dim }).setOrigin(0.5),
    );
    const home = this.add.text(14, 26, '‹ Меню', textStyle(16, { color: TCSS.dim })).setPadding(8, 8, 16, 8).setInteractive({ useHandCursor: true });
    home.on('pointerup', () => goTo(this, 'menu'));
    parts.push(home);

    // loadout: up to two weapons; none chosen = what the room normally gives
    const lw = WEAPON_ORDER.length;
    const cellW = (GAME_W - 40) / lw;
    const ly = 88;
    parts.push(this.add.text(20, ly, 'Оружие (до двух):', { fontFamily: SANS, fontSize: '13px', color: C.dim }));
    WEAPON_ORDER.forEach((wid, k) => {
      const on = this.loadout?.includes(wid) ?? false;
      const x = 20 + k * cellW;
      const box = this.add
        .rectangle(x + 2, ly + 20, cellW - 4, 64, on ? 0x3a2a18 : 0x1c1814, 1)
        .setOrigin(0)
        .setStrokeStyle(on ? 2 : 1, on ? 0xd9a650 : 0x5a4830)
        .setInteractive({ useHandCursor: true });
      box.on('pointerup', (_p: unknown, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        const cur = this.loadout ?? [];
        const next = cur.includes(wid) ? cur.filter((w) => w !== wid) : [...cur, wid].slice(-HERO_BASE.weaponSlots);
        this.loadout = next.length ? next : null;
        // rebuild on the next frame: destroying the object inside its own handler drops the next tap
        this.time.delayedCall(0, () => {
          this.closeRoomMenu();
          this.openRoomMenu();
        });
      });
      const icon = this.add.graphics();
      drawWeaponIcon(icon, wid, x + cellW / 2, ly + 66, 38);
      parts.push(
        box,
        icon,
        this.add.text(x + cellW / 2, ly + 70, WEAPONS[wid].name, { fontFamily: SANS, fontSize: '11px', color: on ? '#ffe0a0' : C.dim }).setOrigin(0.5, 0),
      );
    });
    parts.push(
      this.add
        .text(GAME_W / 2, ly + 92, this.loadout ? `в руках: ${this.loadout.map((w) => WEAPONS[w].name).join(' + ')}` : 'не выбрано — как обычно в комнате', {
          fontFamily: SANS,
          fontSize: '12px',
          color: this.loadout ? '#ffe0a0' : C.dim,
        })
        .setOrigin(0.5, 0),
    );

    const rooms: { name: string; who: string; current: boolean; go: () => void }[] = [];
    for (let i = 0; i < ROOM_COUNT; i++) {
      const st = startRun(i).state;
      rooms.push({
        name: `${i + 1}. ${st.roomName}`,
        who: [...new Set(st.enemies.map((e) => ENEMIES[e.kind].name))].join(', '),
        current: !this.run.test && i === this.run.roomIndex,
        go: () => this.startAt(i),
      });
    }
    for (const def of [...TEST_ROOMS, ...FINAL_ROOMS]) {
      const st = startTestRun(def, ['sword']).state;
      rooms.push({
        name: `★ ${def.name}`,
        who: (def.tier === 'final' ? 'финал похода: ' : 'тест: оружие на полу, ') + [...new Set(st.enemies.map((e) => ENEMIES[e.kind].name))].join(', '),
        current: this.run.test?.id === def.id,
        go: () => {
          this.run = startTestRun(def, this.loadout ?? ['sword']);
          this.enterRoom();
        },
      });
    }
    const rowH = 54;
    rooms.forEach((r, i) => {
      const y = 214 + i * (rowH + 6);
      const row = this.add
        .rectangle(20, y, GAME_W - 40, rowH, r.current ? 0x3a2a18 : 0x1c1814, 1)
        .setOrigin(0)
        .setStrokeStyle(1, r.current ? 0xd9a650 : 0x5a4830)
        .setInteractive({ useHandCursor: true });
      row.on('pointerup', (_p: unknown, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        this.closeRoomMenu();
        r.go();
      });
      parts.push(
        row,
        this.add.text(34, y + 7, r.name, { fontFamily: SERIF, fontSize: '18px', color: '#e8dcc0' }),
        this.add.text(34, y + 32, r.who, { fontFamily: SANS, fontSize: '12px', color: C.dim }),
      );
    });
    this.menu = this.add.container(0, 0, parts).setDepth(500);
  }

  private closeRoomMenu(): void {
    this.menu?.destroy();
    this.menu = null;
  }

  // ------------------------------------------------------------ setup

  private createHud(): void {
    this.statsText = this.add.text(32, 30, '', textStyle(11, { color: TCSS.dim })).setDepth(31);
    this.soulsText = this.add.text(GAME_W - 14, 13, '', textStyle(16, { color: TCSS.gold })).setOrigin(1, 0).setDepth(31);
    this.roomText = this.add
      .text(12, 60, '', textStyle(22, { display: true, fontStyle: '600' }))
      .setDepth(31)
      .setPadding(0, 4, 16, 6)
      .setInteractive({ useHandCursor: true });
    this.roomText.on('pointerup', () => (this.kind === 'campaign' ? this.openPause() : this.openRoomMenu()));
    this.checkText = this.add
      .text(GAME_W - 12, 60, 'Шах', textStyle(26, { display: true, fontStyle: '700', color: '#ff5a48' }))
      .setOrigin(1, 0)
      .setDepth(31)
      .setVisible(false);
    this.hintText = this.add
      .text(GAME_W / 2, HINT_Y, '', {
        fontFamily: SANS,
        fontSize: '14px',
        color: C.text,
        align: 'center',
        wordWrap: { width: GAME_W - 28, useAdvancedWrap: true },
        lineSpacing: 2,
      })
      .setOrigin(0.5, 0)
      .setDepth(31);
    this.weaponText = this.add.text(48, WEAPON_Y - 22, '', textStyle(21, { display: true, fontStyle: '700' })).setDepth(31);
    this.weaponSub = this.add.text(48, WEAPON_Y + 4, '', textStyle(12, { color: TCSS.dim })).setDepth(31);
  }

  private makeButton(id: string, x: number, y: number, w: number, h: number, label: string, onTap: () => void): void {
    const g = this.add.graphics().setDepth(31);
    const icon = id !== 'swap';
    const lab = this.add.text(x, icon ? y + 9 : y - 8, label, textStyle(14, { fontStyle: '700' })).setOrigin(0.5).setDepth(32);
    const sub = this.add.text(x, icon ? y + 24 : y + 11, '', textStyle(11, { color: TCSS.dim })).setOrigin(0.5).setDepth(32);
    const b: Button = { id, g, label: lab, sub, x, y, w, h, look: 'on', pressed: false };
    const zone = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true }).setDepth(33);
    zone.on('pointerdown', () => {
      if (this.busy || this.overlay || this.menu) return;
      b.pressed = true;
      this.drawButton(b);
      this.sheet.hide();
      this.heroSelected = false;
      onTap();
    });
    const release = () => {
      if (!b.pressed) return;
      b.pressed = false;
      this.drawButton(b);
    };
    zone.on('pointerup', release);
    zone.on('pointerout', release);
    this.buttons.set(id, b);
  }

  /** Dark stone key; the active one glows ember. Icons are drawn, not typed. */
  private drawButton(b: Button): void {
    const g = b.g;
    const { x, y, w, h } = b;
    g.clear();
    const left = x - w / 2;
    const top = y - h / 2 + (b.pressed ? 1 : 0);
    g.fillStyle(0x000000, 0.4);
    g.fillRoundedRect(left, y - h / 2 + 3, w, h, 9);
    const fill = b.look === 'active' ? 0x4a2a12 : b.look === 'on' ? 0x2a211b : 0x191411;
    g.fillStyle(fill, 1);
    g.fillRoundedRect(left, top, w, h, 9);
    const edge = b.look === 'active' || b.look === 'urge' ? C.ember : b.look === 'on' ? 0x564434 : 0x2c241e;
    g.lineStyle(b.look === 'active' || b.look === 'urge' ? 2 : 1, edge, 1);
    g.strokeRoundedRect(left + 0.5, top + 0.5, w - 1, h - 1, 9);
    if (b.look !== 'off') {
      g.lineStyle(1, 0xffffff, 0.06);
      g.lineBetween(left + 9, top + 1.5, left + w - 9, top + 1.5);
    }
    const ink = b.look === 'off' ? 0x4e4338 : b.look === 'active' ? 0xffc890 : 0xd8c8a8;
    const iy = top + h / 2 - 12;
    switch (b.id) {
      case 'light':
        g.lineStyle(3, ink, 1);
        g.lineBetween(x - 9, iy + 8, x + 9, iy - 8);
        break;
      case 'heavy':
        g.lineStyle(3, ink, 1);
        g.lineBetween(x - 12, iy + 8, x + 4, iy - 8);
        g.lineBetween(x - 4, iy + 8, x + 12, iy - 8);
        break;
      case 'guard':
        g.fillStyle(ink, 1);
        g.fillRoundedRect(x - 9, iy - 9, 18, 10, 2);
        g.fillTriangle(x - 9, iy, x + 9, iy, x, iy + 11);
        g.fillStyle(fill, 1);
        g.fillRect(x - 1, iy - 6, 2, 12);
        break;
      case 'flask':
        g.fillStyle(ink, 1);
        g.fillRect(x - 3, iy - 10, 6, 6);
        g.fillCircle(x, iy + 2, 8);
        break;
      case 'wait':
        g.fillStyle(ink, 1);
        g.fillTriangle(x - 7, iy - 9, x + 7, iy - 9, x, iy);
        g.fillTriangle(x - 7, iy + 9, x + 7, iy + 9, x, iy);
        g.fillRect(x - 8, iy - 11, 16, 2);
        g.fillRect(x - 8, iy + 9, 16, 2);
        break;
      case 'swap': {
        const other = this.state.hero.weapons.length > 1 ? this.state.hero.weapons[(this.state.hero.active + 1) % this.state.hero.weapons.length] : null;
        if (other) drawWeaponIcon(g, other, left + 22, y + 14, 30);
        break;
      }
    }
    b.label.setColor(b.look === 'off' ? '#5a4e42' : b.look === 'active' ? '#ffd8a8' : TCSS.text);
    b.sub.setColor(b.look === 'off' ? '#4a4038' : '#8fc89a');
  }

  private createButtons(): void {
    const w = 70;
    const gap = 4;
    const x0 = (GAME_W - (w * 5 + gap * 4)) / 2 + w / 2;
    const defs: [string, string, () => void][] = [
      ['light', 'Атака', () => this.toggleMode('light')],
      ['heavy', 'Тяжёлая', () => this.toggleMode('heavy')],
      ['guard', 'Защита', () => this.pressButton('guard')],
      ['flask', 'Фляга', () => this.pressButton('flask')],
      ['wait', 'Ждать', () => this.pressButton('wait')],
    ];
    defs.forEach(([id, label, fn], i) => this.makeButton(id, x0 + i * (w + gap), ACTIONS_Y, w, 64, label, fn));
    this.makeButton('swap', GAME_W - 76, WEAPON_Y, 136, 48, 'Сменить', () => this.doSwap());
    this.buttons.get('swap')!.label.setX(GAME_W - 66);
    this.buttons.get('swap')!.sub.setX(GAME_W - 66);
  }

  private createKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    kb.on('keydown', (e: KeyboardEvent) => {
      if (this.overlay) {
        if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'r') this.overlayTap();
        return;
      }
      if (this.busy) return;
      switch (e.key.toLowerCase()) {
        case '1': this.toggleMode('light'); break;
        case '2': this.toggleMode('heavy'); break;
        case '3': this.pressButton('guard'); break;
        case '4': this.pressButton('flask'); break;
        case '5': this.pressButton('wait'); break;
        case 'q': this.doSwap(); break;
        case 'escape': if (this.menu) this.closeRoomMenu(); else this.cancel(); break;
        case 'l': if (this.menu) this.closeRoomMenu(); else if (this.kind === 'campaign') this.openPause(); else this.openRoomMenu(); break;
        case 'r': if (this.kind === 'trial') { this.run = restartRoom(this.run); this.enterRoom(); } break;
        case 'v': this.view = this.view === 'tilt' ? 'iso' : 'tilt'; this.enterRoom(); break;
      }
    });
  }

  // ------------------------------------------------------------ room lifecycle

  private enterRoom(): void {
    const s = this.state;
    this.proj = makeProjection(this.view, s.width, s.height, {
      x: (GAME_W - BOARD_MAX_W) / 2,
      y: BOARD_TOP,
      w: BOARD_MAX_W,
      h: BOARD_MAX_H,
    });
    for (const v of this.pieces.values()) v.container.destroy();
    this.pieces.clear();
    this.mode = 'move';
    this.pending = null;
    this.selectedEnemy = null;
    this.message = null;
    this.heroSelected = false;
    this.sheet?.hide();
    this.drawBoard();
    this.refresh();
    this.roomTips();
  }

  private cellCenter(p: Pos): Vec {
    return this.proj.center(p.x, p.y);
  }

  /** Depth for things standing on a tile: later rows (closer to the viewer) are drawn on top. */
  private standDepth(p: Pos): number {
    return 10 + this.proj.depthKey(p.x, p.y) * 2 + 1;
  }

  private pieceWidth(p: Pos): number {
    return this.proj.cell * this.proj.scaleAt(p.x, p.y) * (this.proj.kind === 'tilt' ? 0.86 : 1);
  }

  private fillPoly(g: Phaser.GameObjects.Graphics, pts: Vec[], color: number, alpha = 1): void {
    g.fillStyle(color, alpha);
    g.fillPoints(pts.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
  }

  private strokePoly(g: Phaser.GameObjects.Graphics, pts: Vec[], width: number, color: number, alpha = 1): void {
    // separate segments: a closed strokePoints path picks up a stray line to (0, 0)
    // under the zoomed camera on phones
    g.lineStyle(width, color, alpha);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    // fill the corner gaps left between thick segments
    if (width > 1) {
      g.fillStyle(color, alpha);
      for (const p of pts) g.fillCircle(p.x, p.y, width / 2);
    }
  }

  /** Polygon inside a tile, in tile-local fractions (0..1), at height z. */
  private tilePoly(x: number, y: number, pts: [number, number][], z = 0): Vec[] {
    return pts.map(([fu, fv]) => this.proj.point(x + fu, y + fv, z));
  }

  private drawBoard(): void {
    const s = this.state;
    const P = this.proj;
    const g = this.boardG;
    g.clear();
    for (const b of this.blocks) b.g.destroy();
    this.blocks = [];
    const W = s.width;
    const H = s.height;
    const D = -0.28; // slab thickness

    // the board is a stone slab: front face (and right face in iso)
    this.fillPoly(g, [P.point(0, H), P.point(W, H), P.point(W, H, D), P.point(0, H, D)], C.slab);
    if (P.kind === 'iso') this.fillPoly(g, [P.point(W, 0), P.point(W, H), P.point(W, H, D), P.point(W, 0, D)], C.slabSide);
    else {
      this.fillPoly(g, [P.point(0, 0), P.point(0, H), P.point(0, H, D), P.point(0, 0, D)], C.slabSide);
      this.fillPoly(g, [P.point(W, 0), P.point(W, H), P.point(W, H, D), P.point(W, 0, D)], C.slabSide);
    }

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = s.tiles[y][x];
        const q = P.quad(x, y);
        this.fillPoly(g, q, (x + y) % 2 === 0 ? C.floorA : C.floorB);
        if (t === 'pit') {
          this.fillPoly(g, this.tilePoly(x, y, [[0.06, 0.06], [0.94, 0.06], [0.94, 0.94], [0.06, 0.94]]), C.pit);
          // the far inner wall of the hole catches a little light
          this.fillPoly(g, this.tilePoly(x, y, [[0.06, 0.06], [0.94, 0.06], [0.94, 0.3], [0.06, 0.3]]), C.pitWall);
        }
      }
    }
    // faint grid lines
    g.lineStyle(1, 0x000000, 0.25);
    for (let y = 0; y <= H; y++) g.lineBetween(P.point(0, y).x, P.point(0, y).y, P.point(W, y).x, P.point(W, y).y);
    for (let x = 0; x <= W; x++) g.lineBetween(P.point(x, 0).x, P.point(x, 0).y, P.point(x, H).x, P.point(x, H).y);

    // standing blocks: walls and gates, each its own object so pieces can pass in front of / behind them
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = s.tiles[y][x];
        if (t !== 'wall' && t !== 'door' && t !== 'crack') continue;
        const bg = this.add.graphics().setDepth(10 + P.depthKey(x, y) * 2);
        this.drawBlock(bg, x, y, t === 'door' ? (s.cleared ? 'open' : 'locked') : t);
        this.blocks.push({ g: bg, at: { x, y } });
      }
    }
  }

  private drawBlock(g: Phaser.GameObjects.Graphics, x: number, y: number, kind: 'wall' | 'crack' | 'locked' | 'open'): void {
    const P = this.proj;
    const stone = kind === 'wall' || kind === 'crack';
    const h = P.wallHeight * (stone ? 1 : 1.15);
    const inset = stone ? 0.04 : 0.1;
    const u0 = x + inset;
    const u1 = x + 1 - inset;
    const v0 = y + inset;
    const v1 = y + 1 - inset;
    const su = P.sideFacing(x) === 'right' ? u1 : u0;
    const side = [P.point(su, v0, h), P.point(su, v1, h), P.point(su, v1, 0), P.point(su, v0, 0)];
    const front = [P.point(u0, v1, h), P.point(u1, v1, h), P.point(u1, v1, 0), P.point(u0, v1, 0)];
    const top = [P.point(u0, v0, h), P.point(u1, v0, h), P.point(u1, v1, h), P.point(u0, v1, h)];
    const wood = kind === 'locked';
    this.fillPoly(g, side, wood ? 0x2e1c0e : C.wallSide);
    this.fillPoly(g, front, wood ? 0x4a2d16 : kind === 'open' ? 0x3a3129 : C.wallFront);
    this.fillPoly(g, top, wood ? 0x6a4424 : C.wallTop);

    const [a, b, c, d] = front; // top-left, top-right, bottom-right, bottom-left
    const at = (fx: number, fy: number) => lerp(lerp(a, b, fx), lerp(d, c, fx), fy);
    if (kind === 'crack') {
      // a cracked wall: a bright jagged split through the face and the top says "break me"
      const zig = [at(0.55, 0), at(0.42, 0.22), at(0.6, 0.45), at(0.38, 0.7), at(0.52, 1)];
      g.lineStyle(5, 0x120c08, 1);
      polyline(g, zig);
      g.lineStyle(2, 0xffb060, 0.9);
      polyline(g, zig);
      const [ta, tb, , td] = top;
      const tp = (fx: number, fy: number) => lerp(lerp(ta, tb, fx), lerp(td, top[2], fx), fy);
      g.lineStyle(2, 0x120c08, 1);
      polyline(g, [tp(0.2, 0.2), tp(0.45, 0.55), tp(0.55, 1)]);
    } else if (kind === 'wall') {
      // masonry joints
      g.lineStyle(1, 0x241d17, 0.9);
      const m1 = at(0, 0.5);
      const m2 = at(1, 0.5);
      g.lineBetween(m1.x, m1.y, m2.x, m2.y);
      const j1 = at(0.5, 0);
      const j2 = at(0.5, 0.5);
      g.lineBetween(j1.x, j1.y, j2.x, j2.y);
      const k1 = at(0.25, 0.5);
      const k2 = at(0.25, 1);
      g.lineBetween(k1.x, k1.y, k2.x, k2.y);
      const k3 = at(0.75, 0.5);
      const k4 = at(0.75, 1);
      g.lineBetween(k3.x, k3.y, k4.x, k4.y);
    } else {
      // an arch in the gate's face
      const arch: Vec[] = [];
      for (let i = 0; i <= 10; i++) {
        const ang = Math.PI - (Math.PI * i) / 10;
        arch.push(at(0.5 + 0.32 * Math.cos(ang), 0.42 - 0.3 * Math.sin(ang)));
      }
      arch.push(at(0.82, 1), at(0.18, 1));
      if (kind === 'open') {
        this.fillPoly(g, arch, 0xd99a40, 0.95);
        const inner = arch.map((p) => lerp(p, at(0.5, 0.8), 0.35));
        this.fillPoly(g, inner, 0xfff0c0, 0.7);
      } else {
        this.fillPoly(g, arch, 0x1a0f08);
        g.lineStyle(2, 0x8a6a40, 1);
        for (const fx of [0.3, 0.42, 0.58, 0.7]) {
          const p1 = at(fx, 0.2);
          const p2 = at(fx, 1);
          g.lineBetween(p1.x, p1.y, p2.x, p2.y);
        }
      }
    }
  }

  // ------------------------------------------------------------ input

  private cellAt(x: number, y: number): Pos | null {
    const pt = { x, y };
    let tile: Pos | null = null;
    for (let ty = 0; ty < this.state.height && !tile; ty++) {
      for (let tx = 0; tx < this.state.width; tx++) {
        if (inPolygon(pt, this.proj.quad(tx, ty))) {
          tile = { x: tx, y: ty };
          break;
        }
      }
    }
    // 1. the hero's own figure: tapping yourself always selects you
    const hero = this.pieces.get(HERO_ID);
    if (hero && this.mode === 'move') {
      const b = hero.image.getBounds();
      const shrink = b.width * 0.2;
      if (x > b.x + shrink && x < b.right - shrink && y > b.y && y < b.bottom) return { ...hero.grid };
    }
    // 2. a tile the player can act on right now (figures overlap the tiles behind them)
    if (tile) {
      const s = this.state;
      const actionable =
        this.mode === 'move'
          ? moveOptions(s).some((m) => eq(m, tile!))
          : attackOptions(s, this.mode === 'heavy').some((o) => eq(o.target, tile!));
      if (actionable) return tile;
    }
    // 3. otherwise tapping a figure (front to back) selects the tile it stands on
    const views = [...this.pieces.values()].sort((a, b) => b.container.depth - a.container.depth);
    for (const v of views) {
      if (v.image.getBounds().contains(x, y)) return { ...v.grid };
    }
    return tile;
  }

  private onBoardTap(x: number, y: number): void {
    if (this.menu) return;
    if (this.overlay) {
      this.overlayTap();
      return;
    }
    if (this.busy) return;
    this.sheet.hide();
    const p = this.cellAt(x, y);
    this.heroSelected = false;
    if (!p) {
      this.cancel();
      return;
    }
    this.message = null;
    const s = this.state;

    if (this.mode === 'move') {
      if (this.pending?.type === 'move' && eq(this.pending.to, p)) {
        void this.perform({ type: 'move', to: p });
        return;
      }
      if (moveOptions(s).some((m) => eq(m, p))) {
        this.pending = { type: 'move', to: p };
        this.selectedEnemy = null;
      } else if (this.exhausted() && !enemyAt(s, p) && !eq(p, s.hero.pos)) {
        this.message = 'Нет выносливости на шаг. Нажми «Ждать» — она вернётся.';
        this.pending = null;
      } else {
        const e = enemyAt(s, p);
        this.selectedEnemy = e ? e.id : null;
        this.pending = null;
        if (e) this.showEnemySheet(e);
        else if (eq(p, s.hero.pos)) {
          if (this.exhausted()) {
            // the card would cover the one thing that matters now
            this.message = 'Выносливость кончилась: ни шагнуть, ни ударить. Нажми «Ждать» — вернёт ◆.';
          } else {
            this.heroSelected = true;
            this.showHeroSheet();
          }
        }
      }
      this.refresh();
      return;
    }

    const heavy = this.mode === 'heavy';
    if (this.pending?.type === 'attack' && eq(this.pending.option.target, p)) {
      void this.perform({ type: 'attack', heavy, target: p });
      return;
    }
    const opt = attackOptions(s, heavy).find((o) => eq(o.target, p));
    if (opt) {
      this.pending = { type: 'attack', heavy, option: opt };
    } else {
      this.mode = 'move';
      this.pending = null;
      const e = enemyAt(s, p);
      this.selectedEnemy = e ? e.id : null;
      if (e) this.showEnemySheet(e);
    }
    this.refresh();
  }

  // ------------------------------------------------------------ visual teaching

  private showEnemySheet(e: Enemy): void {
    const d = ENEMIES[e.kind];
    this.sheet.show({
      title: d.name,
      subtitle: e.stun > 0 ? 'оглушён ✶' : e.intent ? `готовит удар: ${e.intent.damage}` : 'не атакует',
      bars: { hp: e.hp, maxHp: e.maxHp, poise: e.poise, maxPoise: e.maxPoise },
      diagrams: [
        { label: 'ходит', spec: { piece: e.kind, moves: d.diagram.moves } },
        { label: 'бьёт', spec: { piece: e.kind, attacks: d.diagram.attacks, kind: d.diagram.kind, line: d.diagram.line } },
      ],
      line: d.short,
    });
  }

  private showHeroSheet(): void {
    const s = this.state;
    const w = WEAPONS[activeWeapon(s)];
    this.sheet.show({
      title: `Ты · ${w.name}`,
      subtitle: `ходит как ${w.piece}`,
      bars: { hp: s.hero.hp, maxHp: s.hero.maxHp },
      diagrams: [
        { label: 'ход', spec: { piece: 'hero', moves: w.diagrams.moves } },
        { label: `атака ◆${w.light.cost}`, spec: { piece: 'hero', attacks: w.diagrams.light, heroAttack: true } },
        { label: `тяжёлая ◆${w.heavy.cost}`, spec: { piece: 'hero', attacks: w.diagrams.heavy, path: w.diagrams.heavyPath, heroAttack: true } },
      ],
      line: `Защита: ${w.guardShort.toLowerCase()}`,
    });
  }

  private enemyToast(kind: EnemyKind): void {
    const d = ENEMIES[kind];
    this.toasts.once({
      id: `enemy:${kind}`,
      title: d.name,
      text: `${d.short}\nКоснись врага — покажу снова.`,
      accent: KIND_COLOR[d.diagram.kind],
      visual: (sc, x, y, size) => {
        const a = drawDiagram(sc, x, y, size, 0, {
          piece: kind,
          moves: d.diagram.moves,
          attacks: d.diagram.attacks,
          kind: d.diagram.kind,
          line: d.diagram.line,
        });
        return a;
      },
    });
  }

  private roomTips(): void {
    if (this.run.roomIndex === 0) {
      this.toasts.once({
        id: 'controls',
        title: 'Твой ход',
        text: 'Коснись клетки с точкой — появится призрак. Коснись ещё раз — пойдёшь.',
        visual: (sc, x, y, size) => drawDiagram(sc, x, y, size, 3, { piece: 'hero', moves: WEAPONS.sword.diagrams.moves }),
      });
    }
    const kinds = [...new Set(this.state.enemies.map((e) => e.kind))];
    for (const k of kinds) this.enemyToast(k);
  }

  /** Tips that fire the first time something happens on the board. */
  private situationTips(): void {
    const s = this.state;
    if (s.status !== 'playing') return;
    const kinds = new Set(s.enemies.filter((e) => e.intent).map((e) => e.intent!.kind));
    const kindTip: Record<AttackKind, [string, string]> = {
      melee: ['Оранжевое — удар', 'Уйди с клетки или встань в «Защиту». Меч такой удар парирует.'],
      projectile: ['Синее — выстрел', 'Попадёт в первую фигуру на линии. Можно заблокировать.'],
      crush: ['Красное — таран', 'Не блокируется. Только уйти с клетки!'],
    };
    for (const k of ['crush', 'projectile', 'melee'] as AttackKind[]) {
      if (!kinds.has(k)) continue;
      this.toasts.once({
        id: `kind:${k}`,
        title: kindTip[k][0],
        text: kindTip[k][1],
        accent: KIND_COLOR[k],
        visual: (sc, x, y, size) => drawKindTile(sc, x + size * 0.1, y + size * 0.1, size * 0.8, k),
      });
    }
    if (isInCheck(s)) {
      this.toasts.once({
        id: 'check',
        title: 'ШАХ!',
        text: 'Ты стоишь на подсвеченной клетке. Стрелка показывает, кто ударит.',
        accent: 0xff4a3a,
        visual: (sc, x, y, size) => drawDiagram(sc, x, y, size, 3, { piece: 'hero', attacks: [{ x: 0, y: 0 }], kind: 'crush', moves: [{ x: 1, y: 0 }, { x: -1, y: 0 }] }),
      });
    }
  }

  private toggleMode(mode: 'light' | 'heavy'): void {
    this.message = null;
    this.pending = null;
    if (this.mode === mode) {
      this.mode = 'move';
      this.refresh();
      return;
    }
    const s = this.state;
    const w = WEAPONS[activeWeapon(s)];
    const cost = mode === 'heavy' ? w.heavy.cost : w.light.cost;
    if (s.hero.stunned) this.message = 'Оглушён: можно только ждать.';
    else if (s.hero.stamina < cost) this.message = `Не хватает выносливости (нужно ${cost}).`;
    else if (attackOptions(s, mode === 'heavy').length === 0) this.message = 'Некого атаковать: подойди к врагу.';
    else this.mode = mode;
    this.refresh();
  }

  private pressButton(action: ButtonAction): void {
    this.message = null;
    this.mode = 'move';
    if (this.pending?.type === 'button' && this.pending.action === action) {
      void this.perform({ type: action });
      return;
    }
    const s = this.state;
    if (s.hero.stunned && action !== 'wait') this.message = 'Оглушён: можно только ждать.';
    else if (action === 'flask' && s.hero.flasks <= 0) this.message = 'Фляги пусты.';
    else if (action === 'flask' && s.hero.hp >= s.hero.maxHp) this.message = 'Здоровье полное.';
    else if (action === 'guard' && s.hero.stamina < WEAPONS[activeWeapon(s)].guardCost) this.message = 'Не хватает выносливости.';
    else this.pending = { type: 'button', action };
    this.refresh();
  }

  /** True when the hero cannot even take a step: only waiting (or a flask) is left. */
  private exhausted(s: GameState = this.state): boolean {
    return s.status === 'playing' && !s.hero.stunned && s.hero.stamina < HERO_BASE.moveCost;
  }

  private swapArmed = false;

  private doSwap(): void {
    this.message = null;
    const probe = applyAction(this.state, { type: 'swap' });
    // a swap that leaves nothing for a step asks once more
    if (!probe.error && this.exhausted(probe.state) && !this.swapArmed) {
      this.swapArmed = true;
      this.message = 'После смены не останется выносливости даже на шаг — этот ход придётся ждать. Нажми «Сменить» ещё раз, если уверен.';
      this.refresh();
      return;
    }
    this.swapArmed = false;
    const r = probe;
    if (r.error) {
      this.message = r.error + '.';
    } else {
      this.run = { ...this.run, state: r.state };
      this.mode = 'move';
      this.pending = null;
      this.floatText(this.state.hero.pos, WEAPONS[activeWeapon(this.state)].name, '#e8dcc0');
    }
    this.refresh();
  }

  private cancel(): void {
    this.swapArmed = false;
    this.mode = 'move';
    this.pending = null;
    this.selectedEnemy = null;
    this.message = null;
    this.refresh();
  }

  private async perform(action: Action): Promise<void> {
    this.swapArmed = false;
    const r = applyAction(this.state, action);
    this.pending = null;
    this.mode = 'move';
    if (r.error) {
      this.message = r.error + '.';
      this.refresh();
      return;
    }
    this.busy = true;
    this.selectedEnemy = null;
    this.overlayG.clear();
    this.markG.clear();
    this.ringG.clear();
    this.arrowG.clear();
    this.hintText.setText('');
    this.clearLabels();
    this.ghost.setVisible(false);
    const prev = this.state;
    this.run = { ...this.run, state: r.state };
    await this.playEvents(r.events, prev);
    this.busy = false;
    if (this.phaseText.alpha > 0) this.tweens.add({ targets: this.phaseText, alpha: 0, duration: 200 });
    this.trailG.clear();
    if (r.events.some((e) => e.t === 'roomCleared')) this.drawBoard();
    this.refresh();
    this.situationTips();
    if (this.state.status === 'dead') this.showOverlay('dead');
    else if (this.state.status === 'exited') this.advanceRoom();
  }

  private advanceRoom(): void {
    if (this.kind === 'campaign') {
      const c = session.campaign;
      if (c) session.save(winRoom(c, this.state));
      this.busy = true;
      this.time.delayedCall(350, () => goTo(this, 'camp'));
      return;
    }
    if (this.run.test) {
      // a test room has no next room: play it again
      this.run = restartRoom(this.run);
      this.enterRoom();
      this.banner('Ещё раз');
      return;
    }
    const next = nextRoom(this.run);
    if (!next) {
      this.finished = true;
      this.showOverlay('finished');
      return;
    }
    this.run = next;
    this.enterRoom();
    this.banner(`${this.state.roomName}`);
  }

  // ------------------------------------------------------------ overlays

  private showOverlay(kind: 'dead' | 'finished'): void {
    if (kind === 'dead' && this.kind === 'campaign') return this.campaignDeath();
    const bg = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.78);
    const title =
      kind === 'dead'
        ? this.add.text(GAME_W / 2, 330, 'ТЫ ПОГИБ', { fontFamily: SERIF, fontSize: '44px', color: '#c0281e' })
        : this.add.text(GAME_W / 2, 300, 'Бастион пройден', { fontFamily: SERIF, fontSize: '32px', color: '#d9a650' });
    const subText =
      kind === 'dead'
        ? 'Комната начнётся заново.\nЗдоровье и фляги восстановлены.'
        : `Итерация 1 завершена.\nДуш собрано: ${this.state.souls}`;
    const sub = this.add.text(GAME_W / 2, 400, subText, { fontFamily: SANS, fontSize: '16px', color: C.text, align: 'center' });
    const tap = this.add.text(GAME_W / 2, 480, kind === 'dead' ? 'Коснись, чтобы продолжить' : 'Коснись, чтобы начать заново', {
      fontFamily: SANS,
      fontSize: '14px',
      color: C.dim,
    });
    for (const t of [title, sub, tap]) t.setOrigin(0.5);
    this.overlay = this.add.container(0, 0, [bg, title, sub, tap]).setDepth(100).setAlpha(0);
    this.tweens.add({ targets: this.overlay, alpha: 1, duration: 400 });
  }

  /** The campaign decides what a death costs; this shows it. */
  private campaignDeath(): void {
    const before = session.campaign;
    if (!before) return;
    const c = loseRoom(before, this.state);
    session.save(c);
    const rule = pathOf(c).death;
    const sub =
      rule === 'room'
        ? 'Комната начнётся заново.\nЗдоровье и фляги восстановлены.'
        : rule === 'candle'
          ? this.state.souls > 0
            ? `${this.state.souls} душ остались на месте гибели.\nВернись за ними — от последней свечи.`
            : 'Путь начнётся от последней свечи.'
          : 'Гамбит не прощает.\nПоход окончен.';
    const bg = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0a0705, 0.86);
    const title = this.add.text(GAME_W / 2, 320, 'Ты пал', textStyle(54, { display: true, fontStyle: '600', color: '#c8463a' })).setOrigin(0.5);
    const text = this.add.text(GAME_W / 2, 400, sub, textStyle(16, { align: 'center', lineSpacing: 4, color: TCSS.text })).setOrigin(0.5);
    const tap = this.add.text(GAME_W / 2, 480, 'Коснись, чтобы продолжить', textStyle(14, { color: TCSS.dim })).setOrigin(0.5);
    this.overlay = this.add.container(0, 0, [bg, title, text, tap]).setDepth(450).setAlpha(0);
    this.tweens.add({ targets: this.overlay, alpha: 1, duration: 500 });
  }

  /** Pause: back to the game or to the title (the room will start over). */
  private openPause(): void {
    if (this.busy || this.overlay || this.menu) return;
    this.sheet.hide();
    this.toasts.dismiss();
    const c = session.campaign;
    const bg = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x0a0705, 0.92).setOrigin(0).setInteractive();
    const parts: Phaser.GameObjects.GameObject[] = [bg];
    parts.push(this.add.text(GAME_W / 2, 250, 'Пауза', textStyle(40, { display: true, fontStyle: '600' })).setOrigin(0.5));
    if (c) {
      const p = pathOf(c);
      parts.push(this.add.text(GAME_W / 2, 296, `${p.name}, комната ${c.step + 1} из ${p.steps.length}`, textStyle(15, { color: TCSS.dim })).setOrigin(0.5));
      const rg = this.add.graphics();
      parts.push(rg);
      this.state.hero.rings.forEach((r, i) => {
        const y = 346 + i * 64;
        drawRing(rg, 52, y + 14, 11, r);
        parts.push(this.add.text(76, y, RINGS[r].name, textStyle(18, { display: true, fontStyle: '700' })));
        parts.push(this.add.text(76, y + 24, RINGS[r].text, textStyle(13, { color: TCSS.dim, wordWrap: { width: GAME_W - 100 } })));
      });
    }
    const resume = makeTextButton(this, GAME_W / 2, 560, 300, 56, 'Вернуться в бой', () => this.closeRoomMenu(), { primary: true });
    const quit = makeTextButton(this, GAME_W / 2, 626, 300, 56, 'В главное меню', () => goTo(this, 'menu'), { sub: 'комната начнётся заново' });
    parts.push(resume.container, quit.container);
    this.menu = this.add.container(0, 0, parts).setDepth(500);
  }

  private overlayTap(): void {
    if (!this.overlay || this.overlay.alpha < 0.9) return;
    if (this.kind === 'campaign') {
      const c = session.campaign;
      this.overlay.destroy();
      this.overlay = null;
      if (c && c.phase === 'room' && c.current) {
        const state = roomState(c);
        this.run = { ...this.run, state, entry: structuredClone(state) };
        this.enterRoom();
      } else goTo(this, 'camp');
      return;
    }
    this.overlay.destroy();
    this.overlay = null;
    if (this.finished) {
      this.finished = false;
      this.run = startRun();
    } else {
      this.run = restartRoom(this.run);
    }
    this.enterRoom();
  }

  private banner(text: string): void {
    const t = this.add
      .text(GAME_W / 2, BOARD_TOP + BOARD_MAX_H / 2, text, {
        fontFamily: SERIF,
        fontSize: '30px',
        color: '#e8dcc0',
        backgroundColor: '#000000aa',
        padding: { x: 18, y: 10 },
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 250, yoyo: true, hold: 900, onComplete: () => t.destroy() });
  }

  // ------------------------------------------------------------ drawing state

  private refresh(): void {
    this.syncPieces();
    this.drawOverlay();
    this.drawHeroRing();
    this.drawPickups();
    this.drawIntentArrows();
    this.drawHud();
    this.updateButtons();
  }

  private syncPieces(): void {
    const s = this.state;
    const alive = new Set<number>([HERO_ID, ...s.enemies.map((e) => e.id)]);
    for (const [id, v] of this.pieces) {
      if (!alive.has(id)) {
        v.container.destroy();
        this.pieces.delete(id);
      }
    }
    this.syncPiece(HERO_ID, 'hero', s.hero.pos, null);
    for (const e of s.enemies) this.syncPiece(e.id, e.kind, e.pos, e);
    this.fadeOccluders();
  }

  private syncPiece(id: number, kind: Enemy['kind'] | 'hero', pos: Pos, e: Enemy | null): void {
    let v = this.pieces.get(id);
    const { x, y } = this.cellCenter(pos);
    const pw = this.pieceWidth(pos);
    if (!v) {
      const image = this.add.image(0, 0, pieceTexture(kind)).setOrigin(0.5, PIECE_FOOT);
      const bars = this.add.graphics();
      const badge = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '14px', color: '#ffe070', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 })
        .setOrigin(0.5);
      const intentG = this.add.graphics();
      const intentT = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5);
      const container = this.add.container(x, y, [image, bars, badge, intentG, intentT]);
      v = { container, image, bars, badge, intentG, intentT, grid: { ...pos } };
      this.pieces.set(id, v);
    }
    v.grid = { ...pos };
    v.image.setScale(pieceScale(pw));
    v.badge.setPosition(pw * 0.36, -pw * 1.05);
    // elites (the captain) stand a head taller than the rest
    const big = kind !== 'hero' && ENEMIES[kind].elite ? 1.22 : 1;
    v.container.setPosition(x, y).setDepth(this.standDepth(pos)).setAlpha(1).setScale(big).setAngle(0);
    v.bars.clear();
    v.badge.setText('');
    v.intentG.clear();
    v.intentT.setText('');
    if (e) {
      const w = pw * 0.72;
      const bx = -w / 2;
      const by = pw * 0.14;
      const seg = w / e.maxHp;
      v.bars.fillStyle(0x000000, 0.6);
      v.bars.fillRect(bx - 1, by - 1, w + 2, 9);
      for (let i = 0; i < e.maxHp; i++) {
        v.bars.fillStyle(i < e.hp ? C.hp : 0x3a2020, 1);
        v.bars.fillRect(bx + i * seg + 0.5, by, Math.max(1, seg - 1), 4);
      }
      const pseg = w / e.maxPoise;
      for (let i = 0; i < e.maxPoise; i++) {
        v.bars.fillStyle(i < e.poise ? 0xd8c070 : 0x2e2a20, 1);
        v.bars.fillRect(bx + i * pseg + 0.5, by + 5, Math.max(1, pseg - 1), 2);
      }
      if (e.stun > 0) v.badge.setText('✶');
      // bleed charges: red drops under the bars, the third one bursts
      for (let i = 0; i < e.bleed; i++) {
        const dx = bx + 3 + i * 8;
        const dy = by + 13;
        v.bars.fillStyle(0x000000, 0.6);
        v.bars.fillCircle(dx, dy, 4);
        v.bars.fillStyle(0xd0202a, 1);
        v.bars.fillCircle(dx, dy, 3);
        v.bars.fillTriangle(dx - 2.6, dy - 1, dx + 2.6, dy - 1, dx, dy - 6);
      }
      // intent bubble above the head: colour = attack type, number = damage
      if (e.intent) {
        const r = Math.max(9, pw * 0.17);
        const bx2 = 0;
        const by2 = -pw * 1.18;
        v.intentG.fillStyle(0x000000, 0.6);
        v.intentG.fillCircle(bx2, by2 + 1.5, r + 2);
        v.intentG.fillStyle(KIND_COLOR[e.intent.kind], 1);
        v.intentG.fillCircle(bx2, by2, r);
        v.intentG.fillTriangle(bx2 - r * 0.45, by2 + r * 0.7, bx2 + r * 0.45, by2 + r * 0.7, bx2, by2 + r * 1.5);
        v.intentT.setPosition(bx2, by2).setText(`${e.intent.damage}`);
      }
      if (this.selectedEnemy === e.id) {
        v.bars.lineStyle(2, 0xffffff, 0.9);
        v.bars.strokeEllipse(0, 0, pw * 1.2, pw * 1.2 * (this.proj.kind === 'tilt' ? 0.36 : 0.5));
      }
    } else {
      // the weapon in hand, held at the hero's side
      drawWeaponIcon(v.intentG, activeWeapon(this.state), pw * 0.36, -pw * 0.05, pw * 0.62);
      if (this.state.hero.guard) v.badge.setText('⛨');
      if (this.state.hero.stunned) v.badge.setText('✶');
    }
  }

  /** A glowing ring under the hero: "this is you, it is your move". */
  private drawHeroRing(): void {
    const g = this.ringG;
    g.clear();
    const s = this.state;
    if (s.status !== 'playing') return;
    const p = s.hero.pos;
    const c = this.cellCenter(p);
    const w = this.pieceWidth(p);
    const ry = this.proj.kind === 'tilt' ? 0.36 : 0.5;
    g.setDepth(this.standDepth(p) - 0.5);
    g.fillStyle(C.ember, this.heroSelected ? 0.45 : 0.28);
    g.fillEllipse(c.x, c.y, w * 1.25, w * 1.25 * ry);
    g.lineStyle(this.heroSelected ? 4 : 3, this.heroSelected ? 0xffd080 : C.ember, 1);
    g.strokeEllipse(c.x, c.y, w * 1.25, w * 1.25 * ry);
  }

  /** Items lying on the board: a glowing weapon standing on its tile. */
  private drawPickups(): void {
    const g = this.pickupG;
    g.clear();
    for (const pk of this.state.pickups) {
      const c = this.cellCenter(pk.pos);
      const w = this.pieceWidth(pk.pos);
      const ry = this.proj.kind === 'tilt' ? 0.36 : 0.5;
      g.setDepth(this.standDepth(pk.pos));
      g.fillStyle(0xffd070, 0.25);
      g.fillEllipse(c.x, c.y, w * 1.1, w * 1.1 * ry);
      g.lineStyle(2, 0xffd070, 0.9);
      g.strokeEllipse(c.x, c.y, w * 1.1, w * 1.1 * ry);
      drawWeaponIcon(g, pk.item, c.x, c.y, w * 1.1);
    }
    const ry = this.proj.kind === 'tilt' ? 0.36 : 0.5;
    const stain = this.state.bloodstain;
    if (stain) {
      const c = this.cellCenter(stain.pos);
      const w = this.pieceWidth(stain.pos);
      g.fillStyle(0x7a1410, 0.85);
      g.fillEllipse(c.x, c.y, w * 0.95, w * 0.95 * ry);
      g.fillEllipse(c.x + w * 0.3, c.y + w * 0.08, w * 0.35, w * 0.35 * ry);
      g.fillStyle(0xe8dcb0, 0.9);
      g.fillCircle(c.x, c.y - w * 0.12, w * 0.1);
      g.fillTriangle(c.x - w * 0.1, c.y - w * 0.14, c.x + w * 0.1, c.y - w * 0.14, c.x + w * 0.03, c.y - w * 0.36);
    }
    const at = this.state.reinforce?.at;
    if (at && this.state.status === 'playing') {
      const c = this.cellCenter(at);
      const w = this.pieceWidth(at);
      g.lineStyle(2, 0xe0782a, 0.95);
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.arc(c.x, c.y, w * 0.5, a0, a0 + Math.PI / 8);
        g.strokePath();
      }
      g.fillStyle(0xe0782a, 0.18);
      g.fillEllipse(c.x, c.y, w, w * ry);
    }
  }

  /** Arrows from each enemy to the cells it is about to strike: who hits where. */
  private drawIntentArrows(): void {
    const g = this.arrowG;
    g.clear();
    const s = this.state;
    if (s.status !== 'playing' || this.busy) return;
    for (const e of s.enemies) {
      if (!e.intent) continue;
      const cells = intentCells(s, e, e.intent);
      if (!cells.length) continue;
      const color = KIND_COLOR[e.intent.kind];
      const targets = e.intent.offsets ? cells : [cells[cells.length - 1]];
      const from = this.proj.center(e.pos.x, e.pos.y, 0.25);
      for (const t of targets) {
        const to = this.proj.center(t.x, t.y, 0.05);
        this.arrow(g, from, to, color, this.pieceWidth(e.pos));
      }
    }
  }

  private arrow(g: Phaser.GameObjects.Graphics, a: Vec, b: Vec, color: number, scale: number): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const ux = dx / len;
    const uy = dy / len;
    const start = { x: a.x + ux * scale * 0.3, y: a.y + uy * scale * 0.3 };
    const head = Math.min(14, scale * 0.28);
    const end = { x: b.x - ux * head * 0.4, y: b.y - uy * head * 0.4 };
    g.lineStyle(6, 0x000000, 0.45);
    g.lineBetween(start.x, start.y, end.x - ux * head, end.y - uy * head);
    g.lineStyle(3, color, 0.95);
    g.lineBetween(start.x, start.y, end.x - ux * head, end.y - uy * head);
    const px = -uy;
    const py = ux;
    g.fillStyle(0x000000, 0.45);
    g.fillTriangle(end.x + ux * 2, end.y + uy * 2, end.x - ux * (head + 2) + px * (head * 0.65), end.y - uy * (head + 2) + py * (head * 0.65), end.x - ux * (head + 2) - px * (head * 0.65), end.y - uy * (head + 2) - py * (head * 0.65));
    g.fillStyle(color, 1);
    g.fillTriangle(end.x, end.y, end.x - ux * head + px * head * 0.55, end.y - uy * head + py * head * 0.55, end.x - ux * head - px * head * 0.55, end.y - uy * head - py * head * 0.55);
  }

  /** Walls and gates turn see-through when a piece stands right behind them. */
  private fadeOccluders(): void {
    const behind: Pos[] =
      this.proj.kind === 'tilt'
        ? [{ x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 }]
        : [{ x: -1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: -1 }];
    const occupied = new Set([...this.pieces.values()].map((v) => `${v.grid.x},${v.grid.y}`));
    for (const b of this.blocks) {
      const hides = behind.some((d) => occupied.has(`${b.at.x + d.x},${b.at.y + d.y}`));
      b.g.setAlpha(hides ? 0.42 : 1);
    }
  }

  private clearLabels(): void {
    for (const l of this.labels) l.destroy();
    this.labels = [];
  }

  private label(x: number, y: number, text: string, color: string, size = 12, origin: [number, number] = [0, 0]): void {
    this.labels.push(
      this.add
        .text(x, y, text, { fontFamily: SANS, fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 })
        .setOrigin(origin[0], origin[1])
        .setDepth(200),
    );
  }

  private drawThreatCell(g: Phaser.GameObjects.Graphics, p: Pos, threats: Threat[]): void {
    const worst = threats.reduce((a, b) => (KIND_RANK[b.kind] > KIND_RANK[a.kind] ? b : a));
    const color = KIND_COLOR[worst.kind];
    const q = this.proj.quad(p.x, p.y);
    this.fillPoly(g, q, color, 0.3);
    this.strokePoly(g, this.tilePoly(p.x, p.y, [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]), 2, color, 0.95);
    // pattern drawn on the tile, so the kind is readable without colour
    const T = (fu: number, fv: number) => this.proj.point(p.x + fu, p.y + fv);
    const line = (a: Vec, b: Vec, w: number) => {
      g.lineStyle(w, color, 0.75);
      g.lineBetween(a.x, a.y, b.x, b.y);
    };
    if (worst.kind === 'melee') {
      for (const o of [0.25, 0.5, 0.75]) line(T(o - 0.15, 0.8), T(o + 0.15, 0.2), 2);
    } else if (worst.kind === 'projectile') {
      g.fillStyle(color, 0.85);
      for (const fu of [0.3, 0.5, 0.7]) for (const fv of [0.3, 0.5, 0.7]) {
        const c = T(fu, fv);
        g.fillCircle(c.x, c.y, 1.8);
      }
    } else {
      line(T(0.22, 0.22), T(0.78, 0.78), 3);
      line(T(0.78, 0.22), T(0.22, 0.78), 3);
    }
    const dmg = threats.reduce((a, t) => a + t.damage, 0);
    const tl = T(0.14, 0.12);
    this.label(tl.x, tl.y, `${dmg}`, '#ffffff', 13, [0.5, 0.5]);
    const orders = [...new Set(threats.map((t) => t.order))].sort((a, b) => a - b).join(',');
    const br = T(0.86, 0.86);
    this.label(br.x, br.y, orders, '#d0c8b8', 10, [0.5, 0.5]);
  }

  private drawOverlay(): void {
    const s = this.state;
    const g = this.overlayG;
    g.clear();
    this.markG.clear();
    this.clearLabels();
    this.ghost.setVisible(false);

    for (const [k, threats] of threatMap(s)) {
      const [x, y] = k.split(',').map(Number);
      this.drawThreatCell(g, { x, y }, threats);
    }

    if (s.status !== 'playing') return;

    const sel = this.selectedEnemy !== null ? s.enemies.find((e) => e.id === this.selectedEnemy) : undefined;
    if (sel) {
      // where this enemy can go next turn (its chess pattern), as hollow red rings
      for (const m of enemyMoves(s, sel, sel.pos)) {
        const c = this.cellCenter(m);
        const r = this.pieceWidth(m) * 0.2;
        g.lineStyle(2.5, 0xff7060, 0.9);
        g.strokeEllipse(c.x, c.y, r * 2, r * (this.proj.kind === 'tilt' ? 1.3 : 1));
      }
    }

    if (this.mode === 'move') {
      // drawn above the figures so a move behind the hero is still visible
      for (const m of moveOptions(s)) {
        const c = this.cellCenter(m);
        const r = this.pieceWidth(m) * 0.13;
        const ry = this.proj.kind === 'tilt' ? 1.4 : 1;
        // a dark rim keeps the dot readable over light figures and weapons on the floor
        this.markG.fillStyle(0x000000, 0.85);
        this.markG.fillEllipse(c.x, c.y, r * 2 + 5, r * ry + 5);
        this.markG.fillStyle(C.move, 0.95);
        this.markG.fillEllipse(c.x, c.y, r * 2, r * ry);
      }
    } else {
      // Show only what can be chosen. The swept area appears once a choice is tapped
      // (the preview), otherwise overlapping areas of every option turn into noise.
      const swept = new Set<string>();
      for (const o of attackOptions(s, this.mode === 'heavy')) {
        if (o.moveTo && eq(o.moveTo, o.target)) {
          // a leap (the dagger dance): mark the landing cell and how many it would catch
          const caught = o.cells.filter((c) => enemyAt(s, c)).length;
          const c = this.cellCenter(o.target);
          const w = this.pieceWidth(o.target);
          const ry = this.proj.kind === 'tilt' ? 0.36 : 0.5;
          this.markG.fillStyle(0x000000, 0.6);
          this.markG.fillEllipse(c.x, c.y, w * 0.9 + 4, w * 0.9 * ry + 4);
          this.markG.fillStyle(0xffd070, 0.9);
          this.markG.fillEllipse(c.x, c.y, w * 0.9, w * 0.9 * ry);
          this.label(c.x, c.y, `×${caught}`, '#2b1d13', 14, [0.5, 0.5]);
          this.labels[this.labels.length - 1].setStroke('#ffd070', 0).setDepth(141);
          continue;
        }
        for (const cell of o.cells) {
          const k = key(cell);
          if (eq(cell, o.target) || swept.has(k)) continue;
          swept.add(k);
          this.strokePoly(g, this.tilePoly(cell.x, cell.y, [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]), 2, 0xffe0a0, 0.5);
        }
        this.strokePoly(g, this.proj.quad(o.target.x, o.target.y), 3, 0xffd070, 1);
      }
    }

    const p = this.pending;
    const showGhost = (at: Pos) => {
      const c = this.cellCenter(at);
      this.ghost.setPosition(c.x, c.y).setScale(pieceScale(this.pieceWidth(at))).setDepth(this.standDepth(at)).setVisible(true);
    };
    if (p?.type === 'move') {
      const pv = previewHeroAction(s, { type: 'move', to: p.to });
      showGhost(p.to);
      const danger = isInCheck(pv.state);
      this.strokePoly(g, this.proj.quad(p.to.x, p.to.y), 3, danger ? 0xff3030 : 0xffffff, 1);
    } else if (p?.type === 'attack') {
      const pv = previewHeroAction(s, { type: 'attack', heavy: p.heavy, target: p.option.target });
      for (const cell of p.option.cells) this.fillPoly(g, this.proj.quad(cell.x, cell.y), 0xffd070, 0.32);
      if (p.option.moveTo) showGhost(p.option.moveTo);
      for (const e of s.enemies) {
        const after = pv.state.enemies.find((a) => a.id === e.id);
        const c = this.cellCenter(e.pos);
        const top = c.y - this.pieceWidth(e.pos) * 1.2;
        if (!after) this.label(c.x, top, '† убит', '#ff6a5a', 13, [0.5, 1]);
        else if (after.hp < e.hp) this.label(c.x, top, `−${e.hp - after.hp}${after.stun > e.stun ? ' ✶' : ''}`, '#ffd070', 14, [0.5, 1]);
      }
    }
  }

  private drawHud(): void {
    const s = this.state;
    const h = s.hero;
    const g = this.hudG;
    g.clear();
    // top strip: health, stamina, flasks, souls
    g.fillStyle(0x0c0907, 0.85);
    g.fillRect(0, 0, GAME_W, 50);
    g.lineStyle(1, 0x3a2e24, 1);
    g.lineBetween(0, 50.5, GAME_W, 50.5);
    drawHeart(g, 18, 21, 8);
    const hpW = Math.min(120, h.maxHp * 12);
    const seg = hpW / h.maxHp;
    for (let i = 0; i < h.maxHp; i++) {
      g.fillStyle(i < h.hp ? C.hp : 0x2e1c18, 1);
      g.fillRoundedRect(32 + i * seg, 14, seg - 2, 12, 2);
    }
    if (h.hp < h.maxHp) {
      g.fillStyle(0xffffff, 0.08);
      g.fillRect(32, 14, h.hp * seg, 4);
    }
    const sx = 32 + hpW + 14;
    for (let i = 0; i < h.maxStamina; i++) drawDiamond(g, sx + i * 13, 20, 6.5, i < h.stamina ? C.stamina : 0x1e2a20);
    const fx = sx + h.maxStamina * 13 + 8;
    for (let i = 0; i < h.maxFlasks; i++) drawFlask(g, fx + i * 12, 21, 5.5, i < h.flasks);
    this.statsText.setText(`${h.hp}/${h.maxHp}`);
    this.soulsText.setText(`${s.souls}`);
    drawSouls(g, GAME_W - 14 - this.soulsText.width - 11, 22, 7);
    // the weapon in hand, beside its name
    drawWeaponIcon(g, activeWeapon(s), 26, WEAPON_Y + 18, 38);
    const c = session.campaign;
    if (this.kind === 'campaign' && c) this.roomText.setText(`${s.roomName}  ${c.step + 1}/${pathOf(c).steps.length}`);
    else this.roomText.setText(this.run.test ? `${s.roomName}  тест` : `${s.roomName}  ${this.run.roomIndex + 1}/${ROOM_COUNT}`);
    this.checkText.setVisible(s.status === 'playing' && isInCheck(s));
    // a chevron says the title opens a menu; the rings worn follow it
    const rx = this.roomText.x + this.roomText.width - 8;
    g.lineStyle(2, 0x9a8c76, 1);
    g.lineBetween(rx, 75, rx + 5, 80);
    g.lineBetween(rx + 5, 80, rx + 10, 75);
    h.rings.forEach((r, i) => drawRing(g, rx + 30 + i * 22, 78, 7, r));

    const w = WEAPONS[activeWeapon(s)];
    this.weaponText.setText(w.name);
    this.weaponSub.setText(`ходит как ${w.piece}`);
    this.hintText.setText(this.hint());
  }

  private updateButtons(): void {
    const s = this.state;
    const h = s.hero;
    const w = WEAPONS[activeWeapon(s)];
    const set = (id: string, enabled: boolean, active: boolean, sub: string, label?: string) => {
      const b = this.buttons.get(id)!;
      b.look = active ? 'active' : enabled ? 'on' : 'off';
      if (label) b.label.setText(label);
      b.sub.setText(sub);
      this.drawButton(b);
    };
    const confirm = (a: ButtonAction) => this.pending?.type === 'button' && this.pending.action === a;
    const canAct = s.status === 'playing' && !h.stunned;
    set('light', canAct && h.stamina >= w.light.cost, this.mode === 'light', `◆${w.light.cost}`);
    set('heavy', canAct && h.stamina >= w.heavy.cost, this.mode === 'heavy', `◆${w.heavy.cost}`);
    set('guard', canAct && h.stamina >= w.guardCost, confirm('guard'), confirm('guard') ? 'ещё раз' : `◆${w.guardCost}`, confirm('guard') ? 'Точно?' : 'Защита');
    set('flask', canAct && h.flasks > 0 && h.hp < h.maxHp, confirm('flask'), confirm('flask') ? 'ещё раз' : `+${h.flaskHeal}`, confirm('flask') ? 'Точно?' : 'Фляга');
    set('wait', s.status === 'playing', confirm('wait'), confirm('wait') ? 'ещё раз' : '+2◆', confirm('wait') ? 'Точно?' : 'Ждать');
    if (this.exhausted() && !confirm('wait')) {
      const b = this.buttons.get('wait')!;
      b.look = 'urge';
      this.drawButton(b);
    }
    const other = h.weapons.length > 1 ? WEAPONS[h.weapons[(h.active + 1) % h.weapons.length]] : null;
    const free = h.rings.includes('twinBlades');
    set('swap', !!other && (free || (!h.swapped && h.stamina >= HERO_BASE.swapCost)) && canAct, false, other ? `${other.name}  ${free ? 'даром' : `◆${HERO_BASE.swapCost}`}` : 'одно оружие');
  }

  private hint(): string {
    const s = this.state;
    if (this.message) return this.message;
    const p = this.pending;
    if (p?.type === 'move') {
      const danger = isInCheck(previewHeroAction(s, { type: 'move', to: p.to }).state);
      return danger ? 'Опасно: эта клетка под ударом! Коснись ещё раз, чтобы всё равно пойти.' : 'Коснись ещё раз, чтобы пойти сюда.';
    }
    if (p?.type === 'attack') return 'Коснись ещё раз, чтобы ударить.';
    if (p?.type === 'button') {
      const w = WEAPONS[activeWeapon(s)];
      const text: Record<ButtonAction, string> = {
        guard: `Защита до следующего хода. ${w.guardText}. Каждый блок стоит 1◆.`,
        flask: `Выпить флягу: +${s.hero.flaskHeal} HP. Враги в этот ход всё равно бьют.`,
        wait: 'Пропустить ход и восстановить ещё 2◆ выносливости.',
      };
      return `${text[p.action]} Нажми ещё раз для подтверждения.`;
    }
    if (this.exhausted() && this.mode === 'move')
      return 'Выносливость кончилась: ни шагнуть, ни ударить. Нажми «Ждать» — вернёт ◆, и следующий ход будет свободен.';
    // the info card shows everything about a selected piece
    if (this.selectedEnemy !== null || this.heroSelected) return '';
    if (s.hero.stunned) return 'Защита сломана — ты оглушён. Этот ход можно только ждать.';
    if (this.mode !== 'move') {
      if (this.mode === 'heavy' && activeWeapon(s) === 'daggers')
        return 'Танец: прыжок конём и удар по всем клеткам вокруг. Выбери, куда прыгнуть. Цифра — сколько врагов заденешь.';
      return this.mode === 'heavy' ? 'Тяжёлая атака: выбери цель (обведена).' : 'Атака: выбери цель (обведена).';
    }
    if (s.cleared) return 'Комната очищена. Дверь открыта.';
    if (isInCheck(s)) return 'ШАХ: ты под ударом. Уйди с подсвеченной клетки, защищайся или убей врага.';
    if (s.turn <= 3) return roomHint(this.run);
    return 'Твой ход. Коснись врага, чтобы узнать о нём.';
  }

  // ------------------------------------------------------------ animation

  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...cfg, onComplete: () => resolve() }));
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, () => resolve()));
  }

  private floatText(p: Pos, text: string, color: string, size = 16): void {
    const c = this.cellCenter(p);
    const startY = c.y - this.pieceWidth(p) * 1.1;
    const t = this.add
      .text(c.x, startY, text, { fontFamily: SANS, fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(250);
    this.tweens.add({ targets: t, y: startY - 36, alpha: 0, duration: 900, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  private posOf(id: number, prev: GameState): Pos {
    const v = this.pieces.get(id);
    if (v) return v.grid;
    return id === HERO_ID ? prev.hero.pos : prev.enemies.find((e) => e.id === id)?.pos ?? { x: 0, y: 0 };
  }

  private flashCells(cells: Pos[], color: number): Promise<void> {
    const g = this.fxG;
    g.clear();
    for (const p of cells) this.fillPoly(g, this.proj.quad(p.x, p.y), color, 0.6);
    g.setAlpha(1);
    return this.tween({ targets: g, alpha: 0, duration: 220 });
  }

  /** A short pulse under the enemy that is acting right now. */
  private async spotlight(p: Pos): Promise<void> {
    const c = this.cellCenter(p);
    const w = this.pieceWidth(p);
    const g = this.add.graphics().setDepth(this.standDepth(p) - 0.5);
    g.lineStyle(3, 0xffb080, 1);
    g.strokeEllipse(c.x, c.y, w * 1.3, w * 1.3 * (this.proj.kind === 'tilt' ? 0.36 : 0.5));
    g.fillStyle(0xffb080, 0.25);
    g.fillEllipse(c.x, c.y, w * 1.3, w * 1.3 * (this.proj.kind === 'tilt' ? 0.36 : 0.5));
    await this.wait(140);
    this.tweens.add({ targets: g, alpha: 0, duration: 250, onComplete: () => g.destroy() });
  }

  private async bump(id: number, toward: Pos | undefined, prev: GameState): Promise<void> {
    const v = this.pieces.get(id);
    if (!v || !toward) return;
    const from = this.cellCenter(this.posOf(id, prev));
    const to = this.cellCenter(toward);
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const d = this.pieceWidth(this.posOf(id, prev)) * 0.25;
    await this.tween({
      targets: v.container,
      x: v.container.x + ((to.x - from.x) / len) * d,
      y: v.container.y + ((to.y - from.y) / len) * d,
      duration: 70,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
  }

  private async playEvents(events: GameEvent[], prev: GameState): Promise<void> {
    const leaping = new Set(events.filter((x) => x.t === 'leap').map((x) => x.id));
    for (const e of events) {
      switch (e.t) {
        case 'move':
        case 'push':
        case 'charge': {
          const v = this.pieces.get(e.id);
          if (!v) break;
          const { x, y } = this.cellCenter(e.to);
          if (e.id !== HERO_ID && e.t !== 'push') {
            await this.spotlight(e.from);
            const a = this.cellCenter(e.from);
            this.trailG.lineStyle(4, 0xff9070, 0.55);
            this.trailG.lineBetween(a.x, a.y, x, y);
            this.trailG.fillStyle(0xff9070, 0.55);
            this.trailG.fillCircle(a.x, a.y, 4);
          }
          v.grid = { ...e.to };
          v.container.setDepth(Math.max(v.container.depth, this.standDepth(e.to)));
          await Promise.all([
            this.tween({ targets: v.container, x, y, duration: e.t === 'charge' ? 240 : e.t === 'push' ? 110 : e.id === HERO_ID ? 140 : 230, ease: 'Quad.easeOut' }),
            this.tween({ targets: v.image, scale: pieceScale(this.pieceWidth(e.to)), duration: 140 }),
          ]);
          v.container.setDepth(this.standDepth(e.to));
          break;
        }
        case 'heroAttack':
          await Promise.all([this.bump(HERO_ID, e.cells[0], prev), this.flashCells(e.cells, 0xfff0c0)]);
          break;
        case 'enemyAttack':
          await this.spotlight(this.posOf(e.id, prev));
          if (leaping.has(e.id)) break; // the leap event animates this attack
          await Promise.all([this.bump(e.id, e.cells[0], prev), this.flashCells(e.cells, KIND_COLOR[e.kind])]);
          break;
        case 'damage': {
          const p = this.posOf(e.id, prev);
          if (e.amount <= 0) {
            this.floatText(p, '0', '#c0c0c0');
            break;
          }
          this.floatText(p, `−${e.amount}${e.crit ? '!' : ''}`, e.id === HERO_ID ? '#ff5040' : e.crit ? '#ffd040' : '#ffffff', e.crit ? 22 : 18);
          const v = this.pieces.get(e.id);
          if (v) await this.tween({ targets: v.image, alpha: 0.25, duration: 60, yoyo: true });
          if (e.id === HERO_ID) this.cameras.main.shake(140, 0.006);
          break;
        }
        case 'parry':
          this.floatText(this.posOf(HERO_ID, prev), 'ПАРИРОВАНИЕ', '#ffe070', 17);
          this.toasts.once({ id: 'parry', title: 'Парирование!', text: 'Защита мечом отбила оранжевый удар и оглушила врага.', accent: 0xffe070 });
          this.cameras.main.flash(120, 255, 240, 180);
          await this.wait(160);
          break;
        case 'block':
          this.floatText(this.posOf(HERO_ID, prev), `блок −${e.amount}`, '#8ab8ff', 14);
          await this.wait(80);
          break;
        case 'guardBreak':
          this.floatText(this.posOf(HERO_ID, prev), 'защита сломана', '#ff8060', 14);
          await this.wait(150);
          break;
        case 'counter':
          this.floatText(this.posOf(e.id, prev), 'контрудар', '#ffd070', 14);
          await this.wait(80);
          break;
        case 'stun':
          this.floatText(this.posOf(e.id, prev), 'оглушён ✶', '#ffe070', 14);
          this.toasts.once({
            id: 'stun',
            title: 'Оглушён ✶',
            text: 'Враг пропустит ход, а следующий твой удар по нему — двойной.',
            accent: 0xffe070,
          });
          await this.wait(120);
          break;
        case 'wallSlam':
          this.cameras.main.shake(160, 0.008);
          this.floatText(this.posOf(e.id, prev), 'удар о стену', '#ffb070', 13);
          await this.wait(120);
          break;
        case 'collide':
          this.cameras.main.shake(90, 0.004);
          break;
        case 'fall': {
          const v = this.pieces.get(e.id);
          if (v) await this.tween({ targets: v.container, scale: 0.2, alpha: 0, duration: 260, ease: 'Quad.easeIn' });
          if (e.id === HERO_ID && v) v.container.setScale(1).setAlpha(1);
          break;
        }
        case 'death': {
          const v = this.pieces.get(e.id);
          if (v) {
            this.floatText(this.posOf(e.id, prev), `+${e.souls}`, '#d9c48a', 13);
            await this.tween({ targets: v.container, alpha: 0, duration: 200 });
            v.container.destroy();
            this.pieces.delete(e.id);
          }
          break;
        }
        case 'heal':
          this.floatText(this.posOf(HERO_ID, prev), `+${e.amount}`, '#70e080', 18);
          await this.wait(150);
          break;
        case 'pickup': {
          const w = WEAPONS[e.item];
          this.toasts.show({
            id: `weapon:${e.item}`,
            title: `${w.name} — ходит как ${w.piece}`,
            text: e.dropped
              ? `${WEAPONS[e.dropped].name} осталось на полу — можно вернуться за ним. Коснись себя — покажу удары.`
              : 'Смени оружие кнопкой ⇄ (2◆). Коснись себя — покажу, как бьёт.',
            visual: (sc, x, y, size) => drawDiagram(sc, x, y, size, 0, { piece: 'hero', moves: w.diagrams.moves }),
          });
          this.floatText(this.posOf(HERO_ID, prev), `${w.name}!`, '#ffe070', 18);
          this.drawPickups();
          await this.wait(250);
          break;
        }
        case 'backstab':
          this.floatText(this.posOf(e.id, prev), 'в спину ×2', '#ffd040', 15);
          this.toasts.once({
            id: 'backstab',
            title: 'Удар в спину',
            text: 'Кинжалы бьют вдвое сильнее того, кто целится не в тебя.',
            accent: 0xffd040,
          });
          break;
        case 'bleed':
          this.floatText(this.posOf(e.id, prev), `кровь ${e.stacks}/3`, '#ff5060', 13);
          this.toasts.once({
            id: 'bleed',
            title: 'Кровотечение',
            text: 'Капли под врагом копятся. Третья взрывается: −4.',
            accent: 0xd0202a,
          });
          break;
        case 'bleedBurst':
          this.floatText(this.posOf(e.id, prev), 'КРОВЬ', '#ff3040', 20);
          this.cameras.main.shake(120, 0.005);
          await this.flashCells([this.posOf(e.id, prev)], 0xd0202a);
          break;
        case 'feint':
          this.floatText(this.posOf(HERO_ID, prev), 'ФИНТ — мимо', '#c0e0ff', 17);
          this.toasts.once({ id: 'feint', title: 'Финт', text: 'Первый удар по тебе в этот ход прошёл мимо. Остальные попадут.', accent: 0xc0e0ff });
          await this.wait(160);
          break;
        case 'crackBroken':
          this.cameras.main.shake(180, 0.01);
          this.floatText(e.at, 'стена рухнула', '#ffb060', 14);
          this.drawBoard();
          await this.wait(150);
          break;
        case 'roomCleared':
          this.banner('Комната очищена');
          break;
        case 'heroDied': {
          const v = this.pieces.get(HERO_ID);
          if (v) await this.tween({ targets: v.container, alpha: 0.2, angle: 80, duration: 400 });
          break;
        }
        case 'leap': {
          const v = this.pieces.get(e.id);
          if (!v) break;
          const a = this.cellCenter(e.from);
          const b = this.cellCenter(e.to);
          const h = this.pieceWidth(e.to) * 0.9;
          v.container.setDepth(Math.max(this.standDepth(e.from), this.standDepth(e.to)) + 0.6);
          const arc = (p0: Vec, p1: Vec, dur: number, lift: number): Promise<void> => {
            const o = { t: 0 };
            return this.tween({
              targets: o,
              t: 1,
              duration: dur,
              ease: 'Sine.easeInOut',
              onUpdate: () => {
                v.container.x = p0.x + (p1.x - p0.x) * o.t;
                v.container.y = p0.y + (p1.y - p0.y) * o.t - Math.sin(Math.PI * o.t) * lift;
              },
            });
          };
          if (e.landed) {
            await arc(a, b, 300, h);
            v.grid = { ...e.to };
            v.container.setDepth(this.standDepth(e.to));
            this.tween({ targets: v.image, scale: pieceScale(this.pieceWidth(e.to)), duration: 120 });
            this.cameras.main.shake(80, 0.003);
            await this.flashCells([e.to], 0xc0c0c0);
          } else {
            // bite: up to the victim, then spring back home
            const hit = { x: a.x + (b.x - a.x) * 0.7, y: a.y + (b.y - a.y) * 0.7 };
            await arc(a, hit, 220, h);
            this.flashCells([e.to], KIND_COLOR.melee);
            await arc(hit, a, 220, h * 0.6);
            v.container.setDepth(this.standDepth(e.from));
          }
          break;
        }
        case 'miss':
          this.floatText(this.posOf(e.id, prev), 'промах — открыта!', '#ffe070', 14);
          this.toasts.once({
            id: 'houndMiss',
            title: 'Гончая открыта',
            text: 'Ты увернулся — она приземлилась и оглушена. Бей сейчас: удар двойной.',
            accent: 0xffe070,
          });
          await this.wait(120);
          break;
        case 'guard':
        case 'wait':
        case 'swap':
          break;
        case 'enemyPhase':
          this.arrowG.clear();
          this.tweens.add({ targets: this.phaseText, alpha: 1, duration: 150 });
          await this.wait(220);
          break;
        case 'ring':
          this.floatText(this.posOf(HERO_ID, prev), RINGS[e.ring].name.replace('Кольцо ', ''), '#e0c070', 14);
          break;
        case 'souls':
          this.floatText(this.posOf(HERO_ID, prev), `+${e.amount} душ`, '#e8dcb0', 18);
          this.drawPickups();
          await this.wait(200);
          break;
        case 'summon':
          this.drawPickups();
          this.toasts.once({
            id: 'reinforce',
            title: 'Из ворот идёт подмога',
            text: 'На отмеченной клетке скоро встанет ещё один враг. Чем дольше бой, тем их больше.',
            accent: 0xe0782a,
          });
          break;
        case 'reinforce': {
          this.syncPieces();
          const v = this.pieces.get(e.id);
          if (v) {
            v.container.setAlpha(0).y -= 20;
            await this.tween({ targets: v.container, alpha: 1, y: '+=20', duration: 300, ease: 'Cubic.easeOut' });
          }
          this.drawPickups();
          break;
        }
        case 'intent':
        case 'recover':
        case 'exit':
          break;
      }
    }
  }

  /** Debug helper for automated checks in the browser: current state as JSON-safe data. */
  debugState(): { state: GameState; room: number; mode: Mode; pending: Pending; key: string; view: ViewKind } {
    return { state: this.state, room: this.run.roomIndex, mode: this.mode, pending: this.pending, key: key(this.state.hero.pos), view: this.view };
  }
}
