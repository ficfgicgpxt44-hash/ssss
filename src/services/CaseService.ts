import { Case } from '../types';
import { initialCases } from '../data/initialData';
import {
  clearAllLocalOverrides,
  fetchStaticPortfolioBundle,
  getIdbCases,
  hasLocalCasesEdits,
  setIdbCases,
  setLocalCasesEdits,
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

function saveLocalCases(cases: Case[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cases));
  } catch {
    // Ignore storage quota (expected when full base64 images exceed 5MB; IndexedDB holds full data)
  }
}

export const CaseService = {
  getCases: async (): Promise<Case[]> => {
    if (hasLocalCasesEdits()) {
      const idbCases = await getIdbCases();
      if (idbCases.length > 0 && !hasApiProxyImages(idbCases)) {
        return idbCases;
      }
    }

    const bundle = await fetchStaticPortfolioBundle();
    if (bundle?.cases && Array.isArray(bundle.cases) && bundle.cases.length > 0 && !hasApiProxyImages(bundle.cases)) {
      await setIdbCases(bundle.cases);
      return bundle.cases;
    }

    const idbCases = await getIdbCases();
    if (idbCases.length > 0 && !hasApiProxyImages(idbCases)) {
      return idbCases;
    }

    const rawLocal = getRawLocalCases();
    if (rawLocal.length > 0 && !hasApiProxyImages(rawLocal)) {
      return rawLocal;
    }

    return initialCases;
  },

  replaceAllLocalCases: async (cases: Case[]): Promise<void> => {
    setLocalCasesEdits(true);
    await setIdbCases(cases);
    saveLocalCases(cases);
  },

  resetToStaticBundle: async (): Promise<Case[]> => {
    await clearAllLocalOverrides();
    const bundle = await fetchStaticPortfolioBundle(true);
    if (bundle?.cases && Array.isArray(bundle.cases) && bundle.cases.length > 0) {
      await setIdbCases(bundle.cases);
      return bundle.cases;
    }
    return initialCases;
  },

  addCase: async (newCase: Omit<Case, 'id' | 'createdAt'>): Promise<Case> => {
    const tempId = `case_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const created: Case = {
      ...newCase,
      id: tempId,
      createdAt: Date.now(),
    };

    const current = await CaseService.getCases();
    const updated = [created, ...current];
    setLocalCasesEdits(true);
    await setIdbCases(updated);
    saveLocalCases(updated);
    return created;
  },

  updateCase: async (updatedCase: Case): Promise<boolean> => {
    const current = await CaseService.getCases();
    const updated = current.map((c) => (c.id === updatedCase.id ? updatedCase : c));
    setLocalCasesEdits(true);
    await setIdbCases(updated);
    saveLocalCases(updated);
    return true;
  },

  deleteCase: async (id: string): Promise<void> => {
    const current = await CaseService.getCases();
    const updated = current.filter((c) => c.id !== id);
    setLocalCasesEdits(true);
    await setIdbCases(updated);
    saveLocalCases(updated);
  },
};
