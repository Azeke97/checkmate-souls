// Deterministic enemy AI (docs/02-content.md, 2.3).
//
// Each enemy phase, every acting enemy:
//   1. picks a destination: stay or one move of its pattern, preferring a cell from which
//      its attack covers the hero, otherwise the cell closest (in its own moves) to one;
//   2. after moving, declares an attack if it can (and is not on cooldown).
import { add, cheb, DIRS4, DIRS8, eq, KNIGHT, lineTo, scale, sub } from './geom';
import type { Enemy, GameState, Intent, Pos } from './types';
import { enemyCanStand, isSolid, tileAt, unitAt } from './world';

type IntentDraft = Omit<Intent, 'order'>;

const MAX_SEARCH = 12;
const CROSSBOW_MIN_RANGE = 3;
const CROSSBOW_RANGE = 6;
const SPEARMAN_MOVE = 2;

/** "Forward" for a pawn: towards the hero vertically, or horizontally on the same row. */
export function pawnForward(from: Pos, hero: Pos): Pos {
  if (hero.y !== from.y) return { x: 0, y: Math.sign(hero.y - from.y) };
  return { x: Math.sign(hero.x - from.x) || 1, y: 0 };
}

function pawnDiagonals(f: Pos): Pos[] {
  return f.x === 0
    ? [
        { x: -1, y: f.y },
        { x: 1, y: f.y },
      ]
    : [
        { x: f.x, y: -1 },
        { x: f.x, y: 1 },
      ];
}

/** True if every cell strictly between a and b (on a line) is free floor-like and empty. */
function clearBetween(s: GameState, e: Enemy, a: Pos, dir: Pos, dist: number, allowPits: boolean): boolean {
  for (let i = 1; i < dist; i++) {
    const p = add(a, scale(dir, i));
    if (isSolid(s, p)) return false;
    if (!allowPits && tileAt(s, p) === 'pit') return false;
    if (unitAt(s, p, e)) return false;
  }
  return true;
}

/** The attack this enemy could declare if it stood on `pos`, aimed at the hero's current cell. */
export function attackFrom(s: GameState, e: Enemy, pos: Pos): IntentDraft | null {
  const hero = s.hero.pos;
  const rel = sub(hero, pos);
  switch (e.kind) {
    case 'pawn': {
      const diags = pawnDiagonals(pawnForward(pos, hero));
      if (!diags.some((d) => eq(d, rel))) return null;
      return { attack: 'pawnStrike', kind: 'melee', damage: 2, offsets: diags };
    }
    case 'shield': {
      if (Math.abs(rel.x) + Math.abs(rel.y) !== 1) return null;
      const bash = (e.attackCount + 1) % 3 === 0;
      return bash
        ? { attack: 'shieldBash', kind: 'crush', damage: 1, offsets: [rel], knockback: 1 }
        : { attack: 'shieldStrike', kind: 'melee', damage: 2, offsets: [rel] };
    }
    case 'hound': {
      // leaps onto the hero from a knight's distance
      const ax = Math.abs(rel.x);
      const ay = Math.abs(rel.y);
      if (!((ax === 1 && ay === 2) || (ax === 2 && ay === 1))) return null;
      return { attack: 'leap', kind: 'melee', damage: 2, offsets: [rel] };
    }
    case 'spearman': {
      const line = lineTo(pos, hero);
      if (!line || (line.dir.x !== 0 && line.dir.y !== 0)) return null;
      if (!clearBetween(s, e, pos, line.dir, line.dist, false)) return null;
      return { attack: 'charge', kind: 'crush', damage: 3, dir: line.dir };
    }
    case 'captain': {
      if (cheb(pos, hero) !== 1) return null;
      // combo: an orange arc, then (next phase) a red crush. A parry resets it.
      if (e.attackCount % 2 === 1) return { attack: 'captainCrush', kind: 'crush', damage: 4, offsets: [rel] };
      const arc =
        rel.x === 0
          ? [-1, 0, 1].map((x) => ({ x, y: rel.y }))
          : rel.y === 0
            ? [-1, 0, 1].map((y) => ({ x: rel.x, y }))
            : [{ x: rel.x, y: 0 }, rel, { x: 0, y: rel.y }];
      return { attack: 'captainArc', kind: 'melee', damage: 3, offsets: arc };
    }
    case 'crossbow': {
      const line = lineTo(pos, hero);
      if (!line || line.dist > CROSSBOW_RANGE) return null;
      if (!clearBetween(s, e, pos, line.dir, line.dist, true)) return null;
      return { attack: 'bolt', kind: 'projectile', damage: 2, dir: line.dir, range: CROSSBOW_RANGE };
    }
  }
}

