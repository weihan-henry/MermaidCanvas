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
  | "trapezoid-alt"
  // Extended shape aliases supported via @{ shape: ... } syntax.
  | "icon"
  | "image";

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

/** Map Mermaid v11.3+ shape names to our internal shape kinds where we have
 *  a reasonable equivalent. Unknown names fall back to "rect". */
const SHAPE_NAME_ALIAS: Record<string, FlowShape> = {
  rect: "rect",
  rectangle: "rect",
  "lin-rect": "rect",
  "sl-rect": "rect",
  "st-rect": "rect",
  "div-rect": "rect",
  "fr-rect": "rect",
  "bow-rect": "rect",
  "tag-rect": "rect",
  rounded: "round",
  round: "round",
  stadium: "stadium",
  pill: "stadium",
  subroutine: "subroutine",
  framed: "subroutine",
  proc: "subroutine",
  cyl: "cylinder",
  cylinder: "cylinder",
  "h-cyl": "cylinder",
  "lin-cyl": "cylinder",
  database: "cylinder",
  db: "cylinder",
  circ: "circle",
  circle: "circle",
  "sm-circ": "circle",
  "f-circ": "circle",
  "fr-circ": "circle",
  "dbl-circ": "double-circle",
  diam: "diamond",
  diamond: "diamond",
  rhombus: "diamond",
  decision: "diamond",
  hex: "hexagon",
  hexagon: "hexagon",
  prepare: "hexagon",
  "lean-r": "parallelogram",
  "lean-l": "parallelogram-alt",
  "in-out": "parallelogram",
  "out-in": "parallelogram-alt",
  "trap-b": "trapezoid",
  "trap-t": "trapezoid-alt",
  "curv-trap": "trapezoid",
  manual: "trapezoid",
  flag: "asymmetric",
  notch: "asymmetric",
  "notch-rect": "asymmetric",
  card: "asymmetric",
  icon: "icon",
  image: "image",
  img: "image",
};

interface ParsedNode {
  id: string;
  label: string;
  shape: FlowShape;
  /** Optional structured metadata from @{ ... } shape syntax. */
  extras?: Record<string, string | boolean | number>;
  /** Markdown label (parsed from backtick-quoted strings). */
  markdown?: boolean;
  /** Click handler / URL bound to this node. */
  click?: ClickAction;
  /** Tooltip text from the click directive. */
  tooltip?: string;
  /** Inline class names from `:::name` shorthand. */
  classes?: string[];
}

export interface ClickAction {
  kind: "callback" | "url";
  target: string;
  /** Anchor target for URL links (`_blank`, `_self`, `_parent`, `_top`). */
  linkTarget?: string;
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
  /** Accessibility statements (preserved for round-trip). */
  accTitle?: string;
  accDescr?: string;
  /** Raw frontmatter `---\nconfig: ...\n---` block (preserved verbatim). */
  frontmatter?: string;
  /** Inline `%%{init: ...}%%` theme/config directives (preserved verbatim). */
  initDirectives?: string[];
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
  const m = line.match(/^direction\s+(TB|TD|BT|LR|RL)\s*$/i);
  if (m) return normalizeDirection(m[1]);
  return undefined;
}

/** Decode HTML entity codes (`&#35;`, `&amp;`, `&quot;`, etc.) in a string. */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");
}

/** Strip outer quotes; detect backtick-quoted markdown form `"..."`. */
function unwrapLabel(s: string): { text: string; markdown: boolean } {
  const t = s.trim();
  // Markdown: starts with `"`+`<backtick>` and ends with `<backtick>`+`"`.
  const mdMatch = t.match(/^"`([\s\S]*)`"$/);
  if (mdMatch) return { text: decodeEntities(mdMatch[1]), markdown: true };
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return { text: decodeEntities(t.slice(1, -1)), markdown: false };
  }
  return { text: decodeEntities(t), markdown: false };
}

/** Strip a trailing `%% comment` from a line, respecting quoted strings. */
function stripTrailingComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length - 1; i++) {
    const c = line[i];
    if (c === '"' && !inSingle) inDouble = !inDouble;
    else if (c === "'" && !inDouble) inSingle = !inSingle;
    else if (!inDouble && !inSingle && c === "%" && line[i + 1] === "%") {
      return line.slice(0, i).trimEnd();
    }
  }
  return line;
}

