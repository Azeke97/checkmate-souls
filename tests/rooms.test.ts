import { describe, expect, it } from 'vitest';
import { ROOMS } from '../src/content/rooms';
import { applyAction } from '../src/core/engine';
import { attackOptions, moveOptions } from '../src/core/hero';
import { createRoom } from '../src/core/state';
import type { Action, GameState } from '../src/core/types';
import { HERO_ID } from '../src/core/types';

/** Small deterministic PRNG for the fuzz test (the game itself has no randomness). */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function legalActions(s: GameState): Action[] {
  const out: Action[] = [{ type: 'wait' }, { type: 'guard' }];
  for (const to of moveOptions(s)) out.push({ type: 'move', to });
  for (const heavy of [false, true]) for (const o of attackOptions(s, heavy)) out.push({ type: 'attack', heavy, target: o.target });
  if (s.hero.hp < s.hero.maxHp && s.hero.flasks > 0) out.push({ type: 'flask' });
  if (s.hero.weapons.length > 1) out.push({ type: 'swap' });
  return out;
}

function checkInvariants(s: GameState) {
  const cells = new Set<string>([`${s.hero.pos.x},${s.hero.pos.y}`]);
  for (const e of s.enemies) {
    const k = `${e.pos.x},${e.pos.y}`;
    expect(cells.has(k), `two pieces on ${k}`).toBe(false);
    cells.add(k);
    expect(s.tiles[e.pos.y][e.pos.x]).toBe('floor');
    expect(e.hp).toBeGreaterThan(0);
    expect(e.hp).toBeLessThanOrEqual(e.maxHp);
  }
  expect(s.hero.hp).toBeGreaterThanOrEqual(0);
  expect(s.hero.hp).toBeLessThanOrEqual(s.hero.maxHp);
  expect(s.hero.stamina).toBeGreaterThanOrEqual(0);
  expect(s.hero.stamina).toBeLessThanOrEqual(s.hero.maxStamina);
}

describe('room data', () => {
  it.each(ROOMS.map((r) => [r.id, r] as const))('room %s parses and has a door, a hero and enemies', (_id, def) => {
    const s = createRoom(def);
    expect(s.tiles.flat()).toContain('door');
    expect(s.enemies.length).toBeGreaterThan(0);
    expect(s.width).toBeLessThanOrEqual(7);
    expect(s.height).toBeLessThanOrEqual(9);
  });
});

describe('fuzz: random play never breaks the rules', () => {
  it.each(ROOMS.map((r) => [r.id, r] as const))('room %s', (_id, def) => {
    for (let seed = 1; seed <= 40; seed++) {
      const rand = rng(seed * 7919);
      let s = createRoom(def, {
        hp: 10, maxHp: 10, maxStamina: 6, flasks: 3, maxFlasks: 3, flaskHeal: 4, weapons: ['sword', 'spear'], active: 0, souls: 0, rings: [],
      });
      for (let turn = 0; turn < 120 && s.status === 'playing'; turn++) {
        const options = legalActions(s);
        // bias towards attacking so rooms actually get cleared
        const attacks = options.filter((a) => a.type === 'attack');
        const pick = attacks.length && rand() < 0.6 ? attacks[Math.floor(rand() * attacks.length)] : options[Math.floor(rand() * options.length)];
        const r = applyAction(s, pick);
        if (r.error) continue; // e.g. guard with 0 stamina
        for (const e of r.events) if (e.t === 'damage' && e.id === HERO_ID) expect(e.amount).toBeGreaterThanOrEqual(0);
        s = r.state;
        checkInvariants(s);
      }
    }
  });
});

describe('determinism', () => {
  it('the same actions always give the same state', () => {
    const run = () => {
      let s = createRoom(ROOMS[3]);
      const rand = rng(42);
      for (let i = 0; i < 60 && s.status === 'playing'; i++) {
        const opts = legalActions(s);
        const r = applyAction(s, opts[Math.floor(rand() * opts.length)]);
        if (!r.error) s = r.state;
      }
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });
});
