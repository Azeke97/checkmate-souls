import { describe, expect, it } from 'vitest';
import { applyAction, previewHeroAction } from '../src/core/engine';
import { attackOptions, moveOptions } from '../src/core/hero';
import { createRoom, newCarry } from '../src/core/state';
import type { Action, GameState, WeaponId } from '../src/core/types';
import { isInCheck, threatMap } from '../src/core/world';

function room(map: string[], weapons: WeaponId[] = ['sword']): GameState {
  return createRoom({ id: 't', name: 'test', hint: '', map }, { ...newCarry(), weapons });
}

function act(s: GameState, a: Action): GameState {
  const r = applyAction(s, a);
  if (r.error) throw new Error(r.error);
  return r.state;
}

describe('stamina and turn structure', () => {
  it('moving costs 1 and the turn regenerates 2 (capped)', () => {
    let s = room(['.....', '.....', '..H..', '.....', '....P']);
    s.hero.stamina = 3;
    s = act(s, { type: 'move', to: { x: 2, y: 1 } });
    expect(s.hero.stamina).toBe(4); // 3 - 1 + 2
    expect(s.turn).toBe(2);
  });

  it('waiting restores 2 extra stamina', () => {
    let s = room(['.....', '..H..', '.....', '.....', '....P']);
    s.hero.stamina = 0;
    s = act(s, { type: 'wait' });
    expect(s.hero.stamina).toBe(4);
  });

  it('cannot move or attack with 0 stamina', () => {
    const s = room(['.....', '..H..', '..P..', '.....', '.....']);
    s.hero.stamina = 0;
    expect(moveOptions(s)).toHaveLength(0);
    expect(attackOptions(s, false)).toHaveLength(0);
    expect(applyAction(s, { type: 'move', to: { x: 1, y: 1 } }).error).toBeTruthy();
  });

  it('weapon swap is free in actions, costs 2 stamina, once per turn', () => {
    let s = room(['.....', '..H..', '.....', '.....', '....P'], ['sword', 'spear']);
    const r = applyAction(s, { type: 'swap' });
    expect(r.error).toBeUndefined();
    s = r.state;
    expect(s.hero.weapons[s.hero.active]).toBe('spear');
    expect(s.hero.stamina).toBe(4);
    expect(s.turn).toBe(1); // turn did not end
    expect(applyAction(s, { type: 'swap' }).error).toBeTruthy();
  });

  it('flask heals and is consumed', () => {
    let s = room(['.....', '..H..', '.....', '.....', '....P']);
    s.hero.hp = 3;
    s = act(s, { type: 'flask' });
    expect(s.hero.hp).toBe(7);
    expect(s.hero.flasks).toBe(2);
  });
});

describe('movement patterns', () => {
  it('sword moves like a king', () => {
    const s = room(['.....', '.....', '..H..', '.....', '....P']);
    expect(moveOptions(s)).toHaveLength(8);
  });

  it('spear moves like a rook up to 3, blocked by pieces and walls', () => {
    const s = room(['..#....', '.......', '.......', '..H..P.', '.......', '.......', '.......'], ['spear']);
    const moves = moveOptions(s);
    // up: (2,2),(2,1) then wall; right: (3,3),(4,3) then pawn; down: 3; left: 2
    expect(moves).toHaveLength(2 + 2 + 3 + 2);
  });

  it('the hero never walks into a pit or a locked door', () => {
    const s = room(['..D..', '.OOO.', '.OHO.', '.OOO.', '....P']);
    expect(moveOptions(s)).toHaveLength(0);
  });
});

