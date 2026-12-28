import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Heart,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  classifyTransactionBadge,
  computeFinanceBalance,
  computeMonthlyFinanceSummary,
} from '../engine/financeCalc';
import { summarizeDebtsByDirection } from '../engine/debtsEngine';
import { detectLikelyFixedExpense, inferExpenseKind } from '../engine/migrations';
import { formatMoney } from '../utils/currency';
import {
  diffDaysISO,
  formatDateShortES,
  formatMonthES,
  monthKeyFromISO,
  shiftMonthKey,
  todayISO,
} from '../utils/dates';
import { formatBytes } from '../utils/imageCompression';
import { buildBillReminderIcs, downloadIcsFile } from '../utils/icsExport';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numericInput';
import { acquireModalOpenLock, BottomSheet } from './BottomSheet';
import { DebtsPanel } from './DebtsPanel';
import { ReceiptPicker } from './ReceiptPicker';
import type {
  BillItem,
  ExpenseKind,
  FinanceTransaction,
  PriorityLevel,
  ReceiptMetadata,
  SavingsGoal,
  WishlistItem,
} from '../types/models';

const GOAL_EMOJIS = ['🛡️', '✈️', '💻', '🏡', '🎓', '🐾', '🚗', '💍'];

type MovementFilter = 'all' | 'income' | 'expense' | 'debt' | 'goal';

function formatPaidDateLabel(iso: string, todayIso: string): string {
  const diff = diffDaysISO(todayIso, iso);
  if (diff === 0) return 'Pagado hoy';
  if (diff === -1) return 'Pagado ayer';
  return `Pagado el ${formatDateShortES(iso)}`;
}

