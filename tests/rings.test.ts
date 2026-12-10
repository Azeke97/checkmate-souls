import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/core/engine';
import { createRoom, newCarry } from '../src/core/state';
import type { Action, GameState, Intent, RingId } from '../src/core/types';

function room(map: string[], rings: RingId[]): GameState {
  return createRoom({ id: 't', name: 't', hint: '', map }, { ...newCarry(), rings });
}
const act = (s: GameState, a: Action) => {
  const r = applyAction(s, a);
  if (r.error) throw new Error(r.error);
  return r;
};
const P = (x: number, y: number) => ({ x, y });
const melee = (dmg = 2): Intent => ({ attack: 'pawnStrike', kind: 'melee', damage: dmg, order: 1, offsets: [P(0, 1)] });

describe('rings', () => {
  it('butcher: a kill gives back 2 stamina', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '....P'], ['butcher']);
    s.enemies[0].hp = 1;
    s.hero.stamina = 2;
    const r = act(s, { type: 'attack', heavy: false, target: P(2, 1) });
    expect(r.events.some((e) => e.t === 'ring' && e.ring === 'butcher')).toBe(true);
    expect(r.state.hero.stamina).toBe(4); // 2 − 2 + 2 (ring) + 2 (turn)
  });

  it('vengeance: after taking damage the next blow is +2', () => {
    let s = room(['.....', '..P..', '..H..', '.....', '.....'], ['vengeance']);
    s.enemies[0].intent = melee();
    s.enemies[0].hp = 20;
    s.enemies[0].poise = 20;
    s = act(s, { type: 'wait' }).state;
    expect(s.hero.vengeance).toBe(true);
    const r = act(s, { type: 'attack', heavy: false, target: s.enemies[0].pos });
    expect(r.state.enemies[0].hp).toBe(20 - 5);
  });

  it('twin blades: swapping is free and unlimited', () => {
    let s = room(['.....', '.....', '..H..', '.....', '....P'], ['twinBlades']);
    s.hero.weapons = ['sword', 'spear'];
    const st = s.hero.stamina;
    s = act(s, { type: 'swap' }).state;
    s = act(s, { type: 'swap' }).state;
    expect(s.hero.stamina).toBe(st);
  });

  it('keeper: a parry heals 2', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['keeper']);
    s.hero.hp = 5;
    s.enemies[0].intent = melee();
    expect(act(s, { type: 'guard' }).state.hero.hp).toBe(7);
  });

  it('iron will: no knockback, a broken guard does not stun', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['ironWill']);
    s.hero.weapons = ['spear'];
    s.enemies[0].intent = { ...melee(), knockback: 1 };
    s.hero.stamina = 1; // guard costs 1, nothing left to block with
    const r = act(s, { type: 'guard' });
    expect(r.events.some((e) => e.t === 'guardBreak')).toBe(true);
    expect(r.state.hero.stunned).toBe(false);
    expect(r.state.hero.pos).toEqual(P(2, 2));
  });

  it('hunter: +1 against an unhurt enemy only', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....'], ['hunter']);
    s.enemies[0].hp = s.enemies[0].maxHp = 9;
    s.enemies[0].poise = 9;
    const r = act(s, { type: 'attack', heavy: false, target: P(2, 1) });
    expect(r.state.enemies[0].hp).toBe(9 - 4);
  });

  it('patience: waiting heals 1, three times per room', () => {
    let s = room(['.....', '.....', '..H..', '.....', '....P'], ['patience']);
    s.hero.hp = 3;
    for (let i = 0; i < 5; i++) s = act(s, { type: 'wait' }).state;
    expect(s.hero.hp).toBeLessThanOrEqual(6);
    expect(s.hero.patience).toBe(0);
  });

  it('glass: deal +2, take +1', () => {
    let s = room(['.....', '..P..', '..H..', '.....', '.....'], ['glass']);
    s.enemies[0].hp = 20;
    s.enemies[0].poise = 20;
    s.enemies[0].intent = melee(2);
    const r = act(s, { type: 'attack', heavy: false, target: P(2, 1) });
    expect(r.state.enemies[0].hp).toBe(20 - 5);
    expect(r.state.hero.hp).toBe(s.hero.maxHp - 3);
  });
});

describe('captain (elite)', () => {
  it('combo: an orange arc, then a red crush', () => {
    let s = room(['.....', '..K..', '.....', '..H..', '.....'], []);
    const kinds: string[] = [];
    for (let i = 0; i < 6 && kinds.length < 2; i++) {
      const r = applyAction(s, { type: 'wait' });
      s = r.state;
      const k = s.enemies[0]?.intent?.attack;
      if (k && kinds[kinds.length - 1] !== k) kinds.push(k);
    }
    expect(kinds).toEqual(['captainArc', 'captainCrush']);
  });

  it('a parried arc stuns him and breaks the combo', () => {
    let s = room(['.....', '..K..', '..H..', '.....', '.....'], []);
    for (let i = 0; i < 3 && s.enemies[0].intent?.attack !== 'captainArc'; i++) s = act(s, { type: 'wait' }).state;
    expect(s.enemies[0].intent?.attack).toBe('captainArc');
    const r = act(s, { type: 'guard' });
    expect(r.events.some((e) => e.t === 'parry')).toBe(true);
    expect(r.state.enemies[0].stun).toBeGreaterThan(0);
    expect(r.state.enemies[0].attackCount).toBe(0);
  });
});
