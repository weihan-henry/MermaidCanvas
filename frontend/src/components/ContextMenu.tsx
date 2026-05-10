import { useState } from "react";
import type { ShapeKind } from "../store/graphStore";

export interface ContextMenuState {
  screenX: number;
  screenY: number;
  flowX: number;
  flowY: number;
}

const SHAPES: { kind: ShapeKind; label: string; preview: string }[] = [
  { kind: "rect", label: "Rectangle", preview: "▭" },
  { kind: "round", label: "Rounded", preview: "▢" },
  { kind: "stadium", label: "Stadium", preview: "⬭" },
  { kind: "subroutine", label: "Subroutine", preview: "▥" },
  { kind: "cylinder", label: "Cylinder", preview: "⌭" },
  { kind: "circle", label: "Circle", preview: "●" },
  { kind: "double-circle", label: "Double circle", preview: "◎" },
  { kind: "asymmetric", label: "Asymmetric", preview: "▷" },
  { kind: "diamond", label: "Diamond", preview: "◆" },
  { kind: "hexagon", label: "Hexagon", preview: "⬡" },
  { kind: "parallelogram", label: "Parallelogram", preview: "▱" },
  { kind: "parallelogram-alt", label: "Parallelogram (alt)", preview: "▰" },
  { kind: "trapezoid", label: "Trapezoid", preview: "⏢" },
  { kind: "trapezoid-alt", label: "Trapezoid (alt)", preview: "⌓" },
];

interface Props {
  state: ContextMenuState;
  onCreate: (shape: ShapeKind) => void;
  onCreateSubgraph: () => void;
  onClose: () => void;
}

export function ContextMenu({ state, onCreate, onCreateSubgraph, onClose }: Props) {
  const [hover, setHover] = useState<"none" | "shape" | null>(null);

  return (
    <div
      className="fixed z-50"
      style={{ left: state.screenX, top: state.screenY }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bg-white border border-gray-300 rounded shadow-lg py-1 text-sm min-w-[160px]">
        <div
          className="px-3 py-1.5 hover:bg-gray-100 cursor-default flex items-center justify-between relative"
          onMouseEnter={() => setHover("shape")}
        >
          <span>Create — Shape</span>
          <span className="text-gray-400">▶</span>
          {hover === "shape" && (
            <div
              className="absolute left-full top-0 ml-1 bg-white border border-gray-300 rounded shadow-lg py-1 min-w-[200px] max-h-[360px] overflow-auto"
              onMouseEnter={() => setHover("shape")}
            >
              {SHAPES.map((s) => (
                <button
                  key={s.kind}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center gap-2"
                  onClick={() => {
                    onCreate(s.kind);
                    onClose();
                  }}
                >
                  <span className="w-5 text-center text-base">{s.preview}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="w-full text-left px-3 py-1.5 hover:bg-gray-100 flex items-center gap-2"
          onMouseEnter={() => setHover(null)}
          onClick={() => {
            onCreateSubgraph();
            onClose();
          }}
        >
          <span className="w-5 text-center text-base">▣</span>
          <span>Create — Subgraph</span>
        </button>
      </div>
    </div>
  );
}
