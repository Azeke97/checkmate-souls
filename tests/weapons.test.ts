import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/core/engine';
import { attackOptions, moveOptions } from '../src/core/hero';
import { createRoom, newCarry } from '../src/core/state';
import type { Action, GameEvent, GameState, Intent, WeaponId } from '../src/core/types';

function room(map: string[], weapons: WeaponId[]): GameState {
  return createRoom({ id: 't', name: 'test', hint: '', map }, { ...newCarry(), weapons });
}
function step(s: GameState, a: Action): { s: GameState; ev: GameEvent[] } {
  const r = applyAction(s, a);
  if (r.error) throw new Error(r.error);
  return { s: r.state, ev: r.events };
}
const P = (x: number, y: number) => ({ x, y });
const sorted = (ps: { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).sort();
/** A melee intent aimed at the given relative cells. */
const melee = (offsets: { x: number; y: number }[], damage = 2): Intent => ({ attack: 'pawnStrike', kind: 'melee', damage, order: 1, offsets });

describe('daggers (knight)', () => {
  it('leap like a knight, over pieces and walls', () => {
    const s = room(['.....', '.###.', '.#H#.', '.###.', '....P'], ['daggers']);
    expect(sorted(moveOptions(s))).toEqual(sorted([P(1, 0), P(3, 0), P(0, 1), P(4, 1), P(0, 3), P(4, 3), P(1, 4), P(3, 4)]));
  });

  it('light cut costs 1 and lands in the back (×2) when the enemy is not aiming at the hero', () => {
    let s = room(['.....', '..P..', '..H..', '.....', '.....'], ['daggers']);
    s.enemies[0].hp = 9;
    s.enemies[0].intent = melee([P(1, 1)]); // aims at (3,2), not at the hero
    const st = s.hero.stamina;
    const r = step(s, { type: 'attack', heavy: false, target: P(2, 1) });
    expect(r.ev.some((e) => e.t === 'backstab')).toBe(true);
    expect(r.s.enemies[0].hp).toBe(9 - 4);
    expect(r.s.hero.stamina).toBe(Math.min(6, st - 1 + 2));
    s = r.s;
  });

  it('no backstab against an enemy that is aiming at the hero', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['daggers']);
    s.enemies[0].hp = 9;
    s.enemies[0].intent = melee([P(0, 1)]);
    const r = step(s, { type: 'attack', heavy: false, target: P(2, 1) });
    expect(r.ev.some((e) => e.t === 'backstab')).toBe(false);
    expect(r.s.enemies[0].hp).toBe(7);
  });

  it('the dance: leap and cut every enemy around the landing cell', () => {
    const s = room(['.......', '..P.P..', '.......', '.......', '..H....'], ['daggers']);
    for (const e of s.enemies) e.hp = 9;
    // landing on (3,2): both pawns at (2,1) and (4,1) are next to it
    const opt = attackOptions(s, true).find((o) => o.target.x === 3 && o.target.y === 2);
    expect(opt).toBeTruthy();
    const r = step(s, { type: 'attack', heavy: true, target: P(3, 2) });
    expect(r.s.hero.pos).toEqual(P(3, 2));
    expect(r.s.enemies.map((e) => e.hp)).toEqual([5, 5]); // 2 × backstab each
  });

  it('feint guard costs 2 and makes the first blow miss, even a red one', () => {
    let s = room(['.....', '..P..', '..H..', '.....', '.....'], ['daggers']);
    s.enemies[0].intent = { ...melee([P(0, 1)], 3), kind: 'crush' };
    const st = s.hero.stamina;
    const r = step(s, { type: 'guard' });
    s = r.s;
    expect(r.ev.some((e) => e.t === 'feint')).toBe(true);
    expect(s.hero.hp).toBe(s.hero.maxHp);
    expect(s.hero.stamina).toBe(Math.min(6, st - 2 + 2));
  });
});

