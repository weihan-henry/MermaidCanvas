import { Position } from "reactflow";

export type ShapeKind =
  | "rect"
  | "round"
  | "stadium"
  | "diamond"
  | "circle"
  | "entity"
  | "subroutine"
  | "cylinder"
  | "double-circle"
  | "asymmetric"
  | "hexagon"
  | "parallelogram"
  | "parallelogram-alt"
  | "trapezoid"
  | "trapezoid-alt"
  | "subgraph";

export const HANDLE_COUNT = 20;

export interface HandlePoint {
  id: string;
  fx: number; // 0..1 across node width
  fy: number; // 0..1 across node height
  position: Position;
  /** Outward normal (unit-ish) at the handle, used by edge routing. */
  nx: number;
  ny: number;
}

function pickPosition(nx: number, ny: number): Position {
  if (Math.abs(nx) >= Math.abs(ny)) return nx >= 0 ? Position.Right : Position.Left;
  return ny >= 0 ? Position.Bottom : Position.Top;
}

function normalize(nx: number, ny: number): { nx: number; ny: number } {
  const m = Math.hypot(nx, ny) || 1;
  return { nx: nx / m, ny: ny / m };
}

function rectHandles(count: number): HandlePoint[] {
  const pts: HandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const d = (i / count) * 4;
    let fx = 0;
    let fy = 0;
    let nx = 0;
    let ny = 0;
    if (d < 1) {
      fx = d; fy = 0; nx = 0; ny = -1;
    } else if (d < 2) {
      fx = 1; fy = d - 1; nx = 1; ny = 0;
    } else if (d < 3) {
      fx = 1 - (d - 2); fy = 1; nx = 0; ny = 1;
    } else {
      fx = 0; fy = 1 - (d - 3); nx = -1; ny = 0;
    }
    const norm = normalize(nx, ny);
    pts.push({ id: `h${i}`, fx, fy, position: pickPosition(nx, ny), ...norm });
  }
  return pts;
}

function ellipseHandles(count: number): HandlePoint[] {
  const pts: HandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const theta = -Math.PI / 2 + (i / count) * Math.PI * 2;
    const cx = Math.cos(theta);
    const cy = Math.sin(theta);
    pts.push({
      id: `h${i}`,
      fx: 0.5 + 0.5 * cx,
      fy: 0.5 + 0.5 * cy,
      position: pickPosition(cx, cy),
      nx: cx,
      ny: cy,
    });
  }
  return pts;
}

function diamondHandles(count: number): HandlePoint[] {
  const verts = [
    { x: 0.5, y: 0 },
    { x: 1, y: 0.5 },
    { x: 0.5, y: 1 },
    { x: 0, y: 0.5 },
  ];
  const normals = [
    { x: 1, y: -1 },
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
  ];
  const pts: HandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const d = (i / count) * 4;
    const side = Math.floor(d) % 4;
    const t = d - Math.floor(d);
    const a = verts[side];
    const b = verts[(side + 1) % 4];
    const fx = a.x + (b.x - a.x) * t;
    const fy = a.y + (b.y - a.y) * t;
    const n = normals[side];
    const norm = normalize(n.x, n.y);
    pts.push({ id: `h${i}`, fx, fy, position: pickPosition(n.x, n.y), ...norm });
  }
  return pts;
}

export const HANDLES_BY_SHAPE: Record<ShapeKind, HandlePoint[]> = {
  rect: rectHandles(HANDLE_COUNT),
  round: rectHandles(HANDLE_COUNT),
  stadium: rectHandles(HANDLE_COUNT),
  diamond: diamondHandles(HANDLE_COUNT),
  circle: ellipseHandles(HANDLE_COUNT),
  entity: rectHandles(HANDLE_COUNT),
  subroutine: rectHandles(HANDLE_COUNT),
  cylinder: rectHandles(HANDLE_COUNT),
  "double-circle": ellipseHandles(HANDLE_COUNT),
  asymmetric: rectHandles(HANDLE_COUNT),
  hexagon: rectHandles(HANDLE_COUNT),
  parallelogram: rectHandles(HANDLE_COUNT),
  "parallelogram-alt": rectHandles(HANDLE_COUNT),
  trapezoid: rectHandles(HANDLE_COUNT),
  "trapezoid-alt": rectHandles(HANDLE_COUNT),
  subgraph: rectHandles(HANDLE_COUNT),
};

/** Look up a handle by id on a given shape, returning its outward normal. */
export function tangentFor(
  shape: ShapeKind,
  handleId: string | null | undefined,
): { nx: number; ny: number } | undefined {
  if (!handleId) return undefined;
  const handles = HANDLES_BY_SHAPE[shape] ?? HANDLES_BY_SHAPE.rect;
  const h = handles.find((p) => p.id === handleId);
  return h ? { nx: h.nx, ny: h.ny } : undefined;
}

/** Pick the perimeter handle on `shape` whose absolute position is closest
 *  to a target point (in the node's local coords).
 */
export function pickClosestHandle(
  shape: ShapeKind,
  width: number,
  height: number,
  toLocalX: number,
  toLocalY: number,
): HandlePoint {
  const handles = HANDLES_BY_SHAPE[shape] ?? HANDLES_BY_SHAPE.rect;
  let best = handles[0];
  let bestDist = Infinity;
  for (const h of handles) {
    const px = h.fx * width;
    const py = h.fy * height;
    const dx = px - toLocalX;
    const dy = py - toLocalY;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = h;
    }
  }
  return best;
}
