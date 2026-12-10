// Read-only board queries shared by the engine, the AI and the renderer.
import { add, eq } from './geom';
import type { Enemy, GameState, Intent, Pos, Tile } from './types';
import { HERO_ID } from './types';

export const inBounds = (s: GameState, p: Pos): boolean => p.x >= 0 && p.y >= 0 && p.x < s.width && p.y < s.height;

export const tileAt = (s: GameState, p: Pos): Tile | null => (inBounds(s, p) ? s.tiles[p.y][p.x] : null);

/** Blocks movement, lines of attack and knockback (walls, locked doors, the board edge). */
export function isSolid(s: GameState, p: Pos): boolean {
  const t = tileAt(s, p);
  return t === null || t === 'wall' || t === 'crack' || (t === 'door' && !s.cleared);
}

export const enemyAt = (s: GameState, p: Pos): Enemy | undefined => s.enemies.find((e) => eq(e.pos, p));

export type UnitRef = { type: 'hero' } | { type: 'enemy'; enemy: Enemy };

export function unitAt(s: GameState, p: Pos, ignore?: Enemy): UnitRef | null {
  if (eq(s.hero.pos, p)) return { type: 'hero' };
  const e = s.enemies.find((en) => en !== ignore && eq(en.pos, p));
  return e ? { type: 'enemy', enemy: e } : null;
}

export const unitId = (u: UnitRef): number => (u.type === 'hero' ? HERO_ID : u.enemy.id);

/** Cells an enemy may stand on (enemies never use doors and never walk into pits). */
export function enemyCanStand(s: GameState, p: Pos, self: Enemy): boolean {
  const t = tileAt(s, p);
  if (t !== 'floor') return false;
  return unitAt(s, p, self) === null;
}

/** Cells the hero may walk onto. */
export function heroCanStand(s: GameState, p: Pos): boolean {
  const t = tileAt(s, p);
  if (t === null || t === 'wall' || t === 'crack' || t === 'pit') return false;
  if (t === 'door' && !s.cleared) return false;
  return !enemyAt(s, p);
}

/**
 * Cells an intent will hit if it fired right now. Line attacks are traced against the
 * current board, so the preview always matches what will actually happen.
 */
export function intentCells(s: GameState, e: Enemy, it: Intent): Pos[] {
  if (it.offsets) {
    return it.offsets.map((o) => add(e.pos, o)).filter((p) => inBounds(s, p) && tileAt(s, p) !== 'wall');
  }
  const dir = it.dir!;
  const cells: Pos[] = [];
  const range = it.range ?? 99;
  let p = e.pos;
  for (let i = 0; i < range; i++) {
    p = add(p, dir);
    if (isSolid(s, p)) break;
    cells.push(p);
    if (unitAt(s, p, e)) break;
    if (it.attack === 'charge' && tileAt(s, p) === 'pit') break;
  }
  return cells;
}

export interface Threat {
  enemyId: number;
  damage: number;
  kind: Intent['kind'];
  order: number;
}

/** Map of cell key -> threats on that cell. */
export function threatMap(s: GameState): Map<string, Threat[]> {
  const map = new Map<string, Threat[]>();
  for (const e of s.enemies) {
    if (!e.intent) continue;
    for (const c of intentCells(s, e, e.intent)) {
      const k = `${c.x},${c.y}`;
      const list = map.get(k) ?? [];
      list.push({ enemyId: e.id, damage: e.intent.damage, kind: e.intent.kind, order: e.intent.order });
      map.set(k, list);
    }
  }
  return map;
}

export function isInCheck(s: GameState): boolean {
  return threatMap(s).has(`${s.hero.pos.x},${s.hero.pos.y}`);
}
