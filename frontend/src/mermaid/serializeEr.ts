import type { Node, Edge } from "reactflow";
import type { MarkerKind } from "../store/graphStore";

function markerToLeftCard(m: MarkerKind | undefined): string {
  switch (m) {
    case "one": return "||";
    case "zero-or-one": return "|o";
    case "zero-or-many": return "}o";
    case "one-or-many": return "}|";
    default: return "||";
  }
}

function markerToRightCard(m: MarkerKind | undefined): string {
  switch (m) {
    case "one": return "||";
    case "zero-or-one": return "o|";
    case "zero-or-many": return "o{";
    case "one-or-many": return "|{";
    default: return "||";
  }
}

export function serializeErDiagram(nodes: Node[], edges: Edge[]): string {
  const lines: string[] = ["erDiagram"];
  const nodeIds = new Set(nodes.map((n) => n.id));
  const referenced = new Set<string>();

  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
    referenced.add(e.source);
    referenced.add(e.target);
    const left = markerToLeftCard(e.data?.markers?.source as MarkerKind | undefined);
    const right = markerToRightCard(e.data?.markers?.target as MarkerKind | undefined);
    const link = "--";
    const label = e.label
      ? ` : ${typeof e.label === "string" && e.label.includes(" ") ? `"${e.label}"` : e.label}`
      : "";
    lines.push(`  ${e.source} ${left}${link}${right} ${e.target}${label}`);
  }

  for (const n of nodes) {
    if (!referenced.has(n.id)) lines.push(`  ${n.id}`);
  }

  // Append attribute blocks for entities that have them.
  for (const n of nodes) {
    const attrs = n.data?.attributes as
      | { type: string; name: string; key?: string; comment?: string }[]
      | undefined;
    if (!attrs || attrs.length === 0) continue;
    lines.push("");
    lines.push(`  ${n.id} {`);
    for (const a of attrs) {
      const tail = [a.key, a.comment ? `"${a.comment}"` : undefined]
        .filter(Boolean)
        .join(" ");
      lines.push(`    ${a.type} ${a.name}${tail ? " " + tail : ""}`);
    }
    lines.push(`  }`);
  }

  return lines.join("\n");
}
