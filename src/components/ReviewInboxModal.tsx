import React, { useEffect } from 'react';
import { Check, CheckCheck, Sparkles, Trash2, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { MODULE_META } from './QuickCaptureSheet';
import { formatDateShortES, formatTime12h, todayISO } from '../utils/dates';
import { formatMoney } from '../utils/currency';
import type { CaptureTargetModule } from '../types/models';

export const ReviewInboxModal: React.FC = () => {
  const {
    activeProfile,
    reviewOpen,
    setReviewOpen,
    unconfirmedItems,
    confirmUnconfirmedItem,
    confirmAllUnconfirmed,
    deleteUnconfirmedItem,
    rerouteUnconfirmedItem,
  } = useApp();

  useEffect(() => {
    if (!reviewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReviewOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reviewOpen, setReviewOpen]);

  if (!reviewOpen || !activeProfile) return null;
  const today = todayISO();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) setReviewOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Elementos por confirmar"
        className="app-surface w-full max-w-[480px] rounded-t-3xl border-t border-app shadow-2xl max-h-[88dvh] flex flex-col animate-sheet-up safe-bottom"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-app">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-accent-soft border flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-accent" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">
                Por confirmar ({unconfirmedItems.length})
              </h2>
              <p className="text-[11px] text-subtle">
                Revisa o mueve con un toque lo auto-organizado
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReviewOpen(false)}
            aria-label="Cerrar revisión"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {unconfirmedItems.length === 0 ? (
            <div className="text-center py-10">
              <p className="text-3xl mb-2">✨</p>
              <p className="text-sm font-semibold">¡Todo está al día!</p>
              <p className="text-xs text-subtle mt-1">
                No tienes elementos pendientes por confirmar.
              </p>
            </div>
          ) : (
            unconfirmedItems.map((item) => {
              const meta = MODULE_META[item.module];
              const Icon = meta.icon;
              return (
                <div key={`${item.module}-${item.id}`} className="app-card rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold mb-1 ${meta.badgeClass}`}
                      >
                        <Icon className="w-3 h-3" />
                        {item.subtitle}
                      </span>
                      <p className="text-sm font-semibold leading-snug">{item.title}</p>
                      <p className="text-[11px] text-subtle mt-0.5 tabular-nums">
                        {formatDateShortES(item.date, today)}
                        {item.time ? ` · ${formatTime12h(item.time)}` : ''}
                        {item.amount !== undefined && item.amount > 0
                          ? ` · ${formatMoney(item.amount, activeProfile.currency)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void confirmUnconfirmedItem(item)}
                        aria-label={`Confirmar ${item.title}`}
                        className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center"
                      >
                        <Check className="w-4 h-4 text-accent" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteUnconfirmedItem(item)}
                        aria-label={`Eliminar ${item.title}`}
                        className="w-10 h-10 rounded-xl border border-app flex items-center justify-center text-subtle hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Move to another module with 1 tap */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[10px] font-semibold text-subtle shrink-0">Mover a:</span>
                    {(['task', 'bill', 'expense', 'income', 'wishlist', 'event'] as CaptureTargetModule[]).map(
                      (mod) =>
                        mod !== item.module && (
                          <button
                            key={mod}
                            type="button"
                            onClick={() => void rerouteUnconfirmedItem(item, mod)}
                            className="px-2 py-1 rounded-lg border border-app text-[11px] text-muted shrink-0 hover:border-[var(--accent)]"
                          >
                            {MODULE_META[mod].short}
                          </button>
                        )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {unconfirmedItems.length > 0 && (
          <div className="px-5 pt-3 pb-4 border-t border-app">
            <button
              type="button"
              onClick={() => void confirmAllUnconfirmed()}
              className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm flex items-center justify-center gap-2"
            >
              <CheckCheck className="w-4 h-4" />
              Confirmar todo ({unconfirmedItems.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
