import type { Pos } from './types';

export const DIRS4: readonly Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export const DIAGONALS: readonly Pos[] = [
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

/** Clockwise from north. */
export const DIRS8: readonly Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
];

export const KNIGHT: readonly Pos[] = [
  { x: 1, y: -2 },
  { x: 2, y: -1 },
  { x: 2, y: 1 },
  { x: 1, y: 2 },
  { x: -1, y: 2 },
  { x: -2, y: 1 },
  { x: -2, y: -1 },
  { x: -1, y: -2 },
];

export const add = (a: Pos, b: Pos): Pos => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pos, b: Pos): Pos => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Pos, k: number): Pos => ({ x: a.x * k, y: a.y * k });
export const eq = (a: Pos, b: Pos): boolean => a.x === b.x && a.y === b.y;
export const key = (p: Pos): string => `${p.x},${p.y}`;
/** Chebyshev distance: number of king moves. */
export const cheb = (a: Pos, b: Pos): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const manhattan = (a: Pos, b: Pos): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const signPos = (p: Pos): Pos => ({ x: Math.sign(p.x), y: Math.sign(p.y) });
export const isOrthogonal = (d: Pos): boolean => (d.x === 0) !== (d.y === 0);

/**
 * If b lies on one of the 8 lines from a, returns the unit direction and distance.
 */
export function lineTo(a: Pos, b: Pos): { dir: Pos; dist: number } | null {
  const d = sub(b, a);
  if (d.x === 0 && d.y === 0) return null;
  if (d.x !== 0 && d.y !== 0 && Math.abs(d.x) !== Math.abs(d.y)) return null;
  return { dir: signPos(d), dist: cheb(a, b) };
}
