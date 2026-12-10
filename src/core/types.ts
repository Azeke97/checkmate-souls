// Core data model. Pure data: no Phaser, no DOM. Everything is serialisable to JSON.

export interface Pos {
  x: number;
  y: number;
}

export type Tile = 'floor' | 'wall' | 'pit' | 'door';

export type WeaponId = 'sword' | 'spear';

export type EnemyKind = 'pawn' | 'shield' | 'spearman' | 'crossbow' | 'hound';

/** melee: blockable and parryable; projectile: blockable only; crush: dodge only. */
export type AttackKind = 'melee' | 'projectile' | 'crush';

export type EnemyAttackId = 'pawnStrike' | 'shieldStrike' | 'shieldBash' | 'charge' | 'bolt' | 'leap';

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
}

export interface Pickup {
  pos: Pos;
  item: WeaponId;
}

export type Status = 'playing' | 'dead' | 'exited';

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
  | { t: 'pickup'; item: WeaponId }
  | { t: 'intent'; id: number }
  | { t: 'enemyPhase' }
  | { t: 'roomCleared' }
  | { t: 'heroDied' }
  | { t: 'exit' };
