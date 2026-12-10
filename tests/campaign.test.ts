import { describe, expect, it } from 'vitest';
import { RING_SLOTS } from '../src/content/rings';
import { roomById } from '../src/content/rooms';
import {
  buyBoon,
  chooseDoor,
  deserialize,
  doorsFor,
  leaveCandle,
  levelCost,
  loseRoom,
  newCampaign,
  PATHS,
  resolveReplace,
  roomState,
  serialize,
  winRoom,
  type Campaign,
} from '../src/core/campaign';
import { applyAction } from '../src/core/engine';
import { createRoom, newCarry } from '../src/core/state';
import type { GameState } from '../src/core/types';

/** Pretend the hero cleared the room and walked out, keeping `hp` and `souls`. */
function cleared(c: Campaign, patch: Partial<{ hp: number; souls: number }> = {}): GameState {
  const s = roomState(c);
  s.enemies = [];
  s.cleared = true;
  s.status = 'exited';
  if (patch.hp !== undefined) s.hero.hp = patch.hp;
  if (patch.souls !== undefined) s.souls = patch.souls;
  return s;
}

function playThrough(c: Campaign, pick = 0): Campaign {
  for (let guard = 0; guard < 40 && c.phase !== 'won'; guard++) {
    if (c.phase === 'choose') c = chooseDoor(c, pick % c.doors.length);
    else if (c.phase === 'room') c = winRoom(c, cleared(c));
    else if (c.phase === 'replace') c = resolveReplace(c, 0);
    else if (c.phase === 'candle') c = leaveCandle(c);
  }
  return c;
}

describe('paths', () => {
  it('have 10, 7 and 5 rooms and end with the guardian', () => {
    expect(PATHS.pawn.steps).toHaveLength(10);
    expect(PATHS.knight.steps).toHaveLength(7);
    expect(PATHS.gambit.steps).toHaveLength(5);
    for (const p of Object.values(PATHS)) expect(p.steps[p.steps.length - 1]).toBe('final');
  });

  it('every path can be walked to the end', () => {
    for (const id of ['pawn', 'knight', 'gambit'] as const) {
      const c = playThrough(newCampaign(id, 42, 'sword'));
      expect(c.phase).toBe('won');
      expect(c.route).toHaveLength(PATHS[id].steps.length);
      expect(c.route[c.route.length - 1]).toBe('f-gate');
    }
  });

  it('the pawn path starts with the three tutorial rooms, one door each', () => {
    let c = newCampaign('pawn', 1);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      expect(c.doors).toHaveLength(1);
      seen.push(c.doors[0].roomId);
      c = chooseDoor(c, 0);
      c = winRoom(c, cleared(c));
      if (c.phase === 'candle') c = leaveCandle(c);
    }
    expect(seen).toEqual(['1-2', '1-3', '1-6a']);
    expect(c.doors).toHaveLength(2);
  });

  it('forks offer different rooms with rewards, and the same seed gives the same doors', () => {
    const a = newCampaign('gambit', 7);
    const b = newCampaign('gambit', 7);
    expect(a.doors).toEqual(b.doors);
    expect(a.doors).toHaveLength(3);
    expect(new Set(a.doors.map((d) => d.roomId)).size).toBe(3);
    for (const d of a.doors) expect(roomById(d.roomId).tier).toBe(2);
  });

  it('gambit enemies are tougher and get reinforcements', () => {
    let c = newCampaign('gambit', 3);
    c = chooseDoor(c, 0);
    const s = roomState(c);
    const plain = createRoom(roomById(c.current!.roomId), newCarry());
    expect(s.enemies[0].maxHp).toBe(plain.enemies[0].maxHp + 1);
    expect(s.reinforce?.kinds.length).toBeGreaterThan(0);
    expect(plain.reinforce).toBeUndefined();
  });
});

describe('rewards', () => {
  it('a ring with free slots is worn at once; with full hands the player chooses', () => {
    let c = newCampaign('knight', 5);
    c.carry.rings = ['butcher', 'keeper'];
    expect(RING_SLOTS).toBe(2);
    c = chooseDoor(c, 0);
    c.current = { roomId: c.current!.roomId, reward: { kind: 'ring', ring: 'glass' } };
    c = winRoom(c, cleared(c));
    expect(c.phase).toBe('replace');
    c = resolveReplace(c, 1);
    expect(c.carry.rings).toEqual(['butcher', 'glass']);
  });

  it('heart adds 2 max health and heals', () => {
    let c = newCampaign('pawn', 5);
    c = chooseDoor(c, 0);
    c.current = { roomId: c.current!.roomId, reward: { kind: 'heart' } };
    c = winRoom(c, cleared(c, { hp: 5 }));
    expect(c.carry.maxHp).toBe(14);
    expect(c.carry.hp).toBe(9);
  });
});

