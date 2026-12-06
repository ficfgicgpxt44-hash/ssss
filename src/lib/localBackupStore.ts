import { openDB } from 'idb';
import type { Case, CVData } from '../types';

const DB_NAME = 'sami_portfolio_store';
const STORE_NAME = 'kv';
const CASES_KEY = 'all_cases';
const PROFILE_KEY = 'doctor_profile';
const LOCAL_CASES_EDITED_KEY = 'sami_static_cases_edited';
const LOCAL_PROFILE_EDITED_KEY = 'sami_static_profile_edited';
const VISITS_STORAGE_KEY = 'sami_static_visits';

export interface PortfolioBackupBundle {
  version?: number;
  exportedAt?: string;
  casesCount?: number;
  profile?: CVData;
  cases?: Case[];
}

export interface LocalVisitEntry {
  timestamp: number;
  device: 'mobile' | 'desktop';
  path: string;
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

export function hasLocalCasesEdits(): boolean {
  try {
    return localStorage.getItem(LOCAL_CASES_EDITED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalCasesEdits(edited: boolean): void {
  try {
    if (edited) {
      localStorage.setItem(LOCAL_CASES_EDITED_KEY, '1');
    } else {
      localStorage.removeItem(LOCAL_CASES_EDITED_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasLocalProfileEdits(): boolean {
  try {
    return localStorage.getItem(LOCAL_PROFILE_EDITED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalProfileEdits(edited: boolean): void {
  try {
    if (edited) {
      localStorage.setItem(LOCAL_PROFILE_EDITED_KEY, '1');
    } else {
      localStorage.removeItem(LOCAL_PROFILE_EDITED_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function clearAllLocalOverrides(): Promise<void> {
  setLocalCasesEdits(false);
  setLocalProfileEdits(false);
  try {
    localStorage.removeItem('sami_portfolio_cases');
    localStorage.removeItem('sami_portfolio_cv');
  } catch {
    // Ignore
  }
  try {
    const db = await getStoreDb();
    if (db) {
      await db.delete(STORE_NAME, CASES_KEY);
      await db.delete(STORE_NAME, PROFILE_KEY);
    }
  } catch {
    // Ignore
  }
  staticBundlePromise = null;
}

let staticBundlePromise: Promise<PortfolioBackupBundle | null> | null = null;

export function fetchStaticPortfolioBundle(force = false): Promise<PortfolioBackupBundle | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!staticBundlePromise || force) {
    const url = force ? `/portfolio-data.json?t=${Date.now()}` : '/portfolio-data.json';
    staticBundlePromise = (async () => {
      try {
        const res = await fetch(url, { cache: force ? 'no-store' : 'no-cache' });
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

export function recordLocalVisit(pathName = '/'): void {
  if (typeof window === 'undefined') return;
  try {
    const ua = navigator.userAgent || '';
    const device: 'mobile' | 'desktop' = /mobile|iphone|ipad|ipod|android/i.test(ua)
      ? 'mobile'
      : 'desktop';
    const raw = localStorage.getItem(VISITS_STORAGE_KEY);
    const list: LocalVisitEntry[] = raw ? (JSON.parse(raw) as LocalVisitEntry[]) : [];
    const safeList = Array.isArray(list) ? list : [];
    safeList.push({
      timestamp: Date.now(),
      device,
      path: pathName.slice(0, 120) || '/',
    });
    const trimmed = safeList.slice(-1000);
    localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

export function getLocalVisitsAnalytics(requestedTz?: string) {
  let timeZone = 'Africa/Cairo';
  const candidateTz =
    requestedTz ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'Africa/Cairo';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidateTz }).format(new Date());
    timeZone = candidateTz;
  } catch {
    // Keep default timezone
  }

  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const hourFmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const timeFmt = new Intl.DateTimeFormat('ar-EG', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const formatHourRangeAr = (hour24: number): string => {
    const formatSingle = (h: number) => {
      const mod = ((h % 24) + 24) % 24;
      const period = mod < 12 ? 'ص' : 'م';
      const h12 = mod % 12 === 0 ? 12 : mod % 12;
      return `${h12}:00 ${period}`;
    };
    return `${formatSingle(hour24)} - ${formatSingle(hour24 + 1)}`;
  };

  let visits: LocalVisitEntry[] = [];
  try {
    const raw = localStorage.getItem(VISITS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as LocalVisitEntry[]) : [];
    if (Array.isArray(parsed)) {
      visits = parsed;
    }
  } catch {
    visits = [];
  }

  const targetDateKey = dateFmt.format(new Date());
  const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: 0,
    label: formatHourRangeAr(hour),
  }));

  const recentToday: Array<{
    timestamp: number;
    hour: number;
    hourLabel: string;
    timeFormatted: string;
    device: 'mobile' | 'desktop';
  }> = [];

  let todayCount = 0;
  const sorted = [...visits].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  for (const doc of sorted) {
    const ts = typeof doc.timestamp === 'number' ? doc.timestamp : 0;
    if (!ts) continue;
    const d = new Date(ts);
    if (dateFmt.format(d) !== targetDateKey) continue;

    todayCount++;
    const hourNum = Number.parseInt(hourFmt.format(d), 10) % 24;
    if (hourNum >= 0 && hourNum < 24) {
      hourlyCounts[hourNum].count++;
    }

    if (recentToday.length < 150) {
      recentToday.push({
        timestamp: ts,
        hour: hourNum,
        hourLabel: formatHourRangeAr(hourNum),
        timeFormatted: timeFmt.format(d),
        device: doc.device === 'mobile' ? 'mobile' : 'desktop',
      });
    }
  }

  let peakHour: { hour: number; count: number; label: string } | null = null;
  for (const bucket of hourlyCounts) {
    if (bucket.count > 0 && (!peakHour || bucket.count > peakHour.count)) {
      peakHour = bucket;
    }
  }

  return {
    dateKey: targetDateKey,
    timeZone,
    todayCount,
    totalCount: visits.length,
    peakHour,
    hourlyCounts,
    recentToday,
  };
}
