// What the hero can do right now: legal moves and attack options for the active weapon.
import { HERO_BASE, SCYTHE_MAX_MOVE, SPEAR_LUNGE_MAX, SPEAR_MAX_MOVE, WEAPONS } from '../content/weapons';
import { add, DIAGONALS, DIRS4, DIRS8, eq, KNIGHT, scale } from './geom';
import type { GameState, Pos, WeaponId } from './types';
import { enemyAt, heroCanStand, inBounds, isSolid, tileAt, unitAt } from './world';

export const activeWeapon = (s: GameState): WeaponId => s.hero.weapons[s.hero.active];

/** Slides along each direction up to `max` cells, stopping before anything in the way. */
function slide(s: GameState, from: Pos, dirs: readonly Pos[], max: number): Pos[] {
  const out: Pos[] = [];
  for (const d of dirs) {
    for (let i = 1; i <= max; i++) {
      const p = add(from, scale(d, i));
      if (!heroCanStand(s, p)) break;
      out.push(p);
    }
  }
  return out;
}

export function moveOptions(s: GameState): Pos[] {
  const h = s.hero;
  if (h.stunned || h.stamina < HERO_BASE.moveCost) return [];
  switch (activeWeapon(s)) {
    case 'sword':
      return slide(s, h.pos, DIRS8, 1);
    case 'spear':
      return slide(s, h.pos, DIRS4, SPEAR_MAX_MOVE);
    case 'daggers':
      // a knight's leap: jumps over pieces and walls, only the landing cell matters
      return KNIGHT.map((d) => add(h.pos, d)).filter((p) => heroCanStand(s, p));
    case 'scythe':
      return slide(s, h.pos, DIAGONALS, SCYTHE_MAX_MOVE);
    case 'hammer':
      return slide(s, h.pos, DIRS4, 1);
  }
}

export interface AttackOption {
  /** The cell the player taps to choose this option. */
  target: Pos;
  dir: Pos;
  /** Cells struck. */
  cells: Pos[];
  /** For lunges and the dagger dance: where the hero ends up before striking. */
  moveTo?: Pos;
}

function swordArc(origin: Pos, d: Pos): Pos[] {
  if (d.x === 0) return [-1, 0, 1].map((dx) => add(origin, { x: dx, y: d.y }));
  if (d.y === 0) return [-1, 0, 1].map((dy) => add(origin, { x: d.x, y: dy }));
  // diagonal: the diagonal cell and the two orthogonal cells next to it
  return [add(origin, { x: d.x, y: 0 }), add(origin, d), add(origin, { x: 0, y: d.y })];
}

export function attackOptions(s: GameState, heavy: boolean): AttackOption[] {
  const h = s.hero;
  const w = WEAPONS[activeWeapon(s)];
  const cost = heavy ? w.heavy.cost : w.light.cost;
  if (h.stunned || h.stamina < cost) return [];
  const out: AttackOption[] = [];
  const valid = (p: Pos) => inBounds(s, p) && !isSolid(s, p);
  const hasEnemy = (cells: Pos[]) => cells.some((c) => enemyAt(s, c));

  switch (w.id) {
    case 'sword':
      for (const d of DIRS8) {
        const target = add(h.pos, d);
        const cells = heavy ? swordArc(h.pos, d).filter(valid) : valid(target) ? [target] : [];
        if (hasEnemy(cells)) out.push({ target, dir: d, cells });
      }
      return out;

    case 'spear':
      for (const d of DIRS4) {
        if (!heavy) {
          const c1 = add(h.pos, d);
          if (!valid(c1)) continue;
          const cells = [c1];
          const c2 = add(c1, d);
          if (valid(c2)) cells.push(c2);
          const first = cells.find((c) => enemyAt(s, c));
          if (first) out.push({ target: first, dir: d, cells });
          continue;
        }
        // lunge: advance up to SPEAR_LUNGE_MAX cells, strike the first enemy met
        for (let k = 0; k <= SPEAR_LUNGE_MAX; k++) {
          const strike = add(h.pos, scale(d, k + 1));
          if (!valid(strike)) break;
          if (enemyAt(s, strike)) {
            const moveTo = add(h.pos, scale(d, k));
            out.push({ target: strike, dir: d, cells: [strike], moveTo: eq(moveTo, h.pos) ? undefined : moveTo });
            break;
          }
          if (!heroCanStand(s, strike)) break; // pit or similar: cannot lunge across
        }
      }
      return out;

    case 'daggers':
      if (!heavy) {
        for (const d of DIRS8) {
          const target = add(h.pos, d);
          if (valid(target) && enemyAt(s, target)) out.push({ target, dir: d, cells: [target] });
        }
        return out;
      }
      // the dance: leap like a knight and cut every enemy around the landing cell
      for (const d of KNIGHT) {
        const land = add(h.pos, d);
        if (!heroCanStand(s, land)) continue;
        const cells = DIRS8.map((k) => add(land, k)).filter((c) => valid(c) && !eq(c, h.pos));
        if (hasEnemy(cells)) out.push({ target: land, dir: d, cells, moveTo: land });
      }
      return out;

    case 'scythe': {
      const ring = (heavy ? DIRS8 : DIAGONALS).map((d) => add(h.pos, d)).filter(valid);
      if (!hasEnemy(ring)) return out;
      // any enemy cell inside the swing selects the whole swing
      for (const c of ring) if (enemyAt(s, c)) out.push({ target: c, dir: { x: c.x - h.pos.x, y: c.y - h.pos.y }, cells: ring });
      return out;
    }

    case 'hammer': {
      // the hammer also hits cracked walls
      const hittable = (p: Pos) => inBounds(s, p) && (!isSolid(s, p) || tileAt(s, p) === 'crack');
      const worth = (p: Pos) => tileAt(s, p) === 'crack' || unitAt(s, p)?.type === 'enemy';
      const cross = DIRS4.map((d) => add(h.pos, d)).filter(hittable);
      for (const d of DIRS4) {
        const target = add(h.pos, d);
        if (!hittable(target) || !worth(target)) continue;
        out.push({ target, dir: d, cells: heavy ? cross : [target] });
      }
      return out;
    }
  }
}
