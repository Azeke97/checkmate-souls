import { ENEMIES } from '../content/enemies';
import type { RoomDef } from '../content/rooms';
import { HERO_BASE } from '../content/weapons';
import type { Bloodstain, Enemy, EnemyKind, GameState, Hero, Pickup, RingId, Tile, WeaponId } from './types';
import { PATIENCE_HEALS } from '../content/rings';

/** What the hero carries from one room to the next. */
export interface Carry {
  hp: number;
  maxHp: number;
  maxStamina: number;
  flasks: number;
  maxFlasks: number;
  flaskHeal: number;
  weapons: WeaponId[];
  active: number;
  souls: number;
  rings: RingId[];
}

/** How a room is toughened for harder paths. */
export interface EnemyMods {
  hp: number;
  poise: number;
  /** Reinforcements: one more enemy every `every` turns, these kinds in order. */
  reinforce?: { every: number; kinds: EnemyKind[] };
}

export const NO_MODS: EnemyMods = { hp: 0, poise: 0 };

export function newCarry(): Carry {
  return {
    hp: HERO_BASE.maxHp,
    maxHp: HERO_BASE.maxHp,
    maxStamina: HERO_BASE.maxStamina,
    flasks: HERO_BASE.flasks,
    maxFlasks: HERO_BASE.flasks,
    flaskHeal: HERO_BASE.flaskHeal,
    weapons: ['sword'],
    active: 0,
    souls: 0,
    rings: [],
  };
}

export function carryFrom(s: GameState): Carry {
  const h = s.hero;
  return {
    hp: h.hp,
    maxHp: h.maxHp,
    maxStamina: h.maxStamina,
    flasks: h.flasks,
    maxFlasks: h.maxFlasks,
    flaskHeal: h.flaskHeal,
    weapons: [...h.weapons],
    active: h.active,
    souls: s.souls,
    rings: [...h.rings],
  };
}

const ENEMY_CHARS: Record<string, EnemyKind> = {
  P: 'pawn',
  S: 'shield',
  L: 'spearman',
  A: 'crossbow',
  G: 'hound',
  K: 'captain',
};

/** Weapons lying on the floor: W spear, d daggers, c scythe (коса), m hammer (молот), w sword. */
const PICKUP_CHARS: Record<string, WeaponId> = { W: 'spear', d: 'daggers', c: 'scythe', m: 'hammer', w: 'sword' };

export function makeEnemy(id: number, kind: EnemyKind, x: number, y: number, mods: EnemyMods = NO_MODS): Enemy {
  const def = ENEMIES[kind];
  return {
    id,
    kind,
    pos: { x, y },
    hp: def.hp + mods.hp,
    maxHp: def.hp + mods.hp,
    poise: def.poise + mods.poise,
    maxPoise: def.poise + mods.poise,
    stun: 0,
    critReady: false,
    intent: null,
    cooldown: 0,
    attackCount: 0,
    bleed: 0,
  };
}

export function createRoom(def: RoomDef, carry: Carry = newCarry(), mods: EnemyMods = NO_MODS, bloodstain?: Bloodstain): GameState {
  const height = def.map.length;
  const width = def.map[0].length;
  const tiles: Tile[][] = [];
  const enemies: Enemy[] = [];
  const pickups: Pickup[] = [];
  let heroPos: { x: number; y: number } | null = null;
  let nextId = 1;

  for (let y = 0; y < height; y++) {
    const row = def.map[y];
    if (row.length !== width) throw new Error(`Room ${def.id}: row ${y} has width ${row.length}, expected ${width}`);
    const tileRow: Tile[] = [];
    for (let x = 0; x < width; x++) {
      const c = row[x];
      let tile: Tile = 'floor';
      if (c === '#') tile = 'wall';
      else if (c === 'O') tile = 'pit';
      else if (c === 'D') tile = 'door';
      else if (c === 'H') heroPos = { x, y };
      else if (c === '%') tile = 'crack';
      else if (PICKUP_CHARS[c]) pickups.push({ pos: { x, y }, item: PICKUP_CHARS[c] });
      else if (ENEMY_CHARS[c]) enemies.push(makeEnemy(nextId++, ENEMY_CHARS[c], x, y, mods));
      else if (c !== '.') throw new Error(`Room ${def.id}: unknown map char '${c}' at ${x},${y}`);
      tileRow.push(tile);
    }
    tiles.push(tileRow);
  }
  if (!heroPos) throw new Error(`Room ${def.id}: no hero start`);

  const hero: Hero = {
    pos: heroPos,
    entry: { ...heroPos },
    hp: carry.hp,
    maxHp: carry.maxHp,
    stamina: carry.maxStamina,
    maxStamina: carry.maxStamina,
    flasks: carry.flasks,
    maxFlasks: carry.maxFlasks,
    flaskHeal: carry.flaskHeal,
    weapons: [...carry.weapons],
    active: Math.min(carry.active, carry.weapons.length - 1),
    swapped: false,
    guard: null,
    parryUsed: false,
    stunned: false,
    rings: [...carry.rings],
    vengeance: false,
    patience: PATIENCE_HEALS,
  };

  return {
    roomId: def.id,
    roomName: def.name,
    width,
    height,
    tiles,
    hero,
    enemies,
    pickups,
    souls: carry.souls,
    turn: 1,
    cleared: enemies.length === 0 && !mods.reinforce?.kinds.length,
    status: 'playing',
    nextId,
    nextOrder: 1,
    bloodstain: bloodstain ? { pos: { ...bloodstain.pos }, souls: bloodstain.souls } : undefined,
    mods: mods.hp || mods.poise ? { hp: mods.hp, poise: mods.poise } : undefined,
    reinforce: mods.reinforce && mods.reinforce.kinds.length ? { every: mods.reinforce.every, kinds: [...mods.reinforce.kinds], next: 1 + mods.reinforce.every, at: null } : undefined,
  };
}