/** Parse @{ key: value, key: value, ... } object syntax. */
function parseShapeObject(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  // Strip outer @{ ... }
  const inner = s.trim().replace(/^@\{/, "").replace(/\}$/, "").trim();
  // Split by commas at top level (no nested objects expected).
  const parts: string[] = [];
  let buf = "";
  let inSingle = false;
  let inDouble = false;
  for (const ch of inner) {
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    if (ch === "," && !inDouble && !inSingle) {
      parts.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf);
  for (const p of parts) {
    const eq = p.indexOf(":");
    if (eq < 0) continue;
    const k = p.slice(0, eq).trim();
    let v = p.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

/** Parse a node token like `A`, `A[Label]`, `A@{ shape: hex, label: "X" }`,
 *  `A:::className`. */
function parseNodeToken(token: string): ParsedNode | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  // Strip optional `:::className` class shorthand (may appear at the end).
  let core = trimmed;
  const classes: string[] = [];
  const classMatch = core.match(/:::([A-Za-z_][A-Za-z0-9_,]*)\s*$/);
  if (classMatch) {
    classes.push(...classMatch[1].split(","));
    core = core.slice(0, classMatch.index).trim();
  }

  // @{ ... } shape syntax: `A@{ shape: hex, label: "X" }`
  const atObj = core.match(/^([A-Za-z_][A-Za-z0-9_-]*)@(\{[\s\S]*\})$/);
  if (atObj) {
    const id = atObj[1];
    const obj = parseShapeObject(atObj[2]);
    const shapeName = obj.shape ?? (obj.img ? "image" : "rect");
    const shape = SHAPE_NAME_ALIAS[shapeName] ?? "rect";
    const label = obj.label ?? id;
    const node: ParsedNode = {
      id,
      label,
      shape,
      extras: { ...obj },
    };
    if (classes.length) node.classes = classes;
    return node;
  }

  for (const s of SHAPES) {
    const idx = core.indexOf(s.open);
    if (idx > 0 && core.endsWith(s.close)) {
      const id = core.slice(0, idx).trim();
      const labelRaw = core
        .slice(idx + s.open.length, core.length - s.close.length)
        .trim();
      if (!isValidId(id)) return null;
      const unwrapped = unwrapLabel(labelRaw);
      const node: ParsedNode = {
        id,
        label: unwrapped.text,
        shape: s.shape,
        markdown: unwrapped.markdown || undefined,
      };
      if (classes.length) node.classes = classes;
      return node;
    }
  }
  if (!isValidId(core)) return null;
  const node: ParsedNode = { id: core, label: core, shape: "rect" };
  if (classes.length) node.classes = classes;
  return node;
}

function isValidId(id: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(id);
}

/** Decode a Mermaid edge token into renderer-friendly metadata. */
export interface EdgeStyle {
  kind: "solid" | "thick" | "dotted" | "invisible";
  startMarker: "none" | "arrow" | "circle" | "cross";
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
  // Mermaid also supports `o--` and `x--` on the left side.
  if (tok.startsWith("o")) startMarker = "circle";
  if (tok.startsWith("x")) startMarker = "cross";
  const last = tok[tok.length - 1];
  if (last === ">") endMarker = "arrow";
  else if (last === "x") endMarker = "cross";
  else if (last === "o") endMarker = "circle";
  return { kind, startMarker, endMarker };
}

// Edge token grammar (subset of Mermaid):
const ARROW_TOKEN =
  "(?:" +
  // invisible
  "~~~+" +
  "|" +
  // dotted variants
  "[<ox]?-\\.+-?>?[ox]?" +
  "|" +
  // thick: ===, ====, ==>, <==>
  "[<ox]?=+>?[ox]?" +
  "|" +
  // solid: ---, ----, -->, <-->
  "[<ox]?-{2,}>?[ox]?" +
  ")";

// Optional inline label: --|text|--  or  -- text -->
const EDGE_RE = new RegExp(
  "^(?:([A-Za-z_][A-Za-z0-9_-]*)@)?" + // optional edge id prefix `e1@`
    "(.+?)\\s*" +
    "(" + ARROW_TOKEN + ")" +
    "\\s*(?:\\|([^|]+)\\|\\s*)?" +
    "(.+)$",
);

/** Rewrite the "text between halves" forms of an edge token into the canonical
 *  pipe form so EDGE_RE can match in one go:
 *    `A -- text --> B`     →  `A --|text|--> B`
 *    `A -- text ---B`      →  `A ---|text|--- B`
 *    `A == text ==> B`     →  `A ==|text|==> B`
 *    `A -. text .-> B`     →  `A -.->|text| B`  (dotted is asymmetric here)
 *  Conservative: only rewrite when both halves are valid arrow tokens.
 */
function preprocessEdgeText(line: string): string {
  // Solid:  `--` <text> `-->` / `---`
  let l = line.replace(
    /([<ox]?-{2,})\s+([^|<>=]+?)\s+(-{2,}>?[ox]?)/g,
    (_m, _open, text, close) => `${close}|${text.trim()}|`,
  );
  // Thick: `==` <text> `==>` / `===`
  l = l.replace(
    /([<ox]?=+)\s+([^|<>]+?)\s+(=+>?[ox]?)/g,
    (_m, _open, text, close) => `${close}|${text.trim()}|`,
  );
  // Dotted: `-.` <text> `.->` / `.-`
  l = l.replace(
    /([<ox]?-\.)\s+([^|<>]+?)\s+(\.+-?>?[ox]?)/g,
    (_m, _open, text, close) => `-${close}|${text.trim()}|`,
  );
  return l;
}

/** Expand the `A & B --> C & D` group-edge syntax into the cartesian product
 *  of individual edges. Operates on a single line and returns either the
 *  original line (no `&`) or a list of expanded lines (no `&`).
 */
function expandAmpersandEdges(line: string): string[] {
  // Only expand if the line actually contains `&` AND an arrow token.
  if (!line.includes("&")) return [line];
  const arrowRe = new RegExp(ARROW_TOKEN);
  if (!arrowRe.test(line)) return [line];

  // Walk left→right, splitting on arrow tokens to get a sequence of
  // "node groups" separated by arrows.
  const parts: { tokens: string[]; arrowAfter?: string; labelAfter?: string }[] = [];
  let rest = line;
  while (true) {
    const m = rest.match(EDGE_RE);
    if (!m) {
      // Tail: just one group.
      parts.push({ tokens: splitOnAmpersand(rest) });
      break;
    }
    const leftRaw = m[2].trim();
    const arrow = m[3];
    const label = m[4];
    const rightRaw = m[5].trim();
    parts.push({
      tokens: splitOnAmpersand(leftRaw),
      arrowAfter: arrow,
      labelAfter: label,
    });
    // The rightRaw may itself contain more arrows. Loop with rightRaw as the
    // next "line" to keep splitting.
    rest = rightRaw;
  }

  // If no group has more than one token AND no &-expansion happened, no need
  // to rewrite — return original.
  if (parts.every((p) => p.tokens.length === 1)) return [line];

  // Emit one edge per (left token, right token) for each adjacent pair.
  const out: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const left = parts[i].tokens;
    const right = parts[i + 1].tokens;
    const arrow = parts[i].arrowAfter!;
    const labelStr = parts[i].labelAfter ? `|${parts[i].labelAfter}|` : "";
    for (const a of left) {
      for (const b of right) {
        out.push(`${a} ${arrow}${labelStr} ${b}`);
      }
    }
  }
  return out;
}

/** Split a top-level expression on `&` while ignoring `&` inside brackets
 *  or quotes, so `A & B[Hello & world]` splits as ["A", "B[Hello & world]"]. */
function splitOnAmpersand(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let buf = "";
  for (const ch of s) {
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (!inDouble && !inSingle) {
      if (ch === "[" || ch === "(" || ch === "{" || ch === "<") depth++;
      else if (ch === "]" || ch === ")" || ch === "}" || ch === ">") depth--;
    }
    if (ch === "&" && depth === 0 && !inDouble && !inSingle) {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** Try to parse a standalone edge-property statement like `e1@{ animate: true }`.
 *  Returns the edge id and the parsed properties, or null. */
function parseEdgePropertyStatement(
  line: string,
): { id: string; props: Record<string, string> } | null {
  const m = line.match(/^([A-Za-z_][A-Za-z0-9_-]*)@(\{[\s\S]*\})\s*$/);
  if (!m) return null;
  return { id: m[1], props: parseShapeObject(m[2]) };
}

interface ClickStatement {
  nodeId: string;
  action: ClickAction;
  tooltip?: string;
}

/** Try to parse `click NODE callback [tooltip]`, `click NODE call cb()`,
 *  `click NODE "url" [tooltip] [_target]`, or `click NODE href "url"`. */
function parseClickStatement(line: string): ClickStatement | null {
  const m = line.match(/^click\s+(\S+)\s+(.+)$/i);
  if (!m) return null;
  const nodeId = m[1];
  let rest = m[2].trim();

  // URL form: starts with `href` or with a quoted string.
  const hrefMatch = rest.match(/^href\s+(.+)$/i);
  if (hrefMatch) rest = hrefMatch[1].trim();

  const urlQuoted = rest.match(/^"([^"]*)"\s*(?:"([^"]*)")?\s*(_self|_blank|_parent|_top)?\s*$/);
  if (urlQuoted) {
    return {
      nodeId,
      action: { kind: "url", target: urlQuoted[1], linkTarget: urlQuoted[3] },
      tooltip: urlQuoted[2],
    };
  }

  // Callback form: `call cb()` or just `cb`.
  const callMatch = rest.match(/^call\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*(?:"([^"]*)")?\s*$/i);
  if (callMatch) {
    return {
      nodeId,
      action: { kind: "callback", target: callMatch[1] },
      tooltip: callMatch[2],
    };
  }
  const bareCb = rest.match(/^([A-Za-z_]\w*)\s*(?:"([^"]*)")?\s*$/);
  if (bareCb) {
    return {
      nodeId,
      action: { kind: "callback", target: bareCb[1] },
      tooltip: bareCb[2],
    };
  }
  return null;
}

/** Split a line into multiple edge segments along arrow tokens, e.g.
 *  `A -->|t| B<--C` becomes two edges A→B (label t) and C→B.
 *  Returns an array of triples [leftToken, arrowToken, label?]. */
function splitMultiEdge(line: string): {
  leftToken: string;
  arrow: string;
  label?: string;
  rightToken: string;
}[] {
  const out: { leftToken: string; arrow: string; label?: string; rightToken: string }[] = [];
  let rest = line;
  // Find consecutive edge tokens. We loop while the line matches EDGE_RE; for
  // each match, push (left, arrow, label, firstRightSegment). The remainder
  // becomes (firstRightSegment, …).
  let leftCarry: string | null = null;
  while (true) {
    const m = rest.match(EDGE_RE);
    if (!m) break;
    const left = leftCarry ?? m[2].trim();
    const arrow = m[3];
    const label = m[4];
    const rightRest = m[5].trim();
    // Does rightRest contain another arrow? Find the first node token
    // followed by another arrow.
    const arrowRe = new RegExp(ARROW_TOKEN);
    const nextArrowIdx = rightRest.search(arrowRe);
    if (nextArrowIdx >= 0) {
      // Split: rightToken is everything before the next arrow.
      const rightToken = rightRest.slice(0, nextArrowIdx).trim();
      out.push({ leftToken: left, arrow, label, rightToken });
      // Next iteration: start from rightToken as the new left.
      leftCarry = rightToken;
      rest = rightRest.slice(nextArrowIdx);
    } else {
      out.push({ leftToken: left, arrow, label, rightToken: rightRest });
      break;
    }
  }
  return out;
}

export function parseMermaid(code: string): ParseResult {
  // Route by diagram header.
  const firstNonEmpty = code
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("%%"));
  if (firstNonEmpty && /^erDiagram\b/i.test(firstNonEmpty)) {
    return parseErDiagram(code);
  }

  // Extract frontmatter `---\n ... \n---` if present.
  let frontmatter: string | undefined;
  let body = code;
  const fmMatch = code.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fmMatch) {
    frontmatter = fmMatch[1];
    body = code.slice(fmMatch[0].length);
  }

  const rawLines = body.split("\n");
  const errors: ParseError[] = [];

  const nodeMap = new Map<string, ParsedNode>();
  const edges: Edge[] = [];
  let edgeCounter = 0;
  let sawHeader = false;
  let direction: LayoutDirection | undefined;
  let accTitle: string | undefined;
  let accDescr: string | undefined;
  const initDirectives: string[] = [];

  interface SubgraphInfo {
    id: string;
    title: string;
    direction?: LayoutDirection;
  }
  const subgraphStack: SubgraphInfo[] = [];
  const parentOf = new Map<string, string>();
  const subgraphTitles = new Map<string, string>();
  const subgraphDirs = new Map<string, LayoutDirection>();
  const clickByNode = new Map<string, ClickStatement>();
  /** Deferred edge property assignments: `e1@{ animate: true, curve: linear }`.
   *  Applied after all edges are parsed so they can reach edges defined later. */
  const edgePropOverrides: { id: string; props: Record<string, string> }[] = [];

  // Pre-pass to extract %%{init: ...}%% directives (single-line form).
  for (const l of rawLines) {
    const trimmed = l.trim();
    const initM = trimmed.match(/^%%\{init:\s*([\s\S]*?)\}%%$/);
    if (initM) initDirectives.push(trimmed);
  }

  for (let i = 0; i < rawLines.length; i++) {
    const original = rawLines[i];
    // Strip trailing %% comments (but keep init directives intact).
    let line = stripTrailingComment(original).trim();
    if (!line) continue;
    if (line.startsWith("%%")) continue; // line is a comment / init directive
    // Mermaid accepts a trailing `;` on any statement.
    if (line.endsWith(";")) line = line.slice(0, -1).trimEnd();

    // Diagram header
    const headerMatch = line.match(/^(flowchart|graph)\s+(\S+)/i);
    if (headerMatch) {
      sawHeader = true;
      const dir = headerMatch[2];
      if (isDirection(dir)) direction = normalizeDirection(dir);
      continue;
    }

    // direction inside subgraph
    const dirOnly = parseDirectionStatement(line);
    if (dirOnly) {
      if (subgraphStack.length > 0) {
        subgraphStack[subgraphStack.length - 1].direction = dirOnly;
        subgraphDirs.set(subgraphStack[subgraphStack.length - 1].id, dirOnly);
      } else {
        direction = dirOnly;
      }
      continue;
    }

    // accTitle / accDescr
    const accT = line.match(/^accTitle\s*:\s*(.+)$/i);
    if (accT) { accTitle = accT[1].trim(); continue; }
    const accD = line.match(/^accDescr\s*(?::\s*(.+)|\{([\s\S]*?)\})/i);
    if (accD) { accDescr = (accD[1] ?? accD[2] ?? "").trim(); continue; }

    // click bindings
    const click = parseClickStatement(line);
    if (click) {
      clickByNode.set(click.nodeId, click);
      continue;
    }

    // subgraph open: `subgraph id` / `subgraph id [Title]` / `subgraph "Title"`
    const sgOpen = line.match(
      /^subgraph\s+(?:([A-Za-z_][A-Za-z0-9_-]*)\s*(?:\[([^\]]*)\]|\s+"([^"]*)")?|"([^"]*)")\s*$/i,
    );
    if (sgOpen) {
      const id = sgOpen[1] ?? `sg_${subgraphStack.length}_${i}`;
      const title = sgOpen[2] ?? sgOpen[3] ?? sgOpen[4] ?? id;
      if (!nodeMap.has(id)) {
        nodeMap.set(id, { id, label: title, shape: "rect" });
      }
      subgraphTitles.set(id, title);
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

    // Standalone edge-property line: `e1@{ animate: true, curve: linear }`.
    // We only treat it as such when the entire line is `id@{...}` with no
    // surrounding tokens — otherwise it's the node @{ shape: ... } form,
    // which parseNodeToken handles.
    const arrowRe = new RegExp(ARROW_TOKEN);
    if (!arrowRe.test(line)) {
      const ep = parseEdgePropertyStatement(line);
      if (ep) {
        edgePropOverrides.push(ep);
        continue;
      }
    }

    // Rewrite dual-half label forms (`A -- text --> B`) into the canonical
    // pipe form so the EDGE_RE matcher sees them as single arrow tokens.
    const lineForEdges = preprocessEdgeText(line);

    // Expand `&` group syntax (`A & B --> C & D`) into multiple lines, each
    // a simple `A --> C` style edge. If the line has no `&`, returns the
    // line as-is in a one-element array.
    const expanded = expandAmpersandEdges(lineForEdges);

    let anyEdge = false;
    for (const expandedLine of expanded) {
      const segments = splitMultiEdge(expandedLine);
      if (segments.length === 0) continue;
      anyEdge = true;
      for (const seg of segments) {
        let leftToken = seg.leftToken;
        let edgeId: string | undefined;
        const idM = leftToken.match(/^([A-Za-z_][A-Za-z0-9_-]*)@(.*)$/);
        if (idM && !/[\[\(\{>]/.test(idM[1])) {
          const rest = idM[2].trim();
          if (rest === "") {
            edgeId = idM[1];
            leftToken = idM[1];
          }
        }
        const left = parseNodeToken(leftToken);
        const right = parseNodeToken(seg.rightToken);
        if (!left || !right) {
          errors.push({
            line: i + 1,
            text: original,
            message: !left
              ? `Invalid source node "${leftToken}".`
              : `Invalid target node "${seg.rightToken}".`,
          });
          continue;
        }
        const claim = (n: ParsedNode) => {
          if (!nodeMap.has(n.id) || (n.label !== n.id && n.label !== "")) {
            nodeMap.set(n.id, n);
          }
          if (n.classes?.length) {
            const existing = nodeMap.get(n.id)!;
            existing.classes = [...new Set([...(existing.classes ?? []), ...n.classes])];
          }
          if (currentParent && !parentOf.has(n.id))
            parentOf.set(n.id, currentParent);
        };
        claim(left);
        claim(right);

        const style = classifyArrow(seg.arrow);
        const markerKindFor = (m: EdgeStyle["endMarker"]) => {
          switch (m) {
            case "arrow": return "arrow" as const;
            case "circle": return "zero-or-one" as const;
            case "cross": return "arrow-open" as const;
            default: return "none" as const;
          }
        };
        edges.push({
          id: edgeId ?? `e${edgeCounter++}-${left.id}-${right.id}`,
          source: left.id,
          target: right.id,
          label: seg.label?.trim() || undefined,
          animated: style.kind === "dotted",
          data: {
            arrow: seg.arrow,
            edgeKind: style.kind,
            markers: {
              source: markerKindFor(style.startMarker),
              target: markerKindFor(style.endMarker),
            },
          },
        });
      }
    }
    if (anyEdge) continue;

    // Bare node declaration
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
    else if (n.label !== n.id) nodeMap.set(n.id, n);
    if (n.classes?.length) {
      const existing = nodeMap.get(n.id)!;
      existing.classes = [...new Set([...(existing.classes ?? []), ...n.classes])];
    }
    if (currentParent && !parentOf.has(n.id))
      parentOf.set(n.id, currentParent);
  }

  if (!sawHeader && rawLines.some((l) => l.trim() && !l.trim().startsWith("%%"))) {
    errors.push({
      line: 1,
      text: rawLines[0] ?? "",
      message: `Missing diagram header — expected "flowchart TD" (or LR/BT/RL), or "erDiagram", on the first non-empty line.`,
    });
  }

  // Apply click bindings.
  for (const [nodeId, c] of clickByNode) {
    const n = nodeMap.get(nodeId);
    if (!n) continue;
    n.click = c.action;
    n.tooltip = c.tooltip;
  }

  // Apply deferred edge property overrides (`e1@{ animate: true, curve: ... }`).
  for (const { id: eid, props } of edgePropOverrides) {
    const edge = edges.find((e) => e.id === eid);
    if (!edge) continue;
    edge.data = { ...(edge.data ?? {}) };
    if (props.curve) edge.data.curve = props.curve;
    if (props.animate === "true" || props.animation) {
      edge.animated = true;
      if (props.animation) edge.data.animation = props.animation;
    }
    edge.data.props = { ...(edge.data.props ?? {}), ...props };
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
        markdown: n.markdown,
        extras: n.extras,
        click: n.click,
        tooltip: n.tooltip,
        classes: n.classes,
        subgraphDirection: isSubgraph ? subgraphDirs.get(id) : undefined,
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

  return {
    nodes,
    edges,
    errors,
    direction,
    accTitle,
    accDescr,
    frontmatter,
    initDirectives: initDirectives.length ? initDirectives : undefined,
  };
}
