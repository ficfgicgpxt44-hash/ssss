import { CVData } from '../types';
import { defaultCVData } from '../data/initialData';
import { getAdminAuthHeaders } from '../lib/adminAuth';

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

function getLocalCv(): CVData {
  const parsed = getRawLocalCv();
  if (parsed) {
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
  return defaultCVData;
}

function saveLocalCv(data: CVData): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    memoryCvCache = data;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('portfolio_profile_updated', { detail: data }));
    }
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export const ProfileService = {
  getProfile: async (_userId?: string): Promise<CVData> => {
    const localData = getLocalCv();

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/api/profile', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { profile?: CVData | null };
          if (data.profile) {
            const merged = {
              ...defaultCVData,
              ...data.profile,
              education: data.profile.education?.length ? data.profile.education : defaultCVData.education,
              experience: data.profile.experience?.length ? data.profile.experience : defaultCVData.experience,
              skills: data.profile.skills?.length ? data.profile.skills : defaultCVData.skills,
              courses: data.profile.courses?.length ? data.profile.courses : defaultCVData.courses,
              watermarkEnabled: data.profile.watermarkEnabled ?? defaultCVData.watermarkEnabled,
              watermarkText: data.profile.watermarkText ?? defaultCVData.watermarkText,
              watermarkOpacity: data.profile.watermarkOpacity ?? defaultCVData.watermarkOpacity,
            };
            saveLocalCv(merged);
            return merged;
          }
          break;
        }
        if (res.status !== 503 && res.status < 500) {
          break;
        }
      } catch {
        // Fallback safely to local/default data if DB not yet connected
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }

    if (memoryCvCache) return memoryCvCache;
    memoryCvCache = localData;
    return localData;
  },

  updateProfile: async (_userId?: string, data?: CVData): Promise<void> => {
    if (!data) return;

    saveLocalCv(data);

    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(data),
      });

      if (res.status === 401) {
        throw new Error('Unauthorized admin session');
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('Unauthorized')) {
        throw e;
      }
      console.warn('Profile saved locally; MongoDB sync pending:', e);
    }
  },
};
