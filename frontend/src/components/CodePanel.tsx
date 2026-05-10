import Editor from "@monaco-editor/react";
import { useEffect, useRef } from "react";
import { useGraphStore } from "../store/graphStore";

export function CodePanel() {
  const code = useGraphStore((s) => s.code);
  const setCode = useGraphStore((s) => s.setCode);
  const applyCode = useGraphStore((s) => s.applyCode);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
  }, []);

  return (
    <div className="h-full flex flex-col border-r border-gray-200 bg-white">
      <div className="px-3 py-2 text-sm font-medium text-gray-700 border-b border-gray-200 bg-gray-50">
        Mermaid Code
      </div>
      <div className="flex-1">
        <Editor
          height="100%"
          defaultLanguage="markdown"
          value={code}
          theme="vs"
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            wordWrap: "on",
            scrollBeyondLastLine: false,
          }}
          onChange={(value) => {
            const next = value ?? "";
            // Update code state immediately so the controlled <Editor /> never
            // rewinds the user's keystrokes (including spaces) on re-render.
            setCode(next);
            if (debounceRef.current) window.clearTimeout(debounceRef.current);
            debounceRef.current = window.setTimeout(() => applyCode(next), 400);
          }}
        />
      </div>
    </div>
  );
}
