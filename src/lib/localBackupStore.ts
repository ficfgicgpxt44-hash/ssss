import { openDB } from 'idb';
import type { Case, CVData } from '../types';

const DB_NAME = 'sami_portfolio_store';
const STORE_NAME = 'kv';
const CASES_KEY = 'all_cases';
const PROFILE_KEY = 'doctor_profile';

export interface PortfolioBackupBundle {
  version?: number;
  exportedAt?: string;
  casesCount?: number;
  profile?: CVData;
  cases?: Case[];
}

async function getStoreDb() {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return null;
  }
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  });
}

export async function getIdbCases(): Promise<Case[]> {
  try {
    const db = await getStoreDb();
    if (!db) return [];
    const data = await db.get(STORE_NAME, CASES_KEY);
    return Array.isArray(data) ? (data as Case[]) : [];
  } catch {
    return [];
  }
}

export async function setIdbCases(cases: Case[]): Promise<void> {
  try {
    const db = await getStoreDb();
    if (!db) return;
    await db.put(STORE_NAME, cases, CASES_KEY);
  } catch {
    // Ignore IndexedDB errors in private browsing modes
  }
}

export async function getIdbProfile(): Promise<CVData | null> {
  try {
    const db = await getStoreDb();
    if (!db) return null;
    const data = await db.get(STORE_NAME, PROFILE_KEY);
    return data && typeof data === 'object' ? (data as CVData) : null;
  } catch {
    return null;
  }
}

export async function setIdbProfile(profile: CVData): Promise<void> {
  try {
    const db = await getStoreDb();
    if (!db) return;
    await db.put(STORE_NAME, profile, PROFILE_KEY);
  } catch {
    // Ignore IndexedDB errors
  }
}

let staticBundlePromise: Promise<PortfolioBackupBundle | null> | null = null;

export function fetchStaticPortfolioBundle(): Promise<PortfolioBackupBundle | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!staticBundlePromise) {
    staticBundlePromise = (async () => {
      try {
        const res = await fetch('/portfolio-data.json', { cache: 'no-store' });
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json') && !ct.includes('text/plain')) {
          return null;
        }
        const parsed = (await res.json()) as PortfolioBackupBundle | Case[];
        if (Array.isArray(parsed)) {
          return { cases: parsed };
        }
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
        return null;
      } catch {
        return null;
      }
    })();
  }
  return staticBundlePromise;
}
