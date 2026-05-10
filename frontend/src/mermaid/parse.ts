import type { Node, Edge } from "reactflow";
import { parseErDiagram } from "./parseEr";

export type FlowShape =
  | "rect"
  | "round"
  | "stadium"
  | "diamond"
  | "circle"
  | "subroutine"
  | "cylinder"
  | "double-circle"
  | "asymmetric"
  | "hexagon"
  | "parallelogram"
  | "parallelogram-alt"
  | "trapezoid"
  | "trapezoid-alt";

interface NodeShape {
  open: string;
  close: string;
  shape: FlowShape;
}

// Order matters: longer / more-specific tokens must be tried first so e.g.
// `[[` isn't shadowed by `[`.
const SHAPES: NodeShape[] = [
  { open: "(((", close: ")))", shape: "double-circle" },
  { open: "([", close: "])", shape: "stadium" },
  { open: "[[", close: "]]", shape: "subroutine" },
  { open: "[(", close: ")]", shape: "cylinder" },
  { open: "((", close: "))", shape: "circle" },
  { open: "{{", close: "}}", shape: "hexagon" },
  { open: "[/", close: "/]", shape: "parallelogram" },
  { open: "[\\", close: "\\]", shape: "parallelogram-alt" },
  { open: "[/", close: "\\]", shape: "trapezoid" },
  { open: "[\\", close: "/]", shape: "trapezoid-alt" },
  { open: ">", close: "]", shape: "asymmetric" },
  { open: "[", close: "]", shape: "rect" },
  { open: "(", close: ")", shape: "round" },
  { open: "{", close: "}", shape: "diamond" },
];

interface ParsedNode {
  id: string;
  label: string;
  shape: NodeShape["shape"];
}

export interface ParseError {
  line: number;
  text: string;
  message: string;
}

export type LayoutDirection = "TB" | "LR" | "BT" | "RL";

export interface ParseResult {
  nodes: Node[];
  edges: Edge[];
  errors: ParseError[];
  direction?: LayoutDirection;
}

const DIRECTION_RE = /^(TB|TD|BT|LR|RL)$/i;
function normalizeDirection(d: string): LayoutDirection {
  const u = d.toUpperCase();
  if (u === "TD") return "TB";
  return u as LayoutDirection;
}
function isDirection(s: string): boolean {
  return DIRECTION_RE.test(s);
}
export function parseDirectionStatement(line: string): LayoutDirection | undefined {
  // Standalone "direction TB" line.
  const m = line.match(/^direction\s+(TB|TD|BT|LR|RL)\s*$/i);
  if (m) return normalizeDirection(m[1]);
  return undefined;
}

function parseNodeToken(token: string): ParsedNode | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  for (const s of SHAPES) {
    const idx = trimmed.indexOf(s.open);
    if (idx > 0 && trimmed.endsWith(s.close)) {
      const id = trimmed.slice(0, idx).trim();
      const label = trimmed
        .slice(idx + s.open.length, trimmed.length - s.close.length)
        .trim();
      if (!isValidId(id)) return null;
      return { id, label: stripQuotes(label), shape: s.shape };
    }
  }
  if (!isValidId(trimmed)) return null;
  return { id: trimmed, label: trimmed, shape: "rect" };
}

function isValidId(id: string): boolean {
  return /^[A-Za-z0-9_]+$/.test(id);
}

/** Decode a Mermaid edge token into renderer-friendly metadata. */
export interface EdgeStyle {
  kind: "solid" | "thick" | "dotted" | "invisible";
  /** marker on the source side (start) */
  startMarker: "none" | "arrow" | "circle" | "cross";
  /** marker on the target side (end) */
  endMarker: "none" | "arrow" | "circle" | "cross";
}

export function classifyArrow(tok: string): EdgeStyle {
  if (/^~~~+$/.test(tok)) {
    return { kind: "invisible", startMarker: "none", endMarker: "none" };
  }
  let kind: EdgeStyle["kind"] = "solid";
  if (/=/.test(tok)) kind = "thick";
  else if (/\./.test(tok)) kind = "dotted";

  let startMarker: EdgeStyle["startMarker"] = "none";
  let endMarker: EdgeStyle["endMarker"] = "none";
  if (tok.startsWith("<")) startMarker = "arrow";
  const last = tok[tok.length - 1];
  if (last === ">") endMarker = "arrow";
  else if (last === "x") endMarker = "cross";
  else if (last === "o") endMarker = "circle";
  return { kind, startMarker, endMarker };
}

