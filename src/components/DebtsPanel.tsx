import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flag,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  buildWhatsAppDebtUrl,
  computeDebtMetrics,
  filterAndSortDebts,
  normalizePersonKey,
  summarizeDebtsByDirection,
  type DebtSortOption,
  type EnrichedDebt,
} from '../engine/debtsEngine';
import { formatMoney } from '../utils/currency';
import { formatDateShortES, todayISO } from '../utils/dates';
import { buildDebtReminderIcs, downloadIcsFile } from '../utils/icsExport';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numericInput';
import type { DebtDirection, DebtRecord, DebtStatus, PriorityLevel } from '../types/models';
import { BottomSheet } from './BottomSheet';

const STATUS_BADGES: Record<DebtStatus, { label: string; cls: string }> = {
  pending: {
    label: 'Pendiente',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  },
  partial: {
    label: 'Abonada',
    cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
  },
  overdue: {
    label: 'Vencida',
    cls: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  },
  paid: {
    label: 'Pagada',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  },
};

const PRIORITY_BADGES: Record<PriorityLevel, { label: string; cls: string }> = {
  high: {
    label: 'Alta',
    cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200',
  },
  medium: {
    label: 'Media',
    cls: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/50 dark:text-zinc-200',
  },
  low: {
    label: 'Baja',
    cls: 'bg-slate-100 text-slate-600 dark:bg-slate-700/40 dark:text-slate-300',
  },
};

