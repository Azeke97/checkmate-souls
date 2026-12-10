import { ENEMIES } from '../content/enemies';
import type { RoomDef } from '../content/rooms';
import { HERO_BASE } from '../content/weapons';
import type { Enemy, EnemyKind, GameState, Hero, Pickup, Tile, WeaponId } from './types';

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
}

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
  };
}

const ENEMY_CHARS: Record<string, EnemyKind> = {
  P: 'pawn',
  S: 'shield',
  L: 'spearman',
  A: 'crossbow',
  G: 'hound',
};

export function makeEnemy(id: number, kind: EnemyKind, x: number, y: number): Enemy {
  const def = ENEMIES[kind];
  return {
    id,
    kind,
    pos: { x, y },
    hp: def.hp,
    maxHp: def.hp,
    poise: def.poise,
    maxPoise: def.poise,
    stun: 0,
    critReady: false,
    intent: null,
    cooldown: 0,
    attackCount: 0,
  };
}

export function createRoom(def: RoomDef, carry: Carry = newCarry()): GameState {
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
      else if (c === 'W') pickups.push({ pos: { x, y }, item: 'spear' });
      else if (ENEMY_CHARS[c]) enemies.push(makeEnemy(nextId++, ENEMY_CHARS[c], x, y));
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
    cleared: enemies.length === 0,
    status: 'playing',
    nextId,
    nextOrder: 1,
  };
}
