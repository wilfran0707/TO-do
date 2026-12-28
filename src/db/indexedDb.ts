import type {
  BillItem,
  CalendarEvent,
  DebtRecord,
  EncryptedBackupEnvelope,
  FinanceTransaction,
  Profile,
  ProfileBackupData,
  ReceiptMetadata,
  ReceiptRecord,
  SavingsGoal,
  SerializedReceiptBackup,
  TaskItem,
  WishlistItem,
} from '../types/models';
import { decryptBackup, encryptBackup } from '../utils/crypto';
import { blobToDataUrl, dataUrlToBlob } from '../utils/imageCompression';
import { migrateProfileData } from '../engine/migrations';

const DB_NAME = 'flujo_db';
const DB_VERSION = 2;

export type EntityStoreName =
  | 'tasks'
  | 'transactions'
  | 'bills'
  | 'receipts'
  | 'wishlist'
  | 'goals'
  | 'events'
  | 'debts';

type AllStoreName = 'profiles' | 'meta' | EntityStoreName;

const ENTITY_STORES: EntityStoreName[] = [
  'tasks',
  'transactions',
  'bills',
  'receipts',
  'wishlist',
  'goals',
  'events',
  'debts',
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains('profiles')) {
        db.createObjectStore('profiles', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }

      for (const storeName of ENTITY_STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: 'id' });
          store.createIndex('by_profile', 'profileId', { unique: false });
        }
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('No se pudo abrir IndexedDB.'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error en operación de base de datos.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error confirmando transacción local.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transacción local cancelada.'));
  });
}

export async function getMeta<T = string>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  const row = (await reqToPromise(tx.objectStore('meta').get(key))) as
    | { key: string; value: T }
    | undefined;
  return row?.value;
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await txDone(tx);
}

export async function listProfiles(): Promise<Profile[]> {
  const db = await openDb();
  const tx = db.transaction('profiles', 'readonly');
  const rows = (await reqToPromise(tx.objectStore('profiles').getAll())) as Profile[];
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function putProfile(profile: Profile): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('profiles', 'readwrite');
  tx.objectStore('profiles').put(profile);
  await txDone(tx);
}

export async function putRecord<T extends { id: string }>(
  storeName: EntityStoreName,
  record: T
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(record);
  await txDone(tx);
}

export async function putManyRecords<T extends { id: string }>(
  storeName: EntityStoreName,
  records: T[]
): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const r of records) {
    store.put(r);
  }
  await txDone(tx);
}

export async function deleteRecord(storeName: AllStoreName, id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(id);
  await txDone(tx);
}

async function getAllByProfile<T>(storeName: EntityStoreName, profileId: string): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const idx = tx.objectStore(storeName).index('by_profile');
  return (await reqToPromise(idx.getAll(profileId))) as T[];
}

export interface ProfileDataBundle {
  tasks: TaskItem[];
  transactions: FinanceTransaction[];
  bills: BillItem[];
  receiptsMeta: ReceiptMetadata[];
  wishlist: WishlistItem[];
  goals: SavingsGoal[];
  events: CalendarEvent[];
  debts: DebtRecord[];
}

export async function loadProfileBundle(profileId: string): Promise<ProfileDataBundle> {
  const [tasks, transactions, bills, receiptsFull, wishlist, goals, events, debts] =
    await Promise.all([
      getAllByProfile<TaskItem>('tasks', profileId),
      getAllByProfile<FinanceTransaction>('transactions', profileId),
      getAllByProfile<BillItem>('bills', profileId),
      getAllByProfile<ReceiptRecord>('receipts', profileId),
      getAllByProfile<WishlistItem>('wishlist', profileId),
      getAllByProfile<SavingsGoal>('goals', profileId),
      getAllByProfile<CalendarEvent>('events', profileId),
      getAllByProfile<DebtRecord>('debts', profileId),
    ]);

  const receiptsMeta: ReceiptMetadata[] = receiptsFull.map(({ blob: _blob, ...meta }) => meta);

  return {
    tasks,
    transactions,
    bills,
    receiptsMeta,
    wishlist,
    goals,
    events,
    debts,
  };
}

export async function getReceiptRecord(id: string): Promise<ReceiptRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction('receipts', 'readonly');
  return (await reqToPromise(tx.objectStore('receipts').get(id))) as ReceiptRecord | undefined;
}

