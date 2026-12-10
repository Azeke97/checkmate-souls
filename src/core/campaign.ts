// A campaign ("поход"): a path of rooms with forks, rewards, candles and a death rule.
// Pure and deterministic: everything random comes from the campaign seed, so the same
// seed always offers the same doors. See docs/05-modes-and-ui.md.
import { POOL_ROOMS, FINAL_ROOMS, ROOMS, roomById, type RoomDef } from '../content/rooms';
import { RING_ORDER, RING_SLOTS } from '../content/rings';
import { HERO_BASE, WEAPON_ORDER, WEAPONS } from '../content/weapons';
import { carryFrom, createRoom, newCarry, type Carry, type EnemyMods } from './state';
import type { EnemyKind, GameState, Pos, RingId, WeaponId } from './types';

export type PathId = 'pawn' | 'knight' | 'gambit';
export type DeathRule = 'room' | 'candle' | 'permadeath';
type Tier = 1 | 2 | 3 | 'final';

export interface PathDef {
  id: PathId;
  name: string;
  /** A short promise of what this path feels like. */
  motto: string;
  /** Three facts shown on the path card. */
  facts: string[];
  steps: Tier[];
  /** Room ids for the first steps (the tutorial), one door each. */
  fixed: string[];
  /** Doors offered at a fork. */
  forkWidth: number;
  /** A candle is lit after these steps (0-based). */
  candlesAfter: number[];
  death: DeathRule;
  maxHp: number;
  flasks: number;
  mods: EnemyMods;
  /** Pressure by tier: another enemy every `every` turns (none on the pawn's path). */
  reinforce: Partial<Record<Tier, { every: number; kinds: EnemyKind[] }>>;
  /** The player picks the starting weapon. */
  chooseWeapon: boolean;
}

export const PATHS: Record<PathId, PathDef> = {
  pawn: {
    id: 'pawn',
    name: 'Путь пешки',
    motto: 'Долгая дорога. Учит и прощает.',
    facts: ['10 комнат', 'Погиб — та же комната заново', '12 здоровья и 4 фляги'],
    steps: [1, 1, 1, 1, 2, 2, 2, 3, 3, 'final'],
    fixed: ['1-2', '1-3', '1-6a'],
    forkWidth: 2,
    candlesAfter: [2, 5, 8],
    death: 'room',
    maxHp: 12,
    flasks: 4,
    mods: { hp: 0, poise: 0 },
    reinforce: {},
    chooseWeapon: false,
  },
  knight: {
    id: 'knight',
    name: 'Путь рыцаря',
    motto: 'Свечи, души и цена ошибки.',
    facts: ['7 комнат', 'Погиб — назад к свече', 'Из ворот подходят новые враги'],
    steps: [1, 2, 2, 2, 3, 3, 'final'],
    fixed: [],
    forkWidth: 2,
    candlesAfter: [2, 5],
    death: 'candle',
    maxHp: 10,
    flasks: 3,
    mods: { hp: 0, poise: 0 },
    reinforce: {
      1: { every: 5, kinds: ['pawn'] },
      2: { every: 4, kinds: ['pawn', 'pawn'] },
      3: { every: 4, kinds: ['pawn', 'hound'] },
      final: { every: 4, kinds: ['pawn', 'pawn'] },
    },
    chooseWeapon: true,
  },
  gambit: {
    id: 'gambit',
    name: 'Гамбит',
    motto: 'Одна жизнь и щедрые дары.',
    facts: ['5 комнат', 'Погиб — поход окончен', 'Враги крепче, подмога чаще'],
    steps: [2, 3, 3, 3, 'final'],
    fixed: [],
    forkWidth: 3,
    candlesAfter: [],
    death: 'permadeath',
    maxHp: 10,
    flasks: 2,
    mods: { hp: 1, poise: 1 },
    reinforce: {
      2: { every: 3, kinds: ['pawn', 'hound'] },
      3: { every: 3, kinds: ['pawn', 'hound', 'pawn'] },
      final: { every: 3, kinds: ['hound', 'pawn', 'hound'] },
    },
    chooseWeapon: true,
  },
};

export const PATH_ORDER: PathId[] = ['pawn', 'knight', 'gambit'];

