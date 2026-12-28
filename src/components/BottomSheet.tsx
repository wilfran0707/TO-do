import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

let openModalCount = 0;

export function acquireModalOpenLock(): () => void {
  openModalCount += 1;
  document.body.classList.add('flujo-modal-open');
  return () => {
    openModalCount = Math.max(0, openModalCount - 1);
    if (openModalCount === 0) {
      document.body.classList.remove('flujo-modal-open');
    }
  };
}

interface BottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
  zIndexClass?: string;
}

/**
 * Mobile-safe BottomSheet rendered into document.body via Portal:
 * - Hides the floating Quick Capture dock while any modal is open (`body.flujo-modal-open`).
 * - Tracks window.visualViewport height so the sheet shrinks cleanly above the phone keyboard.
 * - Guards backdrop clicks with pointerDown so scroll/drag gestures never accidentally dismiss.
 * - Locks body scrolling while open and uses overscroll-contain inside its scrollable body.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  title,
  subtitle,
  icon,
  onClose,
  footer,
  children,
  ariaLabel,
  zIndexClass = 'z-[60]',
}) => {
  const pointerDownOnBackdrop = useRef(false);
  const [maxHeightPx, setMaxHeightPx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;

    const releaseModalLock = acquireModalOpenLock();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const updateViewportHeight = () => {
      const vh = window.visualViewport?.height ?? window.innerHeight;
      setMaxHeightPx(Math.max(280, Math.round(vh - 20)));
    };
    updateViewportHeight();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewportHeight);
    window.addEventListener('resize', updateViewportHeight);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      releaseModalLock();
      document.body.style.overflow = prevOverflow;
      vv?.removeEventListener('resize', updateViewportHeight);
      window.removeEventListener('resize', updateViewportHeight);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, open]);

  if (!open) return null;

  const content = (
    <div
      className={`fixed inset-0 ${zIndexClass} bg-black/45 backdrop-blur-[2px] flex items-end justify-center animate-fade-in`}
      onPointerDown={(e) => {
        pointerDownOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pointerDownOnBackdrop.current && e.target === e.currentTarget) {
          onClose();
        }
        pointerDownOnBackdrop.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        style={maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : undefined}
        className="app-surface w-full max-w-[480px] rounded-t-3xl border-t border-app shadow-2xl max-h-[90dvh] flex flex-col animate-sheet-up safe-bottom"
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-3 border-b border-app shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-tight truncate">{title}</h2>
              {subtitle && (
                <p className="text-[11px] text-subtle leading-tight mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Cerrar ${title}`}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-muted hover:bg-[var(--surface-elevated)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {children}
        </div>

        {footer && (
          <div className="px-5 pt-3 pb-4 border-t border-app shrink-0 bg-[var(--surface)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