export async function deleteProfileCascade(profileId: string): Promise<void> {
  const db = await openDb();
  const stores: AllStoreName[] = ['profiles', ...ENTITY_STORES];
  const tx = db.transaction(stores, 'readwrite');
  tx.objectStore('profiles').delete(profileId);

  for (const storeName of ENTITY_STORES) {
    const store = tx.objectStore(storeName);
    const idx = store.index('by_profile');
    const keys = await reqToPromise(idx.getAllKeys(profileId));
    for (const k of keys) {
      store.delete(k);
    }
  }

  await txDone(tx);
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore unsupported environments
  }
  return false;
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      return {
        usage: est.usage ?? 0,
        quota: est.quota ?? 0,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function exportProfileBackup(
  profile: Profile,
  passphrase?: string
): Promise<{ filename: string; content: string; encrypted: boolean }> {
  const [tasks, transactions, bills, receiptsFull, wishlist, goals, events, debts] =
    await Promise.all([
      getAllByProfile<TaskItem>('tasks', profile.id),
      getAllByProfile<FinanceTransaction>('transactions', profile.id),
      getAllByProfile<BillItem>('bills', profile.id),
      getAllByProfile<ReceiptRecord>('receipts', profile.id),
      getAllByProfile<WishlistItem>('wishlist', profile.id),
      getAllByProfile<SavingsGoal>('goals', profile.id),
      getAllByProfile<CalendarEvent>('events', profile.id),
      getAllByProfile<DebtRecord>('debts', profile.id),
    ]);

  const serializedReceipts: SerializedReceiptBackup[] = [];
  for (const rec of receiptsFull) {
    const { blob, ...meta } = rec;
    const dataUrl = await blobToDataUrl(blob);
    serializedReceipts.push({ ...meta, dataUrl });
  }

  const payload: ProfileBackupData = {
    format: 'flujo-backup-v1',
    exportedAt: new Date().toISOString(),
    profile,
    tasks,
    transactions,
    bills,
    receipts: serializedReceipts,
    wishlist,
    goals,
    events,
    debts,
  };

  const json = JSON.stringify(payload);
  const safeName = profile.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'perfil';
  const datePart = new Date().toISOString().slice(0, 10);

  if (passphrase && passphrase.trim().length > 0) {
    const envelope = await encryptBackup(json, passphrase.trim());
    return {
      filename: `flujo-${safeName}-${datePart}.cifrado.flujo.json`,
      content: JSON.stringify(envelope, null, 2),
      encrypted: true,
    };
  }

  return {
    filename: `flujo-${safeName}-${datePart}.flujo.json`,
    content: json,
    encrypted: false,
  };
}

export function isEncryptedBackupText(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as { format?: string };
    return parsed?.format === 'flujo-encrypted-v1';
  } catch {
    return false;
  }
}

export async function importProfileBackup(
  rawText: string,
  passphrase?: string
): Promise<Profile> {
  let jsonText = rawText;
  const parsedOuter = JSON.parse(rawText) as
    | ProfileBackupData
    | EncryptedBackupEnvelope;

  if (parsedOuter.format === 'flujo-encrypted-v1') {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('Este respaldo está cifrado. Ingresa la contraseña para abrirlo.');
    }
    try {
      jsonText = await decryptBackup(parsedOuter, passphrase.trim());
    } catch {
      throw new Error('Contraseña incorrecta o archivo de respaldo dañado.');
    }
  }

  const backup = JSON.parse(jsonText) as ProfileBackupData;
  if (backup.format !== 'flujo-backup-v1' || !backup.profile?.id) {
    throw new Error('El archivo no es un respaldo válido de Flujo.');
  }

  // Remap IDs if a profile with the same ID already exists so we never clobber silently
  const existingProfiles = await listProfiles();
  const idCollision = existingProfiles.some((p) => p.id === backup.profile.id);
  const targetProfileId = idCollision
    ? `prof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    : backup.profile.id;

  const rawProfile: Profile = idCollision
    ? { ...backup.profile, id: targetProfileId, name: `${backup.profile.name} (Importado)` }
    : backup.profile;

  const reid = <T extends { profileId: string }>(arr: T[]): T[] =>
    (arr || []).map((item) => ({ ...item, profileId: targetProfileId }));

  const migrated = migrateProfileData(rawProfile, {
    transactions: reid(backup.transactions),
  });
  const targetProfile = migrated.profile;

  const receiptRecords: ReceiptRecord[] = (backup.receipts || []).map((r) => {
    const { dataUrl, ...meta } = r;
    return {
      ...meta,
      profileId: targetProfileId,
      blob: dataUrlToBlob(dataUrl),
    };
  });

  await putProfile(targetProfile);
  await Promise.all([
    putManyRecords('tasks', reid(backup.tasks)),
    putManyRecords('transactions', migrated.transactions),
    putManyRecords('bills', reid(backup.bills)),
    putManyRecords('receipts', receiptRecords),
    putManyRecords('wishlist', reid(backup.wishlist)),
    putManyRecords('goals', reid(backup.goals)),
    putManyRecords('events', reid(backup.events)),
    putManyRecords('debts', reid(backup.debts ?? [])),
  ]);

  return targetProfile;
}