export type Reward =
  | { kind: 'ring'; ring: RingId }
  | { kind: 'weapon'; weapon: WeaponId }
  | { kind: 'flask' }
  | { kind: 'heart' }
  | { kind: 'souls'; amount: number }
  | { kind: 'none' };

export interface Door {
  roomId: string;
  reward: Reward;
}

export type Phase = 'choose' | 'room' | 'replace' | 'candle' | 'won' | 'lost';

export interface Campaign {
  version: 1;
  path: PathId;
  seed: number;
  /** Index of the room being chosen or played. */
  step: number;
  /** Rooms cleared, by step. */
  route: string[];
  carry: Carry;
  phase: Phase;
  doors: Door[];
  /** The door taken (phase 'room'). */
  current: Door | null;
  /** The carry at the moment the current room was entered (for 'room' deaths). */
  entry: Carry | null;
  /** A ring or weapon won with full hands: the player chooses what to give up. */
  pending: Reward | null;
  /** Souls spent on levels at candles so far. */
  levels: number;
  /** Last lit candle: where a 'candle' death returns to. */
  checkpoint: { step: number; route: string[]; carry: Carry; levels: number };
  bloodstain: { step: number; roomId: string; pos: Pos; souls: number } | null;
  deaths: number;
}

// ---------------------------------------------------------------- randomness

/** mulberry32: small, fast and good enough for picking doors. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- setup

const POOL: RoomDef[] = [...ROOMS, ...POOL_ROOMS, ...FINAL_ROOMS];
const roomsOfTier = (t: Tier) => POOL.filter((r) => r.tier === t);

export function newCampaign(path: PathId, seed: number, weapon: WeaponId = 'sword'): Campaign {
  const p = PATHS[path];
  const carry: Carry = {
    ...newCarry(),
    hp: p.maxHp,
    maxHp: p.maxHp,
    flasks: p.flasks,
    maxFlasks: p.flasks,
    weapons: [weapon],
  };
  const c: Campaign = {
    version: 1,
    path,
    seed: seed >>> 0,
    step: 0,
    route: [],
    carry,
    phase: 'choose',
    doors: [],
    current: null,
    entry: null,
    pending: null,
    levels: 0,
    checkpoint: { step: 0, route: [], carry: structuredClone(carry), levels: 0 },
    bloodstain: null,
    deaths: 0,
  };
  c.doors = doorsFor(c);
  return c;
}

export const pathOf = (c: Campaign): PathDef => PATHS[c.path];
export const isFinalStep = (c: Campaign): boolean => pathOf(c).steps[c.step] === 'final';

function rewardPool(c: Campaign): Reward[] {
  const p = pathOf(c);
  const out: Reward[] = [];
  for (const r of RING_ORDER) {
    if (c.carry.rings.includes(r)) continue;
    // a ring for swapping weapons is useless with one weapon in hand
    if (r === 'twinBlades' && c.carry.weapons.length < 2) continue;
    // healing on a parry needs a weapon that parries
    if (r === 'keeper' && !c.carry.weapons.some((w) => WEAPONS[w].guard === 'parry')) continue;
    out.push({ kind: 'ring', ring: r });
  }
  for (const w of WEAPON_ORDER) if (!c.carry.weapons.includes(w)) out.push({ kind: 'weapon', weapon: w });
  if (c.carry.maxFlasks < 5) out.push({ kind: 'flask' });
  out.push({ kind: 'heart' });
  if (p.candlesAfter.length) out.push({ kind: 'souls', amount: 120 + 40 * c.step });
  return out;
}

/** The doors of the current step. Same seed, same step → same doors. */
export function doorsFor(c: Campaign): Door[] {
  const p = pathOf(c);
  const tier = p.steps[c.step];
  const rand = rng(c.seed * 31 + c.step * 7919 + 17);
  if (c.step < p.fixed.length) return [{ roomId: p.fixed[c.step], reward: firstReward(c, rand) }];
  if (tier === 'final') return [{ roomId: roomsOfTier('final')[0].id, reward: { kind: 'none' } }];
  const played = new Set(c.route);
  let pool = roomsOfTier(tier).filter((r) => !played.has(r.id));
  if (pool.length < p.forkWidth) pool = roomsOfTier(tier);
  const rooms = shuffle(pool, rand).slice(0, p.forkWidth);
  // each door promises a different reward, so the choice is "which fight for which prize"
  const rewards = shuffle(rewardPool(c), rand);
  const kinds = new Set<string>();
  const picked: Reward[] = [];
  for (const r of rewards) {
    if (picked.length >= rooms.length) break;
    if (kinds.has(r.kind) && rewards.length > rooms.length * 2) continue;
    kinds.add(r.kind);
    picked.push(r);
  }
  while (picked.length < rooms.length) picked.push({ kind: 'heart' });
  return rooms.map((r, i) => ({ roomId: r.id, reward: picked[i] }));
}

