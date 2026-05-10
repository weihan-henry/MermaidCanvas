import { create } from "zustand";

export interface Toast {
  id: number;
  message: string;
  detail?: string;
  createdAt: number;
}

interface ToastState {
  toasts: Toast[];
  lastShownAt: number;
  pushError: (message: string, detail?: string) => void;
  dismiss: (id: number) => void;
}

const MAX_VISIBLE = 3;
const MIN_GAP_MS = 5000;
const AUTO_DISMISS_MS = 5000;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  lastShownAt: 0,

  pushError: (message, detail) => {
    const now = Date.now();
    if (now - get().lastShownAt < MIN_GAP_MS) return;

    const id = now + Math.random();
    const toast: Toast = { id, message, detail, createdAt: now };

    set((s) => {
      const next = [...s.toasts, toast];
      // Keep at most MAX_VISIBLE — drop oldest if over.
      const trimmed = next.length > MAX_VISIBLE ? next.slice(-MAX_VISIBLE) : next;
      return { toasts: trimmed, lastShownAt: now };
    });

    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, AUTO_DISMISS_MS);
  },

  dismiss: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
