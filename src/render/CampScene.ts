// Between rooms: the route so far, the doors ahead, rewards, candles and the end of the walk.
import * as Phaser from 'phaser';
import { ENEMIES } from '../content/enemies';
import { RINGS } from '../content/rings';
import { roomById } from '../content/rooms';
import { WEAPONS } from '../content/weapons';
import {
  BOONS,
  buyBoon,
  canBuy,
  chooseDoor,
  leaveCandle,
  levelCost,
  pathOf,
  resolveReplace,
  restAtCandle,
  type Boon,
  type Campaign,
  type Door,
} from '../core/campaign';
import { createRoom, newCarry } from '../core/state';
import type { EnemyKind } from '../core/types';
import { drawBackdrop, rewardText } from './book';
import { drawCandle, drawCrown, drawFlask, drawHeart, drawReward, drawRing, drawSouls } from './icons';
import { GAME_H, GAME_W } from './layout';
import { generatePieceTextures, PIECE_FOOT, pieceScale, pieceTexture } from './pieces';
import { session } from './session';
import { fitCamera, CSS, drawDiamond, drawShade, drawGlow, drawPanel, drawVellum, fadeIn, goTo, INK, makeTextButton, textStyle, type UiButton } from './theme';
import { drawWeaponIcon } from './weaponIcons';

const CONTENT_Y = 176;
const isGate = (d: Door): boolean => d.reward.kind === 'none';

export class CampScene extends Phaser.Scene {
  private c!: Campaign;
  private layer: Phaser.GameObjects.Container | null = null;
  private buttons: UiButton[] = [];
  private picked = 0;

  constructor() {
    super('camp');
  }

  init(): void {
    this.layer = null;
    this.buttons = [];
    this.picked = 0;
  }

  create(): void {
    fitCamera(this);
    const c = session.campaign;
    if (!c) {
      this.scene.start('menu');
      return;
    }
    generatePieceTextures(this);
    fadeIn(this);
    this.c = c;
    const bg = this.add.graphics();
    drawBackdrop(bg, GAME_W, GAME_H, 760, 140);
    this.render();
  }

  private set(c: Campaign): void {
    this.c = c;
    session.save(c);
    this.render();
  }

  private render(): void {
    this.layer?.destroy();
    for (const b of this.buttons) b.container.destroy();
    this.buttons = [];
    this.layer = this.add.container(0, 0);
    const c = this.c;
    if (c.phase === 'room') {
      // a saved campaign inside a room: go straight back in
      goTo(this, 'game', { kind: 'campaign' });
      return;
    }
    if (c.phase === 'won' || c.phase === 'lost') return this.renderEnd();
    this.renderTop();
    if (c.phase === 'choose') this.renderDoors();
    else if (c.phase === 'replace') this.renderReplace();
    else if (c.phase === 'candle') this.renderCandle();
  }