describe('attacks, shields, poise and stun', () => {
  it('sword light deals 3', () => {
    let s = room(['.....', '..P..', '..H..', '.....', '.....']);
    s = act(s, { type: 'attack', heavy: false, target: { x: 2, y: 1 } });
    expect(s.enemies[0].hp).toBe(1);
  });

  it('shield caps light attacks at 1 but not heavy ones', () => {
    let s = room(['.....', '..S..', '..H..', '.....', '.....']);
    s = act(s, { type: 'attack', heavy: false, target: { x: 2, y: 1 } });
    expect(s.enemies[0].hp).toBe(4);
    s.hero.stamina = 6;
    s.enemies[0].intent = null;
    s = act(s, { type: 'attack', heavy: true, target: { x: 2, y: 1 } });
    expect(s.enemies[0].hp).toBe(1);
  });

  it('breaking poise stuns, cancels the intent, and the next hit is doubled', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......']);
    s = act(s, { type: 'wait' }); // pawn telegraphs at the hero (diagonal)
    const pawn = () => s.enemies[0];
    expect(pawn().intent).not.toBeNull();
    pawn().hp = 20;
    pawn().maxHp = 20;
    s = act(s, { type: 'attack', heavy: true, target: { x: 3, y: 2 } }); // poise 2 -> 0
    expect(pawn().stun).toBeGreaterThan(0);
    expect(pawn().intent).toBeNull();
    expect(s.hero.hp).toBe(10); // the cancelled attack never landed
    const before = pawn().hp;
    s = act(s, { type: 'attack', heavy: false, target: { x: 3, y: 2 } });
    expect(before - pawn().hp).toBe(6);
  });
});

describe('enemy intents', () => {
  it('a pawn cannot hit the cell straight in front of it', () => {
    // walls stop the pawn from stepping aside, so it stays straight in front of the hero
    let s = room(['.....', '.#P#.', '..H..', '.....', '.....']);
    s = act(s, { type: 'wait' });
    expect(s.enemies[0].pos).toEqual({ x: 2, y: 1 });
    expect(isInCheck(s)).toBe(false);
  });

  it('intents are committed: stepping out of the telegraph avoids the hit', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......']);
    s = act(s, { type: 'wait' });
    expect(isInCheck(s)).toBe(true);
    s = act(s, { type: 'move', to: { x: 2, y: 4 } });
    expect(s.hero.hp).toBe(10);
  });

  it('standing in the telegraph costs HP', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......']);
    s = act(s, { type: 'wait' });
    s = act(s, { type: 'wait' });
    expect(s.hero.hp).toBe(8);
  });

  it('red (crush) attacks ignore guard', () => {
    let s = room(['L....', '.....', '.....', '.....', 'H....']);
    s = act(s, { type: 'wait' });
    expect(s.enemies[0].intent?.kind).toBe('crush');
    s = act(s, { type: 'guard' });
    expect(s.hero.hp).toBe(7);
  });

  it('a charging spearman that hits a wall stuns itself', () => {
    let s = room(['L....', '.....', '.....', '.....', 'H....']);
    s = act(s, { type: 'wait' });
    s = act(s, { type: 'move', to: { x: 1, y: 4 } });
    const sp = s.enemies[0];
    expect(sp.pos).toEqual({ x: 0, y: 4 });
    expect(sp.stun).toBeGreaterThan(0);
    expect(s.hero.hp).toBe(10);
  });

  it('enemies hurt each other (friendly fire)', () => {
    let s = room(['L....', '.....', '.....', '.....', 'H....']);
    s = act(s, { type: 'wait' }); // spearman aims down column 0
    s.enemies.push({ ...structuredClone(s.enemies[0]), id: 99, kind: 'pawn', pos: { x: 0, y: 2 }, intent: null, hp: 4, maxHp: 4 });
    s = act(s, { type: 'move', to: { x: 1, y: 4 } });
    const pawn = s.enemies.find((e) => e.id === 99);
    expect(pawn?.hp).toBe(1);
  });
});

describe('guard: block and parry', () => {
  it('sword parries a melee attack and stuns the attacker', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......']);
    s = act(s, { type: 'wait' });
    s = act(s, { type: 'guard' });
    expect(s.hero.hp).toBe(10);
    expect(s.enemies[0].stun).toBeGreaterThan(0);
  });

  it('spear blocks 50% and costs 1 stamina per block', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......'], ['spear']);
    s = act(s, { type: 'wait' });
    s.hero.stamina = 3;
    s = act(s, { type: 'guard' }); // 3 - 1 guard - 1 block + 2 regen
    expect(s.hero.hp).toBe(9);
    expect(s.hero.stamina).toBe(3);
  });

  it('blocking with no stamina breaks the guard and stuns the hero', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......'], ['spear']);
    s = act(s, { type: 'wait' });
    s.hero.stamina = 1;
    s = act(s, { type: 'guard' });
    expect(s.hero.hp).toBe(8);
    expect(s.hero.stunned).toBe(true);
    expect(applyAction(s, { type: 'move', to: { x: 1, y: 3 } }).error).toBeTruthy();
    s = act(s, { type: 'wait' });
    expect(s.hero.stunned).toBe(false);
  });

  it('crossbow bolts are blocked, not parried', () => {
    let s = room(['A......', '.......', '.......', '.......', '.......', '.......', '......H']);
    s = act(s, { type: 'wait' });
    expect(s.enemies[0].intent?.kind).toBe('projectile');
    s = act(s, { type: 'guard' });
    expect(s.hero.hp).toBe(9);
    expect(s.enemies[0].stun).toBe(0);
  });
});