export const FinanceView: React.FC = () => {
  const {
    activeProfile,
    financeSubTab: subTab,
    setFinanceSubTab: setSubTab,
    gastosSubTab,
    setGastosSubTab,
    debtsSubTab,
    setDebtsSubTab,
    metasSubTab,
    setMetasSubTab,
    openFinanceSection,
    transactions,
    bills,
    debts,
    receiptsMeta,
    wishlist,
    goals,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addBill,
    deleteBill,
    payBill,
    unpayBill,
    generateRecurringBillsForMonth,
    getReceiptBlobUrl,
    deleteReceiptFromVault,
    addWishlistItem,
    markWishlistPurchased,
    deleteWishlistItem,
    addGoal,
    contributeToGoal,
    deleteGoal,
  } = useApp();

  const today = todayISO();
  const [monthKey, setMonthKey] = useState(monthKeyFromISO(today));
  const [balanceScope, setBalanceScope] = useState<'month' | 'all'>('month');
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');

  // Comprobantes filters & lightbox
  const [vaultServiceFilter, setVaultServiceFilter] = useState('all');
  const [vaultMonthFilter, setVaultMonthFilter] = useState('all');
  const [lightbox, setLightbox] = useState<{ url: string; meta: ReceiptMetadata } | null>(null);

  // Modals
  const [txModalType, setTxModalType] = useState<'income' | 'expense' | null>(null);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [fTxType, setFTxType] = useState<'income' | 'expense'>('expense');
  const [fExpenseKind, setFExpenseKind] = useState<ExpenseKind>('variable');
  const [fExpenseKindTouched, setFExpenseKindTouched] = useState(false);
  const [fFixedAlreadyPaid, setFFixedAlreadyPaid] = useState(true);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [payingBill, setPayingBill] = useState<BillItem | null>(null);
  const [wishModalOpen, setWishModalOpen] = useState(false);
  const [buyingWish, setBuyingWish] = useState<WishlistItem | null>(null);
  const [fWishRegisterExpense, setFWishRegisterExpense] = useState(true);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [contributingGoal, setContributingGoal] = useState<SavingsGoal | null>(null);

  // Form fields
  const [fTitle, setFTitle] = useState('');
  const [fAmount, setFAmount] = useState('');
  const [fDate, setFDate] = useState(today);
  const [fCat, setFCat] = useState('servicios');
  const [fRecurring, setFRecurring] = useState(true);
  const [fPriority, setFPriority] = useState<PriorityLevel>('medium');
  const [fEmoji, setFEmoji] = useState('🛡️');
  const [fReceiptFile, setFReceiptFile] = useState<File | null>(null);
  const [fSaving, setFSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
    };
  }, [lightbox]);

  useEffect(() => {
    if (!lightbox) return;
    return acquireModalOpenLock();
  }, [lightbox]);

  const summary = useMemo(
    () => computeMonthlyFinanceSummary(monthKey, transactions, bills, goals),
    [bills, goals, monthKey, transactions]
  );

  const owedToMeSummary = useMemo(
    () => summarizeDebtsByDirection(debts, 'owed_to_me', today),
    [debts, today]
  );

  const iOweSummary = useMemo(
    () => summarizeDebtsByDirection(debts, 'i_owe', today),
    [debts, today]
  );

  const balanceReport = useMemo(
    () =>
      computeFinanceBalance(
        balanceScope,
        monthKey,
        transactions,
        bills,
        activeProfile?.expenseCategories ?? []
      ),
    [activeProfile?.expenseCategories, balanceScope, bills, monthKey, transactions]
  );

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.monthKey === monthKey)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [monthKey, transactions]
  );

  const filteredMovements = useMemo(() => {
    if (movementFilter === 'all') return monthTransactions;
    return monthTransactions.filter((tx) => {
      const origin = classifyTransactionBadge(tx);
      return origin.filterGroup === movementFilter;
    });
  }, [monthTransactions, movementFilter]);

  const monthBills = useMemo(
    () =>
      bills
        .filter((b) => b.monthKey === monthKey)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
          return a.dueDate.localeCompare(b.dueDate);
        }),
    [bills, monthKey]
  );

  // Variable expenses read directly from `transactions` (single source of truth — zero duplication)
  const monthVariableExpenses = useMemo(
    () =>
      monthTransactions.filter(
        (tx) => tx.type === 'expense' && inferExpenseKind(tx) === 'variable'
      ),
    [monthTransactions]
  );

  const monthVariableTotal = useMemo(
    () => monthVariableExpenses.reduce((sum, tx) => sum + tx.amount, 0),
    [monthVariableExpenses]
  );

  const billById = useMemo(() => {
    const map = new Map<string, BillItem>();
    for (const b of bills) map.set(b.id, b);
    return map;
  }, [bills]);

  const txById = useMemo(() => {
    const map = new Map<string, FinanceTransaction>();
    for (const t of transactions) map.set(t.id, t);
    return map;
  }, [transactions]);

  const vaultServices = useMemo(
    () => Array.from(new Set(receiptsMeta.map((r) => r.serviceName))).sort(),
    [receiptsMeta]
  );
  const vaultMonths = useMemo(
    () => Array.from(new Set(receiptsMeta.map((r) => r.monthKey))).sort().reverse(),
    [receiptsMeta]
  );
  const filteredReceipts = useMemo(
    () =>
      receiptsMeta
        .filter((r) => vaultServiceFilter === 'all' || r.serviceName === vaultServiceFilter)
        .filter((r) => vaultMonthFilter === 'all' || r.monthKey === vaultMonthFilter)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [receiptsMeta, vaultMonthFilter, vaultServiceFilter]
  );

  if (!activeProfile) return null;
  const cur = activeProfile.currency;

  const openReceipt = async (receiptId: string) => {
    const res = await getReceiptBlobUrl(receiptId);
    if (res) {
      if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
      setLightbox(res);
    }
  };

  const closeLightbox = () => {
    if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
    setLightbox(null);
  };

  const openTxModal = (type: 'income' | 'expense', defaultKind: ExpenseKind = 'variable') => {
    setFTitle(type === 'income' ? 'Sueldo / Ingreso' : '');
    setFAmount('');
    setFDate(today);
    setFExpenseKind(defaultKind);
    setFExpenseKindTouched(defaultKind === 'fixed');
    setFFixedAlreadyPaid(true);
    setFRecurring(true);
    setFCat(
      type === 'income'
        ? 'ingresos'
        : defaultKind === 'fixed'
          ? 'servicios'
          : activeProfile.expenseCategories.find((c) => c.id === 'otros_fin')?.id ??
            activeProfile.expenseCategories[0]?.id ??
            'otros_fin'
    );
    setTxModalType(type);
  };

  const openEditTxModal = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setFTitle(tx.title);
    setFAmount(String(tx.amount));
    setFDate(tx.date);
    setFCat(tx.categoryId);
    setFTxType(tx.type === 'income' ? 'income' : 'expense');
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseDecimalInput(fAmount);
    if (!txModalType || !fTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;

    if (txModalType === 'expense' && fExpenseKind === 'fixed') {
      await addBill({
        title: fTitle,
        categoryId: fCat,
        expectedAmount: amount,
        dueDate: fDate,
        recurring: fRecurring,
        alreadyPaid: fFixedAlreadyPaid,
      });
    } else {
      await addTransaction({
        type: txModalType,
        expenseKind: txModalType === 'expense' ? 'variable' : undefined,
        title: fTitle,
        amount,
        date: fDate,
        categoryId: fCat,
      });
    }
    setTxModalType(null);
  };

  const handleUpdateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const amount = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const isLinked = Boolean(
      editingTx.linkedBillId ||
        editingTx.linkedGoalId ||
        editingTx.linkedWishlistId ||
        editingTx.linkedDebtId
    );
    await updateTransaction(editingTx.id, {
      title: fTitle,
      amount,
      date: fDate,
      categoryId: fCat,
      type: !isLinked ? fTxType : undefined,
    });
    setEditingTx(null);
  };

  const adjustAmountZero = (factor: 0.1 | 10) => {
    const current = parseDecimalInput(fAmount);
    if (!Number.isFinite(current) || current <= 0) return;
    const rounded = Math.round(current * factor * 100) / 100;
    if (rounded > 0) {
      setFAmount(String(rounded));
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(amount) || amount < 0) return;
    await addBill({
      title: fTitle,
      categoryId: fCat,
      expectedAmount: amount,
      dueDate: fDate,
      recurring: fRecurring,
    });
    setBillModalOpen(false);
  };

  const openPayModal = (bill: BillItem) => {
    setPayingBill(bill);
    setFAmount(bill.expectedAmount > 0 ? String(bill.expectedAmount) : '');
    setFDate(today);
    setFReceiptFile(null);
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill || fSaving) return;
    const amount = parseDecimalInput(fAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    setFSaving(true);
    try {
      await payBill(payingBill.id, {
        amount,
        date: fDate,
        receiptFile: fReceiptFile,
      });
      setPayingBill(null);
      setFReceiptFile(null);
    } finally {
      setFSaving(false);
    }
  };

  const handleSaveWish = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(price) || price <= 0) return;
    await addWishlistItem({
      title: fTitle,
      estimatedPrice: price,
      priority: fPriority,
      categoryId: fCat,
    });
    setWishModalOpen(false);
  };

  const handleBuyWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyingWish) return;
    const finalPrice = parseDecimalInput(fAmount);
    if (!Number.isFinite(finalPrice) || finalPrice <= 0) return;
    await markWishlistPurchased(buyingWish.id, finalPrice, fDate, fWishRegisterExpense);
    setBuyingWish(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseDecimalInput(fAmount);
    if (!fTitle.trim() || !Number.isFinite(target) || target <= 0) return;
    await addGoal({
      title: fTitle,
      emoji: fEmoji,
      targetAmount: target,
      targetDate: fDate || undefined,
      color: '#15803D',
    });
    setGoalModalOpen(false);
  };

  const handleContributeGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributingGoal) return;
    const amount = parseDecimalInput(fAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await contributeToGoal(contributingGoal.id, amount, today);
    setContributingGoal(null);
  };

  const incomeBase = Math.max(
    summary.totalIncome,
    summary.totalExpenses + summary.pendingBillsTotal + summary.totalGoalContributions,
    1
  );
  const committedPct = Math.min(
    100,
    Math.round(
      ((summary.totalExpenses + summary.pendingBillsTotal + summary.totalGoalContributions) /
        incomeBase) *
        100
    )
  );

  const debtNet = owedToMeSummary.totalActiveAmount - iOweSummary.totalActiveAmount;
  const debtNetPrefix = debtNet > 0 ? '+' : debtNet < 0 ? '−' : '';

  const lightboxNode =
    lightbox && (
      <div
        className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4 animate-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeLightbox();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Comprobante ${lightbox.meta.serviceName}`}
          className="w-full max-w-[440px] bg-zinc-900 text-white rounded-3xl overflow-hidden flex flex-col max-h-[90dvh]"
        >
          <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{lightbox.meta.serviceName}</p>
              <p className="text-[11px] text-zinc-300 tabular-nums">
                {formatMonthES(lightbox.meta.monthKey)} · {lightbox.meta.width}×
                {lightbox.meta.height} · {formatBytes(lightbox.meta.originalSize)} →{' '}
                {formatBytes(lightbox.meta.compressedSize)}
              </p>
            </div>
            <button
              type="button"
              onClick={closeLightbox}
              aria-label="Cerrar comprobante"
              className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-black">
            <img
              src={lightbox.url}
              alt={`Comprobante de ${lightbox.meta.serviceName}`}
              className="max-h-[65dvh] w-auto rounded-xl object-contain"
            />
          </div>
          <div className="p-3 flex gap-2 border-t border-white/10">
            <a
              href={lightbox.url}
              download={`comprobante-${lightbox.meta.serviceName.toLowerCase().replace(/\s+/g, '-')}-${lightbox.meta.monthKey}.jpg`}
              className="flex-1 min-h-[44px] rounded-xl bg-white text-zinc-900 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Descargar imagen
            </a>
          </div>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Header + Month Selector */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            Control local
          </p>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">Finanzas</h1>
        </div>
        <div className="flex items-center gap-0.5 bg-[var(--card)] border border-app rounded-xl p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            aria-label="Mes anterior"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-muted"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-semibold px-1 tabular-nums whitespace-nowrap">
            {formatMonthES(monthKey).split(' ')[0].slice(0, 3)} {monthKey.slice(0, 4)}
          </span>
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            aria-label="Mes siguiente"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-muted"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Main Tabs — all fit comfortably on 390px without scrolling */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
        {(
          [
            { id: 'resumen', label: 'Resumen' },
            { id: 'gastos', label: 'Gastos' },
            { id: 'deudas', label: 'Deudas' },
            { id: 'metas', label: 'Metas' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] px-1 rounded-xl text-xs font-semibold transition ${
              subTab === tab.id ? 'bg-[var(--card)] shadow-sm text-accent' : 'text-muted'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: RESUMEN ==================== */}
      {subTab === 'resumen' && (() => {
        const br = balanceReport;
        const maxBar = Math.max(br.totalPlus, br.totalMinusWithPending, 1);
        const plusWidth = Math.round((br.totalPlus / maxBar) * 100);
        const minusWidth = Math.round((br.totalMinusWithPending / maxBar) * 100);
        const netPrefix = br.netProjectedBalance > 0 ? '+' : br.netProjectedBalance < 0 ? '−' : '';
        const statusMeta =
          br.status === 'deficit'
            ? {
                label: 'En déficit',
                badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
              }
            : br.status === 'tight'
              ? {
                  label: 'Ajustado',
                  badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
                }
              : {
                  label: 'En positivo',
                  badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
                };

        return (
          <div className="space-y-4">
            {/* Hero Saldo realmente libre */}
            <div className="rounded-3xl p-5 bg-accent shadow-sm space-y-4">
              <div>
                <p className="text-xs opacity-85 font-medium">Saldo realmente libre</p>
                <p
                  data-testid="free-balance"
                  className="text-3xl font-bold tracking-tight tabular-nums mt-0.5"
                >
                  {formatMoney(summary.freeBalance, cur)}
                </p>
                <p className="text-[11px] opacity-80 mt-1 tabular-nums leading-snug">
                  Saldo actual {formatMoney(summary.currentBalance, cur)} −{' '}
                  {formatMoney(summary.pendingBillsTotal, cur)} en gastos fijos pendientes
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] opacity-85 tabular-nums">
                  <span>Comprometido / gastado</span>
                  <span>{committedPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--accent-overlay)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-bar)] transition-all"
                    style={{ width: `${committedPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                  <span className="block text-[10px] opacity-80">Ingresos</span>
                  <span className="block text-xs font-bold tabular-nums truncate">
                    {formatMoney(summary.totalIncome, cur)}
                  </span>
                </div>
                <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                  <span className="block text-[10px] opacity-80">Gastos</span>
                  <span className="block text-xs font-bold tabular-nums truncate">
                    {formatMoney(summary.totalExpenses, cur)}
                  </span>
                </div>
                <div className="rounded-xl bg-[var(--accent-overlay)] px-2.5 py-2">
                  <span className="block text-[10px] opacity-80">Apartado</span>
                  <span className="block text-xs font-bold tabular-nums truncate">
                    {formatMoney(summary.totalGoalContributions, cur)}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openTxModal('income')}
                className="app-card min-h-[46px] rounded-2xl px-3 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <TrendingUp className="w-4 h-4" />
                + Ingreso
              </button>
              <button
                type="button"
                onClick={() => openTxModal('expense', 'variable')}
                className="app-card min-h-[46px] rounded-2xl px-3 flex items-center justify-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                <TrendingDown className="w-4 h-4" />
                + Gasto
              </button>
            </div>

            {/* Quick-access tiles: Me deben & Yo debo */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openFinanceSection('deudas', { debt: 'owed_to_me' })}
                className="app-card rounded-2xl px-3.5 py-3 text-left hover:border-emerald-400 transition space-y-1 min-w-0"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Me deben
                  </span>
                  <span className="text-[10px] text-subtle tabular-nums">
                    {owedToMeSummary.activeCount}
                  </span>
                </div>
                <p className="text-sm font-bold tabular-nums truncate">
                  {formatMoney(owedToMeSummary.totalActiveAmount, cur)}
                </p>
              </button>
              <button
                type="button"
                onClick={() => openFinanceSection('deudas', { debt: 'i_owe' })}
                className="app-card rounded-2xl px-3.5 py-3 text-left hover:border-rose-400 transition space-y-1 min-w-0"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    Yo debo
                  </span>
                  <span className="text-[10px] text-subtle tabular-nums">
                    {iOweSummary.activeCount}
                  </span>
                </div>
                <p className="text-sm font-bold tabular-nums truncate">
                  {formatMoney(iOweSummary.totalActiveAmount, cur)}
                </p>
              </button>
            </div>

            {/* Collapsible Monthly Breakdown (replaces duplicate Balance tab & card) */}
            <section className="app-card rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setBreakdownOpen((p) => !p)}
                data-testid="toggle-breakdown"
                className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-2 text-left"
              >
                <div>
                  <p className="text-xs font-bold">Ver desglose del mes</p>
                  <p className="text-[11px] text-subtle">
                    Fijos vs. variables, categorías y préstamos aparte
                  </p>
                </div>
                {breakdownOpen ? (
                  <ChevronUp className="w-4 h-4 text-muted shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted shrink-0" />
                )}
              </button>

              {breakdownOpen && (
                <div className="border-t border-app p-4 space-y-4">
                  {/* Scope Toggle */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBalanceScope('month')}
                      className={`min-h-[38px] rounded-xl border text-xs font-semibold transition ${
                        balanceScope === 'month'
                          ? 'bg-accent-soft border-[var(--accent)]'
                          : 'border-app text-muted bg-[var(--card)]'
                      }`}
                    >
                      Este mes ({formatMonthES(monthKey).split(' ')[0]})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBalanceScope('all')}
                      className={`min-h-[38px] rounded-xl border text-xs font-semibold transition ${
                        balanceScope === 'all'
                          ? 'bg-accent-soft border-[var(--accent)]'
                          : 'border-app text-muted bg-[var(--card)]'
                      }`}
                    >
                      Acumulado
                    </button>
                  </div>

                  {/* Comparison bars + status */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted tabular-nums">
                        Resultado proyectado:{' '}
                        <strong className="text-[var(--text)]">
                          {netPrefix}
                          {formatMoney(Math.abs(br.netProjectedBalance), cur)}
                        </strong>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${statusMeta.badge}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] tabular-nums">
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                          Entradas (+)
                        </span>
                        <span className="font-semibold">{formatMoney(br.totalPlus, cur)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all"
                          style={{ width: `${br.totalPlus > 0 ? Math.max(4, plusWidth) : 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] tabular-nums">
                        <span className="font-medium text-rose-700 dark:text-rose-300">
                          Salidas y pendientes (−)
                        </span>
                        <span className="font-semibold">
                          {formatMoney(br.totalMinusWithPending, cur)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-rose-600 dark:bg-rose-400 transition-all"
                          style={{
                            width: `${br.totalMinusWithPending > 0 ? Math.max(4, minusWidth) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Separated Real Expenses vs Loans Granted vs Debt Payments */}
                  <div className="divide-y divide-[var(--border)] border-t border-app pt-1">
                    <div className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold">Gastos fijos pagados</p>
                        <p className="text-[11px] text-subtle tabular-nums">
                          {br.fixedExpensesCount}{' '}
                          {br.fixedExpensesCount === 1 ? 'pago realizado' : 'pagos realizados'}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-violet-700 dark:text-violet-300">
                        −{formatMoney(br.fixedExpensesPaid, cur)}
                      </span>
                    </div>

                    <div className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold">Gastos variables</p>
                        <p className="text-[11px] text-subtle tabular-nums">
                          {br.variableExpensesCount}{' '}
                          {br.variableExpensesCount === 1 ? 'gasto suelto' : 'gastos sueltos'}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-rose-700 dark:text-rose-300">
                        −{formatMoney(br.variableExpensesPaid, cur)}
                      </span>
                    </div>

                    <div className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold">Gastos fijos pendientes</p>
                        <p className="text-[11px] text-subtle tabular-nums">
                          {br.pendingBillsCount}{' '}
                          {br.pendingBillsCount === 1 ? 'por pagar' : 'por pagar'}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                        −{formatMoney(br.pendingBills, cur)}
                      </span>
                    </div>

                    <div className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold">Apartado a metas</p>
                        <p className="text-[11px] text-subtle tabular-nums">
                          {br.goalsCount} {br.goalsCount === 1 ? 'abono' : 'abonos'} de ahorro
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-sky-700 dark:text-sky-300">
                        −{formatMoney(br.goalContributions, cur)}
                      </span>
                    </div>

                    {br.debtPaymentsOutTotal > 0 && (
                      <div className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold">Abonos a deudas (Yo debo)</p>
                          <p className="text-[11px] text-subtle tabular-nums">
                            {br.debtPaymentsOutCount}{' '}
                            {br.debtPaymentsOutCount === 1 ? 'pago' : 'pagos'}
                          </p>
                        </div>
                        <span className="font-bold tabular-nums text-orange-700 dark:text-orange-300">
                          −{formatMoney(br.debtPaymentsOutTotal, cur)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Loans granted shown clearly APART from real spending */}
                  {br.loansGrantedTotal > 0 && (
                    <div
                      data-testid="loans-granted-box"
                      className="rounded-2xl border border-amber-300/70 bg-amber-50/70 dark:bg-amber-500/10 dark:border-amber-400/35 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          Préstamos otorgados (por cobrar)
                        </p>
                        <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                          {br.loansGrantedCount}{' '}
                          {br.loansGrantedCount === 1 ? 'préstamo' : 'préstamos'} · separado de tus
                          gastos reales
                        </p>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-amber-900 dark:text-amber-200 shrink-0">
                        {formatMoney(br.loansGrantedTotal, cur)}
                      </span>
                    </div>
                  )}

                  {/* Income sources summary */}
                  {(br.incomeSources.regularIncomeTotal > 0 ||
                    br.incomeSources.debtRepaymentsInTotal > 0 ||
                    br.incomeSources.loansReceivedTotal > 0) && (
                    <div className="space-y-2 border-t border-app pt-3">
                      <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted">
                        De dónde entró tu dinero (+)
                      </h3>
                      <div className="space-y-1.5 text-xs tabular-nums">
                        {br.incomeSources.regularIncomeTotal > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted">💰 Sueldo / Ingreso</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              +{formatMoney(br.incomeSources.regularIncomeTotal, cur)}
                            </span>
                          </div>
                        )}
                        {br.incomeSources.debtRepaymentsInTotal > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted">🤝 Abonos recibidos</span>
                            <span className="font-bold text-teal-700 dark:text-teal-300">
                              +{formatMoney(br.incomeSources.debtRepaymentsInTotal, cur)}
                            </span>
                          </div>
                        )}
                        {br.incomeSources.loansReceivedTotal > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted">🏦 Préstamos recibidos</span>
                            <span className="font-bold text-indigo-700 dark:text-indigo-300">
                              +{formatMoney(br.incomeSources.loansReceivedTotal, cur)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Categories of real expenses (excluding loans granted) */}
                  <div className="space-y-2.5 border-t border-app pt-3">
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted">
                      ¿En qué se gastó? (sin préstamos)
                    </h3>
                    {br.realExpenseBreakdown.length === 0 ? (
                      <p className="text-xs text-subtle">
                        Aún no hay gastos reales en este periodo.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {br.realExpenseBreakdown.map((cat) => (
                          <div key={cat.categoryId} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold truncate">
                                {cat.emoji} {cat.name}{' '}
                                <span className="font-normal text-subtle tabular-nums">
                                  ({cat.percentOfTotal}%)
                                </span>
                              </span>
                              <span className="text-xs font-bold tabular-nums text-rose-700 dark:text-rose-300 shrink-0">
                                −{formatMoney(cat.total, cur)}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.max(4, cat.percentOfTotal)}%`,
                                  backgroundColor: cat.color,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Movements list with quick filters & readable 2-line titles */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold text-muted uppercase tracking-wide">
                Movimientos de {formatMonthES(monthKey)}
              </h2>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-0.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'income', label: 'Ingresos' },
                    { id: 'expense', label: 'Gastos' },
                    { id: 'debt', label: 'Deudas' },
                    { id: 'goal', label: 'Metas' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setMovementFilter(chip.id)}
                    className={`min-h-[36px] px-3 rounded-full border text-xs font-medium shrink-0 transition ${
                      movementFilter === chip.id
                        ? 'bg-accent-soft border-[var(--accent)] font-semibold'
                        : 'border-app bg-[var(--card)] text-muted'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
                <span className="w-2 shrink-0" aria-hidden="true" />
              </div>

              {filteredMovements.length === 0 ? (
                <div className="app-card rounded-2xl p-5 text-center text-xs text-subtle">
                  {monthTransactions.length === 0
                    ? 'Sin movimientos este mes todavía.'
                    : 'No hay movimientos en este filtro.'}
                </div>
              ) : (
                <div className="app-card rounded-2xl divide-y divide-[var(--border)] overflow-hidden">
                  {filteredMovements.map((tx) => {
                    const origin = classifyTransactionBadge(tx);
                    const isIncome = tx.type === 'income';
                    const isGoal = tx.type === 'goal_contribution';
                    return (
                      <div
                        key={tx.id}
                        data-testid="movement-row"
                        onClick={() => openEditTxModal(tx)}
                        className="px-3 py-3 flex items-start justify-between gap-2 cursor-pointer active:bg-[var(--surface-elevated)] transition"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="w-9 h-9 rounded-xl bg-[var(--surface-elevated)] flex items-center justify-center text-base shrink-0 mt-0.5">
                            {origin.emoji}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-semibold leading-snug line-clamp-2 break-words">
                              {tx.title}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${origin.badgeClass}`}
                              >
                                {origin.label}
                              </span>
                              <span className="text-[11px] text-subtle tabular-nums">
                                {formatDateShortES(tx.date, today)}
                                {tx.needsConfirmation ? ' · Auto' : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span
                            className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                              isIncome
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : isGoal
                                  ? 'text-sky-700 dark:text-sky-300'
                                  : 'text-[var(--text)]'
                            }`}
                          >
                            {isIncome ? '+' : '−'}
                            {formatMoney(tx.amount, cur)}
                          </span>
                          <div className="flex items-center -mr-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditTxModal(tx);
                              }}
                              aria-label={`Editar movimiento ${tx.title}`}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)] hover:bg-accent-soft transition"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void deleteTransaction(tx.id);
                              }}
                              aria-label={`Eliminar movimiento ${tx.title}`}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* ==================== TAB 2: GASTOS (Fijos | Variables | Comprobantes) ==================== */}
      {subTab === 'gastos' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
            {(
              [
                { id: 'fijos', label: `Fijos (${monthBills.length})` },
                { id: 'variables', label: `Variables (${monthVariableExpenses.length})` },
                { id: 'comprobantes', label: `Comprobantes` },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setGastosSubTab(st.id)}
                className={`min-h-[38px] px-1 rounded-xl text-[11px] font-semibold transition truncate ${
                  gastosSubTab === st.id
                    ? 'bg-[var(--card)] shadow-sm text-accent'
                    : 'text-muted'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* GASTOS FIJOS */}
          {gastosSubTab === 'fijos' && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFTitle('');
                    setFAmount('');
                    setFDate(today);
                    setFCat('servicios');
                    setFRecurring(true);
                    setBillModalOpen(true);
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Nuevo gasto fijo
                </button>
                <button
                  type="button"
                  onClick={() => void generateRecurringBillsForMonth(monthKey)}
                  title="Copiar gastos fijos recurrentes del mes anterior"
                  className="min-h-[44px] px-3 rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted inline-flex items-center gap-1.5 shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recurrentes
                </button>
              </div>

              {monthBills.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  No tienes gastos fijos registrados en {formatMonthES(monthKey)}.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {monthBills.map((bill) => {
                    const isPaid = bill.status === 'paid';
                    return (
                      <div key={bill.id} className="app-card rounded-2xl p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isPaid
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                }`}
                              >
                                {isPaid ? 'Pagado' : 'Pendiente'}
                              </span>
                              {bill.recurring && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--surface-elevated)] text-subtle">
                                  Recurrente
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-semibold leading-snug">{bill.title}</p>
                            <p className="text-[11px] text-subtle tabular-nums">
                              {isPaid
                                ? formatPaidDateLabel(bill.paidDate ?? bill.dueDate, today)
                                : `Vence: ${formatDateShortES(bill.dueDate, today)}`}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold tabular-nums">
                              {formatMoney(
                                isPaid ? bill.paidAmount ?? bill.expectedAmount : bill.expectedAmount,
                                cur
                              )}
                            </p>
                            <button
                              type="button"
                              onClick={() => void deleteBill(bill.id)}
                              aria-label={`Eliminar gasto fijo ${bill.title}`}
                              className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 ml-auto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1 border-t border-app flex-wrap">
                          {!isPaid ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openPayModal(bill)}
                                className="flex-1 min-h-[40px] rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Pagar y subir comprobante
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadIcsFile(
                                    `gasto-fijo-${bill.title.toLowerCase().replace(/\s+/g, '-')}`,
                                    buildBillReminderIcs(bill, formatMoney(bill.expectedAmount, cur))
                                  )
                                }
                                aria-label={`Agregar recordatorio nativo de ${bill.title}`}
                                className="min-h-[40px] px-2.5 rounded-xl border border-app text-[11px] font-medium text-muted inline-flex items-center gap-1"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                .ics
                              </button>
                            </>
                          ) : (
                            <>
                              {bill.receiptId && (
                                <button
                                  type="button"
                                  onClick={() => void openReceipt(bill.receiptId!)}
                                  className="flex-1 min-h-[40px] rounded-xl bg-accent-soft border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                                >
                                  <Archive className="w-3.5 h-3.5 text-accent" />
                                  Ver comprobante
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void unpayBill(bill.id)}
                                className="min-h-[40px] px-3 rounded-xl border border-app text-xs font-medium text-muted inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Revertir
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* GASTOS VARIABLES */}
          {gastosSubTab === 'variables' && (
            <div className="space-y-3">
              <div className="app-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] text-subtle font-medium">Total variable del mes</p>
                  <p className="text-lg font-bold tabular-nums">
                    {formatMoney(monthVariableTotal, cur)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openTxModal('expense', 'variable')}
                  className="min-h-[42px] px-3.5 rounded-xl bg-accent text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Nuevo gasto variable
                </button>
              </div>

              {monthVariableExpenses.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  Aún no tienes gastos variables en {formatMonthES(monthKey)}.
                </div>
              ) : (
                <div className="app-card rounded-2xl divide-y divide-[var(--border)] overflow-hidden">
                  {monthVariableExpenses.map((tx) => {
                    const cat = activeProfile.expenseCategories.find((c) => c.id === tx.categoryId);
                    return (
                      <div
                        key={tx.id}
                        data-testid="variable-expense-row"
                        onClick={() => openEditTxModal(tx)}
                        className="px-3 py-3 flex items-start justify-between gap-2 cursor-pointer active:bg-[var(--surface-elevated)] transition"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="w-9 h-9 rounded-xl bg-[var(--surface-elevated)] flex items-center justify-center text-base shrink-0 mt-0.5">
                            {cat?.emoji ?? '🛍️'}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold leading-snug line-clamp-2 break-words">
                              {tx.title}
                            </p>
                            <p className="text-[11px] text-subtle tabular-nums mt-0.5">
                              {cat?.name ?? 'Otros'} · {formatDateShortES(tx.date, today)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span className="text-sm font-bold tabular-nums">
                            −{formatMoney(tx.amount, cur)}
                          </span>
                          <div className="flex items-center -mr-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditTxModal(tx);
                              }}
                              aria-label={`Editar gasto ${tx.title}`}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-subtle hover:text-[var(--accent)]"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void deleteTransaction(tx.id);
                              }}
                              aria-label={`Eliminar gasto ${tx.title}`}
                              className="w-9 h-9 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* COMPROBANTES */}
          {gastosSubTab === 'comprobantes' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filtrar por servicio"
                  value={vaultServiceFilter}
                  onChange={(e) => setVaultServiceFilter(e.target.value)}
                  className="min-h-[42px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                >
                  <option value="all">Todos los gastos fijos</option>
                  {vaultServices.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por mes"
                  value={vaultMonthFilter}
                  onChange={(e) => setVaultMonthFilter(e.target.value)}
                  className="min-h-[42px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-xs font-medium"
                >
                  <option value="all">Todos los meses</option>
                  {vaultMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthES(m)}
                    </option>
                  ))}
                </select>
              </div>

              {filteredReceipts.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  Aún no hay comprobantes guardados con este filtro.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {filteredReceipts.map((rcp) => {
                    const linkedBill = rcp.linkedBillId ? billById.get(rcp.linkedBillId) : undefined;
                    const linkedTx = rcp.linkedTransactionId
                      ? txById.get(rcp.linkedTransactionId)
                      : undefined;
                    const paymentDate =
                      linkedBill?.paidDate ?? linkedTx?.date ?? rcp.createdAt.slice(0, 10);
                    return (
                      <div
                        key={rcp.id}
                        data-testid="vault-receipt-card"
                        className="app-card rounded-2xl p-3 flex flex-col gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => void openReceipt(rcp.id)}
                          className="text-left flex-1 space-y-1"
                        >
                          <div className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center">
                            <Archive className="w-5 h-5 text-accent" />
                          </div>
                          <p className="text-xs font-bold leading-snug pt-1 line-clamp-2">
                            {linkedBill?.title ?? rcp.serviceName}
                          </p>
                          <p className="text-[11px] text-subtle tabular-nums">
                            {formatDateShortES(paymentDate, today)} · {formatMonthES(rcp.monthKey)}
                          </p>
                          <p className="text-[10px] text-subtle tabular-nums">
                            {formatBytes(rcp.compressedSize)}
                          </p>
                        </button>
                        <div className="flex items-center justify-between pt-1 border-t border-app">
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            −
                            {Math.max(
                              0,
                              Math.round(
                                (1 - rcp.compressedSize / Math.max(1, rcp.originalSize)) * 100
                              )
                            )}
                            % peso
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteReceiptFromVault(rcp.id)}
                            aria-label={`Eliminar comprobante ${rcp.serviceName}`}
                            className="w-8 h-8 -mr-1 rounded-lg flex items-center justify-center text-subtle hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: DEUDAS (Me deben | Yo debo) ==================== */}
      {subTab === 'deudas' && (
        <div className="space-y-4">
          {/* Compact 3-figure Net Summary */}
          <div className="app-card rounded-2xl p-3 grid grid-cols-3 gap-2 text-center">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase">
                Me deben
              </span>
              <span className="block text-xs font-bold tabular-nums mt-0.5 truncate">
                {formatMoney(owedToMeSummary.totalActiveAmount, cur)}
              </span>
            </div>
            <div className="min-w-0 border-x border-app px-1">
              <span className="block text-[10px] font-semibold text-rose-700 dark:text-rose-300 uppercase">
                Yo debo
              </span>
              <span className="block text-xs font-bold tabular-nums mt-0.5 truncate">
                {formatMoney(iOweSummary.totalActiveAmount, cur)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold text-muted uppercase">
                Balance neto
              </span>
              <span
                data-testid="debts-net-balance"
                className={`block text-xs font-bold tabular-nums mt-0.5 truncate ${
                  debtNet > 0
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : debtNet < 0
                      ? 'text-rose-700 dark:text-rose-300'
                      : ''
                }`}
              >
                {debtNetPrefix}
                {formatMoney(Math.abs(debtNet), cur)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
            <button
              type="button"
              onClick={() => setDebtsSubTab('owed_to_me')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition ${
                debtsSubTab === 'owed_to_me'
                  ? 'bg-[var(--card)] shadow-sm text-accent'
                  : 'text-muted'
              }`}
            >
              Me deben ({owedToMeSummary.activeCount})
            </button>
            <button
              type="button"
              onClick={() => setDebtsSubTab('i_owe')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition ${
                debtsSubTab === 'i_owe' ? 'bg-[var(--card)] shadow-sm text-accent' : 'text-muted'
              }`}
            >
              Yo debo ({iOweSummary.activeCount})
            </button>
          </div>

          <DebtsPanel direction={debtsSubTab} />
        </div>
      )}

      {/* ==================== TAB 4: METAS (Metas de ahorro | Lista de deseos) ==================== */}
      {subTab === 'metas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-app">
            <button
              type="button"
              onClick={() => setMetasSubTab('metas')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition ${
                metasSubTab === 'metas' ? 'bg-[var(--card)] shadow-sm text-accent' : 'text-muted'
              }`}
            >
              Metas de ahorro
            </button>
            <button
              type="button"
              onClick={() => setMetasSubTab('deseos')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition ${
                metasSubTab === 'deseos' ? 'bg-[var(--card)] shadow-sm text-accent' : 'text-muted'
              }`}
            >
              Lista de deseos
            </button>
          </div>

          {metasSubTab === 'metas' ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-muted tabular-nums">
                    Total apartado:{' '}
                    <strong className="font-semibold text-[var(--text)]">
                      {formatMoney(summary.totalGoalsSaved, cur)}
                    </strong>
                  </p>
                  <p className="text-[11px] text-subtle">Se descuenta de tu saldo libre</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFTitle('');
                    setFAmount('');
                    setFDate('');
                    setFEmoji('🛡️');
                    setGoalModalOpen(true);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Meta
                </button>
              </div>

              {goals.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  Crea tu primera meta financiera para ver tu progreso visual.
                </div>
              ) : (
                goals.map((g) => {
                  const pct = Math.min(
                    100,
                    Math.round((g.savedAmount / Math.max(1, g.targetAmount)) * 100)
                  );
                  const done = g.savedAmount >= g.targetAmount;
                  return (
                    <div key={g.id} className="app-card rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-accent-soft border flex items-center justify-center text-xl shrink-0">
                            {g.emoji}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold leading-snug">{g.title}</p>
                            {g.targetDate && (
                              <p className="text-[11px] text-subtle tabular-nums">
                                Objetivo: {formatDateShortES(g.targetDate)}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-sm font-bold text-accent tabular-nums">{pct}%</span>
                          <button
                            type="button"
                            onClick={() => void deleteGoal(g.id)}
                            aria-label={`Eliminar meta ${g.title}`}
                            className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-subtle tabular-nums">
                          <span>{formatMoney(g.savedAmount, cur)}</span>
                          <span>{formatMoney(g.targetAmount, cur)}</span>
                        </div>
                      </div>

                      {!done ? (
                        <button
                          type="button"
                          onClick={() => {
                            setContributingGoal(g);
                            setFAmount('');
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-accent-soft border text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          <Target className="w-3.5 h-3.5 text-accent" />
                          Abonar a esta meta
                        </button>
                      ) : (
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1">
                          <CheckCircle2 className="w-4 h-4" />
                          ¡Meta alcanzada!
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  No resta de tu saldo hasta que marques{' '}
                  <strong className="font-semibold">Ya lo compré</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFTitle('');
                    setFAmount('');
                    setFPriority('medium');
                    setFCat('otros_fin');
                    setWishModalOpen(true);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Deseo
                </button>
              </div>

              {wishlist.length === 0 ? (
                <div className="app-card rounded-2xl p-6 text-center text-xs text-subtle">
                  Tu lista de deseos está vacía.
                </div>
              ) : (
                wishlist.map((item) => {
                  const purchased = item.status === 'purchased';
                  const affordable = !purchased && summary.freeBalance >= item.estimatedPrice;
                  return (
                    <div key={item.id} className="app-card rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/20 dark:text-fuchsia-200">
                              <Heart className="w-3 h-3" />
                              {purchased
                                ? 'Comprado'
                                : item.priority === 'high'
                                  ? 'Prioridad alta'
                                  : item.priority === 'medium'
                                    ? 'Media'
                                    : 'Baja'}
                            </span>
                            {!purchased && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  affordable
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                    : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700/40 dark:text-zinc-300'
                                }`}
                              >
                                {affordable ? 'Te alcanza este mes' : 'Ahorrar antes'}
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-sm font-semibold leading-snug ${
                              purchased ? 'line-through text-subtle' : ''
                            }`}
                          >
                            {item.title}
                          </p>
                          {item.notes && <p className="text-xs text-subtle mt-0.5">{item.notes}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold tabular-nums">
                            {formatMoney(
                              purchased ? item.finalPrice ?? item.estimatedPrice : item.estimatedPrice,
                              cur
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => void deleteWishlistItem(item.id)}
                            aria-label={`Eliminar deseo ${item.title}`}
                            className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-subtle hover:text-red-500 ml-auto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {!purchased && (
                        <button
                          type="button"
                          onClick={() => {
                            setBuyingWish(item);
                            setFAmount(String(item.estimatedPrice));
                            setFDate(today);
                            setFWishRegisterExpense(true);
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-accent-soft border text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-accent" />
                          Ya lo compré
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODALS ==================== */}

      {/* MODAL: Add Income / Expense (with Fijo/Variable selector) */}
      {txModalType && (
        <BottomSheet
          open
          title={txModalType === 'income' ? 'Nuevo ingreso' : 'Nuevo gasto'}
          onClose={() => setTxModalType(null)}
          footer={
            <button
              type="submit"
              form="add-tx-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              {txModalType === 'income'
                ? 'Guardar ingreso'
                : fExpenseKind === 'fixed'
                  ? 'Guardar gasto fijo'
                  : 'Guardar gasto variable'}
            </button>
          }
        >
          <form id="add-tx-form" onSubmit={handleSaveTx} className="space-y-3.5">
            {txModalType === 'expense' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFExpenseKind('variable');
                    setFExpenseKindTouched(true);
                  }}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold transition ${
                    fExpenseKind === 'variable'
                      ? 'bg-accent-soft border-[var(--accent)]'
                      : 'border-app text-muted'
                  }`}
                >
                  Gasto variable
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFExpenseKind('fixed');
                    setFExpenseKindTouched(true);
                  }}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold transition ${
                    fExpenseKind === 'fixed'
                      ? 'bg-accent-soft border-[var(--accent)]'
                      : 'border-app text-muted'
                  }`}
                >
                  Gasto fijo
                </button>
              </div>
            )}

            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => {
                const val = e.target.value;
                setFTitle(val);
                if (txModalType === 'expense' && !fExpenseKindTouched) {
                  setFExpenseKind(detectLikelyFixedExpense(val) ? 'fixed' : 'variable');
                }
              }}
              placeholder={
                txModalType === 'income'
                  ? 'Concepto (ej. Sueldo, extra)'
                  : fExpenseKind === 'fixed'
                    ? 'Ej. Agua, Netflix, Plan celular'
                    : 'Ej. Salida, ropa, antojo'
              }
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
              <select
                value={fCat}
                onChange={(e) => setFCat(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm"
              >
                {activeProfile.expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>

            {txModalType === 'expense' && fExpenseKind === 'fixed' && (
              <div className="space-y-2 rounded-2xl border border-app bg-[var(--surface-elevated)]/60 p-3">
                <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                  <span>Repetir cada mes (recurrente)</span>
                  <input
                    type="checkbox"
                    checked={fRecurring}
                    onChange={(e) => setFRecurring(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                  <span>Ya lo pagué</span>
                  <input
                    type="checkbox"
                    checked={fFixedAlreadyPaid}
                    onChange={(e) => setFFixedAlreadyPaid(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                </label>
              </div>
            )}
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Edit Existing Movement */}
      {editingTx && (() => {
        const isLinked = Boolean(
          editingTx.linkedBillId ||
            editingTx.linkedGoalId ||
            editingTx.linkedWishlistId ||
            editingTx.linkedDebtId
        );
        const parsedPreviewAmt = parseDecimalInput(fAmount);
        const hasValidPreview = Number.isFinite(parsedPreviewAmt) && parsedPreviewAmt > 0;

        return (
          <BottomSheet
            open
            title="Editar movimiento"
            onClose={() => setEditingTx(null)}
            footer={
              <button
                type="submit"
                form="edit-tx-form"
                className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
              >
                Guardar cambios
              </button>
            }
          >
            <form id="edit-tx-form" onSubmit={handleUpdateTx} className="space-y-3.5">
              {!isLinked ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFTxType('income')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      fTxType === 'income'
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200'
                        : 'border-app text-muted'
                    }`}
                  >
                    + Ingreso
                  </button>
                  <button
                    type="button"
                    onClick={() => setFTxType('expense')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      fTxType === 'expense'
                        ? 'bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-500/20 dark:border-rose-400/40 dark:text-rose-200'
                        : 'border-app text-muted'
                    }`}
                  >
                    − Gasto
                  </button>
                </div>
              ) : (
                <p className="text-[11px] px-3 py-2 rounded-xl bg-accent-soft border text-muted leading-snug">
                  {editingTx.linkedBillId
                    ? 'Este gasto está vinculado a un gasto fijo pagado. Si cambias el monto o la fecha, también se actualizará allí.'
                    : editingTx.linkedGoalId
                      ? 'Este movimiento es un abono a una meta. Al cambiar el monto se recalculará tu ahorro.'
                      : editingTx.linkedDebtId
                        ? 'Este movimiento está vinculado a un registro de Deudas. Si editas un abono, se actualizará también en la deuda.'
                        : 'Este gasto proviene de un deseo comprado. Al editarlo se actualizará su precio final.'}
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Concepto</label>
                <input
                  type="text"
                  required
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="Concepto"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted">Monto ({cur})</label>
                  {hasValidPreview && (
                    <span
                      data-testid="edit-amount-preview"
                      className="text-xs font-bold text-accent tabular-nums"
                    >
                      {formatMoney(parsedPreviewAmt, cur)}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
                  placeholder={`Monto (${cur})`}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base font-bold tabular-nums"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => adjustAmountZero(0.1)}
                    className="min-h-[40px] rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted hover:border-[var(--accent)] tabular-nums transition"
                  >
                    ÷10 · Quitar un cero
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustAmountZero(10)}
                    className="min-h-[40px] rounded-xl border border-app bg-[var(--card)] text-xs font-semibold text-muted hover:border-[var(--accent)] tabular-nums transition"
                  >
                    ×10 · Agregar un cero
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">Fecha</label>
                  <input
                    type="date"
                    value={fDate}
                    onChange={(e) => setFDate(e.target.value)}
                    className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">Categoría</label>
                  <select
                    value={fCat}
                    onChange={(e) => setFCat(e.target.value)}
                    className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm"
                  >
                    {activeProfile.expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </form>
          </BottomSheet>
        );
      })()}

      {/* MODAL: Add Fixed Expense */}
      {billModalOpen && (
        <BottomSheet
          open
          title="Nuevo gasto fijo"
          onClose={() => setBillModalOpen(false)}
          footer={
            <button
              type="submit"
              form="add-bill-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              Guardar gasto fijo
            </button>
          }
        >
          <form id="add-bill-form" onSubmit={handleSaveBill} className="space-y-3.5">
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Ej. Agua, Luz, Gemini, Netflix"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Valor estimado (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
              <select
                value={fCat}
                onChange={(e) => setFCat(e.target.value)}
                className="min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm"
              >
                {activeProfile.expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between text-xs font-medium px-1 cursor-pointer">
              <span>Repetir cada mes (recurrente)</span>
              <input
                type="checkbox"
                checked={fRecurring}
                onChange={(e) => setFRecurring(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Pay Fixed Expense + Dual Camera/Gallery Receipt Picker */}
      {payingBill && (
        <BottomSheet
          open
          title={`Pagar: ${payingBill.title}`}
          onClose={() => setPayingBill(null)}
          footer={
            <button
              type="submit"
              form="pay-bill-form"
              disabled={fSaving}
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm disabled:opacity-60"
            >
              {fSaving ? 'Comprimiendo y guardando…' : 'Confirmar pago'}
            </button>
          }
        >
          <form id="pay-bill-form" onSubmit={handleConfirmPay} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Monto pagado</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Fecha de pago</label>
                <input
                  type="date"
                  value={fDate}
                  onChange={(e) => setFDate(e.target.value)}
                  className="w-full min-h-[46px] px-2.5 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
                />
              </div>
            </div>

            <ReceiptPicker file={fReceiptFile} onChange={setFReceiptFile} />
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Add Wishlist */}
      {wishModalOpen && (
        <BottomSheet
          open
          title="Nuevo deseo o compra futura"
          onClose={() => setWishModalOpen(false)}
          footer={
            <button
              type="submit"
              form="add-wish-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              Guardar deseo
            </button>
          }
        >
          <form id="add-wish-form" onSubmit={handleSaveWish} className="space-y-3.5">
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="¿Qué quieres comprar?"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Precio estimado (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <select
              value={fPriority}
              onChange={(e) => setFPriority(e.target.value as PriorityLevel)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm font-medium"
            >
              <option value="high">Prioridad alta</option>
              <option value="medium">Prioridad media</option>
              <option value="low">Prioridad baja</option>
            </select>
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Buy Wishlist */}
      {buyingWish && (
        <BottomSheet
          open
          title={`Ya lo compré: ${buyingWish.title}`}
          onClose={() => setBuyingWish(null)}
          footer={
            <button
              type="submit"
              form="buy-wish-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              {fWishRegisterExpense ? 'Registrar como gasto variable' : 'Marcar como comprado'}
            </button>
          }
        >
          <form id="buy-wish-form" onSubmit={handleBuyWish} className="space-y-3.5">
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder="Precio final pagado"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <input
              type="date"
              value={fDate}
              onChange={(e) => setFDate(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
            />
            <label className="flex items-start gap-2.5 rounded-2xl border border-app bg-[var(--surface-elevated)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={fWishRegisterExpense}
                onChange={(e) => setFWishRegisterExpense(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="font-semibold block">
                  Registrar automáticamente como gasto variable de este mes
                </strong>
                <span className="text-subtle">
                  Descuenta el monto de tu saldo libre y lo muestra en Gastos → Variables.
                </span>
              </span>
            </label>
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Add Goal */}
      {goalModalOpen && (
        <BottomSheet
          open
          title="Nueva meta de ahorro"
          onClose={() => setGoalModalOpen(false)}
          footer={
            <button
              type="submit"
              form="add-goal-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              Crear meta
            </button>
          }
        >
          <form id="add-goal-form" onSubmit={handleSaveGoal} className="space-y-3.5">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {GOAL_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setFEmoji(em)}
                  className={`w-11 h-11 rounded-xl border text-lg shrink-0 ${
                    fEmoji === em ? 'bg-accent-soft border-[var(--accent)]' : 'border-app'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Ej. Fondo de emergencia, Viaje"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto objetivo (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Fecha deseada (opcional)
              </label>
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-app bg-[var(--card)] text-sm tabular-nums"
              />
            </div>
          </form>
        </BottomSheet>
      )}

      {/* MODAL: Contribute Goal */}
      {contributingGoal && (
        <BottomSheet
          open
          title={`Abonar a: ${contributingGoal.title}`}
          onClose={() => setContributingGoal(null)}
          footer={
            <button
              type="submit"
              form="contribute-goal-form"
              className="w-full min-h-[50px] rounded-2xl bg-accent font-semibold text-sm"
            >
              Confirmar abono
            </button>
          }
        >
          <form id="contribute-goal-form" onSubmit={handleContributeGoal} className="space-y-3.5">
            <p className="text-xs text-subtle">
              Este abono se aparta en tu meta y se descuenta de tu saldo libre del mes.
            </p>
            <input
              type="text"
              inputMode="decimal"
              required
              value={fAmount}
              onChange={(e) => setFAmount(sanitizeDecimalInput(e.target.value))}
              placeholder={`Monto a apartar (${cur})`}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-app bg-[var(--card)] text-base tabular-nums"
            />
          </form>
        </BottomSheet>
      )}

      {/* LIGHTBOX: Receipt Preview rendered via Portal */}
      {lightboxNode &&
        (typeof document !== 'undefined' ? createPortal(lightboxNode, document.body) : lightboxNode)}
    </div>
  );
};
