import { useEffect, useRef, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "reactflow";
import { markerUrl } from "./EdgeMarkers";
import { useGraphStore, type MarkerKind } from "../store/graphStore";

interface Tangent {
  nx: number;
  ny: number;
}

function bezierFromTangents(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  sTan: Tangent,
  tTan: Tangent,
): { path: string; midX: number; midY: number } {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  const k = Math.min(120, Math.max(30, dist * 0.4));

  const c1x = sx + sTan.nx * k;
  const c1y = sy + sTan.ny * k;
  const c2x = tx + tTan.nx * k;
  const c2y = ty + tTan.ny * k;

  // Cubic bezier midpoint at t=0.5: (P0 + 3P1 + 3P2 + P3) / 8
  const midX = (sx + 3 * c1x + 3 * c2x + tx) / 8;
  const midY = (sy + 3 * c1y + 3 * c2y + ty) / 8;

  return {
    path: `M ${sx},${sy} C ${c1x},${c1y} ${c2x},${c2y} ${tx},${ty}`,
    midX,
    midY,
  };
}

export function MarkerEdge(props: EdgeProps) {
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style,
    data,
    label,
    selected,
  } = props;

  const setEdgeLabel = useGraphStore((s) => s.setEdgeLabel);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(typeof label === "string" ? label : "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(typeof label === "string" ? label : "");
  }, [label]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const sTan = data?.tangents?.source as Tangent | undefined;
  const tTan = data?.tangents?.target as Tangent | undefined;

  let path: string;
  let midX: number;
  let midY: number;
  if (sTan && tTan) {
    const r = bezierFromTangents(sourceX, sourceY, targetX, targetY, sTan, tTan);
    path = r.path;
    midX = r.midX;
    midY = r.midY;
  } else {
    const [p, lx, ly] = getBezierPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
    });
    path = p;
    midX = lx;
    midY = ly;
  }

  const startKind: MarkerKind = (data?.markers?.source as MarkerKind) ?? "none";
  const endKind: MarkerKind = (data?.markers?.target as MarkerKind) ?? "arrow";

  const stroke = selected ? "#aa3bff" : (style?.stroke as string) ?? "#555";
  const strokeWidth = (style?.strokeWidth as number) ?? 1.5;

  const commit = () => {
    setEditing(false);
    setEdgeLabel(id, draft.trim());
  };
  const cancel = () => {
    setDraft(typeof label === "string" ? label : "");
    setEditing(false);
  };

  return (
    <>
      <BaseEdge
        path={path}
        style={{ ...style, stroke, strokeWidth, fill: "none" }}
        markerStart={markerUrl(startKind, "start")}
        markerEnd={markerUrl(endKind, "end")}
      />
      {/* Wider invisible hit area + double-click target */}
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        style={{ cursor: "pointer" }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
      />
      {(label || editing) && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px)`,
              pointerEvents: "all",
              fontSize: 12,
              padding: "2px 6px",
              background: "rgba(255,255,255,0.92)",
              border: "1px solid rgba(0,0,0,0.08)",
              borderRadius: 4,
              color: "#333",
              whiteSpace: "nowrap",
              cursor: editing ? "text" : "pointer",
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setEditing(true);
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
                style={{ fontSize: 12, minWidth: 60 }}
              />
            ) : (
              <span className="select-none">{label}</span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