describe('knockback and pits', () => {
  it('spear lunge moves, strikes and knocks the enemy into a pit', () => {
    let s = room(['..O..', '..P..', '.....', '..H..', '.....'], ['spear']);
    const opts = attackOptions(s, true);
    const up = opts.find((o) => o.dir.y === -1)!;
    expect(up.moveTo).toEqual({ x: 2, y: 2 });
    s = act(s, { type: 'attack', heavy: true, target: up.target });
    expect(s.enemies).toHaveLength(0);
    expect(s.souls).toBe(15);
    expect(s.cleared).toBe(true);
  });

  it('knockback into a wall deals +1', () => {
    const s0 = room(['..#..', '..P..', '..H..', '.....', '.....'], ['spear']);
    s0.enemies[0].hp = s0.enemies[0].maxHp = 10;
    const r = applyAction(s0, { type: 'attack', heavy: true, target: { x: 2, y: 1 } });
    expect(r.events.some((e) => e.t === 'collide')).toBe(true);
    expect(r.state.enemies[0].hp).toBe(10 - 4 - 1);
  });

  it('a shield bash can push the hero into a pit: -4 HP and back to the entry', () => {
    let s = room(['.....', '..S..', '..H..', '..O..', '.....']);
    s.enemies[0].attackCount = 2; // next attack is the bash
    s.hero.entry = { x: 0, y: 4 };
    s = act(s, { type: 'wait' });
    expect(s.enemies[0].intent?.attack).toBe('shieldBash');
    s = act(s, { type: 'wait' });
    expect(s.hero.hp).toBe(10 - 1 - 4);
    expect(s.hero.pos).toEqual({ x: 0, y: 4 });
  });
});

describe('room flow', () => {
  it('doors open when the room is cleared and stepping on one exits', () => {
    let s = room(['..D..', '..P..', '..H..', '.....', '.....']);
    expect(moveOptions(s).some((p) => p.x === 2 && p.y === 0)).toBe(false);
    s.enemies[0].hp = 1;
    s = act(s, { type: 'attack', heavy: false, target: { x: 2, y: 1 } });
    expect(s.cleared).toBe(true);
    s = act(s, { type: 'move', to: { x: 2, y: 1 } });
    s = act(s, { type: 'move', to: { x: 2, y: 0 } });
    expect(s.status).toBe('exited');
  });

  it('picking up the spear adds it to the weapons', () => {
    let s = room(['....P', '.....', 'W.H..']);
    s = act(s, { type: 'move', to: { x: 1, y: 2 } });
    s = act(s, { type: 'move', to: { x: 0, y: 2 } });
    expect(s.hero.weapons).toEqual(['sword', 'spear']);
  });

  it('preview does not run the enemy phase and does not mutate the state', () => {
    const s = room(['.....', '..P..', '..H..', '.....', '.....']);
    const snapshot = JSON.stringify(s);
    const r = previewHeroAction(s, { type: 'attack', heavy: false, target: { x: 2, y: 1 } });
    expect(r.state.enemies[0].hp).toBe(1);
    expect(r.state.turn).toBe(1);
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('threat map lists the order and damage of each telegraph', () => {
    let s = room(['.......', '.......', '...P...', '..H....', '.......', '.......', '.......']);
    s = act(s, { type: 'wait' });
    const t = threatMap(s).get('2,3');
    expect(t?.[0]).toMatchObject({ damage: 2, kind: 'melee', order: 1 });
  });
});
