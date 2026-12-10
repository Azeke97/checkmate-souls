import type { Pos, WeaponId } from '../core/types';

/** Chess-book pictures of a weapon, hero in the middle, "up" = the chosen direction. */
export interface WeaponDiagrams {
  moves: Pos[];
  light: Pos[];
  heavy: Pos[];
  /** Cells the hero passes through during a heavy attack (the spear lunge). */
  heavyPath?: Pos[];
}

const KING_CELLS: Pos[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => ({ x, y }))).filter((p) => p.x || p.y);
const KNIGHT_CELLS: Pos[] = [
  [1, -2], [2, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2],
].map(([x, y]) => ({ x, y }));
const DIAG: Pos[] = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }];
const BISHOP2: Pos[] = DIAG.flatMap((d) => [1, 2].map((k) => ({ x: d.x * k, y: d.y * k })));
const ORTHO: Pos[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
const ROOK3: Pos[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }].flatMap((d) =>
  [1, 2, 3].map((k) => ({ x: d.x * k, y: d.y * k })),
);

export interface AttackStats {
  cost: number;
  damage: number;
  poise: number;
  knockback: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  piece: string;
  moveText: string;
  light: AttackStats;
  heavy: AttackStats;
  /**
   * parry: deflects the first orange blow; counter: spear point; feint: the first blow misses;
   * reap: attackers next to the hero start to bleed; stance: no knockback.
   */
  guard: 'parry' | 'counter' | 'feint' | 'reap' | 'stance';
  /** Share of blockable damage absorbed while guarding. */
  block: number;
  /** Stamina spent to raise the guard. */
  guardCost: number;
  /** Bleed charges added by every hit. */
  bleed?: number;
  guardText: string;
  guardShort: string;
  diagrams: WeaponDiagrams;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  sword: {
    id: 'sword',
    name: 'Меч',
    piece: 'король',
    moveText: '1 клетка в любую сторону',
    light: { cost: 2, damage: 3, poise: 1, knockback: 0 },
    heavy: { cost: 4, damage: 3, poise: 2, knockback: 0 },
    guard: 'parry',
    block: 0.5,
    guardCost: 1,
    guardText: 'Парирование оранжевых ударов, иначе блок 50%',
    guardShort: 'Парирует оранжевое',
    diagrams: {
      moves: KING_CELLS,
      light: [{ x: 0, y: -1 }],
      heavy: [{ x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 }],
    },
  },
  spear: {
    id: 'spear',
    name: 'Копьё',
    piece: 'ладья',
    moveText: 'По прямой до 3 клеток',
    light: { cost: 2, damage: 3, poise: 1, knockback: 0 },
    heavy: { cost: 4, damage: 4, poise: 2, knockback: 1 },
    guard: 'counter',
    block: 0.5,
    guardCost: 1,
    guardText: 'Блок 50% и контрудар 2 по тем, кто встанет на линию копья',
    guardShort: 'Блок и контрудар',
    diagrams: {
      moves: ROOK3,
      light: [{ x: 0, y: -1 }, { x: 0, y: -2 }],
      heavy: [{ x: 0, y: -3 }],
      heavyPath: [{ x: 0, y: -1 }, { x: 0, y: -2 }],
    },
  },
  daggers: {
    id: 'daggers',
    name: 'Кинжалы',
    piece: 'конь',
    moveText: 'Прыжок буквой «Г» через фигуры',
    light: { cost: 1, damage: 2, poise: 1, knockback: 0 },
    heavy: { cost: 3, damage: 2, poise: 1, knockback: 0 },
    guard: 'feint',
    block: 0,
    guardCost: 2,
    guardText: 'Финт: первая атака по тебе в ход врагов проходит мимо. Блока нет',
    guardShort: 'Первый удар — мимо',
    diagrams: {
      moves: KNIGHT_CELLS,
      light: [{ x: 0, y: -1 }],
      // the dance: leap like a knight, then cut everything around the landing cell
      heavy: [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => ({ x: 1 + x, y: -2 + y }))).filter((p) => !(p.x === 1 && p.y === -2)),
      heavyPath: [{ x: 1, y: -2 }],
    },
  },
  scythe: {
    id: 'scythe',
    name: 'Коса',
    piece: 'слон',
    moveText: 'По диагонали до 2 клеток',
    light: { cost: 2, damage: 2, poise: 1, knockback: 0 },
    heavy: { cost: 4, damage: 3, poise: 1, knockback: 0 },
    guard: 'reap',
    block: 0.5,
    guardCost: 1,
    bleed: 1,
    guardText: 'Блок 50%. Жатва: кто ударит тебя в упор, начнёт кровоточить',
    guardShort: 'Блок, ударившие кровоточат',
    diagrams: {
      moves: BISHOP2,
      light: DIAG,
      heavy: KING_CELLS,
    },
  },
  hammer: {
    id: 'hammer',
    name: 'Молот',
    piece: 'тяжёлая фигура',
    moveText: '1 клетка по прямой',
    light: { cost: 3, damage: 5, poise: 3, knockback: 1 },
    heavy: { cost: 5, damage: 4, poise: 3, knockback: 1 },
    guard: 'stance',
    block: 0.75,
    guardCost: 1,
    guardText: 'Стойка: блок 75%, тебя нельзя отбросить',
    guardShort: 'Блок 75%, не сдвинуть',
    diagrams: {
      moves: ORTHO,
      light: [{ x: 0, y: -1 }],
      heavy: ORTHO,
    },
  },
};

/** Weapons in the order they are shown in menus. */
export const WEAPON_ORDER: WeaponId[] = ['sword', 'spear', 'daggers', 'scythe', 'hammer'];

export const SCYTHE_MAX_MOVE = 2;
/** Bleed charges that burst, and the burst damage (docs 1.11). */
export const BLEED_CAP = 3;
export const BLEED_BURST = 4;

export const SPEAR_MAX_MOVE = 3;
export const SPEAR_LUNGE_MAX = 2;
export const SPEAR_COUNTER_DAMAGE = 2;

export const HERO_BASE = {
  maxHp: 10,
  maxStamina: 6,
  regen: 2,
  waitBonus: 2,
  flasks: 3,
  flaskHeal: 4,
  pitDamage: 4,
  swapCost: 2,
  moveCost: 1,
  /** Weapons carried at once. */
  weaponSlots: 2,
};
