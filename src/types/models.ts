export type AccentPalette =
  | 'indigo'
  | 'terracota'
  | 'bosque'
  | 'oceano'
  | 'ciruela'
  | 'rosado'
  | 'grafito';
export type ThemeMode = 'light' | 'dark' | 'system';
export type StartScreen = 'inbox' | 'tasks' | 'finance' | 'calendar';
export type MainTab = 'tasks' | 'finance' | 'calendar';
export type FinanceSubTab = 'resumen' | 'gastos' | 'deudas' | 'metas';
export type GastosSubTab = 'fijos' | 'variables' | 'comprobantes';
export type MetasSubTab = 'metas' | 'deseos';
export type ExpenseKind = 'fixed' | 'variable';
export type CurrencyCode = 'COP' | 'MXN' | 'USD' | 'EUR' | 'PEN';
export type UrgencyLevel = 'normal' | 'high';
export type PriorityLevel = 'low' | 'medium' | 'high';
export type DebtDirection = 'owed_to_me' | 'i_owe';
export type DebtStatus = 'pending' | 'partial' | 'overdue' | 'paid';
export type CaptureTargetModule =
  | 'task'
  | 'bill'
  | 'expense'
  | 'income'
  | 'owed_to_me'
  | 'i_owe'
  | 'wishlist'
  | 'event';

export interface CategoryDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  keywords: string[];
}

export type TaskCategory = CategoryDef;
export type ExpenseCategory = CategoryDef;

export interface CalendarLayerPrefs {
  showBills: boolean;
  showTasks: boolean;
  showDebts?: boolean;
}

export interface NotificationPrefs {
  enabled: boolean;
  eventMinutesBefore: number;
  notifyBillsDue: boolean;
  notifyUrgentTasks: boolean;
  notifyDebtsDue?: boolean;
  /** Optional private ntfy.sh topic for real closed-app push notifications without a custom server. */
  ntfyTopic?: string;
}

export type SettingsSection = 'perfiles' | 'apariencia' | 'alertas' | 'categorias' | 'datos';

export interface Profile {
  id: string;
  name: string;
  avatarEmoji: string;
  accent: AccentPalette;
  themeMode: ThemeMode;
  startScreen: StartScreen;
  currency: CurrencyCode;
  pinHash?: string;
  pinSalt?: string;
  taskCategories: TaskCategory[];
  expenseCategories: ExpenseCategory[];
  calendarLayers: CalendarLayerPrefs;
  notifications?: NotificationPrefs;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  profileId: string;
  title: string;
  categoryId: string;
  urgency: UrgencyLevel;
  scheduledDate: string; // YYYY-MM-DD (original planned/start date; if overdue, carried forward to today)
  completed: boolean;
  completedAt?: string;
  discarded?: boolean;
  notes?: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
  updatedAt: string;
}

export type TransactionType = 'income' | 'expense' | 'goal_contribution';

export interface FinanceTransaction {
  id: string;
  profileId: string;
  type: TransactionType;
  expenseKind?: ExpenseKind;
  title: string;
  amount: number;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  categoryId: string;
  linkedBillId?: string;
  linkedGoalId?: string;
  linkedWishlistId?: string;
  linkedDebtId?: string;
  linkedDebtPaymentId?: string;
  receiptId?: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
}

export interface BillItem {
  id: string;
  profileId: string;
  title: string;
  categoryId: string;
  expectedAmount: number;
  dueDate: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  status: 'pending' | 'paid';
  recurring: boolean;
  paidAmount?: number;
  paidDate?: string;
  linkedTransactionId?: string;
  receiptId?: string;
  notes?: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptMetadata {
  id: string;
  profileId: string;
  serviceName: string;
  monthKey: string; // YYYY-MM
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
  linkedBillId?: string;
  linkedTransactionId?: string;
  createdAt: string;
}

export interface ReceiptRecord extends ReceiptMetadata {
  blob: Blob;
}

export interface WishlistItem {
  id: string;
  profileId: string;
  title: string;
  estimatedPrice: number;
  priority: PriorityLevel;
  categoryId: string;
  status: 'wanted' | 'purchased';
  purchasedDate?: string;
  finalPrice?: number;
  linkedTransactionId?: string;
  notes?: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  profileId: string;
  title: string;
  emoji: string;
  targetAmount: number;
  savedAmount: number;
  targetDate?: string; // YYYY-MM-DD
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  profileId: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  location?: string;
  notes?: string;
  color: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DebtPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  linkedTransactionId?: string;
  installmentsCount?: number; // Para "Yo debo" con cuotas
  createdAt: string;
}

export interface DebtRecord {
  id: string;
  profileId: string;
  direction: DebtDirection;
  personName: string;
  whatsappPhone?: string;
  initialAmount: number;
  sinceDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD (fecha acordada)
  cutoffDay?: number; // 1..31 (día de corte mensual opcional en "Yo debo")
  reason?: string;
  priority?: PriorityLevel; // Opcional en "Yo debo": 'high' | 'medium' | 'low'
  totalInstallments?: number; // Cuotas opcionales en "Yo debo"
  payments: DebtPayment[];
  affectBalanceOnCreate: boolean;
  initialTransactionId?: string;
  needsConfirmation: boolean;
  sourceText?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedCaptureItem {
  id: string;
  rawText: string;
  title: string;
  module: CaptureTargetModule;
  categoryId: string;
  amount?: number;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  urgency: UrgencyLevel;
  confidence: 'alta' | 'media';
  reason: string;
  debtMeta?: {
    personName?: string;
    sinceDate?: string; // YYYY-MM-DD
    dueDate?: string; // YYYY-MM-DD
    reason?: string;
  };
}

export interface UnconfirmedItemRef {
  id: string;
  module: CaptureTargetModule;
  title: string;
  subtitle: string;
  date: string;
  time?: string;
  amount?: number;
  categoryId?: string;
  rawText?: string;
}

export interface SerializedReceiptBackup extends ReceiptMetadata {
  dataUrl: string;
}

export interface ProfileBackupData {
  format: 'flujo-backup-v1';
  exportedAt: string;
  profile: Profile;
  tasks: TaskItem[];
  transactions: FinanceTransaction[];
  bills: BillItem[];
  receipts: SerializedReceiptBackup[];
  wishlist: WishlistItem[];
  goals: SavingsGoal[];
  events: CalendarEvent[];
  debts?: DebtRecord[];
}

export interface EncryptedBackupEnvelope {
  format: 'flujo-encrypted-v1';
  salt: string; // Base64
  iv: string; // Base64
  ciphertext: string; // Base64
  iterations: number;
}
