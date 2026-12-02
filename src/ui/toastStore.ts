import { create } from 'zustand';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastState {
  /** e.g. "Password" → "Password copied · clears in 24s" */
  label: string | null;
  seconds: number;
  startedAt: number;
  key: number;
  message: string | null;
  /** Optional button on a message toast, e.g. Undo. */
  action: ToastAction | null;
  showCopy(label: string, seconds: number): void;
  showMessage(message: string, action?: ToastAction): void;
  hide(): void;
}

export const useToast = create<ToastState>(set => ({
  label: null,
  seconds: 0,
  startedAt: 0,
  key: 0,
  message: null,
  action: null,
  showCopy: (label, seconds) => set(s => ({ label, seconds, startedAt: Date.now(), key: s.key + 1, message: null, action: null })),
  showMessage: (message, action) =>
    set(s => ({ message, action: action ?? null, label: null, startedAt: Date.now(), key: s.key + 1, seconds: action ? 6 : 3 })),
  hide: () => set({ label: null, message: null, action: null }),
}));
