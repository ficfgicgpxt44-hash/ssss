import { CVData } from '../types';
import { defaultCVData } from '../data/initialData';
import {
  fetchStaticPortfolioBundle,
  getIdbProfile,
  hasLocalProfileEdits,
  setIdbProfile,
  setLocalProfileEdits,
} from '../lib/localBackupStore';

const LOCAL_STORAGE_KEY = 'sami_portfolio_cv';
export const DEFAULT_DOCTOR_ID = '7MI8gihA7CO7319M2S9MDpWfVHh1';

let memoryCvCache: CVData | null = null;

export function getRawLocalCv(): CVData | null {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved) as CVData;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

function mergeWithDefaults(parsed: CVData): CVData {
  return {
    ...defaultCVData,
    ...parsed,
    education: parsed.education && parsed.education.length > 0 ? parsed.education : defaultCVData.education,
    experience: parsed.experience && parsed.experience.length > 0 ? parsed.experience : defaultCVData.experience,
    skills: parsed.skills && parsed.skills.length > 0 ? parsed.skills : defaultCVData.skills,
    courses: parsed.courses && parsed.courses.length > 0 ? parsed.courses : defaultCVData.courses,
    watermarkEnabled: parsed.watermarkEnabled ?? defaultCVData.watermarkEnabled,
    watermarkText: parsed.watermarkText ?? defaultCVData.watermarkText,
    watermarkOpacity: parsed.watermarkOpacity ?? defaultCVData.watermarkOpacity,
  };
}

function dispatchProfileUpdated(data: CVData): void {
  memoryCvCache = data;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('portfolio_profile_updated', { detail: data }));
  }
}

function saveLocalCv(data: CVData, markEdited = false): void {
  if (markEdited) {
    setLocalProfileEdits(true);
  }
  setIdbProfile(data).catch(() => {});
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota
  }
  dispatchProfileUpdated(data);
}

export const ProfileService = {
  getProfile: async (_userId?: string): Promise<CVData> => {
    if (hasLocalProfileEdits()) {
      const idbProfile = await getIdbProfile();
      if (idbProfile) {
        const merged = mergeWithDefaults(idbProfile);
        memoryCvCache = merged;
        return merged;
      }
      const rawLocal = getRawLocalCv();
      if (rawLocal) {
        const merged = mergeWithDefaults(rawLocal);
        memoryCvCache = merged;
        return merged;
      }
    }

    const bundle = await fetchStaticPortfolioBundle();
    if (bundle?.profile) {
      const merged = mergeWithDefaults(bundle.profile);
      await setIdbProfile(merged);
      memoryCvCache = merged;
      return merged;
    }

    const idbProfile = await getIdbProfile();
    if (idbProfile) {
      const merged = mergeWithDefaults(idbProfile);
      memoryCvCache = merged;
      return merged;
    }

    const rawLocal = getRawLocalCv();
    if (rawLocal) {
      const merged = mergeWithDefaults(rawLocal);
      memoryCvCache = merged;
      return merged;
    }

    if (memoryCvCache) return memoryCvCache;
    memoryCvCache = defaultCVData;
    return defaultCVData;
  },

  updateProfile: async (_userId?: string, data?: CVData): Promise<void> => {
    if (!data) return;
    saveLocalCv(data, true);
  },

  resetProfileFromStaticBundle: async (): Promise<CVData> => {
    setLocalProfileEdits(false);
    const bundle = await fetchStaticPortfolioBundle(true);
    const resolved = bundle?.profile ? mergeWithDefaults(bundle.profile) : defaultCVData;
    saveLocalCv(resolved, false);
    return resolved;
  },
};
