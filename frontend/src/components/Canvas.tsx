import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
  SelectionMode,
  PanOnScrollMode,
  ConnectionMode,
  useReactFlow,
  type Edge,
  type Connection,
  type OnSelectionChangeParams,
} from "reactflow";
import "reactflow/dist/style.css";
import { useGraphStore, type ShapeKind } from "../store/graphStore";
import { EditableNode } from "./EditableNode";
import { GroupNode } from "./GroupNode";
import { ContextMenu, type ContextMenuState } from "./ContextMenu";
import { EdgeMarkers } from "./EdgeMarkers";
import { MarkerEdge } from "./MarkerEdge";

const nodeTypes = { editable: EditableNode, group: GroupNode };
const edgeTypes = { marker: MarkerEdge };

function decorateEdges(edges: Edge[], hoveredId: string | null): Edge[] {
  return edges.map((e) => ({
    ...e,
    type: "marker",
    // Lift edges above nodes so the curve is never occluded by a block.
    zIndex: 1,
    style: {
      stroke: e.selected ? "#aa3bff" : hoveredId === e.id ? "#4A90D9" : "#555",
      strokeWidth: e.selected || hoveredId === e.id ? 2.5 : 1.5,
    },
  }));
}

function CanvasInner() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const onConnect = useGraphStore((s) => s.onConnect);
  const reconnectEdge = useGraphStore((s) => s.reconnectEdge);
  const setSelectedEdge = useGraphStore((s) => s.setSelectedEdge);
  const addNode = useGraphStore((s) => s.addNode);
  const addSubgraph = useGraphStore((s) => s.addSubgraph);
  const setNodeParent = useGraphStore((s) => s.setNodeParent);
  const fitSubgraphsToChildren = useGraphStore((s) => s.fitSubgraphsToChildren);
  const nodesAll = useGraphStore((s) => s.nodes);
  const undo = useGraphStore((s) => s.undo);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Skip when focus is in an editable element so the native editor undo
      // (Monaco, plain inputs, contenteditable) still works.
      const t = e.target as HTMLElement | null;
      if (t) {
        const tag = t.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          t.isContentEditable ||
          t.closest(".monaco-editor")
        ) {
          return;
        }
      }
      const isUndo =
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        (e.key === "z" || e.key === "Z");
      if (isUndo) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undo]);

  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const handleSelectionChange = useCallback(
    (params: OnSelectionChangeParams) => {
      setSelectedEdge(params.edges.length === 1 ? params.edges[0].id : null);
    },
    [setSelectedEdge],
  );

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConn: Connection) => reconnectEdge(oldEdge, newConn),
    [reconnectEdge],
  );

  const decoratedEdges = useMemo(
    () => decorateEdges(edges, hoveredEdgeId),
    [edges, hoveredEdgeId],
  );

  const decoratedNodes = useMemo(
    () =>
      nodes.map((n) => {
        // Subgraph containers render with our GroupNode; everything else
        // routes to EditableNode regardless of any legacy type value.
        if (n.type === "group") return n;
        if (n.data?.shape === "subgraph") return { ...n, type: "group" };
        return n.type === "editable" ? n : { ...n, type: "editable" };
      }),
    [nodes],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      setMenu({
        screenX: e.clientX,
        screenY: e.clientY,
        flowX: flow.x,
        flowY: flow.y,
      });
    },
    [screenToFlowPosition],
  );

  const handleCreate = useCallback(
    (shape: ShapeKind) => {
      if (!menu) return;
      addNode(shape, { x: menu.flowX, y: menu.flowY });
    },
    [menu, addNode],
  );

  const handleCreateSubgraph = useCallback(() => {
    if (!menu) return;
    addSubgraph({ x: menu.flowX, y: menu.flowY });
  }, [menu, addSubgraph]);

  /** When a node is dropped, check whether its center now sits inside a
   *  subgraph container and reparent accordingly. Subgraphs themselves are
   *  not reparented this way (avoid nesting via drag for now).
   */
  const handleNodeDragStop = useCallback(
    (_evt: unknown, node: import("reactflow").Node) => {
      if (node.data?.shape === "subgraph") return;

      // Resolve the node's absolute center.
      const parent = node.parentNode
        ? nodesAll.find((n) => n.id === node.parentNode)
        : undefined;
      const absX = (parent?.position.x ?? 0) + node.position.x;
      const absY = (parent?.position.y ?? 0) + node.position.y;
      const w = (node.width as number | undefined) ?? 100;
      const h = (node.height as number | undefined) ?? 40;
      const cx = absX + w / 2;
      const cy = absY + h / 2;

      // Find the smallest subgraph (by area) whose bounding box contains the
      // child center — that's the most-specific containing subgraph.
      const candidates = nodesAll.filter((n) => n.data?.shape === "subgraph");
      let best: { id: string; area: number } | undefined;
      for (const sg of candidates) {
        if (sg.id === node.id) continue;
        const sgw = (sg.width as number | undefined) ?? (sg.style?.width as number) ?? 240;
        const sgh = (sg.height as number | undefined) ?? (sg.style?.height as number) ?? 160;
        const sgX = sg.position.x;
        const sgY = sg.position.y;
        if (cx >= sgX && cx <= sgX + sgw && cy >= sgY && cy <= sgY + sgh) {
          const area = sgw * sgh;
          if (!best || area < best.area) best = { id: sg.id, area };
        }
      }

      const desiredParent = best?.id;
      if (desiredParent !== node.parentNode) {
        setNodeParent(node.id, desiredParent);
      } else {
        // Even without reparenting, the child may have moved further into a
        // subgraph and need it to grow.
        fitSubgraphsToChildren();
      }
    },
    [nodesAll, setNodeParent, fitSubgraphsToChildren],
  );

  return (
    <div
      ref={wrapperRef}
      className={`h-full w-full relative ${isConnecting ? "is-connecting-wrapper" : ""}`}
      onContextMenu={handleContextMenu}
      onClick={() => menu && setMenu(null)}
    >
      <EdgeMarkers />
      <ReactFlow
        className={isConnecting ? "is-connecting" : ""}
        nodes={decoratedNodes}
        edges={decoratedEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={() => setIsConnecting(true)}
        onConnectEnd={() => setIsConnecting(false)}
        onReconnect={handleReconnect}
        onNodeDragStop={handleNodeDragStop}
        edgesUpdatable={true}
        onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
        onEdgeMouseLeave={() => setHoveredEdgeId(null)}
        onSelectionChange={handleSelectionChange}
        selectionOnDrag
        panOnDrag={[1]}
        panOnScroll
        panOnScrollMode={PanOnScrollMode.Free}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={["Shift", "Meta", "Control"]}
        deleteKeyCode={["Delete", "Backspace"]}
        panActivationKeyCode={null}
        fitView
      >
        <Background gap={16} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
      {menu && (
        <ContextMenu
          state={menu}
          onCreate={handleCreate}
          onCreateSubgraph={handleCreateSubgraph}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

export function Canvas() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
