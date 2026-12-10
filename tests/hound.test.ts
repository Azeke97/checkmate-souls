import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/core/engine';
import { createRoom, newCarry } from '../src/core/state';
import type { Action, GameEvent, GameState } from '../src/core/types';

function room(map: string[]): GameState {
  return createRoom({ id: 't', name: 'test', hint: '', map }, { ...newCarry(), weapons: ['sword'] });
}
function step(s: GameState, a: Action): { s: GameState; ev: GameEvent[] } {
  const r = applyAction(s, a);
  if (r.error) throw new Error(r.error);
  return { s: r.state, ev: r.events };
}
/** Wait until the hound has declared its leap. */
function untilLeapDeclared(s: GameState): GameState {
  for (let i = 0; i < 4; i++) {
    if (s.enemies[0]?.intent?.attack === 'leap') return s;
    s = step(s, { type: 'wait' }).s;
  }
  throw new Error('hound never declared a leap');
}

const MAP = ['.......', '.......', '.......', '.......', '.......', '.......', '...H...'];
const withHound = (x: number, y: number) => {
  const m = MAP.map((r) => r.split(''));
  m[y][x] = 'G';
  return room(m.map((r) => r.join('')));
};

describe('hound: leap like a knight, bite and spring back', () => {
  it('declares from knight distance, never needs to stand next to the hero', () => {
    const s = untilLeapDeclared(withHound(2, 4));
    const e = s.enemies[0];
    const dx = Math.abs(s.hero.pos.x - e.pos.x);
    const dy = Math.abs(s.hero.pos.y - e.pos.y);
    expect([dx, dy].sort()).toEqual([1, 2]);
  });

  it('bites the hero who stays and returns to where it leapt from', () => {
    let s = untilLeapDeclared(withHound(2, 4));
    const from = { ...s.enemies[0].pos };
    const hp = s.hero.hp;
    const r = step(s, { type: 'wait' });
    s = r.s;
    expect(r.ev.some((e) => e.t === 'leap' && !e.landed)).toBe(true);
    expect(s.hero.hp).toBe(hp - 2);
    expect(s.enemies[0].pos).toEqual(from);
    expect(s.enemies[0].intent).toBeNull(); // resting after the leap
  });

  it('a dodged leap lands on the empty cell and leaves the hound stunned and exposed', () => {
    let s = untilLeapDeclared(withHound(2, 4));
    const target = { ...s.hero.pos };
    const away = { x: s.hero.pos.x + 1, y: s.hero.pos.y };
    const r = step(s, { type: 'move', to: away });
    s = r.s;
    expect(r.ev.some((e) => e.t === 'leap' && e.landed)).toBe(true);
    expect(s.enemies[0].pos).toEqual(target);
    expect(s.enemies[0].stun).toBeGreaterThan(0);
    expect(s.enemies[0].critReady).toBe(true);
    // a single sword hit (2 × 2 crit) kills a 4 hp hound
    const k = step(s, { type: 'attack', heavy: false, target });
    expect(k.s.enemies).toHaveLength(0);
  });

  it('has 4 hp: an ordinary sword hit does not kill it', () => {
    let s = withHound(3, 5);
    expect(s.enemies[0].hp).toBe(4);
    const r = step(s, { type: 'attack', heavy: false, target: { x: 3, y: 5 } });
    expect(r.s.enemies[0]?.hp ?? 0).toBeGreaterThan(0);
  });
});

describe('hound pack', () => {
  it('never leaps onto another monster', () => {
    // two hounds aimed at the same cell; the hero dodges; the second must not bite the first
    let s = room(['.......', '.......', '.......', '.......', '..G.G..', '.......', '...H...']);
    for (let i = 0; i < 4 && !s.enemies.every((e) => e.intent?.attack === 'leap'); i++) s = applyAction(s, { type: 'wait' }).state;
    expect(s.enemies.every((e) => e.intent?.attack === 'leap')).toBe(true);
    const r = applyAction(s, { type: 'move', to: { x: 4, y: 6 } });
    expect(r.state.enemies).toHaveLength(2);
    expect(r.state.enemies.every((e) => e.hp === e.maxHp)).toBe(true);
  });
});
