import dagre from "dagre";
import type { Node, Edge } from "reactflow";
import { pickClosestHandle, type ShapeKind } from "../nodeHandles";

export type LayoutDirection = "TB" | "LR" | "BT" | "RL";

interface LayoutOptions {
  direction?: LayoutDirection;
  nodeWidth?: number;
  nodeHeight?: number;
  rankSep?: number;
  nodeSep?: number;
}

/** Run a Dagre layered layout over the given graph and return new nodes with
 *  positions. Edges are returned unchanged.
 */
export function autoLayout(
  nodes: Node[],
  edges: Edge[],
  opts: LayoutOptions = {},
): Node[] {
  const {
    direction = "LR",
    nodeWidth = 160,
    nodeHeight = 60,
    rankSep = 90,
    // Bump sibling spacing so fan-outs (1→N) spread their children out enough
    // for edges to leave the parent at distinct angles and labels not to
    // collide. 50px was too tight; 80px matches Mermaid's default visual feel.
    nodeSep = 80,
  } = opts;

  if (nodes.length === 0) return nodes;

  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, ranksep: rankSep, nodesep: nodeSep });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of nodes) {
    // Use width/height from node if known, fall back to defaults.
    const w = (n.width as number | undefined) ?? nodeWidth;
    const h = (n.height as number | undefined) ?? nodeHeight;
    g.setNode(n.id, { width: w, height: h });
  }
  for (const e of edges) {
    if (g.hasNode(e.source) && g.hasNode(e.target)) {
      g.setEdge(e.source, e.target);
    }
  }

  dagre.layout(g);

  return nodes.map((n) => {
    const v = g.node(n.id);
    if (!v) return n;
    const w = (n.width as number | undefined) ?? nodeWidth;
    const h = (n.height as number | undefined) ?? nodeHeight;
    // Dagre returns the node center; React Flow expects top-left.
    return { ...n, position: { x: v.x - w / 2, y: v.y - h / 2 } };
  });
}

/** After Dagre runs (which doesn't know about React Flow's parentNode
 *  concept), grow each subgraph to a bounding box that contains all of its
 *  children, then translate child positions so they live in their parent's
 *  local coordinate frame. Subgraph nodes themselves are reordered to come
 *  before their children, since React Flow requires that ordering.
 */
export function relativizeChildPositions(nodes: Node[]): Node[] {
  // First snapshot absolute positions so we can compute bounding boxes per
  // subgraph, even when subgraphs themselves have parents (nesting).
  const absById = new Map<string, { x: number; y: number }>();
  for (const n of nodes) absById.set(n.id, { x: n.position.x, y: n.position.y });

  // Build child→parent map.
  const childrenOf = new Map<string, string[]>();
  for (const n of nodes) {
    if (!n.parentNode) continue;
    if (!childrenOf.has(n.parentNode)) childrenOf.set(n.parentNode, []);
    childrenOf.get(n.parentNode)!.push(n.id);
  }

  // Compute fitted size + position per subgraph (process leaves first by
  // ascending depth-from-root so parents see children's correct coords).
  const padTop = 32;
  const padX = 16;
  const padBottom = 16;
  const subgraphIds = nodes
    .filter((n) => n.data?.shape === "subgraph")
    .map((n) => n.id);

  // Order subgraphs from innermost to outermost by counting parent depth.
  const depthOf = (id: string): number => {
    let d = 0;
    let cur = nodes.find((n) => n.id === id)?.parentNode;
    while (cur) {
      d++;
      cur = nodes.find((n) => n.id === cur!)?.parentNode;
    }
    return d;
  };
  subgraphIds.sort((a, b) => depthOf(b) - depthOf(a));

  // Map of node id -> updated absolute position (only for subgraphs we
  // resize/move; leaf children keep their abs positions from absById).
  const sgBounds = new Map<
    string,
    { x: number; y: number; w: number; h: number }
  >();

  for (const sgId of subgraphIds) {
    const kids = childrenOf.get(sgId) ?? [];
    if (kids.length === 0) {
      // No children — keep its current size from style or defaults.
      const sg = nodes.find((n) => n.id === sgId)!;
      const w = (sg.style?.width as number) ?? 240;
      const h = (sg.style?.height as number) ?? 160;
      const p = absById.get(sgId)!;
      sgBounds.set(sgId, { x: p.x, y: p.y, w, h });
      continue;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const kid of kids) {
      const k = nodes.find((n) => n.id === kid)!;
      const kp = sgBounds.get(kid) // nested subgraph already sized
        ? { x: sgBounds.get(kid)!.x, y: sgBounds.get(kid)!.y }
        : absById.get(kid)!;
      const kw = sgBounds.get(kid)?.w ?? (k.width as number | undefined) ?? 160;
      const kh = sgBounds.get(kid)?.h ?? (k.height as number | undefined) ?? 60;
      minX = Math.min(minX, kp.x);
      minY = Math.min(minY, kp.y);
      maxX = Math.max(maxX, kp.x + kw);
      maxY = Math.max(maxY, kp.y + kh);
    }
    const x = minX - padX;
    const y = minY - padTop;
    const w = maxX - minX + padX * 2;
    const h = maxY - minY + padTop + padBottom;
    sgBounds.set(sgId, { x, y, w, h });
  }

  // Now assemble nodes:
  //  - subgraphs use their fitted absolute (x,y) and styled size,
  //  - children get parent-relative positions.
  // Then sort: parents before children.
  const updated: Node[] = nodes.map((n) => {
    const abs = absById.get(n.id)!;
    if (n.data?.shape === "subgraph") {
      const b = sgBounds.get(n.id);
      const x = b?.x ?? abs.x;
      const y = b?.y ?? abs.y;
      const w = b?.w ?? (n.style?.width as number) ?? 240;
      const h = b?.h ?? (n.style?.height as number) ?? 160;
      const next: Node = {
        ...n,
        position: n.parentNode
          ? {
              x: x - (sgBounds.get(n.parentNode)?.x ?? 0),
              y: y - (sgBounds.get(n.parentNode)?.y ?? 0),
            }
          : { x, y },
        style: { ...n.style, width: w, height: h },
      };
      return next;
    }
    if (n.parentNode) {
      const pBounds = sgBounds.get(n.parentNode);
      const px = pBounds?.x ?? 0;
      const py = pBounds?.y ?? 0;
      return { ...n, position: { x: abs.x - px, y: abs.y - py } };
    }
    return n;
  });

  // Order: parents must come before children.
  const idDepth = (id: string) => depthOf(id);
  updated.sort((a, b) => idDepth(a.id) - idDepth(b.id));
  return updated;
}

