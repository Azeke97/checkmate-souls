// The chain of rooms played in iteration 1. Candles, the world graph and saves come in M3;
// until then a death restarts the current room with full health and flasks.
import { ROOMS, type RoomDef } from '../content/rooms';
import { carryFrom, createRoom, newCarry } from './state';
import type { GameState, WeaponId } from './types';

export interface Run {
  roomIndex: number;
  state: GameState;
  /** The state at the moment the hero entered the room. */
  entry: GameState;
  /** A test room outside the chain (picked from the room menu). Leaving it ends the run. */
  test?: RoomDef;
}

export const ROOM_COUNT = ROOMS.length;

/** Starts at a room of the chain; `weapons` overrides the starting loadout (for testing). */
export function startRun(roomIndex = 0, weapons?: WeaponId[]): Run {
  const carry = newCarry();
  if (weapons?.length) carry.weapons = [...weapons];
  const state = createRoom(ROOMS[roomIndex], carry);
  return { roomIndex, state, entry: structuredClone(state) };
}

export function startTestRun(def: RoomDef, weapons: WeaponId[]): Run {
  const state = createRoom(def, { ...newCarry(), weapons: [...weapons] });
  return { roomIndex: -1, state, entry: structuredClone(state), test: def };
}

/** Moves to the next room, or returns null when the last room was left. */
export function nextRoom(run: Run): Run | null {
  if (run.test) return null;
  const i = run.roomIndex + 1;
  if (i >= ROOMS.length) return null;
  const state = createRoom(ROOMS[i], carryFrom(run.state));
  return { roomIndex: i, state, entry: structuredClone(state) };
}

export function restartRoom(run: Run): Run {
  const state = structuredClone(run.entry);
  state.hero.hp = state.hero.maxHp;
  state.hero.flasks = state.hero.maxFlasks;
  return { ...run, state, entry: structuredClone(state) };
}

export const roomHint = (run: Run): string => (run.test ?? ROOMS[run.roomIndex]).hint;
