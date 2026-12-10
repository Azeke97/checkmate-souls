import { describe, expect, it } from 'vitest';
import { nextRoom, restartRoom, ROOM_COUNT, startRun } from '../src/core/run';

describe('room chain', () => {
  it('carries HP, flasks, weapons and souls to the next room', () => {
    const run = startRun();
    run.state.hero.hp = 6;
    run.state.hero.flasks = 1;
    run.state.hero.weapons = ['sword', 'spear'];
    run.state.souls = 50;
    const next = nextRoom(run)!;
    expect(next.roomIndex).toBe(1);
    expect(next.state.hero).toMatchObject({ hp: 6, flasks: 1, weapons: ['sword', 'spear'], stamina: next.state.hero.maxStamina });
    expect(next.state.souls).toBe(50);
  });

  it('returns null after the last room', () => {
    expect(nextRoom(startRun(ROOM_COUNT - 1))).toBeNull();
  });

  it('death restarts the room from its entry with full HP and flasks', () => {
    const run = startRun(3);
    run.state.hero.hp = 0;
    run.state.status = 'dead';
    run.state.enemies.pop();
    const again = restartRoom(run);
    expect(again.state.status).toBe('playing');
    expect(again.state.hero.hp).toBe(again.state.hero.maxHp);
    expect(again.state.hero.flasks).toBe(again.state.hero.maxFlasks);
    expect(again.state.enemies.length).toBe(run.entry.enemies.length);
  });
});