function stripQuotes(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

// Edge token grammar (subset of Mermaid):
//   - Solid:    "---", "----", ... with optional arrow head "-->", "--->", and
//               optional left arrow "<--"; cross/circle ends "x"/"o"
//   - Thick:    "===", "====", with arrow "==>", "===>"; bidirectional "<==>"
//   - Dotted:   "-.-", "-..-", with arrow "-.->", "-..->"
//   - Invisible:"~~~"
// Optional inline label form: `A -- text --> B` (text between the two dashes)
const ARROW_TOKEN =
  "(?:" +
  // invisible
  "~~~+" +
  "|" +
  // dotted variants: -.->  -..->  -.-  -..-  with optional leading <
  "<?-\\.+-?>?[ox]?" +
  "|" +
  // thick: ===, ====, ==>, ===>, <==>
  "<?=+>?[ox]?" +
  "|" +
  // solid: ---, ----, -->, --->, <-->, --x, --o
  "<?-{2,}>?[ox]?" +
  ")";

// Optional inline label: --|text|-- or -- text --  (we support both forms).
const EDGE_RE = new RegExp(
  "^(.+?)\\s*" +
    "(" + ARROW_TOKEN + ")" +
    "\\s*(?:\\|([^|]+)\\|\\s*)?" +
    "(.+)$",
);

export function parseMermaid(code: string): ParseResult {
  // Route by diagram header.
  const firstNonEmpty = code
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("%%"));
  if (firstNonEmpty && /^erDiagram\b/i.test(firstNonEmpty)) {
    return parseErDiagram(code);
  }

  const rawLines = code.split("\n");
  const errors: ParseError[] = [];

  const nodeMap = new Map<string, ParsedNode>();
  const edges: Edge[] = [];
  let edgeCounter = 0;
  let sawHeader = false;
  let direction: LayoutDirection | undefined;

  // Subgraph tracking. When we encounter `subgraph id [Title]`, push onto the
  // stack; the top of the stack is the parent for any nodes parsed until the
  // matching `end`. Subgraphs are themselves emitted as nodes of shape
  // "subgraph" with a parent pointer of their own (for nested subgraphs).
  interface SubgraphInfo {
    id: string;
    title: string;
  }
  const subgraphStack: SubgraphInfo[] = [];
  const parentOf = new Map<string, string>();
  const subgraphTitles = new Map<string, string>();

  for (let i = 0; i < rawLines.length; i++) {
    const original = rawLines[i];
    const line = original.trim();
    if (!line || line.startsWith("%%")) continue;

    const headerMatch = line.match(/^(flowchart|graph)\s+(\S+)/i);
    if (headerMatch) {
      sawHeader = true;
      const dir = headerMatch[2];
      if (isDirection(dir)) direction = normalizeDirection(dir);
      continue;
    }

    const dirOnly = parseDirectionStatement(line);
    if (dirOnly) {
      direction = dirOnly;
      continue;
    }

    // subgraph open: `subgraph id` or `subgraph id[Title]` or `subgraph "Title"`
    const sgOpen = line.match(
      /^subgraph\s+(?:([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[([^\]]*)\])?|"([^"]*)")\s*$/i,
    );
    if (sgOpen) {
      const id = sgOpen[1] ?? `sg_${subgraphStack.length}_${i}`;
      const title = sgOpen[2] ?? sgOpen[3] ?? id;
      // Track subgraph as a node entry.
      if (!nodeMap.has(id)) {
        nodeMap.set(id, { id, label: title, shape: "rect" }); // placeholder; below we mark as subgraph
      }
      subgraphTitles.set(id, title);
      // Track parent of subgraph itself if nested.
      if (subgraphStack.length > 0) {
        parentOf.set(id, subgraphStack[subgraphStack.length - 1].id);
      }
      subgraphStack.push({ id, title });
      continue;
    }
    if (/^end\s*$/i.test(line)) {
      subgraphStack.pop();
      continue;
    }

    const currentParent =
      subgraphStack.length > 0
        ? subgraphStack[subgraphStack.length - 1].id
        : undefined;

    const m = line.match(EDGE_RE);
    if (m) {
      const left = parseNodeToken(m[1]);
      const arrow = m[2];
      const label = m[3]?.trim();
      const right = parseNodeToken(m[4]);

      if (!left) {
        errors.push({
          line: i + 1,
          text: original,
          message: `Invalid source node "${m[1].trim()}" — node IDs must be alphanumeric/underscore.`,
        });
        continue;
      }
      if (!right) {
        errors.push({
          line: i + 1,
          text: original,
          message: `Invalid target node "${m[4].trim()}" — node IDs must be alphanumeric/underscore.`,
        });
        continue;
      }

      const claim = (n: ParsedNode) => {
        if (!nodeMap.has(n.id) || n.label !== n.id) nodeMap.set(n.id, n);
        // Mermaid claims a node for a subgraph on its FIRST mention inside
        // any subgraph — even if it was previously referenced at top level
        // (e.g. by an edge declared above the subgraph block).
        if (currentParent && !parentOf.has(n.id))
          parentOf.set(n.id, currentParent);
      };
      claim(left);
      claim(right);

      const style = classifyArrow(arrow);
      const markerKindFor = (m: EdgeStyle["endMarker"]) => {
        switch (m) {
          case "arrow": return "arrow" as const;
          case "circle": return "zero-or-one" as const; // hollow circle
          case "cross": return "arrow-open" as const; // closest visual stand-in
          default: return "none" as const;
        }
      };
      edges.push({
        id: `e${edgeCounter++}-${left.id}-${right.id}`,
        source: left.id,
        target: right.id,
        label: label || undefined,
        animated: style.kind === "dotted",
        data: {
          arrow,
          edgeKind: style.kind,
          markers: {
            source: markerKindFor(style.startMarker),
            target: markerKindFor(style.endMarker),
          },
        },
      });
    } else {
      const n = parseNodeToken(line);
      if (!n) {
        errors.push({
          line: i + 1,
          text: original,
          message: `Could not parse line — expected a node declaration or "A --> B" edge.`,
        });
        continue;
      }
      if (!nodeMap.has(n.id)) nodeMap.set(n.id, n);
      if (currentParent && !parentOf.has(n.id))
        parentOf.set(n.id, currentParent);
    }
  }

  if (!sawHeader && rawLines.some((l) => l.trim() && !l.trim().startsWith("%%"))) {
    errors.push({
      line: 1,
      text: rawLines[0] ?? "",
      message: `Missing diagram header — expected "flowchart TD" (or LR/BT/RL), or "erDiagram", on the first non-empty line.`,
    });
  }

  const ids = Array.from(nodeMap.keys());
  const nodes: Node[] = ids.map((id, i) => {
    const n = nodeMap.get(id)!;
    const col = i % 3;
    const row = Math.floor(i / 3);
    const isSubgraph = subgraphTitles.has(id);
    const base: Node = {
      id,
      type: isSubgraph ? "group" : "editable",
      data: {
        label: isSubgraph ? subgraphTitles.get(id)! : n.label,
        shape: isSubgraph ? "subgraph" : n.shape,
      },
      position: { x: 100 + col * 220, y: 80 + row * 130 },
    };
    if (isSubgraph) {
      base.style = { width: 240, height: 160 };
    }
    const parent = parentOf.get(id);
    if (parent) {
      base.parentNode = parent;
      base.extent = "parent";
    }
    return base;
  });

  // React Flow requires a parent node to appear before its children in the
  // nodes array; with nested subgraphs we topologically sort by parent depth.
  const depthOf = (id: string): number => {
    let d = 0;
    let cur: string | undefined = parentOf.get(id);
    while (cur) {
      d++;
      cur = parentOf.get(cur);
    }
    return d;
  };
  nodes.sort((a, b) => depthOf(a.id) - depthOf(b.id));

  return { nodes, edges, errors, direction };
}
