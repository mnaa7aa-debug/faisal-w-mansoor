import { CheckCircle2, RotateCcw, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  onUndo?: () => void;
}

interface ToastBarProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBar({ toast, onDismiss }: ToastBarProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast-enter fixed bottom-20 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-2.5 rounded-2xl border border-line bg-ink px-4 py-3 text-xs font-medium text-canvas shadow-xl md:bottom-6"
    >
      <div className="flex min-w-0 items-center gap-2">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 dark:text-accent" aria-hidden="true" />
        <span className="truncate">{toast.text}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {toast.onUndo && (
          <button
            type="button"
            onClick={() => {
              toast.onUndo?.();
              onDismiss();
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-canvas/15 px-2.5 text-[11px] font-semibold text-canvas transition-colors hover:bg-canvas/25"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Undo
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-canvas/70 transition-colors hover:text-canvas"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