  private add2<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.layer!.add(o);
    return o;
  }

  private gfx(): Phaser.GameObjects.Graphics {
    return this.add2(this.add.graphics());
  }

  // ------------------------------------------------------------ header: route and kit

  private renderTop(): void {
    const c = this.c;
    const p = pathOf(c);
    this.add2(this.add.text(20, 16, p.name, textStyle(22, { display: true, fontStyle: '600' })));
    const menu = this.add2(this.add.text(GAME_W - 14, 16, 'Меню', textStyle(16, { color: CSS.dim })).setOrigin(1, 0).setPadding(14, 6, 6, 6));
    menu.setInteractive({ useHandCursor: true }).on('pointerup', () => goTo(this, 'menu'));

    // route: a square per room; done ones filled, the current one lit
    const g = this.gfx();
    const n = p.steps.length;
    const gap = 6;
    const sq = Math.min(22, (GAME_W - 40 - gap * (n - 1)) / n);
    const x0 = (GAME_W - (n * sq + (n - 1) * gap)) / 2;
    const y = 50;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (sq + gap);
      const done = i < c.route.length;
      const now = i === c.step && c.phase === 'choose';
      if (i === n - 1) {
        drawCrown(g, x + sq / 2, y + sq / 2, sq * 0.42, done ? INK.gold : now ? INK.ember : 0x5a4c3c);
      } else {
        g.fillStyle(done ? INK.bone : 0x2c241e, 1);
        g.fillRect(x, y, sq, sq);
        g.lineStyle(1, done ? INK.bone : 0x4a3c30, 1);
        g.strokeRect(x + 0.5, y + 0.5, sq - 1, sq - 1);
      }
      if (now) {
        g.lineStyle(2, INK.ember, 1);
        g.strokeRect(x - 3, y - 3, sq + 6, sq + 6);
      }
      if (p.candlesAfter.includes(i)) drawCandle(g, x + sq + gap / 2, y - 9, 9, c.route.length > i);
      if (c.bloodstain?.step === i) {
        g.fillStyle(INK.blood, 1);
        g.fillCircle(x + sq / 2, y + sq + 8, 3);
      }
    }

    // say in words what the squares mean
    const next = p.candlesAfter.find((i) => i >= c.step);
    const room = Math.min(c.step + 1, n);
    const candle = p.candlesAfter.length === 0 ? 'Свечей на этом пути нет.' : next !== undefined ? `Свеча после ${next + 1}-й.` : 'Дальше только ворота.';
    this.add2(this.add.text(GAME_W / 2, y + sq + 6, `Комната ${room} из ${n}. ${candle}`, textStyle(12, { color: CSS.dim })).setOrigin(0.5, 0));

    // the kit: health, flasks, stamina, souls; weapons and rings
    const k = c.carry;
    const kg = this.gfx();
    drawPanel(kg, 20, 100, GAME_W - 40, 60, 10);
    drawHeart(kg, 42, 120, 8);
    this.add2(this.add.text(56, 111, `${k.hp}/${k.maxHp}`, textStyle(16)));
    drawFlask(kg, 118, 120, 8);
    this.add2(this.add.text(130, 111, `${k.flasks}/${k.maxFlasks}`, textStyle(16)));
    drawDiamond(kg, 184, 120, 8, INK.stamina);
    this.add2(this.add.text(196, 111, `${k.maxStamina}`, textStyle(16)));
    drawSouls(kg, 236, 120, 9);
    this.add2(this.add.text(250, 111, `${k.souls}`, textStyle(16, { color: CSS.gold })));
    let x = 42;
    for (const w of k.weapons) {
      drawWeaponIcon(kg, w, x, 155, 18);
      this.add2(this.add.text(x + 12, 138, WEAPONS[w].name, textStyle(13, { color: CSS.dim })));
      x += 24 + WEAPONS[w].name.length * 7.5;
    }
    x = Math.max(x + 8, 200);
    for (const r of k.rings) {
      drawRing(kg, x, 146, 7, r);
      x += 22;
    }
    if (k.rings.length === 0) this.add2(this.add.text(x - 6, 138, 'без колец', textStyle(13, { color: CSS.faint })));
  }

  // ------------------------------------------------------------ doors

  private renderDoors(): void {
    const c = this.c;
    const doors = c.doors;
    const final = pathOf(c).steps[c.step] === 'final';
    const head = final ? 'Ворота Бастиона' : doors.length === 1 ? 'Следующая комната' : 'Выбери комнату';
    const sub = final
      ? 'Последний бой. Победишь — путь пройден.'
      : doors.length === 1
        ? 'В каждой комнате бой. За победу — награда.'
        : 'В каждой комнате бой. Награда у каждой своя.';
    this.add2(this.add.text(GAME_W / 2, CONTENT_Y + 4, head, textStyle(30, { display: true, fontStyle: '600' })).setOrigin(0.5, 0));
    this.add2(this.add.text(GAME_W / 2, CONTENT_Y + 46, sub, textStyle(15, { color: CSS.dim })).setOrigin(0.5, 0));
    const top = CONTENT_Y + 80;
    const avail = 736 - top;
    const H = Math.min(196, (avail - (doors.length - 1) * 10) / doors.length);
    this.picked = Math.min(this.picked, doors.length - 1);
    const pages: { g: Phaser.GameObjects.Graphics; shade: Phaser.GameObjects.Graphics; y: number }[] = [];
    const goLabel = () => (final ? 'К воротам' : `Войти: ${roomById(doors[this.picked].roomId).name}`);
    const redraw = () =>
      pages.forEach((pg, i) => {
        const on = doors.length > 1 && i === this.picked;
        pg.g.clear();
        drawVellum(pg.g, 20, pg.y, GAME_W - 40, H, on);
        pg.shade.clear();
        if (doors.length > 1 && !on) drawShade(pg.shade, 20, pg.y, GAME_W - 40, H);
      });
    const go = makeTextButton(this, GAME_W / 2, 790, GAME_W - 40, 56, goLabel(), () => this.enter(), { primary: true });
    doors.forEach((d, i) => {
      const y = top + i * (H + 10);
      const g = this.gfx();
      this.doorCard(d, y, H);
      pages.push({ g, shade: this.gfx(), y });
      const zone = this.add2(this.add.zone(20, y, GAME_W - 40, H).setOrigin(0).setInteractive({ useHandCursor: true }));
      zone.on('pointerup', () => {
        if (this.picked === i) return this.enter();
        this.picked = i;
        redraw();
        go.setLabel(goLabel());
      });
    });
    redraw();
    this.buttons.push(go);
  }

  private enter(): void {
    session.save(chooseDoor(this.c, this.picked));
    goTo(this, 'game', { kind: 'campaign' });
  }

  /**
   * A door as a page: the room's name, who fights there, and what winning pays.
   * Tall pages label both parts; short ones (three doors) keep only "за победу".
   */
  private doorCard(d: Door, y: number, H: number): void {
    const def = roomById(d.roomId);
    const c = this.c;
    const compact = H < 180;
    const label = (x: number, ly: number, text: string) =>
      this.add2(this.add.text(x, ly, text, textStyle(12, { color: CSS.inkDim })));
    this.add2(this.add.text(40, y + (compact ? 10 : 14), def.name, textStyle(compact ? 22 : 24, { display: true, fontStyle: '700', color: CSS.ink })));
    if (c.bloodstain && c.bloodstain.roomId === d.roomId && c.bloodstain.step === c.step) {
      this.add2(this.add.text(GAME_W - 40, y + 18, `здесь твои души: ${c.bloodstain.souls}`, textStyle(13, { color: '#8a2018', fontStyle: '700' })).setOrigin(1, 0));
    }

    // who waits inside, as pieces
    if (!compact) label(40, y + 46, 'Враги');
    const s = createRoom(def, newCarry());
    const counts = new Map<EnemyKind, number>();
    for (const e of s.enemies) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
    let x = 46;
    const py = y + (compact ? 70 : 102);
    const g = this.gfx();
    for (const [kind, n] of counts) {
      g.fillStyle(INK.ink, 0.12);
      g.fillEllipse(x + 12, py, 34, 10);
      this.add2(this.add.image(x + 12, py + 2, pieceTexture(kind)).setOrigin(0.5, PIECE_FOOT).setScale(pieceScale(ENEMIES[kind].elite ? (compact ? 40 : 50) : compact ? 30 : 40)));
      const many = n > 1 ? `×${n}` : '';
      if (many) this.add2(this.add.text(x + 28, py - 18, many, textStyle(15, { color: CSS.ink, fontStyle: '700' })));
      x += many ? 64 : 46;
    }
    const pressure = def.tier ? pathOf(c).reinforce[def.tier] : undefined;
    if (pressure) {
      const n = pressure.kinds.length;
      this.add2(this.add.text(x + 4, py - 30, `+${n} ${n === 1 ? 'враг придёт' : 'врага придут'}\nво время боя`, textStyle(13, { color: CSS.inkDim })));
    }

    // what winning pays
    const dy = py + (compact ? 8 : 12);
    g.lineStyle(1, INK.ink, 0.25);
    g.lineBetween(40, dy, GAME_W - 40, dy);
    const t = rewardText(d.reward);
    const iconR = compact ? 13 : 16;
    const ny = dy + (compact ? 8 : 26);
    if (!compact) label(40, dy + 8, isGate(d) ? 'Конец пути' : 'Награда за победу');
    drawReward(g, d.reward, 58, ny + 14, iconR);
    let nx = 86;
    if (compact) {
      const l = this.add2(this.add.text(nx, ny + 3, 'за победу:', textStyle(13, { color: CSS.inkDim })));
      nx += l.width + 6;
    }
    this.add2(this.add.text(nx, ny, t.name, textStyle(18, { display: true, fontStyle: '700', color: CSS.ink })));
    this.add2(this.add.text(86, ny + 23, t.text, textStyle(13, { color: CSS.inkDim, wordWrap: { width: GAME_W - 136 } })));
  }

  // ------------------------------------------------------------ full hands

  private renderReplace(): void {
    const r = this.c.pending!;
    const isRing = r.kind === 'ring';
    this.add2(this.add.text(GAME_W / 2, CONTENT_Y + 10, 'Руки заняты', textStyle(30, { display: true, fontStyle: '600' })).setOrigin(0.5, 0));
    this.add2(
      this.add
        .text(GAME_W / 2, CONTENT_Y + 52, isRing ? 'Носить можно два кольца.' : 'Нести можно два оружия.', textStyle(15, { color: CSS.dim }))
        .setOrigin(0.5, 0),
    );
    const g = this.gfx();
    const y = CONTENT_Y + 92;
    drawVellum(g, 20, y, GAME_W - 40, 120, true);
    drawReward(g, r, 66, y + 60, 20);
    const t = rewardText(r);
    this.add2(this.add.text(104, y + 26, t.name, textStyle(22, { display: true, fontStyle: '700', color: CSS.ink })));
    this.add2(this.add.text(104, y + 58, t.text, textStyle(14, { color: CSS.inkDim, wordWrap: { width: GAME_W - 150 } })));

    this.add2(this.add.text(24, y + 146, 'Что отдать?', textStyle(17, { display: true, fontStyle: '600', color: CSS.dim })));
    const owned = isRing ? this.c.carry.rings : this.c.carry.weapons;
    owned.forEach((item, i) => {
      const label = isRing ? RINGS[item as keyof typeof RINGS].name : WEAPONS[item as keyof typeof WEAPONS].name;
      const b = makeTextButton(this, GAME_W / 2, y + 206 + i * 66, GAME_W - 40, 56, label, () => this.set(resolveReplace(this.c, i)), {
        sub: isRing ? RINGS[item as keyof typeof RINGS].text : undefined,
      });
      this.buttons.push(b);
    });
    this.buttons.push(makeTextButton(this, GAME_W / 2, 784, GAME_W - 40, 54, 'Оставить находку на полу', () => this.set(resolveReplace(this.c, -1))));
  }

  // ------------------------------------------------------------ candle

  private renderCandle(): void {
    if (this.c.carry.hp < this.c.carry.maxHp || this.c.carry.flasks < this.c.carry.maxFlasks) {
      // resting is the first thing at a candle; show it already done
      this.c = restAtCandle(this.c);
      session.save(this.c);
      this.layer?.destroy();
      this.layer = this.add.container(0, 0);
      this.renderTop();
    }
    const g = this.gfx();
    drawGlow(g, GAME_W / 2, CONTENT_Y + 70, 90, INK.ember, 0.3);
    drawCandle(g, GAME_W / 2, CONTENT_Y + 74, 30);
    this.add2(this.add.text(GAME_W / 2, CONTENT_Y + 120, 'Свеча', textStyle(32, { display: true, fontStyle: '600' })).setOrigin(0.5, 0));
    const deathLine = pathOf(this.c).death === 'candle' ? 'Если погибнешь, вернёшься сюда.' : 'Здесь можно перевести дух.';
    this.add2(
      this.add
        .text(GAME_W / 2, CONTENT_Y + 162, `Здоровье и фляги полны.\n${deathLine}`, textStyle(15, { color: CSS.dim, align: 'center', lineSpacing: 3 }))
        .setOrigin(0.5, 0),
    );

    const cost = levelCost(this.c);
    this.add2(
      this.add.text(24, CONTENT_Y + 232, `Обменять души на силу — ${cost}`, textStyle(17, { display: true, fontStyle: '600', color: CSS.gold })),
    );
    (['vigor', 'endurance', 'flask'] as Boon[]).forEach((b, i) => {
      const ok = canBuy(this.c, b);
      const btn = makeTextButton(this, GAME_W / 2, CONTENT_Y + 296 + i * 66, GAME_W - 40, 56, BOONS[b].name, () => this.set(buyBoon(this.c, b)), {
        sub: BOONS[b].text,
      });
      btn.setEnabled(ok);
      this.buttons.push(btn);
    });
    if (this.c.carry.souls < cost) {
      this.add2(
        this.add
          .text(GAME_W / 2, CONTENT_Y + 494, `Нужно ${cost} душ, у тебя ${this.c.carry.souls}.`, textStyle(14, { color: CSS.faint }))
          .setOrigin(0.5, 0),
      );
    }
    this.buttons.push(makeTextButton(this, GAME_W / 2, 784, GAME_W - 40, 58, 'Идти дальше', () => this.set(leaveCandle(this.c)), { primary: true }));
  }

  // ------------------------------------------------------------ the end

  private renderEnd(): void {
    const c = this.c;
    const p = pathOf(c);
    const won = c.phase === 'won';
    const g = this.gfx();
    drawGlow(g, GAME_W / 2, 230, 140, won ? INK.gold : INK.blood, 0.28);
    if (won) drawCrown(g, GAME_W / 2, 230, 34);
    else {
      // the fallen king: the hero piece on its side
      this.add2(this.add.image(GAME_W / 2, 250, pieceTexture('hero')).setOrigin(0.5, 0.5).setScale(pieceScale(72)).setAngle(-82).setTint(0x8a7a6a));
    }
    this.add2(
      this.add.text(GAME_W / 2, 300, won ? 'Бастион пал' : 'Поход окончен', textStyle(44, { display: true, fontStyle: '600', color: won ? CSS.gold : CSS.text })).setOrigin(0.5, 0),
    );
    const line = won ? `${p.name} пройден.` : `Ты дошёл до комнаты ${c.step + 1} из ${p.steps.length}.`;
    this.add2(this.add.text(GAME_W / 2, 360, line, textStyle(17, { display: true, fontStyle: 'italic', color: CSS.dim })).setOrigin(0.5, 0));

    const rows: [string, string][] = [
      ['Комнат пройдено', `${c.route.length}`],
      ['Гибелей', `${c.deaths}`],
      ['Душ при себе', `${c.carry.souls}`],
      ['Кольца', c.carry.rings.map((r) => RINGS[r].name.replace('Кольцо ', '')).join(', ') || 'нет'],
    ];
    const tg = this.gfx();
    drawPanel(tg, 40, 420, GAME_W - 80, rows.length * 34 + 20, 10);
    rows.forEach(([k, v], i) => {
      this.add2(this.add.text(60, 436 + i * 34, k, textStyle(15, { color: CSS.dim })));
      this.add2(this.add.text(GAME_W - 60, 436 + i * 34, v, textStyle(15, { color: CSS.text, align: 'right', wordWrap: { width: 150 } })).setOrigin(1, 0));
    });

    const toMenu = () => {
      session.clear();
      goTo(this, 'menu');
    };
    if (!won) {
      this.buttons.push(
        makeTextButton(this, GAME_W / 2, 718, GAME_W - 40, 58, 'Ещё раз этим путём', () => {
          session.clear();
          goTo(this, 'paths', { path: p.id, weapon: p.chooseWeapon });
        }, { primary: true }),
      );
    }
    this.buttons.push(makeTextButton(this, GAME_W / 2, won ? 784 : 788, GAME_W - 40, 56, 'В главное меню', toMenu, { primary: won }));
  }
}
