import { create } from "zustand";
import {
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
} from "reactflow";
import { parseMermaid } from "../mermaid/parse";
import { serializeToMermaid } from "../mermaid/serialize";
import { serializeErDiagram } from "../mermaid/serializeEr";
import { autoLayout, assignBestHandles, relativizeChildPositions } from "../mermaid/layout";
import type { LayoutDirection } from "../mermaid/parse";
import { tangentFor, type ShapeKind as HandleShape } from "../nodeHandles";
import { useToastStore } from "./toastStore";

export type DiagramKind = "flowchart" | "er";

function detectDiagramKind(code: string): DiagramKind {
  const first = code
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("%%"));
  if (first && /^erDiagram\b/i.test(first)) return "er";
  return "flowchart";
}

export type ShapeKind =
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

export type MarkerKind =
  | "none"
  | "arrow"
  | "arrow-open"
  | "one"
  | "many"
  | "one-or-many"
  | "zero-or-one"
  | "zero-or-many";

export const MARKER_LABELS: Record<MarkerKind, string> = {
  none: "None",
  arrow: "Arrow",
  "arrow-open": "Arrow (open)",
  one: "One (||)",
  many: "Many (crow)",
  "one-or-many": "One or many",
  "zero-or-one": "Zero or one",
  "zero-or-many": "Zero or many",
};

interface Snapshot {
  code: string;
  nodes: Node[];
  edges: Edge[];
  diagramKind: DiagramKind;
}

interface GraphState {
  code: string;
  nodes: Node[];
  edges: Edge[];
  diagramKind: DiagramKind;
  layoutDirection: LayoutDirection;
  /** Metadata preserved for source round-trip. */
  meta: {
    accTitle?: string;
    accDescr?: string;
    frontmatter?: string;
    initDirectives?: string[];
  };
  selectedEdgeId: string | null;
  history: Snapshot[];
  pushHistory: () => void;
  undo: () => void;
  setCode: (code: string) => void;
  applyCode: (code: string) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (conn: Connection) => void;
  reconnectEdge: (oldEdge: Edge, newConn: Connection) => void;
  reverseSelectedEdge: () => void;
  setSelectedEdge: (id: string | null) => void;
  addNode: (shape: ShapeKind, position: { x: number; y: number }) => void;
  addSubgraph: (position: { x: number; y: number }) => void;
  setNodeParent: (childId: string, parentId: string | undefined) => void;
  fitSubgraphsToChildren: () => void;
  updateNodeLabel: (id: string, label: string) => void;
  setEdgeMarker: (id: string, end: "source" | "target", marker: MarkerKind) => void;
  setEdgeLabel: (id: string, label: string) => void;
  updateAttribute: (
    nodeId: string,
    index: number,
    field: "type" | "name" | "key",
    value: string,
  ) => void;
  relayout: () => void;
  syncCodeFromGraph: () => void;
  loadCanvas: (data: { mermaidSource: string; canvas: { nodes: Node[]; edges: Edge[] } }) => void;
  exportCanvas: () => object;
}

const INITIAL_CODE = `flowchart TD
  A[Start] --> B[Process]
  B --> C{Decision}
  C -->|Yes| D[End]
  C -->|No| B`;

const initialParsed = parseMermaid(INITIAL_CODE);
const initialLaid = autoLayout(initialParsed.nodes, initialParsed.edges, {
  direction: "TB",
});
const initial = {
  ...initialParsed,
  nodes: initialLaid,
  edges: assignBestHandles(initialLaid, initialParsed.edges),
};

let nodeCounter = initial.nodes.length;
function nextNodeId(existing: Node[]): string {
  while (true) {
    nodeCounter++;
    const candidate = `N${nodeCounter}`;
    if (!existing.some((n) => n.id === candidate)) return candidate;
  }
}

function reportErrors(errors: { line: number; text: string; message: string }[]) {
  if (!errors.length) return;
  const first = errors[0];
  const detail = errors
    .map((e) => `Line ${e.line}: ${e.message}\n  ${e.text}`)
    .join("\n\n");
  useToastStore
    .getState()
    .pushError(`Mermaid parse error (line ${first.line})`, detail);
}