/** One move of the enemy's pattern from `from`. */
export function enemyMoves(s: GameState, e: Enemy, from: Pos): Pos[] {
  const ok = (p: Pos) => enemyCanStand(s, p, e);
  switch (e.kind) {
    case 'pawn': {
      const back = scale(pawnForward(from, s.hero.pos), -1);
      return DIRS4.filter((d) => !eq(d, back))
        .map((d) => add(from, d))
        .filter(ok);
    }
    case 'shield':
      return DIRS4.map((d) => add(from, d)).filter(ok);
    case 'crossbow':
    case 'captain':
      return DIRS8.map((d) => add(from, d)).filter(ok);
    case 'hound':
      return KNIGHT.map((d) => add(from, d)).filter(ok);
    case 'spearman': {
      const out: Pos[] = [];
      for (const d of DIRS4) {
        for (let i = 1; i <= SPEARMAN_MOVE; i++) {
          const p = add(from, scale(d, i));
          if (!ok(p)) break;
          out.push(p);
        }
      }
      return out;
    }
  }
}

/** Number of moves from `start` to the nearest cell from which the enemy can attack. */
function movesToAttack(s: GameState, e: Enemy, start: Pos): number {
  const seen = new Set<string>([`${start.x},${start.y}`]);
  let frontier = [start];
  for (let depth = 0; depth <= MAX_SEARCH; depth++) {
    const next: Pos[] = [];
    for (const p of frontier) {
      if (attackFrom(s, e, p)) return depth;
      for (const q of enemyMoves(s, e, p)) {
        const k = `${q.x},${q.y}`;
        if (!seen.has(k)) {
          seen.add(k);
          next.push(q);
        }
      }
    }
    if (next.length === 0) break;
    frontier = next;
  }
  return Infinity;
}

function score(s: GameState, e: Enemy, c: Pos): number {
  const hero = s.hero.pos;
  let v = 0;
  if (!attackFrom(s, e, c)) {
    const m = movesToAttack(s, e, c);
    // Unreachable attack position: just close the distance.
    v = m === Infinity ? 60 + cheb(c, hero) : 1 + m;
  }
  if (e.kind === 'crossbow' && cheb(c, hero) < CROSSBOW_MIN_RANGE) v += 30 - cheb(c, hero);
  return v;
}

/** Where the enemy wants to stand after this phase's move. Returns its own cell to stay. */
export function chooseMove(s: GameState, e: Enemy): Pos {
  let best = e.pos;
  let bestScore = score(s, e, e.pos);
  for (const c of enemyMoves(s, e, e.pos)) {
    const v = score(s, e, c);
    if (v < bestScore) {
      best = c;
      bestScore = v;
    }
  }
  return best;
}

/** Declares (telegraphs) an attack if possible. Returns true if an intent was set. */
export function declare(s: GameState, e: Enemy): boolean {
  if (e.cooldown > 0) {
    e.cooldown--;
    return false;
  }
  const draft = attackFrom(s, e, e.pos);
  if (!draft) return false;
  e.intent = { ...draft, order: s.nextOrder++ };
  return true;
}
