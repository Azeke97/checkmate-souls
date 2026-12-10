// A greedy one-ply bot plays every room. It is not smart; if even it can clear a room,
// the room is at least winnable. (A real balance simulator comes at milestone M5.)
import { describe, expect, it } from 'vitest';
import { FINAL_ROOMS, POOL_ROOMS, ROOMS, type RoomDef } from '../src/content/rooms';
import { PATHS } from '../src/core/campaign';
import { applyAction } from '../src/core/engine';
import { attackOptions, moveOptions } from '../src/core/hero';
import { createRoom, newCarry, type Carry, type EnemyMods } from '../src/core/state';
import type { Action, GameState } from '../src/core/types';
import { isInCheck, threatMap } from '../src/core/world';

function actions(s: GameState): Action[] {
  const out: Action[] = [{ type: 'wait' }, { type: 'guard' }];
  for (const to of moveOptions(s)) out.push({ type: 'move', to });
  for (const heavy of [false, true]) for (const o of attackOptions(s, heavy)) out.push({ type: 'attack', heavy, target: o.target });
  if (s.hero.hp <= s.hero.maxHp - s.hero.flaskHeal && s.hero.flasks > 0) out.push({ type: 'flask' });
  return out;
}

function evaluate(s: GameState): number {
  if (s.status === 'dead') return -1e6;
  if (s.status === 'exited') return 1e6;
  let v = s.hero.hp * 12 + s.hero.flasks * 6 + s.hero.stamina * 0.8;
  for (const e of s.enemies) {
    v -= 20 + e.hp * 4;
    const dist = Math.max(Math.abs(e.pos.x - s.hero.pos.x), Math.abs(e.pos.y - s.hero.pos.y));
    // a stunned enemy is an opening: rush it
    v -= e.stun > 0 ? dist * 6 - 6 : dist * 0.6;
  }
  const threats = threatMap(s).get(`${s.hero.pos.x},${s.hero.pos.y}`) ?? [];
  if (isInCheck(s)) v -= 8 * threats.reduce((a, t) => a + t.damage, 0);
  if (s.cleared) {
    // head for the door
    for (let y = 0; y < s.height; y++)
      for (let x = 0; x < s.width; x++)
        if (s.tiles[y][x] === 'door') v -= (Math.abs(x - s.hero.pos.x) + Math.abs(y - s.hero.pos.y)) * 3;
  }
  return v;
}

function successors(s: GameState): GameState[] {
  const out: GameState[] = [];
  const bases: GameState[] = [s];
  const sw = applyAction(s, { type: 'swap' });
  if (!sw.error) bases.push(sw.state);
  for (const base of bases) {
    for (const a of actions(base)) {
      const r = applyAction(base, a);
      if (!r.error) out.push(r.state);
    }
  }
  return out;
}

/** Two-ply lookahead: value of a state = best value reachable with one more hero action. */
function lookahead(s: GameState): number {
  if (s.status !== 'playing') return evaluate(s);
  let best = -Infinity;
  for (const n of successors(s)) best = Math.max(best, evaluate(n));
  return best;
}

export function playRoom(index: number, weapons: ('sword' | 'spear')[]): GameState {
  return playDef(ROOMS[index], { ...newCarry(), weapons });
}

export function playDef(def: RoomDef, carry: Carry, mods?: EnemyMods): GameState {
  let s = createRoom(def, carry, mods);
  for (let turn = 0; turn < 200 && s.status === 'playing'; turn++) {
    let best: GameState | null = null;
    let bestV = -Infinity;
    for (const n of successors(s)) {
      const v = evaluate(n) * 0.3 + lookahead(n);
      if (v > bestV) {
        bestV = v;
        best = n;
      }
    }
    s = best!;
  }
  return s;
}

// Rooms whose solution needs more than two moves of planning: checked by a scripted line instead.
const SCRIPTED: Record<string, Action[]> = {
  // Bait the charge along the bottom wall, sidestep, finish the stunned spearman (x2 damage).
  '1-3': [
    { type: 'wait' },
    { type: 'move', to: { x: 3, y: 5 } },
    { type: 'attack', heavy: false, target: { x: 2, y: 6 } },
  ],
};

describe('scripted solutions', () => {
  it('1-3: the spearman can be beaten without taking damage', () => {
    let s = createRoom(ROOMS.find((r) => r.id === '1-3')!, newCarry());
    for (const a of SCRIPTED['1-3']) {
      const r = applyAction(s, a);
      expect(r.error).toBeUndefined();
      s = r.state;
    }
    expect(s.cleared).toBe(true);
    expect(s.hero.hp).toBe(s.hero.maxHp);
  });
});

describe('every room can be cleared by a simple bot', () => {
  it.each(ROOMS.map((r, i) => [r.id, i] as const).filter(([id]) => !SCRIPTED[id]))('room %s', (_id, i) => {
    const weapons: ('sword' | 'spear')[] = i >= 2 ? ['sword', 'spear'] : ['sword'];
    const s = playRoom(i, weapons);
    expect(s.status, `room ${ROOMS[i].id}: hp ${s.hero.hp}, enemies left ${s.enemies.length}`).toBe('exited');
  });
});

describe('campaign rooms: the bot clears each on the pawn path and on the knight path', () => {
  // every room a campaign can offer, with that path's reinforcements
  const rooms = [...ROOMS.filter((r) => r.tier), ...POOL_ROOMS, ...FINAL_ROOMS];
  it.each(rooms.map((r) => [r.id, r] as const))('room %s', (_id, def) => {
    for (const path of [PATHS.pawn, PATHS.knight]) {
      const carry = { ...newCarry(), hp: path.maxHp, maxHp: path.maxHp, flasks: path.flasks, maxFlasks: path.flasks, weapons: ['sword', 'spear'] as ('sword' | 'spear')[] };
      const s = playDef(def, carry, { ...path.mods, reinforce: def.tier ? path.reinforce[def.tier] : undefined });
      expect(s.status, `${def.id} on ${path.id}: hp ${s.hero.hp}, enemies left ${s.enemies.length}, turn ${s.turn}`).toBe('exited');
    }
  });
});

