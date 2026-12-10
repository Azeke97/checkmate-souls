// The chain of rooms played in iteration 1. Candles, the world graph and saves come in M3;
// until then a death restarts the current room with full health and flasks.
import { ROOMS } from '../content/rooms';
import { carryFrom, createRoom, newCarry } from './state';
import type { GameState } from './types';

export interface Run {
  roomIndex: number;
  state: GameState;
  /** The state at the moment the hero entered the room. */
  entry: GameState;
}

export const ROOM_COUNT = ROOMS.length;

export function startRun(roomIndex = 0): Run {
  const state = createRoom(ROOMS[roomIndex], newCarry());
  return { roomIndex, state, entry: structuredClone(state) };
}

/** Moves to the next room, or returns null when the last room was left. */
export function nextRoom(run: Run): Run | null {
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

export const roomHint = (run: Run): string => ROOMS[run.roomIndex].hint;
