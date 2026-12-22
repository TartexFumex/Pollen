import { DEFAULT_LONG_FOV } from './camera';
import type { Settings, Trip } from './types';

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  lang: 'auto',
  voice: true,
  vibrate: true,
  beep: true,
  demo: false,
  calibrated: false,
  calibMode: 'auto',
  calib: { hfov: DEFAULT_LONG_FOV, height: 1.25, horizon: 0.45, lane: 0.5 },
  dashTop: 1,
  learned: { height: null, lane: null, weight: 0 },
};

const SETTINGS_KEY = 'pollen.settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      calib: { ...DEFAULT_SETTINGS.calib, ...(s.calib ?? {}) },
      learned: { ...DEFAULT_SETTINGS.learned, ...(s.learned ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings kept for this session */
  }
}

/* ---------- Trip history (IndexedDB, in-memory fallback) ---------- */

const DB_NAME = 'pollen';
const STORE = 'trips';
let memory: Trip[] = [];
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** All trips, newest first. */
export async function listTrips(): Promise<Trip[]> {
  const db = await openDb();
  let all: Trip[] = memory;
  if (db) {
    try {
      all = await tx<Trip[]>(db, 'readonly', (s) => s.getAll() as IDBRequest<Trip[]>);
    } catch {
      all = memory;
    }
  }
  return [...all].sort((a, b) => b.start - a.start);
}

export async function addTrip(trip: Trip): Promise<Trip> {
  const db = await openDb();
  if (db) {
    try {
      const id = await tx<IDBValidKey>(db, 'readwrite', (s) => s.add(trip));
      return { ...trip, id: Number(id) };
    } catch {
      /* in-memory fallback */
    }
  }
  const saved = { ...trip, id: Date.now() };
  memory = [...memory, saved];
  return saved;
}

export async function clearTrips(): Promise<void> {
  memory = [];
  const db = await openDb();
  if (db) {
    try {
      await tx(db, 'readwrite', (s) => s.clear());
    } catch {
      /* nothing to do */
    }
  }
}

/** Deletes a single trip from the history. */
export async function deleteTrip(id: number): Promise<void> {
  memory = memory.filter((t) => t.id !== id);
  const db = await openDb();
  if (db) {
    try {
      await tx(db, 'readwrite', (s) => s.delete(id));
    } catch {
      /* nothing to do */
    }
  }
}

/** Puts a deleted trip back (undo), with the same id. */
export async function restoreTrip(trip: Trip): Promise<void> {
  const db = await openDb();
  if (db) {
    try {
      await tx(db, 'readwrite', (s) => s.put(trip));
      return;
    } catch {
      /* in-memory fallback */
    }
  }
  memory = [...memory.filter((t) => t.id !== trip.id), trip];
}
