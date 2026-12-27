import React from 'react';
import { Check, CheckCheck, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { MODULE_META } from './QuickCaptureSheet';
import { formatDateShortES, formatTime12h, todayISO } from '../utils/dates';
import { formatMoney } from '../utils/currency';
import type { CaptureTargetModule } from '../types/models';
import { BottomSheet } from './BottomSheet';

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

  if (!activeProfile) return null;
  const today = todayISO();

  return (
    <BottomSheet
      open={reviewOpen}
      title={`Por confirmar (${unconfirmedItems.length})`}
      subtitle="Revisa o mueve con un toque lo auto-organizado"
      icon={
        <span className="w-9 h-9 rounded-xl bg-accent-soft border flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-accent" />
        </span>
      }
      onClose={() => setReviewOpen(false)}
      footer={
        unconfirmedItems.length > 0 ? (
          <button
            type="button"
            onClick={() => void confirmAllUnconfirmed()}
            className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm flex items-center justify-center gap-2"
          >
            <CheckCheck className="w-4 h-4" />
            Confirmar todo ({unconfirmedItems.length})
          </button>
        ) : undefined
      }
    >
      <div className="space-y-3">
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
              <div key={`${item.module}-${item.id}`} className="app-card rounded-2xl p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold mb-1 ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3" />
                      {item.subtitle}
                    </span>
                    <p className="text-sm font-semibold leading-snug">{item.title}</p>
                    <p className="text-xs text-subtle mt-0.5 tabular-nums">
                      {formatDateShortES(item.date, today)}
                      {item.time ? ` · ${formatTime12h(item.time)}` : ''}
                      {item.amount !== undefined && item.amount > 0
                        ? ` · ${formatMoney(item.amount, activeProfile.currency)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void confirmUnconfirmedItem(item)}
                      aria-label={`Confirmar ${item.title}`}
                      className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center"
                    >
                      <Check className="w-5 h-5 text-accent" />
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

                {/* Spacious 1-tap reroute buttons */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-subtle block">Mover a:</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        'task',
                        'bill',
                        'expense',
                        'income',
                        'owed_to_me',
                        'i_owe',
                        'wishlist',
                        'event',
                      ] as CaptureTargetModule[]
                    ).map(
                      (mod) =>
                        mod !== item.module && (
                          <button
                            key={mod}
                            type="button"
                            onClick={() => void rerouteUnconfirmedItem(item, mod)}
                            className="min-h-[38px] px-1.5 rounded-xl border border-app text-[11px] font-medium text-muted hover:border-[var(--accent)] truncate"
                          >
                            {MODULE_META[mod].short}
                          </button>
                        )
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </BottomSheet>
  );
};