/** For each edge, pick the perimeter handles on the source/target nodes that
 *  best face one another, so the edge leaves and arrives on the correct side
 *  rather than always defaulting to the first handle.
 */
export function assignBestHandles(
  nodes: Node[],
  edges: Edge[],
  defaults: { width: number; height: number } = { width: 160, height: 60 },
): Edge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // Resolve a node's absolute position by walking up its parent chain.
  const absPos = (n: Node): { x: number; y: number } => {
    let x = n.position.x;
    let y = n.position.y;
    let cur = n.parentNode ? byId.get(n.parentNode) : undefined;
    while (cur) {
      x += cur.position.x;
      y += cur.position.y;
      cur = cur.parentNode ? byId.get(cur.parentNode) : undefined;
    }
    return { x, y };
  };

  // Pick a node's rendered size — subgraphs store dimensions in `style`.
  const nodeSize = (n: Node): { w: number; h: number } => ({
    w:
      (n.width as number | undefined) ??
      (n.style?.width as number | undefined) ??
      defaults.width,
    h:
      (n.height as number | undefined) ??
      (n.style?.height as number | undefined) ??
      defaults.height,
  });

  return edges.map((e) => {
    const src = byId.get(e.source);
    const tgt = byId.get(e.target);
    if (!src || !tgt) return e;

    const { w: sw, h: sh } = nodeSize(src);
    const { w: tw, h: th } = nodeSize(tgt);
    const sAbs = absPos(src);
    const tAbs = absPos(tgt);

    const sCx = sAbs.x + sw / 2;
    const sCy = sAbs.y + sh / 2;
    const tCx = tAbs.x + tw / 2;
    const tCy = tAbs.y + th / 2;

    // From the source's local frame, the target center sits here:
    const sLocalX = tCx - sAbs.x;
    const sLocalY = tCy - sAbs.y;
    // Conversely from the target's local frame:
    const tLocalX = sCx - tAbs.x;
    const tLocalY = sCy - tAbs.y;

    const srcShape = ((src.data?.shape as ShapeKind) ?? "rect") as ShapeKind;
    const tgtShape = ((tgt.data?.shape as ShapeKind) ?? "rect") as ShapeKind;

    const sH = pickClosestHandle(srcShape, sw, sh, sLocalX, sLocalY);
    const tH = pickClosestHandle(tgtShape, tw, th, tLocalX, tLocalY);

    return {
      ...e,
      sourceHandle: sH.id,
      targetHandle: tH.id,
      data: {
        ...(e.data ?? {}),
        tangents: {
          source: { nx: sH.nx, ny: sH.ny },
          target: { nx: tH.nx, ny: tH.ny },
        },
      },
    };
  });
}
