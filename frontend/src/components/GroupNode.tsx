import { useEffect, useRef, useState } from "react";
import { Handle, NodeResizer, type NodeProps } from "reactflow";
import { useGraphStore } from "../store/graphStore";
import { HANDLES_BY_SHAPE } from "../nodeHandles";

export function GroupNode({ id, data, selected }: NodeProps) {
  const updateNodeLabel = useGraphStore((s) => s.updateNodeLabel);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(data?.label ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(data?.label ?? ""), [data?.label]);
  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim() || id;
    if (next !== data?.label) updateNodeLabel(id, next);
  };
  const cancel = () => {
    setDraft(data?.label ?? "");
    setEditing(false);
  };

  // Outer wrapper sized to the React Flow node bounds. The dashed border is
  // an absolutely-positioned overlay so the handles can sit ON the border
  // rather than inside the padded content area.
  return (
    <div
      className="mc-node"
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        boxSizing: "border-box",
      }}
    >
      <NodeResizer
        color="#aa3bff"
        isVisible={!!selected}
        minWidth={120}
        minHeight={80}
      />
      {/* Dashed border + light fill, drawn as an absolutely-positioned layer
          so it doesn't push the handles inward. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: `${selected ? 2 : 1}px dashed ${selected ? "#aa3bff" : "#9ab1d6"}`,
          borderRadius: 6,
          background: "rgba(170, 196, 230, 0.06)",
          pointerEvents: "none",
        }}
      />
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        style={{
          position: "absolute",
          top: -10,
          left: 12,
          background: "#fff",
          padding: "0 6px",
          fontSize: 12,
          fontWeight: 600,
          color: "#345",
          border: "1px solid #c5d2e6",
          borderRadius: 3,
          cursor: "text",
          pointerEvents: editing ? "auto" : "none",
          zIndex: 2,
        }}
      >
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commit();
              else if (e.key === "Escape") cancel();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="bg-transparent outline-none border-b border-purple-400"
            style={{ fontSize: 12, minWidth: 80, pointerEvents: "auto" }}
          />
        ) : (
          <span className="select-none" style={{ pointerEvents: "auto" }}>
            {data?.label ?? id}
          </span>
        )}
      </div>
      {/* 20 perimeter handles; positioned relative to the wrapper which spans
          the full node bounds, so each handle sits exactly on the dashed
          border (the border is `inset: 0` of the same wrapper). */}
      {HANDLES_BY_SHAPE.subgraph.map((h) => (
        <Handle
          key={h.id}
          id={h.id}
          type="source"
          position={h.position}
          className="mc-handle"
          style={{
            left: `${h.fx * 100}%`,
            top: `${h.fy * 100}%`,
            transform: "translate(-50%, -50%)",
            width: 8,
            height: 8,
            background: "#aa3bff",
            border: "1.5px solid #fff",
            borderRadius: "50%",
            zIndex: 3,
          }}
        />
      ))}
    </div>
  );
}