describe('scythe (bishop)', () => {
  it('moves diagonally up to 2, not through pieces', () => {
    const s = room(['.....', '.P...', '..H..', '.....', '.....'], ['scythe']);
    expect(sorted(moveOptions(s))).toEqual(sorted([P(3, 1), P(4, 0), P(3, 3), P(4, 4), P(1, 3), P(0, 4)]));
  });

  it('light swing hits all four diagonals and makes them bleed', () => {
    const s = room(['.....', '.P.P.', '..H..', '.P...', '.....'], ['scythe']);
    for (const e of s.enemies) e.hp = 9;
    const r = step(s, { type: 'attack', heavy: false, target: P(1, 1) });
    expect(r.s.enemies.map((e) => e.hp)).toEqual([7, 7, 7]);
    expect(r.s.enemies.every((e) => e.bleed === 1)).toBe(true);
  });

  it('the third bleed charge bursts for 4', () => {
    const s = room(['.....', '.P...', '..H..', '.....', '....P'], ['scythe']);
    s.enemies[0].hp = 20;
    s.enemies[0].poise = 99;
    s.enemies[0].bleed = 2;
    const r = step(s, { type: 'attack', heavy: false, target: P(1, 1) });
    expect(r.ev.some((e) => e.t === 'bleedBurst')).toBe(true);
    expect(r.s.enemies[0].hp).toBe(20 - 2 - 4);
    expect(r.s.enemies[0].bleed).toBe(0);
  });

  it('reaping guard: an enemy striking point-blank starts to bleed', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['scythe']);
    s.enemies[0].intent = melee([P(0, 1)]);
    const r = step(s, { type: 'guard' });
    expect(r.s.enemies[0].bleed).toBe(1);
    expect(r.s.hero.hp).toBe(r.s.hero.maxHp - 1); // 2 − ceil(2 × 0.5)
  });
});

describe('hammer', () => {
  it('moves one cell orthogonally', () => {
    const s = room(['.....', '.....', '..H..', '.....', '....P'], ['hammer']);
    expect(sorted(moveOptions(s))).toEqual(sorted([P(2, 1), P(3, 2), P(2, 3), P(1, 2)]));
  });

  it('light blow goes through a shield, breaks poise and knocks back', () => {
    const s = room(['.....', '.....', '..S..', '..H..', '.....'], ['hammer']);
    s.enemies[0].hp = 9;
    const r = step(s, { type: 'attack', heavy: false, target: P(2, 2) });
    expect(r.s.enemies[0].hp).toBe(4);
    expect(r.ev.some((e) => e.t === 'push' && e.to.x === 2 && e.to.y === 1)).toBe(true);
  });

  it('heavy slam hits all four sides and pushes each away', () => {
    const s = room(['.....', '..P..', '.PHP.', '.....', '.....'], ['hammer']);
    for (const e of s.enemies) {
      e.hp = 9;
      e.poise = 9;
    }
    const r = step(s, { type: 'attack', heavy: true, target: P(2, 1) });
    expect(r.s.enemies.every((e) => e.hp <= 5)).toBe(true);
    const pushed = r.ev.flatMap((e) => (e.t === 'push' ? [e.to] : []));
    expect(sorted(pushed)).toEqual(sorted([P(2, 0), P(0, 2), P(4, 2)]));
  });

  it('breaks a cracked wall and opens the way', () => {
    const s = room(['..P..', '.....', '..%..', '..H..', '.....'], ['hammer']);
    expect(moveOptions(s).some((p) => p.x === 2 && p.y === 2)).toBe(false);
    const r = step(s, { type: 'attack', heavy: false, target: P(2, 2) });
    expect(r.ev.some((e) => e.t === 'crackBroken')).toBe(true);
    expect(r.s.tiles[2][2]).toBe('floor');
  });

  it('stance guard: blocks 75% and cannot be knocked back', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['hammer']);
    s.enemies[0].intent = { ...melee([P(0, 1)], 4), knockback: 1 };
    const r = step(s, { type: 'guard' });
    expect(r.s.hero.hp).toBe(r.s.hero.maxHp - 1); // 4 − ceil(4 × 0.75)
    expect(r.s.hero.pos).toEqual(P(2, 2));
  });
});

describe('carrying two weapons', () => {
  it('a third weapon replaces the one in hand, which is left on the floor', () => {
    const s = room(['.....', '..m..', '..H..', '.....', '....P'], ['sword', 'spear']);
    const r = step(s, { type: 'move', to: P(2, 1) });
    expect(r.s.hero.weapons).toEqual(['hammer', 'spear']);
    expect(r.s.pickups).toEqual([{ pos: P(2, 1), item: 'sword' }]);
  });

  it('with a free hand the new weapon is added, not equipped', () => {
    const s = room(['.....', '..d..', '..H..', '.....', '....P'], ['sword']);
    const r = step(s, { type: 'move', to: P(2, 1) });
    expect(r.s.hero.weapons).toEqual(['sword', 'daggers']);
    expect(r.s.hero.active).toBe(0);
  });
});

describe('test rooms', () => {
  it('Арсенал parses with the three new weapons and a cracked wall', async () => {
    const { TEST_ROOMS } = await import('../src/content/rooms');
    const s = createRoom(TEST_ROOMS[0], { ...newCarry(), weapons: ['sword'] });
    expect(s.pickups.map((p) => p.item).sort()).toEqual(['daggers', 'hammer', 'scythe']);
    expect(s.tiles.flat().filter((t) => t === 'crack').length).toBeGreaterThan(0);
    expect(s.height).toBeLessThanOrEqual(9);
  });
});
