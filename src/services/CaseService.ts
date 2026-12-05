import { Case } from '../types';
import { initialCases } from '../data/initialData';
import { getAdminAuthHeaders } from '../lib/adminAuth';
import {
  fetchStaticPortfolioBundle,
  getIdbCases,
  setIdbCases,
} from '../lib/localBackupStore';

const LOCAL_STORAGE_KEY = 'sami_portfolio_cases';

export function getRawLocalCases(): Case[] {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function hasApiProxyImages(cases: Case[]): boolean {
  return cases.some((c) =>
    Array.isArray(c.images) && c.images.some((img) => typeof img === 'string' && img.startsWith('/api/'))
  );
}

async function resolveFallbackCases(): Promise<Case[]> {
  const idbCases = await getIdbCases();
  if (idbCases.length > 0 && !hasApiProxyImages(idbCases)) {
    return idbCases;
  }

  const bundle = await fetchStaticPortfolioBundle();
  if (bundle?.cases && Array.isArray(bundle.cases) && bundle.cases.length > 0) {
    await setIdbCases(bundle.cases);
    return bundle.cases;
  }

  const rawLocal = getRawLocalCases();
  if (rawLocal.length > 0 && !hasApiProxyImages(rawLocal)) {
    return rawLocal;
  }

  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initialCases));
  } catch {
    // Ignore storage quota
  }
  return initialCases;
}

function saveLocalCases(cases: Case[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cases));
  } catch {
    // Ignore storage quota (expected when full base64 images exceed 5MB; IndexedDB holds full data)
  }
}

export const CaseService = {
  getCases: async (): Promise<Case[]> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch('/api/cases?mode=light', { cache: 'no-store' });
        if (res.ok) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const data = (await res.json()) as { cases?: Case[] };
            const remoteCases = Array.isArray(data.cases) ? data.cases : [];
            if (remoteCases.length > 0) {
              saveLocalCases(remoteCases);
              return remoteCases;
            }
          }
          break;
        }
        if (res.status !== 503 && res.status < 500) {
          break;
        }
      } catch {
        // Retry on transient cold-start network error
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }

    return resolveFallbackCases();
  },

  replaceAllLocalCases: async (cases: Case[]): Promise<void> => {
    await setIdbCases(cases);
    saveLocalCases(cases);
  },

  addCase: async (newCase: Omit<Case, 'id' | 'createdAt'>): Promise<Case> => {
    const tempId = `local_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const created: Case = {
      ...newCase,
      id: tempId,
      createdAt: Date.now(),
    };

    const current = await resolveFallbackCases();
    const updated = [created, ...current];
    await setIdbCases(updated);
    saveLocalCases(updated);

    try {
      const res = await fetch('/api/cases', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(newCase),
      });

      if (res.status === 401) {
        throw new Error('Unauthorized admin session');
      }

      if (res.ok) {
        const data = (await res.json()) as { case?: Case };
        if (data.case) {
          const synced = updated.map((c) => (c.id === tempId ? data.case! : c));
          await setIdbCases(synced);
          saveLocalCases(synced);
          return data.case;
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('Unauthorized')) {
        throw e;
      }
      console.warn('Case saved locally; MongoDB sync pending:', e);
    }

    return created;
  },

  updateCase: async (updatedCase: Case): Promise<boolean> => {
    const current = await resolveFallbackCases();
    const updated = current.map((c) => (c.id === updatedCase.id ? updatedCase : c));
    await setIdbCases(updated);
    saveLocalCases(updated);

    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(updatedCase.id)}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(updatedCase),
      });

      if (res.status === 401) {
        throw new Error('Unauthorized admin session');
      }

      if (res.ok) {
        const data = (await res.json()) as { case?: Case };
        if (data.case) {
          const synced = updated.map((c) => (c.id === updatedCase.id ? data.case! : c));
          await setIdbCases(synced);
          saveLocalCases(synced);
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('Unauthorized')) {
        throw e;
      }
      console.warn('Case updated locally; MongoDB sync pending:', e);
    }

    return true;
  },

  deleteCase: async (id: string): Promise<void> => {
    const current = await resolveFallbackCases();
    const updated = current.filter((c) => c.id !== id);
    await setIdbCases(updated);
    saveLocalCases(updated);

    try {
      if (!id.startsWith('local_')) {
        const res = await fetch(`/api/cases/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAdminAuthHeaders(),
        });
        if (res.status === 401) {
          throw new Error('Unauthorized admin session');
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('Unauthorized')) {
        throw e;
      }
      console.warn('Case removed locally; MongoDB sync pending:', e);
    }
  },
};
