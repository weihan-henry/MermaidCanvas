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

/** Re-quote a label, re-introducing the markdown backticks if the node was
 *  originally parsed from a backtick-quoted Markdown string. */
function quoteLabel(label: string, markdown: boolean): string {
  if (markdown) return `"\`${label}\`"`;
  if (/[\s"'<>&]/.test(label)) return `"${label.replace(/"/g, "&quot;")}"`;
  return label;
}

function wrapNode(n: Node): string {
  const shape = (n.data?.shape as string) || "rect";
  const extras = n.data?.extras as Record<string, string> | undefined;
  const markdown = !!n.data?.markdown;

  // @{ shape: ... } form: only when we have either an icon or image extra, or
  // a shape that has no bracket equivalent.
  if (extras && (shape === "icon" || shape === "image" || extras.icon || extras.img)) {
    const pairs: string[] = [];
    for (const [k, v] of Object.entries(extras)) {
      pairs.push(`${k}: ${/[\s,]/.test(String(v)) ? `"${v}"` : v}`);
    }
    return `${n.id}@{ ${pairs.join(", ")} }`;
  }

  const [open, close] = SHAPE_WRAP[shape] || SHAPE_WRAP.rect;
  const label = (n.data?.label as string) ?? n.id;
  if (label === n.id && shape === "rect" && !n.data?.classes) return n.id;
  let out = `${n.id}${open}${quoteLabel(label, markdown)}${close}`;
  const classes = n.data?.classes as string[] | undefined;
  if (classes?.length) out += `:::${classes.join(",")}`;
  return out;
}

/** Emit `click NODE ...` statements for nodes carrying click data. */
function clickStatementsFor(nodes: Node[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    const click = n.data?.click as
      | { kind: "url" | "callback"; target: string; linkTarget?: string }
      | undefined;
    if (!click) continue;
    const tip = n.data?.tooltip as string | undefined;
    const tipQ = tip ? ` "${tip}"` : "";
    if (click.kind === "url") {
      const lt = click.linkTarget ? ` ${click.linkTarget}` : "";
      out.push(`  click ${n.id} "${click.target}"${tipQ}${lt}`);
    } else {
      out.push(`  click ${n.id} ${click.target}${tipQ}`);
    }
  }
  return out;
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

  const edgesHere = edgeBuckets.get(parentId) ?? [];
  for (const line of edgesHere) out.push(indent + line);

  for (const child of children) {
    if (child.data?.shape === "subgraph") {
      const title = (child.data?.label as string) ?? child.id;
      out.push(`${indent}subgraph ${child.id}[${title}]`);
      const sgDir = child.data?.subgraphDirection as string | undefined;
      if (sgDir) out.push(`${indent}  direction ${sgDir}`);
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

export function serializeToMermaid(
  nodes: Node[],
  edges: Edge[],
  meta?: {
    accTitle?: string;
    accDescr?: string;
    frontmatter?: string;
    initDirectives?: string[];
    direction?: string;
  },
): string {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const byParent = new Map<string | undefined, Node[]>();
  for (const n of nodes) {
    const p = n.parentNode || undefined;
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(n);
  }

  const edgeBuckets = new Map<string | undefined, string[]>();
  const referenced = new Set<string>();
  for (const e of edges) {
    const src = nodeMap.get(e.source);
    const tgt = nodeMap.get(e.target);
    if (!src || !tgt) continue;
    referenced.add(e.source);
    referenced.add(e.target);
    const arrow = (e.data?.arrow as string) || "-->";
    const label = e.label ? `|${e.label}|` : "";
    // Edge IDs round-trip via the `eX@-->` prefix when the id was user-set.
    const ePrefix = /^[A-Za-z_]\w*$/.test(e.id) && !/^e\d+-/.test(e.id) ? `${e.id}@` : "";
    const line = `${ePrefix}${wrapNode(src)} ${arrow}${label} ${wrapNode(tgt)}`;
    const bucket = src.parentNode === tgt.parentNode ? src.parentNode || undefined : undefined;
    if (!edgeBuckets.has(bucket)) edgeBuckets.set(bucket, []);
    edgeBuckets.get(bucket)!.push(line);
  }

  const lines: string[] = [];

  // Preserve frontmatter / init directives verbatim at the top.
  if (meta?.frontmatter) lines.push("---", meta.frontmatter, "---");
  if (meta?.initDirectives) for (const d of meta.initDirectives) lines.push(d);

  lines.push(`flowchart ${meta?.direction ?? "TD"}`);

  if (meta?.accTitle) lines.push(`  accTitle: ${meta.accTitle}`);
  if (meta?.accDescr) lines.push(`  accDescr: ${meta.accDescr}`);

  const emittedNodes = new Set<string>();
  lines.push(...renderGroup(undefined, "  ", byParent, edgeBuckets, emittedNodes));

  for (const n of nodes) {
    if (n.parentNode) continue;
    if (n.data?.shape === "subgraph") continue;
    if (emittedNodes.has(n.id)) continue;
    if (!referenced.has(n.id)) {
      lines.push(`  ${wrapNode(n)}`);
      emittedNodes.add(n.id);
    }
  }

  lines.push(...clickStatementsFor(nodes));

  return lines.join("\n");
}
