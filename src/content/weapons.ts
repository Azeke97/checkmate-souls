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
  guard: 'parry' | 'counter';
  /** Share of blockable damage absorbed while guarding. */
  block: number;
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
    guardText: 'Блок 50% и контрудар 2 по тем, кто встанет на линию копья',
    guardShort: 'Блок и контрудар',
    diagrams: {
      moves: ROOK3,
      light: [{ x: 0, y: -1 }, { x: 0, y: -2 }],
      heavy: [{ x: 0, y: -3 }],
      heavyPath: [{ x: 0, y: -1 }, { x: 0, y: -2 }],
    },
  },
};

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
  guardCost: 1,
};