export const useGraphStore = create<GraphState>((set, get) => ({
  code: INITIAL_CODE,
  nodes: initial.nodes,
  edges: initial.edges,
  diagramKind: detectDiagramKind(INITIAL_CODE),
  layoutDirection:
    initial.direction ?? (detectDiagramKind(INITIAL_CODE) === "er" ? "LR" : "TB"),
  meta: {
    accTitle: initial.accTitle,
    accDescr: initial.accDescr,
    frontmatter: initial.frontmatter,
    initDirectives: initial.initDirectives,
  },
  selectedEdgeId: null,
  history: [],

  pushHistory: () => {
    const { code, nodes, edges, diagramKind, history } = get();
    const snap: Snapshot = { code, nodes, edges, diagramKind };
    const next = [...history, snap];
    // Cap history to a reasonable depth to avoid unbounded memory growth.
    const MAX = 100;
    set({ history: next.length > MAX ? next.slice(next.length - MAX) : next });
  },

  undo: () => {
    const { history } = get();
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    set({
      history: history.slice(0, -1),
      code: prev.code,
      nodes: prev.nodes,
      edges: prev.edges,
      diagramKind: prev.diagramKind,
    });
  },

  setCode: (code) => set({ code }),

  applyCode: (code) => {
    try {
      const {
        nodes,
        edges,
        errors,
        direction: parsedDirection,
        accTitle,
        accDescr,
        frontmatter,
        initDirectives,
      } = parseMermaid(code);
      reportErrors(errors);
      const prev = get().nodes;
      const kind = detectDiagramKind(code);

      // Preserve user-placed positions for nodes that already existed.
      const reused = nodes.map((n) => {
        const existing = prev.find((p) => p.id === n.id);
        return existing ? { ...n, position: existing.position } : n;
      });

      // Re-run auto-layout whenever the structure of the graph has materially
      // changed — i.e., the set of node ids OR the set of edges is different
      // from before. This catches the common case where the user pastes a
      // whole new diagram on top of an existing one (Dagre needs to re-rank
      // everything; preserving stale positions would leave new nodes at random
      // grid spots while keeping old ones in place). Pure label edits keep
      // existing positions because the structural sets are unchanged.
      const prevIds = new Set(prev.map((p) => p.id));
      const nextIds = new Set(reused.map((n) => n.id));
      const idsChanged =
        prevIds.size !== nextIds.size ||
        [...nextIds].some((id) => !prevIds.has(id));

      const prevEdges = get().edges;
      const edgeKey = (e: { source: string; target: string }) =>
        `${e.source}->${e.target}`;
      const prevEdgeSet = new Set(prevEdges.map(edgeKey));
      const nextEdgeSet = new Set(edges.map(edgeKey));
      const edgesChanged =
        prevEdgeSet.size !== nextEdgeSet.size ||
        [...nextEdgeSet].some((k) => !prevEdgeSet.has(k));

      const structureChanged = idsChanged || edgesChanged;
      // Direction precedence: explicit `direction TB` (or header `flowchart LR`)
      // from the source > diagram-kind default (LR for ER, TB for flowchart).
      const direction: LayoutDirection =
        parsedDirection ?? (kind === "er" ? "LR" : "TB");

      // If the user changed the direction in source, that itself counts as a
      // structural change and should trigger a re-layout even if nodes/edges
      // are otherwise unchanged.
      const directionChanged = direction !== get().layoutDirection;

      const laidOutFlat =
        (structureChanged || directionChanged) && reused.length > 0
          ? autoLayout(reused, edges, { direction })
          : reused;

      // Dagre is unaware of React Flow's parentNode hierarchy. Convert
      // children's absolute positions into parent-local frames and grow
      // each subgraph to a fitted bounding box around its descendants.
      const laidOut = relativizeChildPositions(laidOutFlat);

      const routedEdges = assignBestHandles(laidOut, edges);
      // NOTE: do not write `code` back here. `setCode` already updates the
      // editor's controlled value on every keystroke; if applyCode (which is
      // debounced ~400ms) writes a stale `code` value, it rewinds whatever
      // the user typed during the debounce window and silently eats keys —
      // that's how the "can't type space" regression happens.
      set({
        nodes: laidOut,
        edges: routedEdges,
        diagramKind: kind,
        layoutDirection: direction,
        meta: { accTitle, accDescr, frontmatter, initDirectives },
      });
    } catch (e) {
      useToastStore
        .getState()
        .pushError("Mermaid parse error", e instanceof Error ? e.message : String(e));
    }
  },

  onNodesChange: (changes) => {
    // Snapshot once at the start of a drag (and at the start of any
    // remove/select/dimension change that mutates state meaningfully).
    const startsDrag = changes.some(
      (c) => c.type === "position" && c.dragging === true,
    );
    const removes = changes.some((c) => c.type === "remove");
    const wasDragging = (get() as unknown as { _dragging?: boolean })._dragging;
    if ((startsDrag && !wasDragging) || removes) {
      get().pushHistory();
    }
    // Track dragging flag so we only snapshot on drag-start, not every move.
    set(
      (s) =>
        ({
          ...s,
          nodes: applyNodeChanges(changes, s.nodes),
          _dragging: changes.some(
            (c) => c.type === "position" && c.dragging === true,
          ),
        }) as unknown as GraphState,
    );
  },

  onEdgesChange: (changes) => {
    const removes = changes.some((c) => c.type === "remove");
    if (removes) get().pushHistory();
    set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }));
    // Only re-serialize when the structural set of edges has actually
    // changed. Selection/highlight changes also flow through here and must
    // NOT overwrite the editor's `code` — doing so silently rewinds anything
    // the user is typing (the "can't type space" regression).
    const structural = changes.some(
      (c) => c.type === "remove" || c.type === "add" || c.type === "reset",
    );
    if (structural) {
      queueMicrotask(() => get().syncCodeFromGraph());
    }
  },

  onConnect: (conn) => {
    if (!conn.source || !conn.target) return;
    get().pushHistory();
    const { nodes } = get();
    const src = nodes.find((n) => n.id === conn.source);
    const tgt = nodes.find((n) => n.id === conn.target);
    const tangents = {
      source: tangentFor((src?.data?.shape as HandleShape) ?? "rect", conn.sourceHandle) ?? { nx: 0, ny: 1 },
      target: tangentFor((tgt?.data?.shape as HandleShape) ?? "rect", conn.targetHandle) ?? { nx: 0, ny: -1 },
    };
    set((s) => ({
      edges: addEdge(
        {
          ...conn,
          id: `e-${conn.source}-${conn.target}-${Date.now()}`,
          data: { tangents },
        },
        s.edges,
      ),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  reconnectEdge: (oldEdge, newConn) => {
    get().pushHistory();
    const { nodes } = get();
    const src = nodes.find((n) => n.id === (newConn.source ?? oldEdge.source));
    const tgt = nodes.find((n) => n.id === (newConn.target ?? oldEdge.target));
    const sH = newConn.sourceHandle ?? oldEdge.sourceHandle ?? null;
    const tH = newConn.targetHandle ?? oldEdge.targetHandle ?? null;
    const tangents = {
      source: tangentFor((src?.data?.shape as HandleShape) ?? "rect", sH) ??
        oldEdge.data?.tangents?.source ?? { nx: 0, ny: 1 },
      target: tangentFor((tgt?.data?.shape as HandleShape) ?? "rect", tH) ??
        oldEdge.data?.tangents?.target ?? { nx: 0, ny: -1 },
    };
    set((s) => ({
      edges: s.edges.map((e) =>
        e.id === oldEdge.id
          ? {
              ...e,
              source: newConn.source ?? e.source,
              target: newConn.target ?? e.target,
              sourceHandle: sH,
              targetHandle: tH,
              data: { ...(e.data ?? {}), tangents },
            }
          : e,
      ),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  reverseSelectedEdge: () => {
    const id = get().selectedEdgeId;
    if (!id) return;
    get().pushHistory();
    set((s) => ({
      edges: s.edges.map((e) => {
        if (e.id !== id) return e;
        const oldTangents = e.data?.tangents;
        const swappedTangents = oldTangents
          ? { source: oldTangents.target, target: oldTangents.source }
          : undefined;
        return {
          ...e,
          source: e.target,
          target: e.source,
          sourceHandle: e.targetHandle,
          targetHandle: e.sourceHandle,
          data: { ...(e.data ?? {}), tangents: swappedTangents },
        };
      }),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  setSelectedEdge: (id) => set({ selectedEdgeId: id }),

  relayout: () => {
    get().pushHistory();
    const { nodes, edges, layoutDirection } = get();
    // Re-flatten subgraph children to absolute coords first so Dagre can
    // place every node on a single plane, then re-relativize afterward.
    const flattened = nodes.map((n) => {
      if (!n.parentNode) return n;
      const parent = nodes.find((p) => p.id === n.parentNode);
      if (!parent) return n;
      return {
        ...n,
        position: {
          x: n.position.x + parent.position.x,
          y: n.position.y + parent.position.y,
        },
      };
    });
    const laid = autoLayout(flattened, edges, { direction: layoutDirection });
    const relativized = relativizeChildPositions(laid);
    set({ nodes: relativized, edges: assignBestHandles(relativized, edges) });
  },

  addNode: (shape, position) => {
    get().pushHistory();
    const id = nextNodeId(get().nodes);
    const node: Node = {
      id,
      type: "editable",
      position,
      data: { label: id, shape },
    };
    set((s) => ({ nodes: [...s.nodes, node] }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  addSubgraph: (position) => {
    get().pushHistory();
    const id = nextNodeId(get().nodes);
    const node: Node = {
      id,
      type: "group",
      position,
      data: { label: id, shape: "subgraph" },
      style: { width: 240, height: 160 },
    };
    // Subgraphs must come BEFORE their children in the array.
    set((s) => ({ nodes: [node, ...s.nodes] }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  fitSubgraphsToChildren: () => {
    set((s) => {
      const padding = { x: 16, y: 28 }; // leave room for the title chip
      const byParent = new Map<string, Node[]>();
      for (const n of s.nodes) {
        if (!n.parentNode) continue;
        if (!byParent.has(n.parentNode)) byParent.set(n.parentNode, []);
        byParent.get(n.parentNode)!.push(n);
      }
      const updated = s.nodes.map((n) => {
        if (n.data?.shape !== "subgraph") return n;
        const kids = byParent.get(n.id);
        if (!kids || kids.length === 0) return n;
        let maxX = 0;
        let maxY = 0;
        for (const c of kids) {
          const w = (c.width as number | undefined) ?? 100;
          const h = (c.height as number | undefined) ?? 40;
          maxX = Math.max(maxX, c.position.x + w);
          maxY = Math.max(maxY, c.position.y + h);
        }
        const desiredW = maxX + padding.x;
        const desiredH = maxY + padding.y;
        const curW = (n.style?.width as number) ?? (n.width as number) ?? 240;
        const curH = (n.style?.height as number) ?? (n.height as number) ?? 160;
        if (desiredW <= curW && desiredH <= curH) return n;
        return {
          ...n,
          style: {
            ...n.style,
            width: Math.max(curW, desiredW),
            height: Math.max(curH, desiredH),
          },
        };
      });
      return { nodes: updated };
    });
  },

  setNodeParent: (childId, parentId) => {
    get().pushHistory();
    set((s) => {
      const child = s.nodes.find((n) => n.id === childId);
      if (!child) return s;
      const parent = parentId ? s.nodes.find((n) => n.id === parentId) : undefined;
      // Convert position to be relative to the parent (React Flow expects
      // child positions in parent-local coords when parentNode is set).
      let nextPos = child.position;
      const wasInParent = !!child.parentNode;
      const oldParent = wasInParent
        ? s.nodes.find((n) => n.id === child.parentNode)
        : undefined;
      // First, normalize back to absolute coords if it had a previous parent.
      if (oldParent) {
        nextPos = {
          x: child.position.x + oldParent.position.x,
          y: child.position.y + oldParent.position.y,
        };
      }
      // Then, if assigning to a new parent, convert to that parent's local frame.
      if (parent) {
        nextPos = {
          x: nextPos.x - parent.position.x,
          y: nextPos.y - parent.position.y,
        };
      }
      const updated: Node = {
        ...child,
        position: nextPos,
        parentNode: parent?.id,
        extent: parent ? "parent" : undefined,
      };
      // Order: parents must come before children.
      const others = s.nodes.filter((n) => n.id !== childId);
      const next = parent
        ? [...others, updated] // parent already exists earlier in array
        : [updated, ...others.filter((n) => n.id !== updated.id)];
      return { nodes: next };
    });
    get().fitSubgraphsToChildren();
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  updateNodeLabel: (id, label) => {
    get().pushHistory();
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, label } } : n,
      ),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  setEdgeMarker: (id, end, marker) => {
    get().pushHistory();
    set((s) => ({
      edges: s.edges.map((e) =>
        e.id === id
          ? {
              ...e,
              data: {
                ...e.data,
                markers: { ...(e.data?.markers ?? {}), [end]: marker },
              },
            }
          : e,
      ),
    }));
  },

  setEdgeLabel: (id, label) => {
    get().pushHistory();
    set((s) => ({
      edges: s.edges.map((e) =>
        e.id === id ? { ...e, label: label || undefined } : e,
      ),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  updateAttribute: (nodeId, index, field, value) => {
    get().pushHistory();
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const attrs = (n.data?.attributes as
          | { type: string; name: string; key?: string; comment?: string }[]
          | undefined) ?? [];
        if (index < 0 || index >= attrs.length) return n;
        const next = attrs.slice();
        const trimmed = value.trim();
        next[index] = {
          ...next[index],
          [field]: field === "key" ? (trimmed || undefined) : trimmed,
        };
        return { ...n, data: { ...n.data, attributes: next } };
      }),
    }));
    queueMicrotask(() => get().syncCodeFromGraph());
  },

  syncCodeFromGraph: () => {
    const { nodes, edges, diagramKind, layoutDirection, meta } = get();
    const code =
      diagramKind === "er"
        ? serializeErDiagram(nodes, edges)
        : serializeToMermaid(nodes, edges, {
            ...meta,
            direction: layoutDirection,
          });
    set({ code });
  },

  loadCanvas: (data) => {
    set({
      code: data.mermaidSource,
      nodes: data.canvas.nodes,
      edges: data.canvas.edges,
      diagramKind: detectDiagramKind(data.mermaidSource),
    });
  },

  exportCanvas: () => {
    const { code, nodes, edges } = get();
    return {
      id: `diagram_${Date.now()}`,
      version: 1,
      meta: {
        title: "Untitled",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      mermaidSource: code,
      canvas: {
        viewport: { x: 0, y: 0, zoom: 1 },
        nodes,
        edges,
      },
    };
  },
}));
