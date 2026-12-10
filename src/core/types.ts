// Core data model. Pure data: no Phaser, no DOM. Everything is serialisable to JSON.

export interface Pos {
  x: number;
  y: number;
}

/** crack: a cracked wall, solid until a hammer breaks it. */
export type Tile = 'floor' | 'wall' | 'pit' | 'door' | 'crack';

export type WeaponId = 'sword' | 'spear' | 'daggers' | 'scythe' | 'hammer';

export type EnemyKind = 'pawn' | 'shield' | 'spearman' | 'crossbow' | 'hound' | 'captain';

/** Rings change the rules (docs/02-content.md, 2.2). */
export type RingId = 'butcher' | 'vengeance' | 'twinBlades' | 'keeper' | 'ironWill' | 'hunter' | 'patience' | 'glass';

/** melee: blockable and parryable; projectile: blockable only; crush: dodge only. */
export type AttackKind = 'melee' | 'projectile' | 'crush';

export type EnemyAttackId = 'pawnStrike' | 'shieldStrike' | 'shieldBash' | 'charge' | 'bolt' | 'leap' | 'captainArc' | 'captainCrush';

/**
 * A declared (telegraphed) enemy attack. It is attached to the enemy: offsets and
 * directions are relative to the enemy's position at the moment the attack fires.
 */
export interface Intent {
  attack: EnemyAttackId;
  kind: AttackKind;
  damage: number;
  /** Execution order within the enemy phase (shown on the board). */
  order: number;
  /** Fixed-shape attacks: cells relative to the enemy. */
  offsets?: Pos[];
  /** Line attacks (charge, bolt): direction of travel. */
  dir?: Pos;
  range?: number;
  knockback?: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pos: Pos;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  /** Enemy phases left to skip. 0 = acting normally. */
  stun: number;
  /** The first hit on a stunned enemy deals double damage. */
  critReady: boolean;
  intent: Intent | null;
  /** Enemy phases during which this enemy may not declare an attack. */
  cooldown: number;
  /** Attacks performed so far (for cycles such as the shield bash). */
  attackCount: number;
  /** Bleed charges (scythe). The third one bursts for BLEED_BURST damage. */
  bleed: number;
}

export interface Hero {
  pos: Pos;
  /** Where the hero entered the room; used after falling into a pit. */
  entry: Pos;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  flasks: number;
  maxFlasks: number;
  flaskHeal: number;
  weapons: WeaponId[];
  active: number;
  /** Weapon swap already used this turn. */
  swapped: boolean;
  /** Weapon the hero is guarding with until the start of the next hero turn. */
  guard: WeaponId | null;
  parryUsed: boolean;
  /** Guard was broken: next turn the hero may only wait. */
  stunned: boolean;
  rings: RingId[];
  /** Ring of Vengeance: the next attack deals +2. */
  vengeance: boolean;
  /** Ring of Patience: heals left in this room. */
  patience: number;
}

export interface Pickup {
  pos: Pos;
  item: WeaponId;
}

export type Status = 'playing' | 'dead' | 'exited';

/**
 * Pressure: waiting is never free. Every `every` turns another enemy steps in through the
 * gate, until `kinds` runs out. Its cell is shown two turns ahead (`at`).
 */
export interface Reinforce {
  every: number;
  /** Enemies still to come, in order. */
  kinds: EnemyKind[];
  /** Turn on which the next one arrives. */
  next: number;
  /** Where it will appear (shown from two turns before). */
  at: Pos | null;
}

/** Souls left where the hero died; stepping on the cell takes them back. */
export interface Bloodstain {
  pos: Pos;
  souls: number;
}

export interface GameState {
  roomId: string;
  roomName: string;
  width: number;
  height: number;
  /** tiles[y][x] */
  tiles: Tile[][];
  hero: Hero;
  enemies: Enemy[];
  pickups: Pickup[];
  souls: number;
  turn: number;
  cleared: boolean;
  status: Status;
  nextId: number;
  nextOrder: number;
  bloodstain?: Bloodstain;
  /** Harder paths: more enemies keep arriving through the gate (see engine, reinforce). */
  reinforce?: Reinforce;
  /** Toughening applied to every enemy of this room, reinforcements included. */
  mods?: { hp: number; poise: number };
}

export type Action =
  | { type: 'move'; to: Pos }
  | { type: 'attack'; heavy: boolean; target: Pos }
  | { type: 'guard' }
  | { type: 'flask' }
  | { type: 'wait' }
  | { type: 'swap' };

export const HERO_ID = 0;

/** Events describe what happened, in order, so the renderer can animate it. */
export type GameEvent =
  | { t: 'move'; id: number; from: Pos; to: Pos }
  | { t: 'heroAttack'; heavy: boolean; cells: Pos[]; weapon: WeaponId }
  | { t: 'enemyAttack'; id: number; cells: Pos[]; kind: AttackKind }
  | { t: 'charge'; id: number; from: Pos; to: Pos }
  | { t: 'damage'; id: number; amount: number; hp: number; crit?: boolean; blocked?: number }
  | { t: 'parry'; id: number }
  | { t: 'block'; amount: number }
  | { t: 'guardBreak' }
  | { t: 'counter'; id: number }
  | { t: 'stun'; id: number }
  | { t: 'recover'; id: number }
  | { t: 'wallSlam'; id: number }
  | { t: 'leap'; id: number; from: Pos; to: Pos; landed: boolean }
  | { t: 'miss'; id: number }
  | { t: 'push'; id: number; from: Pos; to: Pos }
  | { t: 'collide'; id: number; at: Pos }
  | { t: 'fall'; id: number; at: Pos }
  | { t: 'death'; id: number; souls: number }
  | { t: 'heal'; amount: number }
  | { t: 'guard'; weapon: WeaponId }
  | { t: 'wait' }
  | { t: 'swap'; weapon: WeaponId }
  | { t: 'pickup'; item: WeaponId; dropped?: WeaponId }
  | { t: 'bleed'; id: number; stacks: number }
  | { t: 'bleedBurst'; id: number }
  | { t: 'feint' }
  | { t: 'ring'; ring: RingId; text: string }
  | { t: 'souls'; amount: number }
  | { t: 'summon'; at: Pos }
  | { t: 'reinforce'; id: number; at: Pos }
  | { t: 'backstab'; id: number }
  | { t: 'crackBroken'; at: Pos }
  | { t: 'intent'; id: number }
  | { t: 'enemyPhase' }
  | { t: 'roomCleared' }
  | { t: 'heroDied' }
  | { t: 'exit' };
