// What the hero can do right now: legal moves and attack options for the active weapon.
import { HERO_BASE, SPEAR_LUNGE_MAX, SPEAR_MAX_MOVE, WEAPONS } from '../content/weapons';
import { add, DIRS4, DIRS8, eq, scale } from './geom';
import type { GameState, Pos, WeaponId } from './types';
import { enemyAt, heroCanStand, inBounds, isSolid } from './world';

export const activeWeapon = (s: GameState): WeaponId => s.hero.weapons[s.hero.active];

export function moveOptions(s: GameState): Pos[] {
  const h = s.hero;
  if (h.stunned || h.stamina < HERO_BASE.moveCost) return [];
  const out: Pos[] = [];
  if (activeWeapon(s) === 'sword') {
    for (const d of DIRS8) {
      const p = add(h.pos, d);
      if (heroCanStand(s, p)) out.push(p);
    }
  } else {
    for (const d of DIRS4) {
      for (let i = 1; i <= SPEAR_MAX_MOVE; i++) {
        const p = add(h.pos, scale(d, i));
        if (!heroCanStand(s, p)) break;
        out.push(p);
      }
    }
  }
  return out;
}

export interface AttackOption {
  /** The cell the player taps to choose this option. */
  target: Pos;
  dir: Pos;
  /** Cells struck. */
  cells: Pos[];
  /** For lunges: where the hero ends up before striking. */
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

  if (w.id === 'sword') {
    for (const d of DIRS8) {
      const target = add(h.pos, d);
      const cells = heavy ? swordArc(h.pos, d).filter(valid) : valid(target) ? [target] : [];
      if (cells.some((c) => enemyAt(s, c))) out.push({ target, dir: d, cells });
    }
    return out;
  }

  // spear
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
}