function firstReward(c: Campaign, rand: () => number): Reward {
  // tutorial rooms: small, safe gifts
  const gifts: Reward[] = [{ kind: 'heart' }, { kind: 'flask' }];
  return c.step === 2 ? { kind: 'heart' } : gifts[Math.floor(rand() * gifts.length)];
}

// ---------------------------------------------------------------- flow

export function chooseDoor(c: Campaign, i: number): Campaign {
  if (c.phase !== 'choose' || !c.doors[i]) return c;
  return { ...c, phase: 'room', current: c.doors[i], entry: structuredClone(c.carry) };
}

/** The room to play for the door taken. */
export function roomState(c: Campaign): GameState {
  if (!c.current) throw new Error('No room chosen');
  const def = roomById(c.current.roomId);
  const stain = c.bloodstain && c.bloodstain.step === c.step && c.bloodstain.roomId === def.id ? c.bloodstain : undefined;
  const p = pathOf(c);
  const reinforce = def.tier ? p.reinforce[def.tier] : undefined;
  return createRoom(def, c.carry, { ...p.mods, reinforce }, stain ? { pos: stain.pos, souls: stain.souls } : undefined);
}

/** The hero left the room through the door. */
export function winRoom(c: Campaign, s: GameState): Campaign {
  if (c.phase !== 'room' || !c.current) return c;
  const carry = carryFrom(s);
  let next: Campaign = { ...c, carry, route: [...c.route, c.current.roomId] };
  // the bloodstain is gone once its step is passed, picked up or not
  if (next.bloodstain?.step === c.step) next.bloodstain = null;
  if (isFinalStep(c)) return { ...next, phase: 'won', current: null };
  next = grant(next, c.current.reward);
  if (next.phase === 'replace') return next;
  return afterRoom(next);
}

function afterRoom(c: Campaign): Campaign {
  const p = pathOf(c);
  if (p.candlesAfter.includes(c.step)) return { ...c, phase: 'candle', current: null, pending: null };
  return advance(c);
}

function advance(c: Campaign): Campaign {
  const n: Campaign = { ...c, step: c.step + 1, current: null, pending: null, phase: 'choose' };
  n.doors = doorsFor(n);
  return n;
}

/** Applies a reward. Rings and weapons with full hands wait for the player's choice. */
function grant(c: Campaign, r: Reward): Campaign {
  const carry = structuredClone(c.carry);
  switch (r.kind) {
    case 'ring':
      if (carry.rings.includes(r.ring)) break;
      if (carry.rings.length >= RING_SLOTS) return { ...c, phase: 'replace', pending: r };
      carry.rings.push(r.ring);
      break;
    case 'weapon':
      if (carry.weapons.includes(r.weapon)) break;
      if (carry.weapons.length >= HERO_BASE.weaponSlots) return { ...c, phase: 'replace', pending: r };
      carry.weapons.push(r.weapon);
      break;
    case 'flask':
      carry.maxFlasks += 1;
      carry.flasks = carry.maxFlasks;
      break;
    case 'heart':
      carry.maxHp += 2;
      carry.hp = Math.min(carry.maxHp, carry.hp + 4);
      break;
    case 'souls':
      carry.souls += r.amount;
      break;
    case 'none':
      break;
  }
  return { ...c, carry };
}

