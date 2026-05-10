import { useState } from "react";
import { useToastStore, type Toast } from "../store/toastStore";

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="bg-red-50 border border-red-300 text-red-800 rounded shadow-md w-80 cursor-pointer overflow-hidden"
      onClick={() => setExpanded((v) => !v)}
    >
      <div className="flex items-start gap-2 p-3">
        <span className="text-red-600 font-bold">!</span>
        <div className="flex-1 text-sm">
          <div className="font-medium">{toast.message}</div>
          {expanded && toast.detail && (
            <pre className="mt-2 text-xs whitespace-pre-wrap text-red-700 bg-red-100 p-2 rounded max-h-48 overflow-auto">
              {toast.detail}
            </pre>
          )}
          {!expanded && toast.detail && (
            <div className="text-xs text-red-600 mt-0.5 opacity-80">
              click to expand
            </div>
          )}
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            dismiss(toast.id);
          }}
          className="text-red-500 hover:text-red-700 text-sm leading-none"
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}
