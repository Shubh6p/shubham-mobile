import { create } from 'zustand';

export interface ToastActionOptions {
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => Promise<void> | void;
}

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => Promise<void> | void;
}

interface ToastState {
  toasts: ToastItem[];
  showToast: (message: string, type?: ToastItem['type'], options?: ToastActionOptions) => void;
  dismissToast: (id: number) => void;
}

let nextToastId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  showToast: (message, type = 'info', options) => {
    const id = nextToastId++;
    const durationMs = options?.durationMs ?? (options?.onAction ? 5000 : 4000);
    set((state) => ({
      toasts: [
        ...state.toasts,
        {
          id,
          type,
          message,
          actionLabel: options?.actionLabel,
          onAction: options?.onAction
        }
      ]
    }));
    setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id)
      }));
    }, durationMs);
  },
  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id)
    }));
  }
}));

