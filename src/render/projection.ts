// Board projection: maps board coordinates (u, v in cells, z = height in cells) to the screen.
// Two pseudo-3D views share one interface, so the renderer does not care which is active:
//   tilt — the board lies on a table in front of the player, with perspective (default);
//   iso  — classic 2:1 diamond isometry.

export type ViewKind = 'tilt' | 'iso';

export interface Vec {
  x: number;
  y: number;
}

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Projection {
  kind: ViewKind;
  width: number;
  height: number;
  /** Nominal cell size in pixels (near row for tilt, diamond width for iso). */
  cell: number;
  point(u: number, v: number, z?: number): Vec;
  /** Corners of a tile's face at height z, clockwise: (u,v) (u+1,v) (u+1,v+1) (u,v+1). */
  quad(x: number, y: number, z?: number): Vec[];
  center(x: number, y: number, z?: number): Vec;
  /** Piece scale on a tile (1 = nearest row). */
  scaleAt(x: number, y: number): number;
  /** Painter's order: larger is drawn later (closer to the viewer). */
  depthKey(x: number, y: number): number;
  /** Height of walls and gates, in cells. */
  wallHeight: number;
  /** Which vertical side of a block faces the viewer: the u = x+1 side or the u = x side. */
  sideFacing(x: number): 'right' | 'left';
}

const TILT_ROW = 0.7; // vertical squash of a row (how flat the table looks)
const TILT_FAR = 0.78; // scale of the farthest row relative to the nearest
const TILT_Z = 0.85; // height scale
const TILT_WALL = 0.62;
const ISO_WALL = 0.75;
const MAX_CELL = 72;

function tilt(W: number, H: number, area: Area): Projection {
  const k = (v: number) => TILT_FAR + (1 - TILT_FAR) * (v / H);
  // ∫0^v k(t) dt
  const integ = (v: number) => TILT_FAR * v + ((1 - TILT_FAR) * v * v) / (2 * H);
  const wallTop = TILT_WALL * TILT_Z * TILT_FAR; // in cells, above the far edge
  const byW = area.w / W;
  const byH = area.h / (TILT_ROW * integ(H) + wallTop + 0.35);
  const cell = Math.min(MAX_CELL, Math.floor(Math.min(byW, byH)));
  const total = cell * (TILT_ROW * integ(H) + wallTop);
  const top = area.y + (area.h - total) / 2 + wallTop * cell;
  const cx = area.x + area.w / 2;
  const point = (u: number, v: number, z = 0): Vec => ({
    x: cx + (u - W / 2) * cell * k(v),
    y: top + cell * TILT_ROW * integ(v) - z * cell * TILT_Z * k(v),
  });
  return {
    kind: 'tilt',
    width: W,
    height: H,
    cell,
    point,
    quad: (x, y, z = 0) => [point(x, y, z), point(x + 1, y, z), point(x + 1, y + 1, z), point(x, y + 1, z)],
    center: (x, y, z = 0) => point(x + 0.5, y + 0.5, z),
    scaleAt: (_x, y) => k(y + 0.5),
    depthKey: (_x, y) => y,
    wallHeight: TILT_WALL,
    sideFacing: (x) => (x + 0.5 < W / 2 ? 'right' : 'left'),
  };
}

function iso(W: number, H: number, area: Area): Projection {
  const wallZ = ISO_WALL;
  // diamond half-width hw; board spans (W+H)*hw wide and (W+H)*hw/2 tall (+ wall height on top)
  const byW = area.w / (W + H);
  const byH = area.h / ((W + H) / 2 + wallZ + 0.3);
  const hw = Math.min(MAX_CELL / 2, Math.floor(Math.min(byW, byH)));
  const totalH = ((W + H) * hw) / 2 + wallZ * hw;
  const top = area.y + (area.h - totalH) / 2 + wallZ * hw;
  const cx = area.x + area.w / 2 - ((W - H) * hw) / 2;
  const point = (u: number, v: number, z = 0): Vec => ({
    x: cx + (u - v) * hw,
    y: top + ((u + v) * hw) / 2 - z * hw,
  });
  return {
    kind: 'iso',
    width: W,
    height: H,
    cell: hw * 2,
    point,
    quad: (x, y, z = 0) => [point(x, y, z), point(x + 1, y, z), point(x + 1, y + 1, z), point(x, y + 1, z)],
    center: (x, y, z = 0) => point(x + 0.5, y + 0.5, z),
    scaleAt: () => 0.62,
    depthKey: (x, y) => x + y,
    wallHeight: wallZ,
    sideFacing: () => 'right',
  };
}

export function makeProjection(kind: ViewKind, W: number, H: number, area: Area): Projection {
  return kind === 'iso' ? iso(W, H, area) : tilt(W, H, area);
}

/** Even-odd point-in-polygon test. */
export function inPolygon(p: Vec, poly: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Linear interpolation between two screen points (for polygons along an edge). */
export const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
