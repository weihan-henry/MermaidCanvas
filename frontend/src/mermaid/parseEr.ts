import type { Node, Edge } from "reactflow";
import type { MarkerKind } from "../store/graphStore";
import type { LayoutDirection, ParseError, ParseResult } from "./parse";
import { parseDirectionStatement } from "./parse";

// Cardinality tokens, in order of length so the longest match wins first.
const LEFT_CARDS = ["||", "|o", "}o", "}|", "o{", "|{"];
const RIGHT_CARDS = ["||", "o|", "o{", "|{", "}o", "}|"];

/** Map a cardinality token (as it appears next to an entity) to a marker kind.
 *  The token is read with its "outer" character pointing AT the entity, e.g.
 *  on the left side `||` reads as bar-bar adjacent to the entity (one),
 *  `}o` reads as crow-circle (zero or many).
 */
function leftCardToMarker(card: string): MarkerKind {
  switch (card) {
    case "||": return "one";
    case "|o": return "zero-or-one";
    case "}o": return "zero-or-many";
    case "}|": return "one-or-many";
    case "o{": return "zero-or-many";
    case "|{": return "one-or-many";
    default: return "none";
  }
}

function rightCardToMarker(card: string): MarkerKind {
  switch (card) {
    case "||": return "one";
    case "o|": return "zero-or-one";
    case "o{": return "zero-or-many";
    case "|{": return "one-or-many";
    case "}o": return "zero-or-many";
    case "}|": return "one-or-many";
    default: return "none";
  }
}

const ID_RE = /[A-Za-z_][A-Za-z0-9_-]*/;

// LEFT  leftCard  link  rightCard  RIGHT  [: label]
// link  is ---|--|..|.- (we accept "--" or "..")
const ER_LINE_RE = new RegExp(
  "^(" + ID_RE.source + ")" +
    "\\s+(\\|\\||\\|o|\\}o|\\}\\||o\\{|\\|\\{)" +     // left card
    "\\s*(--|\\.\\.|\\.-|-\\.)\\s*" +                  // link
    "(\\|\\||o\\||o\\{|\\|\\{|\\}o|\\}\\|)" +          // right card
    "\\s+(" + ID_RE.source + ")" +
    "(?:\\s*:\\s*(.+))?" +                             // optional label
    "\\s*$",
);

void LEFT_CARDS;
void RIGHT_CARDS;

function stripQuotes(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

export interface ErAttribute {
  type: string;
  name: string;
  key?: string; // PK / FK
  comment?: string;
}

export function parseErDiagram(code: string): ParseResult {
  const rawLines = code.split("\n");
  const errors: ParseError[] = [];
  const nodeIds: string[] = [];
  const nodeIdSet = new Set<string>();
  const attributes = new Map<string, ErAttribute[]>();
  const edges: Edge[] = [];
  let edgeCounter = 0;

  let inEntity: string | null = null;
  let direction: LayoutDirection | undefined;

  for (let i = 0; i < rawLines.length; i++) {
    const original = rawLines[i];
    const line = original.trim();
    if (!line || line.startsWith("%%")) continue;
    if (/^erDiagram\b/i.test(line)) continue;

    const dirOnly = parseDirectionStatement(line);
    if (dirOnly) {
      direction = dirOnly;
      continue;
    }

    // Entity attribute block opener: `ENTITY {`
    const openMatch = line.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*\{\s*$/);
    if (openMatch) {
      const id = openMatch[1];
      if (!nodeIdSet.has(id)) {
        nodeIdSet.add(id);
        nodeIds.push(id);
      }
      inEntity = id;
      attributes.set(id, attributes.get(id) ?? []);
      continue;
    }
    if (line === "}") {
      inEntity = null;
      continue;
    }

    if (inEntity) {
      // Attribute line: TYPE NAME [PK|FK] ["comment"]
      const attrMatch = line.match(
        /^(\S+)\s+(\S+)(?:\s+(PK|FK|UK))?(?:\s+"([^"]*)")?\s*$/,
      );
      if (attrMatch) {
        const [, type, name, key, comment] = attrMatch;
        const list = attributes.get(inEntity) ?? [];
        list.push({ type, name, key, comment });
        attributes.set(inEntity, list);
      }
      continue;
    }

    const m = line.match(ER_LINE_RE);
    if (!m) {
      errors.push({
        line: i + 1,
        text: original,
        message: `Could not parse ER line — expected "ENTITY card --|.. card ENTITY : label".`,
      });
      continue;
    }

    const [, leftId, leftCard, , rightCard, rightId, rawLabel] = m;
    const label = rawLabel ? stripQuotes(rawLabel) : undefined;

    for (const id of [leftId, rightId]) {
      if (!nodeIdSet.has(id)) {
        nodeIdSet.add(id);
        nodeIds.push(id);
      }
    }

    edges.push({
      id: `er${edgeCounter++}-${leftId}-${rightId}`,
      source: leftId,
      target: rightId,
      label,
      data: {
        markers: {
          // Source-side marker is the LEFT cardinality (drawn pointing back
          // toward the left entity since markerStart auto-flips).
          source: leftCardToMarker(leftCard),
          target: rightCardToMarker(rightCard),
        },
      },
    });
  }

  // Lay out entities in a simple grid (auto-layout will replace this).
  const nodes: Node[] = nodeIds.map((id, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const attrs = attributes.get(id);
    const hasAttrs = attrs && attrs.length > 0;
    // Estimated rendered size — used by Dagre to avoid overlap. With the
    // table now shrink-to-fit, width tracks the widest row's content so we
    // don't reserve more space than the rendered card actually needs.
    const longestType = hasAttrs
      ? Math.max(...attrs!.map((a) => a.type.length))
      : 0;
    const longestName = hasAttrs
      ? Math.max(...attrs!.map((a) => a.name.length))
      : 0;
    const longestKey = hasAttrs
      ? Math.max(...attrs!.map((a) => (a.key ?? "").length))
      : 0;
    const charPx = 7.5;
    const width = hasAttrs
      ? Math.max(
          id.length * 9 + 24,
          longestType * charPx + longestName * charPx + longestKey * charPx + 80,
        )
      : 160;
    const height = hasAttrs ? 32 + attrs!.length * 22 : 60;
    return {
      id,
      type: "editable",
      data: {
        label: id,
        shape: hasAttrs ? "entity" : "rect",
        attributes: attrs,
      },
      position: { x: 80 + col * 240, y: 80 + row * 160 },
      width,
      height,
    };
  });

  return { nodes, edges, errors, direction };
}