/** Resolves a pending ring/weapon: give up slot `slot`, or -1 to leave the new item. */
export function resolveReplace(c: Campaign, slot: number): Campaign {
  if (c.phase !== 'replace' || !c.pending) return c;
  const carry = structuredClone(c.carry);
  const r = c.pending;
  if (slot >= 0) {
    if (r.kind === 'ring' && slot < carry.rings.length) carry.rings[slot] = r.ring;
    if (r.kind === 'weapon' && slot < carry.weapons.length) carry.weapons[slot] = r.weapon;
  }
  return afterRoom({ ...c, carry, pending: null });
}

// ---------------------------------------------------------------- candles

export type Boon = 'vigor' | 'endurance' | 'flask';

export const BOONS: Record<Boon, { name: string; text: string }> = {
  vigor: { name: 'Стойкость', text: '+2 к здоровью' },
  endurance: { name: 'Выносливость', text: '+1 ◆ (до 8)' },
  flask: { name: 'Фляга', text: '+1 фляга (до 5)' },
};

/** Souls for the next level: 80, 120, 160, … (docs/03, 3.6). */
export const levelCost = (c: Campaign): number => 80 + 40 * c.levels;

export function canBuy(c: Campaign, b: Boon): boolean {
  if (c.phase !== 'candle' || c.carry.souls < levelCost(c)) return false;
  if (b === 'endurance') return c.carry.maxStamina < 8;
  if (b === 'flask') return c.carry.maxFlasks < 5;
  return true;
}

export function buyBoon(c: Campaign, b: Boon): Campaign {
  if (!canBuy(c, b)) return c;
  const carry = structuredClone(c.carry);
  carry.souls -= levelCost(c);
  if (b === 'vigor') {
    carry.maxHp += 2;
    carry.hp += 2;
  } else if (b === 'endurance') carry.maxStamina += 1;
  else {
    carry.maxFlasks += 1;
    carry.flasks += 1;
  }
  return { ...c, carry, levels: c.levels + 1 };
}

/** Resting at the candle: full health and flasks. Lighting it makes it the checkpoint. */
export function restAtCandle(c: Campaign): Campaign {
  const carry = { ...structuredClone(c.carry), hp: c.carry.maxHp, flasks: c.carry.maxFlasks };
  return { ...c, carry };
}

export function leaveCandle(c: Campaign): Campaign {
  if (c.phase !== 'candle') return c;
  const rested = restAtCandle(c);
  const checkpoint = { step: c.step + 1, route: [...rested.route], carry: structuredClone(rested.carry), levels: rested.levels };
  return advance({ ...rested, checkpoint });
}

// ---------------------------------------------------------------- death

/** The hero died in the current room. What happens depends on the path. */
export function loseRoom(c: Campaign, s: GameState): Campaign {
  if (c.phase !== 'room' || !c.current || !c.entry) return c;
  const deaths = c.deaths + 1;
  switch (pathOf(c).death) {
    case 'room': {
      // the pilgrim tries the room again, rested
      const carry = { ...structuredClone(c.entry), hp: c.entry.maxHp, flasks: c.entry.maxFlasks };
      return { ...c, carry, entry: structuredClone(carry), deaths };
    }
    case 'candle': {
      // souls stay where the hero fell; the walk starts again from the last candle
      const souls = s.souls;
      const cp = c.checkpoint;
      const bloodstain = souls > 0 ? { step: c.step, roomId: c.current.roomId, pos: { ...s.hero.pos }, souls } : null;
      const back: Campaign = {
        ...c,
        step: cp.step,
        route: [...cp.route],
        carry: { ...structuredClone(cp.carry), souls: 0 },
        levels: cp.levels,
        phase: 'choose',
        current: null,
        entry: null,
        pending: null,
        bloodstain,
        deaths,
      };
      back.doors = doorsFor(back);
      return back;
    }
    case 'permadeath':
      return { ...c, phase: 'lost', deaths };
  }
}

// ---------------------------------------------------------------- saving

export const SAVE_KEY = 'kingfall.campaign.v1';

export function serialize(c: Campaign): string {
  return JSON.stringify(c);
}

export function deserialize(text: string | null): Campaign | null {
  if (!text) return null;
  try {
    const c = JSON.parse(text) as Campaign;
    if (c.version !== 1 || !PATHS[c.path]) return null;
    return c;
  } catch {
    return null;
  }
}