export const DebtsPanel: React.FC<{ direction: DebtDirection }> = ({ direction }) => {
  const {
    activeProfile,
    debts,
    addDebt,
    updateDebt,
    addDebtPayment,
    markDebtPaid,
    deleteDebtPayment,
    deleteDebt,
  } = useApp();

  const isOwedToMe = direction === 'owed_to_me';
  const today = todayISO();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DebtStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [personKeyFilter, setPersonKeyFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<DebtSortOption>(isOwedToMe ? 'oldest' : 'soonest_due');
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});

  // Create / Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [fPerson, setFPerson] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fAmount, setFAmount] = useState('');
  const [fSince, setFSince] = useState(today);
  const [fDue, setFDue] = useState('');
  const [fCutoff, setFCutoff] = useState('');
  const [fReason, setFReason] = useState('');
  const [fPriority, setFPriority] = useState<PriorityLevel>('medium');
  const [fInstallments, setFInstallments] = useState('');
  const [fAffectBalance, setFAffectBalance] = useState(false);

  // Payment / Settle Modal
  const [paymentModal, setPaymentModal] = useState<{
    debt: DebtRecord;
    mode: 'partial' | 'full';
  } | null>(null);
  const [pAmount, setPAmount] = useState('');
  const [pDate, setPDate] = useState(today);
  const [pNote, setPNote] = useState('');
  const [pInstallmentsCount, setPInstallmentsCount] = useState('1');
  const [pRegisterFinance, setPRegisterFinance] = useState(true);
  const [pSaving, setPSaving] = useState(false);
  const [postPaymentWa, setPostPaymentWa] = useState<{
    url: string;
    personName: string;
    amount: number;
    remaining: number;
  } | null>(null);

  const summary = useMemo(
    () => summarizeDebtsByDirection(debts, direction, today),
    [debts, direction, today]
  );

  const enrichedAll = useMemo<EnrichedDebt[]>(
    () =>
      debts
        .filter((d) => d.direction === direction)
        .map((debt) => ({
          debt,
          metrics: computeDebtMetrics(debt, today),
          personKey: normalizePersonKey(debt.personName) || 'sin-nombre',
        })),
    [debts, direction, today]
  );

  const visibleDebts = useMemo(
    () =>
      filterAndSortDebts(enrichedAll, {
        search,
        statusFilter,
        priorityFilter: isOwedToMe ? 'all' : priorityFilter,
        personKeyFilter,
        sortBy,
      }),
    [enrichedAll, isOwedToMe, personKeyFilter, priorityFilter, search, sortBy, statusFilter]
  );

  if (!activeProfile) return null;
  const cur = activeProfile.currency;

  const openCreateModal = () => {
    setEditingDebt(null);
    setFPerson('');
    setFPhone('');
    setFAmount('');
    setFSince(today);
    setFDue('');
    setFCutoff('');
    setFReason('');
    setFPriority('medium');
    setFInstallments('');
    setFAffectBalance(false);
    setEditorOpen(true);
  };

  const openEditModal = (debt: DebtRecord) => {
    setEditingDebt(debt);
    setFPerson(debt.personName);
    setFPhone(debt.whatsappPhone ?? '');
    setFAmount(debt.initialAmount > 0 ? String(debt.initialAmount) : '');
    setFSince(debt.sinceDate);
    setFDue(debt.dueDate ?? '');
    setFCutoff(debt.cutoffDay ? String(debt.cutoffDay) : '');
    setFReason(debt.reason ?? '');
    setFPriority(debt.priority ?? 'medium');
    setFInstallments(debt.totalInstallments ? String(debt.totalInstallments) : '');
    setFAffectBalance(debt.affectBalanceOnCreate);
    setEditorOpen(true);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseDecimalInput(fAmount);
    if (!fPerson.trim() || !Number.isFinite(amount) || amount <= 0) return;

    const cutoffNum = fCutoff.trim() ? Number(fCutoff.replace(/\D/g, '')) : undefined;
    const validCutoff =
      !isOwedToMe && cutoffNum && cutoffNum >= 1 && cutoffNum <= 31 ? cutoffNum : undefined;

    const instNum = fInstallments.trim() ? Number(fInstallments.replace(/\D/g, '')) : undefined;
    const validInstallments = !isOwedToMe && instNum && instNum >= 1 ? instNum : undefined;

    if (editingDebt) {
      await updateDebt(editingDebt.id, {
        personName: fPerson,
        whatsappPhone: fPhone,
        initialAmount: amount,
        sinceDate: fSince || today,
        dueDate: fDue || undefined,
        cutoffDay: validCutoff,
        reason: fReason,
        priority: isOwedToMe ? undefined : fPriority,
        totalInstallments: validInstallments,
        needsConfirmation: false,
      });
    } else {
      await addDebt({
        direction,
        personName: fPerson,
        whatsappPhone: fPhone || undefined,
        initialAmount: amount,
        sinceDate: fSince || today,
        dueDate: fDue || undefined,
        cutoffDay: validCutoff,
        reason: fReason || undefined,
        priority: isOwedToMe ? undefined : fPriority,
        totalInstallments: validInstallments,
        affectBalanceOnCreate: fAffectBalance,
      });
    }
    setEditorOpen(false);
  };

  const openPaymentModal = (debt: DebtRecord, mode: 'partial' | 'full') => {
    const metrics = computeDebtMetrics(debt, today);
    setPostPaymentWa(null);
    setPaymentModal({ debt, mode });
    setPAmount(
      mode === 'full'
        ? String(metrics.remainingAmount)
        : debt.totalInstallments && metrics.installmentsRemaining && metrics.installmentsRemaining > 0
          ? String(Math.round(metrics.remainingAmount / metrics.installmentsRemaining))
          : ''
    );
    setPDate(today);
    setPNote('');
    setPInstallmentsCount('1');
    setPRegisterFinance(true);
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal || pSaving) return;
    setPSaving(true);
    try {
      let updated: DebtRecord | null = null;
      let paidAmount = 0;

      if (paymentModal.mode === 'full') {
        const before = computeDebtMetrics(paymentModal.debt, today);
        paidAmount = before.remainingAmount;
        updated = await markDebtPaid(paymentModal.debt.id, {
          date: pDate || today,
          note: pNote,
          registerInFinance: pRegisterFinance,
        });
      } else {
        const amount = parseDecimalInput(pAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
          setPSaving(false);
          return;
        }
        paidAmount = amount;
        const count = Number(pInstallmentsCount.replace(/\D/g, '')) || 1;
        updated = await addDebtPayment(paymentModal.debt.id, {
          amount,
          date: pDate || today,
          note: pNote,
          registerInFinance: pRegisterFinance,
          installmentsCount: paymentModal.debt.totalInstallments ? count : undefined,
        });
      }

      if (updated && !isOwedToMe) {
        const afterMetrics = computeDebtMetrics(updated, today);
        setPostPaymentWa({
          url: buildWhatsAppDebtUrl(updated, afterMetrics, cur, paidAmount),
          personName: updated.personName,
          amount: paidAmount,
          remaining: afterMetrics.remainingAmount,
        });
      } else {
        setPaymentModal(null);
      }
    } finally {
      setPSaving(false);
    }
  };

  const toggleHistory = (id: string) => {
    setExpandedHistory((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activePaymentMetrics = paymentModal
    ? computeDebtMetrics(paymentModal.debt, today)
    : null;

  return (
    <div className="space-y-4">
      {/* Top Summary Card */}
      <div
        className={`rounded-3xl p-4 shadow-sm border space-y-3 ${
          isOwedToMe
            ? 'bg-emerald-600 border-emerald-500 text-white dark:bg-emerald-700'
            : 'bg-rose-600 border-rose-500 text-white dark:bg-rose-700'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium opacity-90">
              {isOwedToMe ? 'Total que me deben' : 'Total que yo debo'}
            </p>
            <p
              data-testid={isOwedToMe ? 'owed-to-me-total' : 'i-owe-total'}
              className="text-3xl font-bold tracking-tight tabular-nums mt-0.5"
            >
              {formatMoney(summary.totalActiveAmount, cur)}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[42px] px-3.5 rounded-xl bg-white/20 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 backdrop-blur-sm transition"
          >
            <Plus className="w-4 h-4" />
            {isOwedToMe ? 'Nuevo préstamo' : 'Nueva deuda'}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-[11px] font-medium tabular-nums">
          <span className="px-2.5 py-1 rounded-full bg-white/15">
            {summary.activeCount}{' '}
            {isOwedToMe
              ? summary.activeCount === 1
                ? 'préstamo activo'
                : 'préstamos activos'
              : summary.activeCount === 1
                ? 'deuda activa'
                : 'deudas activas'}
          </span>
          {summary.overdueCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-black/25 inline-flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              {summary.overdueCount} {summary.overdueCount === 1 ? 'vencida' : 'vencidas'}
            </span>
          )}
          {summary.paidCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-white/15">
              {summary.paidCount}{' '}
              {isOwedToMe
                ? summary.paidCount === 1
                  ? 'saldado'
                  : 'saldados'
                : summary.paidCount === 1
                  ? 'saldada'
                  : 'saldadas'}
            </span>
          )}
        </div>
      </div>

      {/* Grouped summary by person / entity */}
      {summary.personGroups.length > 0 && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              {isOwedToMe ? 'Por persona' : 'Por persona o entidad'}
            </p>
            {personKeyFilter && (
              <button
                type="button"
                onClick={() => setPersonKeyFilter(null)}
                className="text-[11px] font-semibold text-accent"
              >
                Ver todos
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {summary.personGroups.map((group) => {
              const isSelected = personKeyFilter === group.key;
              return (
                <button
                  key={group.key}
                  type="button"
                  data-testid="debt-person-group-chip"
                  onClick={() =>
                    setPersonKeyFilter((prev) => (prev === group.key ? null : group.key))
                  }
                  className={`min-h-[46px] px-3 py-2 rounded-2xl border shrink-0 text-left transition ${
                    isSelected
                      ? 'bg-accent-soft border-[var(--accent)]'
                      : 'app-card hover:border-[var(--accent)]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate max-w-[140px]">
                      {group.displayName}
                    </span>
                    {group.activeCount > 1 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--surface-elevated)] text-muted tabular-nums">
                        ×{group.activeCount}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-subtle tabular-nums">
                    {formatMoney(group.totalRemaining, cur)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Search, Filters & Sort */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isOwedToMe ? 'Buscar nombre…' : 'Buscar deuda…'}
              aria-label="Buscar deudas"
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-app bg-[var(--card)] text-base focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <select
            aria-label="Ordenar deudas"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DebtSortOption)}
            className="min-h-[44px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium shrink-0"
          >
            {!isOwedToMe && <option value="soonest_due">Próximas</option>}
            <option value="oldest">Más antiguas</option>
            <option value="largest">Mayor monto</option>
            {isOwedToMe && <option value="soonest_due">Próximas</option>}
          </select>
        </div>

        {/* Status Filter Pills — generous right padding so the last chip is never clipped */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-0.5">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'pending', label: 'Pendientes' },
              { id: 'partial', label: 'Abonadas' },
              { id: 'overdue', label: 'Vencidas' },
              { id: 'paid', label: 'Pagadas' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`min-h-[36px] px-3 rounded-full border text-xs font-medium shrink-0 transition ${
                statusFilter === st.id
                  ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                  : 'border-app bg-[var(--card)] text-muted'
              }`}
            >
              {st.label}
            </button>
          ))}
          <span className="w-2 shrink-0" aria-hidden="true" />
        </div>

        {/* Priority Filter Pills for "Yo debo" */}
        {!isOwedToMe && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <span className="text-[11px] font-semibold text-subtle shrink-0 mr-0.5">
              Prioridad:
            </span>
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'high', label: 'Alta' },
                { id: 'medium', label: 'Media' },
                { id: 'low', label: 'Baja' },
              ] as const
            ).map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => setPriorityFilter(pr.id)}
                className={`min-h-[34px] px-2.5 rounded-full border text-[11px] font-medium shrink-0 transition ${
                  priorityFilter === pr.id
                    ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                    : 'border-app bg-[var(--card)] text-muted'
                }`}
              >
                {pr.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Debt Cards List */}
      {visibleDebts.length === 0 ? (
        <div className="app-card rounded-2xl p-6 text-center space-y-2">
          <p className="text-2xl">{isOwedToMe ? '🤝' : '📋'}</p>
          <p className="text-sm font-semibold">
            {enrichedAll.length === 0
              ? isOwedToMe
                ? 'Nadie te debe dinero por ahora'
                : 'No tienes deudas registradas'
              : 'Sin resultados con estos filtros'}
          </p>
          <p className="text-xs text-subtle">
            {enrichedAll.length === 0
              ? isOwedToMe
                ? 'Toca “Nuevo préstamo” o escríbelo en Bandeja Rápida (ej: “María me debe 50.000 desde hoy por un pedido”).'
                : 'Toca “Nueva deuda” o escríbelo en Bandeja Rápida (ej: “Le debo 80.000 a Carlos desde hoy”).'
              : 'Prueba cambiando el estado, la búsqueda o la persona seleccionada.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleDebts.map(({ debt, metrics }) => {
            const badge = STATUS_BADGES[metrics.status];
            const prio = !isOwedToMe ? PRIORITY_BADGES[debt.priority ?? 'medium'] : null;
            const waUrl = buildWhatsAppDebtUrl(debt, metrics, cur);
            const historyOpen = Boolean(expandedHistory[debt.id]);
            const isPaid = metrics.status === 'paid';
            const sortedPayments = [...debt.payments].sort(
              (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
            );

            return (
              <div
                key={debt.id}
                data-testid="debt-card"
                className={`app-card rounded-2xl p-3.5 space-y-3 ${
                  metrics.status === 'overdue'
                    ? 'border-rose-400/70 dark:border-rose-400/50'
                    : ''
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {prio && (
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${prio.cls}`}
                        >
                          <Flag className="w-2.5 h-2.5" />
                          {prio.label}
                        </span>
                      )}
                      {debt.needsConfirmation && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft border">
                          Auto
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] text-subtle">
                        <Clock className="w-3 h-3" />
                        {metrics.elapsedLabel}
                      </span>
                    </div>

                    <p className="text-base font-bold leading-snug truncate">{debt.personName}</p>
                    {debt.reason &&
                      debt.reason.trim().toLowerCase() !== debt.personName.trim().toLowerCase() && (
                        <p className="text-xs text-muted mt-0.5 leading-snug">{debt.reason}</p>
                      )}
                    <p className="text-[11px] text-subtle mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span>Desde {formatDateShortES(debt.sinceDate, today).toLowerCase()}</span>
                      {metrics.effectiveDueDate && (
                        <span
                          className={
                            metrics.status === 'overdue'
                              ? 'text-rose-600 dark:text-rose-300 font-semibold'
                              : 'font-medium text-accent'
                          }
                        >
                          ·{' '}
                          {debt.cutoffDay && !debt.dueDate
                            ? `Corte día ${debt.cutoffDay} · próximo:`
                            : 'Fecha límite:'}{' '}
                          {formatDateShortES(metrics.effectiveDueDate, today)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-subtle uppercase font-semibold">
                      {isPaid ? 'Total' : 'Pendiente'}
                    </p>
                    <p
                      className={`text-base font-bold tabular-nums leading-tight ${
                        isPaid
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : metrics.status === 'overdue'
                            ? 'text-rose-600 dark:text-rose-300'
                            : ''
                      }`}
                    >
                      {formatMoney(isPaid ? debt.initialAmount : metrics.remainingAmount, cur)}
                    </p>
                    {!isPaid && metrics.paidTotal > 0 && (
                      <p className="text-[10px] text-subtle tabular-nums">
                        de {formatMoney(debt.initialAmount, cur)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress Bar & Installments */}
                <div className="space-y-1.5">
                  <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isPaid
                          ? 'bg-emerald-500'
                          : isOwedToMe
                            ? 'bg-emerald-500'
                            : 'bg-[var(--accent)]'
                      }`}
                      style={{ width: `${metrics.progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-subtle tabular-nums">
                    <span>
                      Abonado: {formatMoney(metrics.paidTotal, cur)} ({metrics.progressPct}%)
                    </span>
                    {debt.totalInstallments &&
                      metrics.installmentsPaid !== undefined &&
                      metrics.installmentsRemaining !== undefined && (
                        <span className="font-semibold text-[var(--text)]">
                          {metrics.installmentsPaid} de {debt.totalInstallments} cuotas
                          {metrics.installmentsRemaining > 0
                            ? metrics.installmentsRemaining === 1
                              ? ' · falta 1'
                              : ` · faltan ${metrics.installmentsRemaining}`
                            : ''}
                        </span>
                      )}
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {!isPaid && (
                    <>
                      <button
                        type="button"
                        onClick={() => openPaymentModal(debt, 'partial')}
                        className="min-h-[40px] px-3 rounded-xl bg-accent text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Abonar
                      </button>
                      <button
                        type="button"
                        onClick={() => openPaymentModal(debt, 'full')}
                        className="min-h-[40px] px-3 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pagada
                      </button>
                    </>
                  )}
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="whatsapp-debt-link"
                    aria-label={
                      isOwedToMe
                        ? `Enviar recordatorio por WhatsApp a ${debt.personName}`
                        : `Enviar aviso de pago por WhatsApp a ${debt.personName}`
                    }
                    className="min-h-[40px] px-3 rounded-xl border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>

                  <div className="flex items-center ml-auto shrink-0">
                    {metrics.effectiveDueDate && !isPaid && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadIcsFile(
                            `deuda-${debt.personName.toLowerCase().replace(/\s+/g, '-')}`,
                            buildDebtReminderIcs(
                              debt,
                              formatMoney(metrics.remainingAmount, cur),
                              metrics.effectiveDueDate!
                            )
                          )
                        }
                        aria-label={`Exportar recordatorio .ics de ${debt.personName}`}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)]"
                      >
                        <CalendarPlus className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(debt)}
                      aria-label={`Editar deuda de ${debt.personName}`}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDebt(debt.id)}
                      aria-label={`Eliminar deuda de ${debt.personName}`}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Collapsible Payment History */}
                {sortedPayments.length > 0 && (
                  <div className="border-t border-app pt-2">
                    <button
                      type="button"
                      onClick={() => toggleHistory(debt.id)}
                      className="w-full min-h-[34px] flex items-center justify-between text-xs font-semibold text-muted"
                    >
                      <span className="tabular-nums">
                        Historial de abonos ({sortedPayments.length})
                      </span>
                      {historyOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {historyOpen && (
                      <div className="mt-2 space-y-1.5">
                        {sortedPayments.map((pay) => (
                          <div
                            key={pay.id}
                            data-testid="debt-payment-row"
                            className="rounded-xl bg-[var(--surface-elevated)] px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold tabular-nums">
                                {formatMoney(pay.amount, cur)}
                                <span className="text-[11px] font-normal text-subtle ml-1.5">
                                  · {formatDateShortES(pay.date, today)}
                                </span>
                                {pay.linkedTransactionId && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-accent-soft text-[10px] font-semibold">
                                    En finanzas
                                  </span>
                                )}
                              </p>
                              {(pay.note || (pay.installmentsCount && debt.totalInstallments)) && (
                                <p className="text-[11px] text-subtle truncate">
                                  {pay.installmentsCount && debt.totalInstallments
                                    ? `${pay.installmentsCount} ${pay.installmentsCount === 1 ? 'cuota' : 'cuotas'}${pay.note ? ` · ${pay.note}` : ''}`
                                    : pay.note}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => void deleteDebtPayment(debt.id, pay.id)}
                              aria-label="Eliminar abono"
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-subtle hover:text-red-500 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Debt BottomSheet */}
      <BottomSheet
        open={editorOpen}
        title={
          editingDebt
            ? isOwedToMe
              ? 'Editar préstamo'
              : 'Editar deuda'
            : isOwedToMe
              ? 'Nuevo registro en Me deben'
              : 'Nuevo registro en Yo debo'
        }
        onClose={() => setEditorOpen(false)}
        footer={
          <button
            type="submit"
            form="debt-editor-form"
            className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
          >
            {editingDebt ? 'Guardar cambios' : 'Guardar registro'}
          </button>
        }
      >
        <form id="debt-editor-form" onSubmit={handleSaveDebt} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-muted mb-1">
              {isOwedToMe ? '¿Quién me debe?' : '¿A quién le debo? (persona, tienda o banco)'}
            </label>
            <input
              type="text"
              required
              value={fPerson}
              onChange={(e) => setFPerson(e.target.value)}
              placeholder={isOwedToMe ? 'Ej. María, Juan' : 'Ej. Carlos, Tienda, Banco'}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Monto inicial ({cur})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={fAmount}
                onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
                placeholder="Ej. 50000"
                className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                WhatsApp (opcional)
              </label>
              <input
                type="tel"
                value={fPhone}
                onChange={(e) => setFPhone(e.target.value)}
                placeholder="Ej. 3001234567"
                className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Desde cuándo
              </label>
              <input
                type="date"
                value={fSince}
                onChange={(e) => setFSince(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Fecha acordada (opc.)
              </label>
              <input
                type="date"
                value={fDue}
                onChange={(e) => setFDue(e.target.value)}
                className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted mb-1">
              Motivo o concepto (opcional)
            </label>
            <input
              type="text"
              value={fReason}
              onChange={(e) => setFReason(e.target.value)}
              placeholder={isOwedToMe ? 'Ej. Pedido compartido' : 'Ej. Almuerzo, compra a plazos'}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
          </div>

          {/* Extra fields exclusive to "Yo debo" */}
          {!isOwedToMe && (
            <div className="space-y-3 pt-1">
              <div>
                <span className="block text-xs font-semibold text-muted mb-1.5">
                  Prioridad de pago
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'high', label: 'Alta' },
                      { id: 'medium', label: 'Media' },
                      { id: 'low', label: 'Baja' },
                    ] as const
                  ).map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => setFPriority(pr.id)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold transition ${
                        fPriority === pr.id
                          ? 'bg-accent-soft border-[var(--accent)]'
                          : 'border-app text-muted'
                      }`}
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Nº de cuotas (opc.)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={fInstallments}
                    onChange={(e) => setFInstallments(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    placeholder="Ej. 6"
                    className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Día de corte mensual
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={fCutoff}
                    onChange={(e) => setFCutoff(e.target.value.replace(/\D/g, '').slice(0, 2))}
                    placeholder="Ej. 15 (1–31)"
                    className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Finance impact toggle on creation */}
          {!editingDebt && (
            <label className="flex items-start gap-2.5 rounded-2xl border border-app bg-[var(--surface-elevated)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={fAffectBalance}
                onChange={(e) => setFAffectBalance(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="font-semibold block">
                  {isOwedToMe
                    ? 'Descontar de mi saldo disponible'
                    : 'Sumar a mi saldo disponible'}
                </strong>
                <span className="text-subtle">
                  {isOwedToMe
                    ? 'Actívalo si prestaste plata de tu bolsillo ahora. Si lo dejas apagado, queda solo como registro informativo.'
                    : 'Actívalo si recibiste este préstamo en efectivo/cuenta. Si fue fiado o deuda anterior, déjalo apagado.'}
                </span>
              </span>
            </label>
          )}
        </form>
      </BottomSheet>

      {/* Register Payment / Mark Paid BottomSheet */}
      <BottomSheet
        open={Boolean(paymentModal)}
        title={
          postPaymentWa
            ? 'Abono guardado'
            : paymentModal?.mode === 'full'
              ? `Saldar: ${paymentModal.debt.personName}`
              : `Registrar abono: ${paymentModal?.debt.personName ?? ''}`
        }
        onClose={() => {
          setPaymentModal(null);
          setPostPaymentWa(null);
        }}
        footer={
          postPaymentWa ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentModal(null);
                  setPostPaymentWa(null);
                }}
                className="flex-1 min-h-[48px] rounded-2xl border border-app text-xs font-semibold"
              >
                Listo
              </button>
              <a
                href={postPaymentWa.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setPaymentModal(null);
                  setPostPaymentWa(null);
                }}
                className="flex-1 min-h-[48px] rounded-2xl bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                Avisar por WhatsApp
              </a>
            </div>
          ) : (
            <button
              type="submit"
              form="debt-payment-form"
              disabled={pSaving}
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm disabled:opacity-60"
            >
              {pSaving
                ? 'Guardando…'
                : paymentModal?.mode === 'full'
                  ? 'Confirmar pago total'
                  : 'Guardar abono'}
            </button>
          )
        }
      >
        {postPaymentWa ? (
          <div className="py-4 text-center space-y-2">
            <p className="text-3xl">✅</p>
            <p className="text-sm font-bold">
              Se registró tu pago de {formatMoney(postPaymentWa.amount, cur)} a{' '}
              {postPaymentWa.personName}
            </p>
            <p className="text-xs text-subtle tabular-nums">
              {postPaymentWa.remaining <= 0
                ? '¡La deuda quedó totalmente saldada!'
                : `Saldo restante: ${formatMoney(postPaymentWa.remaining, cur)}`}
            </p>
            <p className="text-[11px] text-subtle pt-1">
              ¿Quieres enviarle el aviso prearmado por WhatsApp? Se abrirá para que lo revises y envíes manualmente.
            </p>
          </div>
        ) : paymentModal && activePaymentMetrics ? (
          <form id="debt-payment-form" onSubmit={handleConfirmPayment} className="space-y-3.5">
            <div className="rounded-2xl bg-[var(--surface-elevated)] px-3.5 py-2.5 flex items-center justify-between text-xs tabular-nums">
              <span className="text-muted">Saldo pendiente actual</span>
              <strong className="font-bold">
                {formatMoney(activePaymentMetrics.remainingAmount, cur)}
              </strong>
            </div>

            {paymentModal.mode === 'partial' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">
                      Monto del abono ({cur})
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={pAmount}
                      onChange={(e) => setPAmount(sanitizeDecimalInput(e.target.value))}
                      placeholder="Ej. 20000"
                      className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
                    <input
                      type="date"
                      value={pDate}
                      onChange={(e) => setPDate(e.target.value)}
                      className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPAmount(String(activePaymentMetrics.remainingAmount))}
                    className="min-h-[34px] px-2.5 rounded-lg border border-app text-[11px] font-semibold text-muted"
                  >
                    Todo ({formatMoney(activePaymentMetrics.remainingAmount, cur)})
                  </button>
                  {paymentModal.debt.totalInstallments &&
                    activePaymentMetrics.installmentsRemaining &&
                    activePaymentMetrics.installmentsRemaining > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPAmount(
                            String(
                              Math.round(
                                activePaymentMetrics.remainingAmount /
                                  activePaymentMetrics.installmentsRemaining!
                              )
                            )
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-app text-[11px] font-semibold text-muted"
                      >
                        1 cuota (
                        {formatMoney(
                          Math.round(
                            activePaymentMetrics.remainingAmount /
                              activePaymentMetrics.installmentsRemaining
                          ),
                          cur
                        )}
                        )
                      </button>
                    )}
                </div>
              </div>
            )}

            {paymentModal.mode === 'full' && (
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Fecha en que se saldó
                </label>
                <input
                  type="date"
                  value={pDate}
                  onChange={(e) => setPDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
                />
              </div>
            )}

            {paymentModal.mode === 'partial' && paymentModal.debt.totalInstallments && (
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  ¿Cuántas cuotas cubre este abono?
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pInstallmentsCount}
                  onChange={(e) =>
                    setPInstallmentsCount(e.target.value.replace(/\D/g, '').slice(0, 2))
                  }
                  className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Nota (opcional)
              </label>
              <input
                type="text"
                value={pNote}
                onChange={(e) => setPNote(e.target.value)}
                placeholder="Ej. Transferencia Nequi, efectivo"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-2xl border border-app bg-[var(--surface-elevated)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={pRegisterFinance}
                onChange={(e) => setPRegisterFinance(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="font-semibold block">
                  {isOwedToMe
                    ? 'Sumar automáticamente como ingreso en Finanzas'
                    : 'Descontar automáticamente como gasto en Finanzas'}
                </strong>
                <span className="text-subtle">
                  Así no tienes que anotarlo dos veces en tus movimientos del mes.
                </span>
              </span>
            </label>
          </form>
        ) : null}
      </BottomSheet>
    </div>
  );
};
