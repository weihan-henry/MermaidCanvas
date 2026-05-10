import { useRef } from "react";
import { useGraphStore, MARKER_LABELS, type MarkerKind } from "../store/graphStore";

const MARKER_KINDS: MarkerKind[] = [
  "none",
  "arrow",
  "arrow-open",
  "one",
  "many",
  "one-or-many",
  "zero-or-one",
  "zero-or-many",
];

export function Toolbar() {
  const exportCanvas = useGraphStore((s) => s.exportCanvas);
  const loadCanvas = useGraphStore((s) => s.loadCanvas);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);
  const edges = useGraphStore((s) => s.edges);
  const reverseSelectedEdge = useGraphStore((s) => s.reverseSelectedEdge);
  const setEdgeMarker = useGraphStore((s) => s.setEdgeMarker);
  const relayout = useGraphStore((s) => s.relayout);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedEdge = selectedEdgeId
    ? edges.find((e) => e.id === selectedEdgeId)
    : null;
  const startMarker: MarkerKind =
    (selectedEdge?.data?.markers?.source as MarkerKind | undefined) ?? "none";
  const endMarker: MarkerKind =
    (selectedEdge?.data?.markers?.target as MarkerKind | undefined) ?? "arrow";

  const handleSave = () => {
    const data = exportCanvas();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `diagram-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoad = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        loadCanvas(data);
      } catch {
        alert("Invalid file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 bg-white">
      <h1 className="text-base font-semibold text-gray-800 mr-4">MermaidCanvas</h1>
      <button
        onClick={handleSave}
        className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600"
      >
        Save
      </button>
      <button
        onClick={() => fileRef.current?.click()}
        className="px-3 py-1 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200 border border-gray-300"
      >
        Load
      </button>
      <button
        onClick={relayout}
        className="px-3 py-1 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200 border border-gray-300"
        title="Auto-arrange nodes"
      >
        Re-layout
      </button>
      <div className="flex-1" />
      {selectedEdge && (
        <div className="flex items-center gap-2 border-l border-gray-200 pl-3">
          <label className="text-xs text-gray-600">Start</label>
          <select
            value={startMarker}
            onChange={(e) =>
              setEdgeMarker(selectedEdge.id, "source", e.target.value as MarkerKind)
            }
            className="text-sm border border-gray-300 rounded px-2 py-1 bg-white"
          >
            {MARKER_KINDS.map((m) => (
              <option key={m} value={m}>
                {MARKER_LABELS[m]}
              </option>
            ))}
          </select>
          <label className="text-xs text-gray-600 ml-2">End</label>
          <select
            value={endMarker}
            onChange={(e) =>
              setEdgeMarker(selectedEdge.id, "target", e.target.value as MarkerKind)
            }
            className="text-sm border border-gray-300 rounded px-2 py-1 bg-white"
          >
            {MARKER_KINDS.map((m) => (
              <option key={m} value={m}>
                {MARKER_LABELS[m]}
              </option>
            ))}
          </select>
          <button
            onClick={reverseSelectedEdge}
            className="px-3 py-1 text-sm bg-purple-500 text-white rounded hover:bg-purple-600 ml-2"
            title="Reverse the direction of the selected arrow"
          >
            ⇄ Reverse
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={handleLoad}
      />
    </div>
  );
}