describe('candles and death', () => {
  it('candle: rest restores health and flasks, souls buy levels at rising cost', () => {
    let c = newCampaign('knight', 9);
    for (let i = 0; i < 3; i++) {
      c = chooseDoor(c, 0);
      c = winRoom(c, cleared(c, { hp: 4, souls: 300 }));
      if (c.phase === 'replace') c = resolveReplace(c, -1);
    }
    expect(c.phase).toBe('candle');
    const souls = c.carry.souls;
    expect(levelCost(c)).toBe(80);
    c = buyBoon(c, 'vigor');
    expect(c.carry.souls).toBe(souls - 80);
    expect(levelCost(c)).toBe(120);
    c = leaveCandle(c);
    expect(c.carry.hp).toBe(c.carry.maxHp);
    expect(c.checkpoint.step).toBe(3);
  });

  it('pawn path: a death replays the same room, rested', () => {
    let c = newCampaign('pawn', 2);
    c = chooseDoor(c, 0);
    const s = roomState(c);
    s.status = 'dead';
    s.hero.hp = 0;
    c = loseRoom(c, s);
    expect(c.phase).toBe('room');
    expect(c.carry.hp).toBe(12);
  });

  it('knight path: a death returns to the candle and leaves the souls on the floor', () => {
    let c = newCampaign('knight', 4);
    c = chooseDoor(c, 0);
    c = winRoom(c, cleared(c, { souls: 90 }));
    if (c.phase === 'replace') c = resolveReplace(c, -1);
    c = chooseDoor(c, 0);
    const where = c.current!.roomId;
    const s = roomState(c);
    s.status = 'dead';
    s.souls = 90;
    c = loseRoom(c, s);
    expect(c.step).toBe(0);
    expect(c.carry.souls).toBe(0);
    expect(c.bloodstain).toMatchObject({ step: 1, roomId: where, souls: 90 });
    // walking the same way again, the stain is in that room
    c = chooseDoor(c, 0);
    c = winRoom(c, cleared(c));
    if (c.phase === 'replace') c = resolveReplace(c, -1);
    c = chooseDoor(c, 0);
    expect(roomState(c).bloodstain?.souls).toBe(90);
  });

  it('gambit: a death ends the run', () => {
    let c = newCampaign('gambit', 4);
    c = chooseDoor(c, 0);
    const s = roomState(c);
    s.status = 'dead';
    expect(loseRoom(c, s).phase).toBe('lost');
  });

  it('saves and loads', () => {
    const c = chooseDoor(newCampaign('knight', 11, 'hammer'), 1);
    expect(deserialize(serialize(c))).toEqual(c);
    expect(deserialize('garbage')).toBeNull();
    expect(doorsFor(c)).toEqual(newCampaign('knight', 11, 'hammer').doors);
  });
});

describe('reinforcements', () => {
  it('the cell is shown two turns ahead, then an enemy steps in', () => {
    let s = createRoom(roomById('1-2'), newCarry(), { hp: 0, poise: 0, reinforce: { every: 3, kinds: ['pawn'] } });
    expect(s.cleared).toBe(false);
    const n0 = s.enemies.length;
    let summoned = false;
    for (let i = 0; i < 4 && s.enemies.length === n0; i++) {
      const r = applyAction(s, { type: 'wait' });
      if (r.events.some((e) => e.t === 'summon')) summoned = true;
      s = r.state;
    }
    expect(summoned).toBe(true);
    expect(s.enemies.length).toBe(n0 + 1);
  });

  it('the door opens only when the reinforcements are beaten too', () => {
    const s = createRoom(
      { id: 't', name: 't', hint: '', map: ['..D..', '.....', '..P..', '..H..'] },
      newCarry(),
      { hp: 0, poise: 0, reinforce: { every: 5, kinds: ['pawn'] } },
    );
    s.enemies[0].hp = 1;
    const r = applyAction(s, { type: 'attack', heavy: false, target: { x: 2, y: 2 } });
    expect(r.state.cleared).toBe(false);
    expect(r.state.enemies).toHaveLength(1); // the newcomer arrived at once
  });
});
