import type { Node, Edge } from "reactflow";

const SHAPE_WRAP: Record<string, [string, string]> = {
  rect: ["[", "]"],
  round: ["(", ")"],
  stadium: ["([", "])"],
  diamond: ["{", "}"],
  circle: ["((", "))"],
  "double-circle": ["(((", ")))"],
  subroutine: ["[[", "]]"],
  cylinder: ["[(", ")]"],
  asymmetric: [">", "]"],
  hexagon: ["{{", "}}"],
  parallelogram: ["[/", "/]"],
  "parallelogram-alt": ["[\\", "\\]"],
  trapezoid: ["[/", "\\]"],
  "trapezoid-alt": ["[\\", "/]"],
};

function wrapNode(n: Node): string {
  const shape = (n.data?.shape as string) || "rect";
  const [open, close] = SHAPE_WRAP[shape] || SHAPE_WRAP.rect;
  const label = (n.data?.label as string) ?? n.id;
  if (label === n.id && shape === "rect") return n.id;
  return `${n.id}${open}${label}${close}`;
}

/** Render the contents of a (possibly nested) subgraph at the given indent. */
function renderGroup(
  parentId: string | undefined,
  indent: string,
  byParent: Map<string | undefined, Node[]>,
  edgeBuckets: Map<string | undefined, string[]>,
  emittedNodes: Set<string>,
): string[] {
  const out: string[] = [];
  const children = byParent.get(parentId) ?? [];

  // Edges whose both endpoints are in this group go in this group's body.
  const edgesHere = edgeBuckets.get(parentId) ?? [];
  for (const line of edgesHere) out.push(indent + line);

  for (const child of children) {
    if (child.data?.shape === "subgraph") {
      const title = (child.data?.label as string) ?? child.id;
      out.push(`${indent}subgraph ${child.id}[${title}]`);
      out.push(...renderGroup(child.id, indent + "  ", byParent, edgeBuckets, emittedNodes));
      out.push(`${indent}end`);
      emittedNodes.add(child.id);
    } else if (!emittedNodes.has(child.id)) {
      out.push(`${indent}${wrapNode(child)}`);
      emittedNodes.add(child.id);
    }
  }
  return out;
}

export function serializeToMermaid(nodes: Node[], edges: Edge[]): string {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // Group nodes by parent.
  const byParent = new Map<string | undefined, Node[]>();
  for (const n of nodes) {
    const p = n.parentNode || undefined;
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(n);
  }

  // Bucket edges by their lowest common parent. Simplification: place an edge
  // in the parent of its source — Mermaid is permissive about cross-subgraph
  // edges in the body of either side.
  const edgeBuckets = new Map<string | undefined, string[]>();
  const emittedEdgeIds = new Set<string>();
  const referenced = new Set<string>();
  for (const e of edges) {
    const src = nodeMap.get(e.source);
    const tgt = nodeMap.get(e.target);
    if (!src || !tgt) continue;
    referenced.add(e.source);
    referenced.add(e.target);
    const arrow = (e.data?.arrow as string) || "-->";
    const label = e.label ? `|${e.label}|` : "";
    const line = `${wrapNode(src)} ${arrow}${label} ${wrapNode(tgt)}`;
    const bucket = src.parentNode === tgt.parentNode ? src.parentNode || undefined : undefined;
    if (!edgeBuckets.has(bucket)) edgeBuckets.set(bucket, []);
    edgeBuckets.get(bucket)!.push(line);
    emittedEdgeIds.add(e.id);
  }

  const lines: string[] = ["flowchart TD"];
  const emittedNodes = new Set<string>();
  // Recurse from the root (parent = undefined).
  lines.push(...renderGroup(undefined, "  ", byParent, edgeBuckets, emittedNodes));

  // Append any unreferenced top-level nodes that weren't already emitted (this
  // covers leaf nodes outside subgraphs, with no edges).
  for (const n of nodes) {
    if (n.parentNode) continue;
    if (n.data?.shape === "subgraph") continue;
    if (emittedNodes.has(n.id)) continue;
    if (!referenced.has(n.id)) {
      lines.push(`  ${wrapNode(n)}`);
      emittedNodes.add(n.id);
    }
  }

  return lines.join("\n");
}
