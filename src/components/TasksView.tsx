import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { partitionTasksForToday } from '../engine/carryover';
import { formatDateFullES, formatDateShortES, todayISO } from '../utils/dates';
import type { UrgencyLevel } from '../types/models';

export const TasksView: React.FC = () => {
  const {
    activeProfile,
    tasks,
    addTask,
    toggleTaskComplete,
    triageTask,
    deleteTask,
    unconfirmedItems,
    setReviewOpen,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'high'>('all');
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showAddSheet, setShowAddSheet] = useState(false);

  // Add task form state
  const [title, setTitle] = useState('');
  const [catId, setCatId] = useState(activeProfile?.taskCategories[0]?.id ?? 'personal');
  const [urgency, setUrgency] = useState<UrgencyLevel>('normal');
  const [scheduledDate, setScheduledDate] = useState(todayISO());

  const today = todayISO();
  const partitioned = useMemo(() => partitionTasksForToday(tasks, today), [tasks, today]);

  if (!activeProfile) return null;

  const filteredToday = partitioned.todayActive.filter((item) => {
    if (categoryFilter !== 'all' && item.task.categoryId !== categoryFilter) return false;
    if (urgencyFilter === 'high' && item.task.urgency !== 'high') return false;
    return true;
  });

  const unconfirmedTaskCount = unconfirmedItems.filter((i) => i.module === 'task').length;

  const openAddSheet = () => {
    setCatId(activeProfile.taskCategories[0]?.id ?? 'personal');
    setScheduledDate(today);
    setUrgency('normal');
    setTitle('');
    setShowAddSheet(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addTask({
      title,
      categoryId: catId,
      urgency,
      scheduledDate,
    });
    setShowAddSheet(false);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            Organización
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">Hoy</h1>
          <p className="text-xs text-muted mt-0.5">{formatDateFullES(today)}</p>
        </div>
        <button
          type="button"
          onClick={openAddSheet}
          className="min-h-[40px] px-3.5 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1.5 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nueva tarea
        </button>
      </div>

      {/* Unconfirmed notice strip */}
      {unconfirmedTaskCount > 0 && (
        <button
          type="button"
          onClick={() => setReviewOpen(true)}
          className="w-full rounded-2xl bg-accent-soft border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 text-xs font-semibold">
            <Sparkles className="w-4 h-4 text-accent shrink-0" />
            {unconfirmedTaskCount}{' '}
            {unconfirmedTaskCount === 1 ? 'tarea auto-organizada' : 'tareas auto-organizadas'} por
            confirmar
          </span>
          <span className="text-[11px] font-bold text-accent shrink-0">Revisar</span>
        </button>
      )}

      {/* Filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setUrgencyFilter((prev) => (prev === 'high' ? 'all' : 'high'))}
          className={`min-h-[34px] px-3 rounded-full border text-xs font-medium shrink-0 inline-flex items-center gap-1 transition ${
            urgencyFilter === 'high'
              ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-500/20 dark:border-red-400/40 dark:text-red-200'
              : 'border-app text-muted bg-[var(--card)]'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          Hoy sí o sí
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`min-h-[34px] px-3 rounded-full border text-xs font-medium shrink-0 transition ${
            categoryFilter === 'all'
              ? 'bg-accent-soft border-[var(--accent)] font-semibold'
              : 'border-app text-muted bg-[var(--card)]'
          }`}
        >
          Todas
        </button>
        {activeProfile.taskCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))}
            className={`min-h-[34px] px-3 rounded-full border text-xs font-medium shrink-0 inline-flex items-center gap-1 transition ${
              categoryFilter === cat.id
                ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                : 'border-app text-muted bg-[var(--card)]'
            }`}
          >
            <span>{cat.emoji}</span>
            {cat.name}
          </button>
        ))}
      </div>

      {/* Active today tasks */}
      <section className="space-y-2.5" aria-label="Tareas de hoy">
        {filteredToday.length === 0 ? (
          <div className="app-card rounded-2xl p-6 text-center">
            <p className="text-2xl mb-1.5">🌤️</p>
            <p className="text-sm font-semibold">Día despejado</p>
            <p className="text-xs text-subtle mt-1">
              No hay tareas con este filtro. Usa la Bandeja Rápida para capturar algo.
            </p>
          </div>
        ) : (
          filteredToday.map(({ task, carryLabel, needsTriage }) => {
            const cat = activeProfile.taskCategories.find((c) => c.id === task.categoryId);
            return (
              <div
                key={task.id}
                data-testid="task-card"
                className={`app-card rounded-2xl p-3.5 transition ${
                  needsTriage ? 'border-amber-400/70 dark:border-amber-400/50' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => void toggleTaskComplete(task.id)}
                    aria-label={`Marcar como completada: ${task.title}`}
                    className="w-6 h-6 mt-0.5 rounded-full border-2 border-[var(--border)] flex items-center justify-center shrink-0 hover:border-[var(--accent)] transition"
                  >
                    {task.completed && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      {cat && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--surface-elevated)] text-muted">
                          {cat.emoji} {cat.name}
                        </span>
                      )}
                      {task.urgency === 'high' && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200">
                          <Flame className="w-3 h-3" />
                          Urgente
                        </span>
                      )}
                      {task.needsConfirmation && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                          Auto
                        </span>
                      )}
                      {carryLabel && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                            needsTriage
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                              : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/50 dark:text-zinc-200'
                          }`}
                        >
                          {needsTriage ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : (
                            <CalendarClock className="w-3 h-3" />
                          )}
                          {carryLabel}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-semibold leading-snug">{task.title}</p>
                    {task.notes && <p className="text-xs text-subtle mt-1">{task.notes}</p>}
                  </div>

                  <button
                    type="button"
                    onClick={() => void deleteTask(task.id)}
                    aria-label={`Eliminar tarea ${task.title}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-subtle hover:text-red-500 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Smart overdue triage bar (>= 5 days carried over) */}
                {needsTriage && (
                  <div className="mt-3 pt-2.5 border-t border-app flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 w-full mb-0.5">
                      Lleva varios días pendiente. ¿Qué hacemos?
                    </span>
                    <button
                      type="button"
                      onClick={() => void triageTask(task.id, 'today')}
                      className="px-2.5 py-1.5 rounded-lg bg-accent-soft border text-[11px] font-semibold"
                    >
                      Hacer hoy
                    </button>
                    <button
                      type="button"
                      onClick={() => void triageTask(task.id, 'tomorrow')}
                      className="px-2.5 py-1.5 rounded-lg border border-app text-[11px] font-medium text-muted"
                    >
                      Mañana
                    </button>
                    <button
                      type="button"
                      onClick={() => void triageTask(task.id, 'next_week')}
                      className="px-2.5 py-1.5 rounded-lg border border-app text-[11px] font-medium text-muted"
                    >
                      Próx. semana
                    </button>
                    <button
                      type="button"
                      onClick={() => void triageTask(task.id, 'discard')}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-[11px] font-medium text-red-600 dark:text-red-300"
                    >
                      Descartar
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Collapsible Upcoming */}
      {partitioned.upcoming.length > 0 && (
        <section className="app-card rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowUpcoming((p) => !p)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-muted"
          >
            <span className="tabular-nums">Próximas ({partitioned.upcoming.length})</span>
            {showUpcoming ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showUpcoming && (
            <div className="border-t border-app divide-y divide-[var(--border)]">
              {partitioned.upcoming.map((task) => {
                const cat = activeProfile.taskCategories.find((c) => c.id === task.categoryId);
                return (
                  <div key={task.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{task.title}</p>
                      <p className="text-[11px] text-subtle tabular-nums">
                        {formatDateShortES(task.scheduledDate, today)}
                        {cat ? ` · ${cat.emoji} ${cat.name}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleTaskComplete(task.id)}
                      aria-label={`Completar ${task.title}`}
                      className="w-8 h-8 rounded-full border border-app flex items-center justify-center shrink-0"
                    >
                      <Check className="w-3.5 h-3.5 text-subtle" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Collapsible Completed Today */}
      {partitioned.completedToday.length > 0 && (
        <section className="app-card rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCompleted((p) => !p)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-muted"
          >
            <span className="tabular-nums">
              Completadas hoy ({partitioned.completedToday.length})
            </span>
            {showCompleted ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showCompleted && (
            <div className="border-t border-app divide-y divide-[var(--border)]">
              {partitioned.completedToday.map((task) => (
                <div key={task.id} className="px-4 py-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void toggleTaskComplete(task.id)}
                    aria-label={`Desmarcar ${task.title}`}
                    className="w-6 h-6 rounded-full bg-accent flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <p className="text-sm text-subtle line-through truncate">{task.title}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Manual Add Task Sheet */}
      {showAddSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddSheet(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Nueva tarea"
            onSubmit={handleCreateTask}
            className="app-surface w-full max-w-[480px] rounded-t-3xl border-t border-app p-5 space-y-4 animate-sheet-up safe-bottom"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Nueva tarea</h2>
              <button
                type="button"
                onClick={() => setShowAddSheet(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="¿Qué necesitas hacer?"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-sm focus:outline-none focus:border-[var(--accent)]"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Categoría</label>
                <select
                  value={catId}
                  onChange={(e) => setCatId(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                >
                  {activeProfile.taskCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUrgency('normal')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                  urgency === 'normal' ? 'bg-accent-soft border-[var(--accent)]' : 'border-app text-muted'
                }`}
              >
                Puede esperar
              </button>
              <button
                type="button"
                onClick={() => setUrgency('high')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 ${
                  urgency === 'high'
                    ? 'bg-red-100 border-red-300 text-red-800 dark:bg-red-500/20 dark:text-red-200'
                    : 'border-app text-muted'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                Hoy sí o sí
              </button>
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-2xl bg-accent font-semibold text-sm"
            >
              Guardar tarea
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
