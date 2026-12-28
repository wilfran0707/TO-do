import React from 'react';
import {
  Bell,
  CalendarDays,
  CheckSquare,
  Settings,
  Sparkles,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { MainTab } from '../types/models';
import { getEffectiveNotificationPrefs } from '../utils/notifications';
import { TasksView } from './TasksView';
import { FinanceView } from './FinanceView';
import { CalendarView } from './CalendarView';
import { QuickCaptureSheet } from './QuickCaptureSheet';
import { ReviewInboxModal } from './ReviewInboxModal';
import { ProfileSettingsModal } from './ProfileSettingsModal';

const NAV_TABS: Array<{
  id: MainTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'tasks', label: 'Organización', icon: CheckSquare },
  { id: 'finance', label: 'Finanzas', icon: Wallet },
  { id: 'calendar', label: 'Calendario', icon: CalendarDays },
];

export const AppShell: React.FC = () => {
  const {
    activeProfile,
    activeTab,
    setActiveTab,
    isOnline,
    unconfirmedItems,
    setQuickCaptureOpen,
    setReviewOpen,
    openSettings,
    notificationPermission,
    toasts,
  } = useApp();

  if (!activeProfile) return null;

  const alertsActive =
    getEffectiveNotificationPrefs(activeProfile).enabled &&
    (notificationPermission === 'granted' ||
      Boolean(getEffectiveNotificationPrefs(activeProfile).ntfyTopic));

  return (
    <div className="min-h-[100dvh] flex justify-center">
      <div className="app-surface w-full max-w-[480px] min-h-[100dvh] flex flex-col relative shadow-sm">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-30 safe-top bg-[var(--surface)]/92 backdrop-blur-md border-b border-app">
          <div className="flex items-center justify-between px-3 h-14 gap-1.5">
            <button
              type="button"
              onClick={() => openSettings('perfiles')}
              aria-label={`Cambiar o configurar perfil ${activeProfile.name}`}
              className="flex items-center gap-2 min-w-0 min-h-[44px] px-1.5 pr-2.5 rounded-full hover:bg-[var(--surface-elevated)] transition"
            >
              <span className="w-8 h-8 rounded-full bg-accent-soft border flex items-center justify-center text-base shrink-0">
                {activeProfile.avatarEmoji}
              </span>
              <div className="min-w-0 text-left">
                <span className="block text-sm font-bold leading-tight truncate">
                  {activeProfile.name}
                </span>
                <span className="block text-[10px] text-subtle leading-tight">
                  Flujo local
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {!isOnline && (
                <span
                  aria-label="Modo sin conexión activo"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                >
                  <WifiOff className="w-3 h-3" />
                  Offline
                </span>
              )}

              {unconfirmedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setReviewOpen(true)}
                  aria-label={`Por confirmar (${unconfirmedItems.length})`}
                  className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-full bg-accent-soft border text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />
                  Revisar ({unconfirmedItems.length})
                </button>
              )}

              <button
                type="button"
                onClick={() => openSettings('alertas')}
                aria-label="Notificaciones y alertas"
                className="relative w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:bg-[var(--surface-elevated)]"
              >
                <Bell className="w-5 h-5" />
                {alertsActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 w-2 h-2 rounded-full bg-emerald-500"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettings('perfiles')}
                aria-label="Ajustes y perfiles"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:bg-[var(--surface-elevated)]"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Scrollable Content — generous bottom padding so last card clears the floating dock */}
        <main
          className="flex-1 px-4 pt-4"
          style={{ paddingBottom: 'calc(11.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {activeTab === 'tasks' && <TasksView />}
          {activeTab === 'finance' && <FinanceView />}
          {activeTab === 'calendar' && <CalendarView />}
        </main>

        {/* Docked Bandeja Rápida bar + Bottom 3-tab Navigation */}
        <div className="flujo-quick-dock fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] z-20 safe-bottom pointer-events-none">
          {/* Quick Capture Dock Pill */}
          <div className="px-4 pb-2.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              className="w-full min-h-[50px] rounded-2xl bg-[var(--card)] border border-app shadow-lg px-4 flex items-center justify-between gap-3 active:scale-[0.99] transition hover:border-[var(--accent)]"
            >
              <span className="flex items-center gap-2.5 text-sm text-subtle truncate">
                <span className="w-7 h-7 rounded-xl bg-accent flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <span className="truncate font-medium">Captura rápida… escribe lo que sea</span>
              </span>
              <span className="text-[11px] font-semibold text-accent shrink-0 uppercase tracking-wide">
                Ir
              </span>
            </button>
          </div>

          {/* 3-Tab Bottom Navigation */}
          <nav
            aria-label="Navegación principal"
            className="pointer-events-auto bg-[var(--surface)]/95 backdrop-blur-md border-t border-app grid grid-cols-3 px-2 pt-1.5 pb-1.5"
          >
            {NAV_TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-1 transition ${
                    active ? 'text-accent font-semibold bg-accent-soft/70' : 'text-subtle'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] leading-none">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Toasts — always pointer-events-none so they never swallow taps on underlying buttons */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="fixed bottom-[138px] left-1/2 -translate-x-1/2 w-full max-w-[440px] px-4 z-[45] flex flex-col gap-1.5 pointer-events-none safe-bottom"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-none mx-auto max-w-full text-center px-4 py-2 rounded-full text-xs font-semibold shadow-lg animate-fade-in ${
                  t.tone === 'success'
                    ? 'bg-emerald-700 text-white'
                    : t.tone === 'warning'
                      ? 'bg-amber-600 text-white'
                      : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                }`}
              >
                {t.text}
              </div>
            ))}
          </div>
        )}

        {/* Modals / Sheets */}
        <QuickCaptureSheet />
        <ReviewInboxModal />
        <ProfileSettingsModal />
      </div>
    </div>
  );
};
