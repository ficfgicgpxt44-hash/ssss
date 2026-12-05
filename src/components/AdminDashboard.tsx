import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Trash2, 
  Edit3, 
  X, 
  Save, 
  LayoutDashboard, 
  LogOut, 
  ChevronRight, 
  Download, 
  User as UserIcon,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  KeyRound,
  Briefcase,
  GraduationCap,
  Award,
  Sparkles,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Check,
  Database,
  RefreshCw,
  Shield,
  BarChart3,
  Clock,
  Smartphone,
  Monitor,
  Upload
} from 'lucide-react';
import heic2any from 'heic2any';
import { Case, CVData, EducationItem, ExperienceItem, CourseItem } from '../types';
import { CaseService } from '../services/CaseService';
import { ProfileService } from '../services/ProfileService';
import ProtectedImage from './ProtectedImage';
import {
  AdminStatus,
  claimAdminPasscode,
  clearLegacyAuthStorage,
  fetchAdminStatus,
  getAdminAuthHeaders,
  getAdminToken,
  loginAdminPasscode,
  logoutAdminSession,
} from '../lib/adminAuth';

const categories = ["Endodontics", "Prosthodontics", "Surgery", "Pedodontics", "Cosmetic Fillings"];
const DOCTOR_DOC_ID = "7MI8gihA7CO7319M2S9MDpWfVHh1";

type AdminTab = 'cases' | 'journey' | 'profile' | 'watermark' | 'analytics' | 'database';
type JourneySection = 'experience' | 'education' | 'courses' | 'skills';

interface VisitsAnalytics {
  dateKey: string;
  timeZone: string;
  todayCount: number;
  totalCount: number;
  peakHour: { hour: number; count: number; label: string } | null;
  hourlyCounts: Array<{ hour: number; count: number; label: string }>;
  recentToday: Array<{
    timestamp: number;
    hour: number;
    hourLabel: string;
    timeFormatted: string;
    device: 'mobile' | 'desktop';
  }>;
}

// Normalizes input to handle Arabic numerals and trims whitespace
const cleanPasswordInput = (val: string): string => {
  return val
    .trim()
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d).toString());
};

export default function AdminDashboard({ onClose }: { onClose: () => void }) {
  const [isAdmin, setIsAdmin] = useState<boolean>(() => Boolean(getAdminToken()));
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('cases');
  const [journeySection, setJourneySection] = useState<JourneySection>('experience');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [apiReachError, setApiReachError] = useState<string | null>(null);
  const [visitsData, setVisitsData] = useState<VisitsAnalytics | null>(null);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupProgress, setBackupProgress] = useState<string | null>(null);
  
  const [cases, setCases] = useState<Case[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [editingCase, setEditingCase] = useState<Case | null>(null);
  const [formData, setFormData] = useState<Omit<Case, 'id' | 'createdAt'>>({
    title: '',
    category: 'Prosthodontics',
    description: '',
    images: []
  });

  const [cvData, setCvData] = useState<CVData>({
    name: 'Sami Ali',
    title: 'General Dentist',
    summary: '',
    education: [],
    experience: [],
    skills: [],
    languages: [],
    courses: [],
    watermarkEnabled: true,
    watermarkText: 'Dr sami ali',
    watermarkOpacity: 0.16,
  });

  // Journey editing modals state
  const [editingExp, setEditingExp] = useState<{
    isOpen: boolean;
    index: number | null;
    data: ExperienceItem;
  }>({
    isOpen: false,
    index: null,
    data: { role: '', clinic: '', period: '', description: '' }
  });

  const [editingEdu, setEditingEdu] = useState<{
    isOpen: boolean;
    index: number | null;
    data: EducationItem;
  }>({
    isOpen: false,
    index: null,
    data: { degree: '', institution: '', year: '' }
  });

  const [editingCourse, setEditingCourse] = useState<{
    isOpen: boolean;
    index: number | null;
    data: CourseItem;
  }>({
    isOpen: false,
    index: null,
    data: { name: '', details: '' }
  });

  const [newSkillInput, setNewSkillInput] = useState('');

  const triggerSaveNotice = (message: string) => {
    setSaveNotice(message);
    setTimeout(() => {
      setSaveNotice(null);
    }, 3500);
  };

  useEffect(() => {
    clearLegacyAuthStorage();
    fetchAdminStatus()
      .then((status) => {
        setApiReachError(null);
        setAdminStatus(status);
      })
      .catch((err) => {
        setApiReachError(err instanceof Error ? err.message : 'تعذر الوصول إلى خادم الـ API');
      });
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cleanPasswordInput(passwordInput);
    if (!clean) {
      setErrorMsg('يرجى إدخال كلمة المرور / Please enter password');
      return;
    }

    setAuthLoading(true);
    setErrorMsg('');
    try {
      const status = adminStatus || (await fetchAdminStatus());
      setAdminStatus(status);

      if (!status.configured) {
        if (clean.length < 6) {
          setErrorMsg('يجب أن تكون كلمة المرور 6 أحرف على الأقل / Minimum 6 characters');
          setAuthLoading(false);
          return;
        }
        const confirmClean = cleanPasswordInput(confirmPasswordInput);
        if (clean !== confirmClean) {
          setErrorMsg('كلمتا المرور غير متطابقتين / Passwords do not match');
          setAuthLoading(false);
          return;
        }
        await claimAdminPasscode(clean);
        const refreshed = await fetchAdminStatus();
        setAdminStatus(refreshed);
        setIsAdmin(true);
      } else {
        await loginAdminPasscode(clean);
        setIsAdmin(true);
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message.includes('Invalid')
          ? 'كلمة المرور غير صحيحة، يرجى المحاولة مرة أخرى / Invalid password'
          : err instanceof Error
            ? err.message
            : 'فشل تسجيل الدخول / Authentication failed'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setIsAdmin(false);
    logoutAdminSession();
    setPasswordInput('');
    setConfirmPasswordInput('');
    setErrorMsg('');
    onClose();
  };

  const loadVisitsAnalytics = async () => {
    setVisitsLoading(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';
      const res = await fetch(`/api/admin/visits?tz=${encodeURIComponent(tz)}`, {
        headers: getAdminAuthHeaders(),
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as VisitsAnalytics;
        setVisitsData(json);
      }
    } catch (err) {
      console.warn('Could not fetch visits analytics:', err);
    } finally {
      setVisitsLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      const fetchData = async () => {
        try {
          const [casesData, profileData, statusData] = await Promise.all([
            CaseService.getCases(),
            ProfileService.getProfile(DOCTOR_DOC_ID),
            fetchAdminStatus().catch(() => null),
          ]);
          setCases(casesData);
          if (profileData) {
            setCvData(profileData);
          }
          if (statusData) {
            setAdminStatus(statusData);
          }
        } catch (err) {
          console.warn("Dashboard data fetch:", err);
        }
      };
      fetchData();
      loadVisitsAnalytics();
    }
  }, [isAdmin]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await ProfileService.updateProfile(DOCTOR_DOC_ID, cvData);
      triggerSaveNotice('تم حفظ وتحديث السيرة الذاتية بنجاح / Profile updated');
    } catch (err) {
      console.error(err);
      alert('فشل في حفظ البيانات / Failed to update profile');
    }
  };

  const handleSaveWatermark = async (override?: Partial<CVData>, notice?: string) => {
    const nextData: CVData = {
      ...cvData,
      ...override,
    };
    setCvData(nextData);
    try {
      await ProfileService.updateProfile(DOCTOR_DOC_ID, nextData);
      triggerSaveNotice(
        notice ||
          (nextData.watermarkEnabled === false
            ? 'تمت إزالة العلامة المائية عن جميع الصور وحفظ الإعداد!'
            : 'تم تحديث العلامة المائية على جميع صور الموقع بنجاح!')
      );
    } catch (err) {
      console.error(err);
      alert('فشل في حفظ إعدادات العلامة المائية / Failed to save watermark settings');
    }
  };

  const urlToDataUrl = async (url: string): Promise<string> => {
    if (!url || url.startsWith('data:') || !url.startsWith('/api/')) {
      return url;
    }
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return url;
      const blob = await res.blob();
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : url);
        reader.onerror = () => resolve(url);
        reader.readAsDataURL(blob);
      });
    } catch {
      return url;
    }
  };

  const handleExportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupProgress('جاري جلب قائمة الحالات...');
    try {
      const [currentCases, currentProfile] = await Promise.all([
        CaseService.getCases(),
        ProfileService.getProfile(DOCTOR_DOC_ID),
      ]);

      const totalApiImages =
        currentCases.reduce(
          (acc, c) => acc + (c.images || []).filter((u) => typeof u === 'string' && u.startsWith('/api/')).length,
          0
        ) + (currentProfile.profileImage?.startsWith('/api/') ? 1 : 0);

      let completed = 0;
      const hydrateUrl = async (url: string): Promise<string> => {
        const res = await urlToDataUrl(url);
        if (url.startsWith('/api/')) {
          completed++;
          setBackupProgress(`جاري تحميل وتجهيز الصور (${completed} / ${totalApiImages})...`);
        }
        return res;
      };

      const hydratedCases: Case[] = [];
      for (let i = 0; i < currentCases.length; i++) {
        const c = currentCases[i];
        const rawImgs = Array.isArray(c.images) ? c.images : [];
        const hydratedImgs: string[] = [];
        for (let j = 0; j < rawImgs.length; j += 8) {
          const batch = rawImgs.slice(j, j + 8);
          const resolved = await Promise.all(batch.map(hydrateUrl));
          hydratedImgs.push(...resolved);
        }
        hydratedCases.push({
          ...c,
          images: hydratedImgs.filter(Boolean),
        });
      }

      const hydratedProfile: CVData = {
        ...currentProfile,
        ...(currentProfile.profileImage
          ? { profileImage: await hydrateUrl(currentProfile.profileImage) }
          : {}),
      };

      const bundle = {
        version: 1,
        exportedAt: new Date().toISOString(),
        casesCount: hydratedCases.length,
        profile: hydratedProfile,
        cases: hydratedCases,
      };

      const jsonText = JSON.stringify(bundle);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = 'portfolio-data.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);

      triggerSaveNotice(`تم تحميل ملف الحالات بالكامل (${hydratedCases.length} حالة بكل الصور)!`);
    } catch (err) {
      console.error('Export backup error:', err);
      alert('حدث خطأ أثناء تحميل ملف الحالات / Failed to export cases backup');
    } finally {
      setBackupBusy(false);
      setBackupProgress(null);
    }
  };

  const handleImportBackup = async (file: File) => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupProgress('جاري قراءة وفحص الملف...');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as
        | { cases?: unknown; profile?: CVData }
        | Case[];

      const rawCases = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray(parsed.cases)
          ? parsed.cases
          : null;

      if (!rawCases || rawCases.length === 0) {
        alert('الملف لا يحتوي على حالات صالحة / No valid cases found in JSON file');
        return;
      }

      const normalizedCases: Case[] = rawCases
        .filter((item): item is Case => Boolean(item && typeof item === 'object' && (item as Case).title))
        .map((c, idx) => ({
          id:
            typeof c.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(c.id)
              ? c.id.startsWith('local_')
                ? `migrated_${c.id.slice(6)}`
                : c.id
              : `imported_${Date.now()}_${idx}`,
          createdAt: typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? c.createdAt : Date.now() - idx,
          title: String(c.title).trim(),
          category: categories.includes(c.category) ? c.category : 'Prosthodontics',
          description: typeof c.description === 'string' ? c.description : '',
          images: Array.isArray(c.images) ? c.images.filter((img): img is string => typeof img === 'string' && img.length > 0) : [],
        }))
        .filter((c) => c.images.length > 0);

      if (normalizedCases.length === 0) {
        alert('لم يتم العثور على حالات تحتوي على صور صالحة داخل الملف.');
        return;
      }

      await CaseService.replaceAllLocalCases(normalizedCases);
      setCases(normalizedCases);

      const importedProfile =
        !Array.isArray(parsed) && parsed && typeof parsed === 'object' && parsed.profile
          ? parsed.profile
          : null;

      if (importedProfile) {
        setCvData(importedProfile);
        await ProfileService.updateProfile(DOCTOR_DOC_ID, importedProfile);
      }

      if (adminStatus?.mongoConnected) {
        let uploaded = 0;
        for (let i = 0; i < normalizedCases.length; i += 2) {
          const batch = normalizedCases.slice(i, i + 2);
          await Promise.all(
            batch.map(async (item) => {
              const res = await fetch(`/api/cases/${encodeURIComponent(item.id)}`, {
                method: 'PUT',
                headers: getAdminAuthHeaders(),
                body: JSON.stringify(item),
              });
              if (res.ok) {
                uploaded++;
              }
            })
          );
          setBackupProgress(`جاري رفع الحالات إلى قاعدة البيانات (${uploaded} / ${normalizedCases.length})...`);
        }
        const refreshed = await CaseService.getCases();
        setCases(refreshed);
        triggerSaveNotice(`تم استيراد ورفع ${uploaded} حالة إلى قاعدة البيانات بنجاح!`);
      } else {
        triggerSaveNotice(`تم استيراد ${normalizedCases.length} حالة محلياً في المتصفح (بدون قاعدة بيانات)!`);
      }
    } catch (err) {
      console.error('Import backup error:', err);
      alert('تعذر قراءة الملف — تأكد أنه ملف JSON تم تصديره من لوحة التحكم.');
    } finally {
      setBackupBusy(false);
      setBackupProgress(null);
    }
  };

  const handleSaveAllJourney = async () => {
    try {
      await ProfileService.updateProfile(DOCTOR_DOC_ID, cvData);
      triggerSaveNotice('تم حفظ كامل المسيرة المهنية وتحديث الموقع بنجاح!');
    } catch (err) {
      console.error(err);
      alert('فشل في حفظ البيانات / Failed to save');
    }
  };

  // Experience handlers
  const handleSaveExperience = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExp.data.role.trim() || !editingExp.data.clinic.trim()) {
      alert('يرجى كتابة المسمى الوظيفي والعيادة / Please provide role and clinic');
      return;
    }
    const currentList = [...(cvData.experience || [])];
    if (editingExp.index === null || editingExp.index === -1) {
      currentList.unshift(editingExp.data);
    } else {
      currentList[editingExp.index] = editingExp.data;
    }
    const updated = { ...cvData, experience: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    setEditingExp({ isOpen: false, index: null, data: { role: '', clinic: '', period: '', description: '' } });
    triggerSaveNotice('تم حفظ الخبرة السريرية بنجاح');
  };

  const handleDeleteExperience = (index: number) => {
    if (!confirm('هل تريد بالتأكيد حذف هذه الخبرة؟ / Delete this clinical experience?')) return;
    const currentList = (cvData.experience || []).filter((_, i) => i !== index);
    const updated = { ...cvData, experience: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    triggerSaveNotice('تم حذف الخبرة');
  };

  const handleMoveExperience = (index: number, direction: 'up' | 'down') => {
    const list = [...(cvData.experience || [])];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    const updated = { ...cvData, experience: list };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
  };

  // Education handlers
  const handleSaveEducation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEdu.data.degree.trim() || !editingEdu.data.institution.trim()) {
      alert('يرجى ملء المؤهل والجامعة / Please provide degree and institution');
      return;
    }
    const currentList = [...(cvData.education || [])];
    if (editingEdu.index === null || editingEdu.index === -1) {
      currentList.unshift(editingEdu.data);
    } else {
      currentList[editingEdu.index] = editingEdu.data;
    }
    const updated = { ...cvData, education: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    setEditingEdu({ isOpen: false, index: null, data: { degree: '', institution: '', year: '' } });
    triggerSaveNotice('تم حفظ المؤهل الدراسي بنجاح');
  };

  const handleDeleteEducation = (index: number) => {
    if (!confirm('هل تريد بالتأكيد حذف هذا المؤهل؟ / Delete this education record?')) return;
    const currentList = (cvData.education || []).filter((_, i) => i !== index);
    const updated = { ...cvData, education: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    triggerSaveNotice('تم حذف المؤهل الدراسي');
  };

  const handleMoveEducation = (index: number, direction: 'up' | 'down') => {
    const list = [...(cvData.education || [])];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    const updated = { ...cvData, education: list };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
  };

  // Course handlers
  const handleSaveCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse.data.name.trim()) {
      alert('يرجى إدخال اسم الشهادة أو الكورس / Please provide certification name');
      return;
    }
    const currentList = [...(cvData.courses || [])];
    if (editingCourse.index === null || editingCourse.index === -1) {
      currentList.push(editingCourse.data);
    } else {
      currentList[editingCourse.index] = editingCourse.data;
    }
    const updated = { ...cvData, courses: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    setEditingCourse({ isOpen: false, index: null, data: { name: '', details: '' } });
    triggerSaveNotice('تم حفظ الشهادة بنجاح');
  };

  const handleDeleteCourse = (index: number) => {
    if (!confirm('هل تريد بالتأكيد حذف هذه الشهادة؟ / Delete this certification?')) return;
    const currentList = (cvData.courses || []).filter((_, i) => i !== index);
    const updated = { ...cvData, courses: currentList };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    triggerSaveNotice('تم حذف الشهادة');
  };

  // Skill handlers
  const handleAddSkill = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanSkill = newSkillInput.trim();
    if (!cleanSkill) return;
    const currentSkills = cvData.skills || [];
    if (currentSkills.includes(cleanSkill)) {
      setNewSkillInput('');
      return;
    }
    const updatedSkills = [...currentSkills, cleanSkill];
    const updated = { ...cvData, skills: updatedSkills };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    setNewSkillInput('');
    triggerSaveNotice('تمت إضافة المهارة');
  };

  const handleDeleteSkill = (index: number) => {
    const currentSkills = (cvData.skills || []).filter((_, i) => i !== index);
    const updated = { ...cvData, skills: currentSkills };
    setCvData(updated);
    ProfileService.updateProfile(DOCTOR_DOC_ID, updated);
    triggerSaveNotice('تم حذف المهارة');
  };

  if (!isAdmin) {
    const needsSetup = adminStatus !== null && !adminStatus.configured;
    return (
      <div className="fixed inset-0 z-[300] bg-dark/95 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6" dir="rtl">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="bg-surface border border-white/10 p-8 sm:p-12 rounded-[2.5rem] w-full max-w-md text-center shadow-2xl relative overflow-hidden"
        >
          {/* Subtle gold glow behind card */}
          <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-48 h-48 bg-gold/15 blur-[70px] pointer-events-none rounded-full" />

          <div className="w-20 h-20 bg-gold/10 border border-gold/20 rounded-3xl flex items-center justify-center text-gold mx-auto mb-6 shadow-xl shadow-gold/10">
            <Lock className="w-9 h-9" />
          </div>

          <h2 className="text-2xl sm:text-3xl font-serif text-white mb-2">
            {needsSetup ? 'إعداد كلمة مرور الإدارة' : 'لوحة التحكم'}
          </h2>
          <p className="text-white/40 text-xs sm:text-sm mb-8 font-light">
            {needsSetup
              ? 'اختر كلمة مرور جديدة لحماية لوحة التحكم (6 أحرف على الأقل)'
              : 'يرجى إدخال كلمة المرور للوصول إلى لوحة إدارة الحالات والسيرة الذاتية'}
          </p>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="relative">
              <input 
                type={showPassword ? 'text' : 'password'}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder={needsSetup ? 'أدخل كلمة المرور الجديدة...' : 'أدخل كلمة المرور...'}
                autoFocus
                className="w-full bg-dark/80 border border-white/10 rounded-2xl py-4 pr-4 pl-12 text-white placeholder-white/25 focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-right transition-all font-mono text-base tracking-wider"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors"
                title={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>

            {needsSetup && (
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPasswordInput}
                  onChange={(e) => {
                    setConfirmPasswordInput(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="تأكيد كلمة المرور..."
                  className="w-full bg-dark/80 border border-white/10 rounded-2xl py-4 pr-4 pl-12 text-white placeholder-white/25 focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-right transition-all font-mono text-base tracking-wider"
                />
              </div>
            )}

            {errorMsg && (
              <motion.div 
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 p-3.5 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl text-xs text-right"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </motion.div>
            )}

            <button 
              type="submit"
              disabled={authLoading}
              className="w-full bg-gold text-dark py-4 rounded-2xl font-bold text-base hover:opacity-95 transition-all shadow-xl shadow-gold/20 flex items-center justify-center gap-2.5 mt-2 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-5 h-5" />
              <span>{authLoading ? 'جاري التحقق...' : needsSetup ? 'حفظ والدخول للوحة التحكم' : 'دخول إلى لوحة التحكم'}</span>
            </button>

            <button 
              type="button"
              onClick={onClose}
              className="w-full py-3 text-white/40 hover:text-white transition-all text-xs font-semibold cursor-pointer"
            >
              العودة إلى الموقع
            </button>

            {(apiReachError ||
              (adminStatus && (!adminStatus.mongoConnected || (adminStatus.mongoCasesCount ?? 0) === 0))) && (
              <div className="mt-2 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs text-right leading-relaxed">
                {apiReachError
                  ? `تنبيه اتصال الخادم: ${apiReachError}`
                  : adminStatus?.mongoConnected
                    ? `متصل بقاعدة (${adminStatus.database || 'default'}) ولكن عدد الحالات المحفوظة فيها 0 — تأكد من إضافة متغير MONGODB_DB_NAME=ficfgicgpxt44_db_user في إعدادات النشر ثم أعد النشر (Redeploy).`
                    : adminStatus?.mongoError
                      ? adminStatus.mongoError
                      : !adminStatus?.mongoConfigured
                        ? 'متغير MONGODB_URI غير مضاف في Environment Variables الخاصة بهذه النسخة المنشورة (أو غير مفعّل لبيئة Production).'
                        : 'تعذر الاتصال بقاعدة بيانات MongoDB حالياً.'}
              </div>
            )}
          </form>
        </motion.div>
      </div>
    );
  }

  // Dashboard content follows

  const compressImage = (base64Str: string, maxWidth = 720, maxHeight = 720): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => {
        console.warn("Compression: Failed to load image");
        resolve(base64Str);
      };
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxWidth) {
              height *= maxWidth / width;
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width *= maxHeight / height;
              height = maxHeight;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(base64Str);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.4));
        } catch (err) {
          console.error("Compression error:", err);
          resolve(base64Str);
        }
      };
      img.src = base64Str;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.images.length === 0) return;
    
    try {
      if (editingCase) {
        await CaseService.updateCase({ ...formData, id: editingCase.id, createdAt: editingCase.createdAt });
      } else {
        await CaseService.addCase(formData);
      }
      const data = await CaseService.getCases();
      setCases(data);
      setIsAdding(false);
      setEditingCase(null);
      setFormData({ title: '', category: 'Prosthodontics', description: '', images: [] });
    } catch (error) {
      console.error("Save error:", error);
      alert("Failed to save case. Please check if images are too large.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setCases(prev => prev.filter(c => c.id !== id));
      await CaseService.deleteCase(id);
    } catch (error) {
      console.error("Delete error:", error);
      const data = await CaseService.getCases();
      setCases(data);
      alert("An error occurred while deleting");
    }
  };

  const startEdit = (c: Case) => {
    setEditingCase(c);
    setFormData({
      title: c.title,
      category: c.category,
      description: c.description,
      images: c.images || []
    });
    setIsAdding(true);
  };

  return (
    <div className="fixed inset-0 z-[200] bg-dark flex" dir="ltr">
      {/* Toast Notification */}
      <AnimatePresence>
        {saveNotice && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-8 right-8 z-[500] flex items-center gap-3 bg-gold text-dark px-6 py-4 rounded-2xl shadow-2xl font-bold text-sm border border-gold/40"
          >
            <CheckCircle2 className="w-5 h-5 text-dark shrink-0" />
            <span>{saveNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className="w-64 bg-surface border-r border-white/5 p-8 flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center gap-3 mb-12">
            <div className="w-10 h-10 bg-gold rounded-xl flex items-center justify-center text-dark">
              <LayoutDashboard className="w-6 h-6" />
            </div>
            <span className="font-serif font-bold text-white text-xl">Dashboard</span>
          </div>
          
          <nav className="space-y-2">
            <button 
              onClick={() => setActiveTab('cases')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'cases' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <LayoutDashboard className="w-5 h-5" />
              Cases
            </button>
            <button 
              onClick={() => setActiveTab('journey')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'journey' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <Briefcase className="w-5 h-5" />
              Professional Journey
            </button>
            <button 
              onClick={() => setActiveTab('profile')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'profile' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <UserIcon className="w-5 h-5" />
              CV Profile & Bio
            </button>
            <button 
              onClick={() => setActiveTab('watermark')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'watermark' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <Shield className="w-5 h-5" />
              Watermark (العلامة المائية)
            </button>
            <button 
              onClick={() => {
                setActiveTab('analytics');
                loadVisitsAnalytics();
              }}
              className={`w-full flex items-center justify-between gap-2 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'analytics' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <span className="flex items-center gap-3">
                <BarChart3 className="w-5 h-5" />
                <span>الزيارات (Visits)</span>
              </span>
              {visitsData && (
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${activeTab === 'analytics' ? 'bg-dark/20 text-dark' : 'bg-gold/15 text-gold'}`}>
                  {visitsData.todayCount}
                </span>
              )}
            </button>
            <button 
              onClick={() => setActiveTab('database')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-all ${activeTab === 'database' ? 'bg-gold text-dark' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
            >
              <Database className="w-5 h-5" />
              MongoDB Database
            </button>
            
            <div className="pt-4 pb-2">
               <div className="h-[1px] bg-white/5 w-full"></div>
            </div>

            <button 
              onClick={() => { setIsAdding(true); setEditingCase(null); }}
              className="w-full flex items-center gap-3 px-4 py-3 bg-white/5 text-gold border border-gold/20 rounded-xl font-bold transition-all hover:bg-gold/10"
            >
              <Plus className="w-5 h-5" />
              Add New Case
            </button>
            
            <button 
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 text-white/40 hover:text-white transition-all font-bold"
            >
              <LogOut className="w-5 h-5" />
              Sign Out
            </button>
          </nav>
        </div>

        <button 
          onClick={onClose}
          className="flex items-center gap-3 px-4 py-3 text-white/40 hover:text-white transition-colors font-bold"
        >
          <ChevronRight className="w-5 h-5" />
          Exit to Website
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-grow p-8 sm:p-12 overflow-y-auto">
        {activeTab === 'cases' ? (
          <>
            <header className="flex flex-wrap justify-between items-center gap-4 mb-12">
              <div className="flex flex-col">
                <h1 className="text-4xl font-serif text-white">Clinical Case Management</h1>
                <p className="text-white/20 text-xs mt-2 italic">
                  {backupProgress || 'You can upload images directly from your device or export a full JSON backup'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={handleExportBackup}
                  className="px-4 py-3 bg-white/5 border border-white/15 text-white hover:border-gold hover:text-gold rounded-xl font-bold transition-all flex items-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-gold" />
                  <span>{backupBusy ? 'جاري التجهيز...' : 'تحميل كل الحالات (JSON)'}</span>
                </button>

                <label className={`px-4 py-3 bg-white/5 border border-white/15 text-white hover:border-gold hover:text-gold rounded-xl font-bold transition-all flex items-center gap-2 text-xs sm:text-sm ${backupBusy ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
                  <Upload className="w-4 h-4 text-gold" />
                  <span>رفع ملف الحالات (JSON)</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    disabled={backupBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleImportBackup(file);
                    }}
                  />
                </label>

                <button 
                  onClick={() => { setIsAdding(true); setEditingCase(null); }}
                  className="px-6 py-3 bg-gold text-dark rounded-xl font-bold hover:opacity-90 transition-all shadow-lg shadow-gold/10 cursor-pointer"
                >
                  New Case +
                </button>
              </div>
            </header>

            <div className="grid grid-cols-1 gap-6">
              <AnimatePresence mode="popLayout">
                {cases.map((c) => (
                  <motion.div 
                    layout
                    key={c.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-card border border-white/5 p-6 rounded-3xl flex items-center gap-8 group"
                  >
                    <div className="w-40 h-24 bg-dark rounded-xl overflow-hidden flex-shrink-0 relative">
                       {c.images && c.images.length > 0 && (
                         <img src={c.images[0]} className="w-full h-full object-cover" alt="Case Cover" />
                       )}
                       <div className="absolute bottom-2 right-2 bg-dark/80 px-2 py-0.5 rounded text-[10px] text-gold font-bold">
                         {c.images?.length || 0} Images
                       </div>
                    </div>
                    
                    <div className="flex-grow">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-[10px] uppercase text-gold font-bold tracking-widest">{c.category}</span>
                      </div>
                      <h3 className="text-white font-bold text-lg">{c.title}</h3>
                      <p className="text-white/40 text-sm font-light mt-1 line-clamp-1">{c.description}</p>
                    </div>

                    <div className="flex gap-2">
                      <button 
                        onClick={() => startEdit(c)}
                        className="p-3 bg-white/5 hover:bg-gold hover:text-dark rounded-xl transition-all border border-white/10 text-white"
                      >
                        <Edit3 className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => handleDelete(c.id)}
                        className="p-3 bg-white/5 hover:bg-red-500 hover:text-white rounded-xl transition-all border border-white/10 text-white"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </>
        ) : activeTab === 'journey' ? (
          <div className="max-w-5xl">
            {/* Header */}
            <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4 pb-6 border-b border-white/5">
              <div>
                <h1 className="text-3xl sm:text-4xl font-serif text-white flex items-center gap-3">
                  <Briefcase className="w-8 h-8 text-gold" />
                  <span>Professional Journey</span>
                </h1>
                <p className="text-white/30 text-xs sm:text-sm mt-1">
                  تعديل وإدارة تفاصيل الخبرات السريرية، التعليم الأكاديمي، البرامج التدريبية والمهارات
                </p>
              </div>

              <button
                onClick={handleSaveAllJourney}
                className="px-6 py-3 bg-gold text-dark rounded-xl font-bold hover:opacity-90 transition-all flex items-center gap-2 shadow-lg shadow-gold/10 text-sm cursor-pointer"
              >
                <Save className="w-5 h-5" />
                <span>حفظ التعديلات في الموقع</span>
              </button>
            </header>

            {/* Sub-Tabs */}
            <div className="flex flex-wrap gap-2 mb-8 bg-surface p-1.5 rounded-2xl border border-white/5">
              <button
                onClick={() => setJourneySection('experience')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                  journeySection === 'experience'
                    ? 'bg-gold text-dark shadow-md'
                    : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                <Briefcase className="w-4 h-4" />
                <span>Clinical Experience</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  journeySection === 'experience' ? 'bg-dark/20 text-dark' : 'bg-white/10 text-white/50'
                }`}>
                  {cvData.experience?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setJourneySection('education')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                  journeySection === 'education'
                    ? 'bg-gold text-dark shadow-md'
                    : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>Education</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  journeySection === 'education' ? 'bg-dark/20 text-dark' : 'bg-white/10 text-white/50'
                }`}>
                  {cvData.education?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setJourneySection('courses')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                  journeySection === 'courses'
                    ? 'bg-gold text-dark shadow-md'
                    : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>Certifications</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  journeySection === 'courses' ? 'bg-dark/20 text-dark' : 'bg-white/10 text-white/50'
                }`}>
                  {cvData.courses?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setJourneySection('skills')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                  journeySection === 'skills'
                    ? 'bg-gold text-dark shadow-md'
                    : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Clinical Skills</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  journeySection === 'skills' ? 'bg-dark/20 text-dark' : 'bg-white/10 text-white/50'
                }`}>
                  {cvData.skills?.length || 0}
                </span>
              </button>
            </div>

            {/* SECTION 1: CLINICAL EXPERIENCE */}
            {journeySection === 'experience' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-xl font-bold text-white">Clinical Experience (الخبرات السريرية)</h2>
                    <p className="text-white/30 text-xs">الأدوار والعيادات والمستشفيات وفترة العمل</p>
                  </div>
                  <button
                    onClick={() => setEditingExp({
                      isOpen: true,
                      index: -1,
                      data: { role: '', clinic: '', period: '', description: '' }
                    })}
                    className="px-5 py-2.5 bg-gold text-dark rounded-xl font-bold text-xs sm:text-sm hover:opacity-90 transition-all flex items-center gap-2 shadow-lg shadow-gold/10 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة خبرة جديدة / Add Experience</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {(cvData.experience || []).map((exp, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-card border border-white/5 p-6 rounded-3xl flex flex-col sm:flex-row justify-between sm:items-center gap-4 hover:border-gold/20 transition-all"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-gold font-bold text-lg">{exp.role}</span>
                          <span className="text-white/40 text-sm font-medium">@ {exp.clinic}</span>
                          <span className="text-[10px] font-black text-gold bg-gold/10 px-3 py-1 rounded-full border border-gold/20 uppercase tracking-wider">
                            {exp.period}
                          </span>
                        </div>
                        <p className="text-white/40 text-xs sm:text-sm font-light leading-relaxed">
                          {exp.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          title="نقل لأعلى / Move Up"
                          disabled={idx === 0}
                          onClick={() => handleMoveExperience(idx, 'up')}
                          className="p-2.5 bg-white/5 hover:bg-white/10 disabled:opacity-20 disabled:hover:bg-white/5 rounded-xl transition-all text-white border border-white/5 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          title="نقل لأسفل / Move Down"
                          disabled={idx === (cvData.experience?.length || 0) - 1}
                          onClick={() => handleMoveExperience(idx, 'down')}
                          className="p-2.5 bg-white/5 hover:bg-white/10 disabled:opacity-20 disabled:hover:bg-white/5 rounded-xl transition-all text-white border border-white/5 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          title="تعديل / Edit"
                          onClick={() => setEditingExp({ isOpen: true, index: idx, data: { ...exp } })}
                          className="p-2.5 bg-white/5 hover:bg-gold hover:text-dark rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          title="حذف / Delete"
                          onClick={() => handleDeleteExperience(idx)}
                          className="p-2.5 bg-white/5 hover:bg-red-500 hover:text-white rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))}

                  {(!cvData.experience || cvData.experience.length === 0) && (
                    <div className="text-center py-16 bg-card/40 rounded-3xl border border-dashed border-white/10">
                      <Briefcase className="w-12 h-12 text-white/10 mx-auto mb-3" />
                      <p className="text-white/30 text-sm">لم تتم إضافة أي خبرات سريرية بعد</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION 2: EDUCATION */}
            {journeySection === 'education' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-xl font-bold text-white">Academic Education (التعليم الأكاديمي)</h2>
                    <p className="text-white/30 text-xs">الشهادات الجامعية والدرجات العلمية</p>
                  </div>
                  <button
                    onClick={() => setEditingEdu({
                      isOpen: true,
                      index: -1,
                      data: { degree: '', institution: '', year: '' }
                    })}
                    className="px-5 py-2.5 bg-gold text-dark rounded-xl font-bold text-xs sm:text-sm hover:opacity-90 transition-all flex items-center gap-2 shadow-lg shadow-gold/10 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة مؤهل دراسي / Add Education</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {(cvData.education || []).map((edu, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-card border border-white/5 p-6 rounded-3xl flex flex-col sm:flex-row justify-between sm:items-center gap-4 hover:border-gold/20 transition-all"
                    >
                      <div className="space-y-1">
                        <div className="text-gold text-[10px] font-black uppercase tracking-widest">{edu.year}</div>
                        <h3 className="text-white font-bold text-lg">{edu.degree}</h3>
                        <p className="text-white/40 text-sm font-medium">{edu.institution}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          title="نقل لأعلى"
                          disabled={idx === 0}
                          onClick={() => handleMoveEducation(idx, 'up')}
                          className="p-2.5 bg-white/5 hover:bg-white/10 disabled:opacity-20 disabled:hover:bg-white/5 rounded-xl transition-all text-white border border-white/5 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          title="نقل لأسفل"
                          disabled={idx === (cvData.education?.length || 0) - 1}
                          onClick={() => handleMoveEducation(idx, 'down')}
                          className="p-2.5 bg-white/5 hover:bg-white/10 disabled:opacity-20 disabled:hover:bg-white/5 rounded-xl transition-all text-white border border-white/5 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          title="تعديل"
                          onClick={() => setEditingEdu({ isOpen: true, index: idx, data: { ...edu } })}
                          className="p-2.5 bg-white/5 hover:bg-gold hover:text-dark rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          title="حذف"
                          onClick={() => handleDeleteEducation(idx)}
                          className="p-2.5 bg-white/5 hover:bg-red-500 hover:text-white rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))}

                  {(!cvData.education || cvData.education.length === 0) && (
                    <div className="text-center py-16 bg-card/40 rounded-3xl border border-dashed border-white/10">
                      <GraduationCap className="w-12 h-12 text-white/10 mx-auto mb-3" />
                      <p className="text-white/30 text-sm">لم تتم إضافة أي مؤهلات دراسية بعد</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION 3: CERTIFICATIONS */}
            {journeySection === 'courses' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-xl font-bold text-white">Certifications & Programs (الشهادات والبرامج)</h2>
                    <p className="text-white/30 text-xs">الدورات التدريبية المتقدمة وساعات الاعتماد</p>
                  </div>
                  <button
                    onClick={() => setEditingCourse({
                      isOpen: true,
                      index: -1,
                      data: { name: '', details: '' }
                    })}
                    className="px-5 py-2.5 bg-gold text-dark rounded-xl font-bold text-xs sm:text-sm hover:opacity-90 transition-all flex items-center gap-2 shadow-lg shadow-gold/10 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة شهادة / Add Certification</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {(cvData.courses || []).map((course, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-card border border-white/5 p-6 rounded-3xl flex justify-between items-center gap-4 hover:border-gold/20 transition-all"
                    >
                      <div className="space-y-1">
                        <h3 className="text-white font-bold text-base">{course.name}</h3>
                        <p className="text-gold text-xs font-semibold tracking-wider uppercase">{course.details}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          title="تعديل"
                          onClick={() => setEditingCourse({ isOpen: true, index: idx, data: { ...course } })}
                          className="p-2.5 bg-white/5 hover:bg-gold hover:text-dark rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          title="حذف"
                          onClick={() => handleDeleteCourse(idx)}
                          className="p-2.5 bg-white/5 hover:bg-red-500 hover:text-white rounded-xl transition-all text-white border border-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))}

                  {(!cvData.courses || cvData.courses.length === 0) && (
                    <div className="text-center py-16 bg-card/40 rounded-3xl border border-dashed border-white/10">
                      <Award className="w-12 h-12 text-white/10 mx-auto mb-3" />
                      <p className="text-white/30 text-sm">لم تتم إضافة أي شهادات أو برامج بعد</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION 4: CLINICAL SKILLS */}
            {journeySection === 'skills' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-bold text-white">Clinical Expertise & Skills (المهارات السريرية والتقنية)</h2>
                  <p className="text-white/30 text-xs">المهارات المميزة مثل Endodontics، التكبير باللوبس، التصوير، وتصميم الابتسامة</p>
                </div>

                {/* Add Skill Input */}
                <form onSubmit={handleAddSkill} className="flex gap-3">
                  <input
                    type="text"
                    value={newSkillInput}
                    onChange={(e) => setNewSkillInput(e.target.value)}
                    placeholder="اكتب اسم المهارة الجديدة... (e.g., Dental Photography, Rotary Endodontics)"
                    className="flex-grow bg-card border border-white/10 rounded-2xl px-5 py-4 text-white text-sm focus:border-gold transition-all outline-none"
                  />
                  <button
                    type="submit"
                    className="px-8 py-4 bg-gold text-dark rounded-2xl font-bold text-sm hover:opacity-90 transition-all flex items-center gap-2 shadow-lg shadow-gold/10 cursor-pointer shrink-0"
                  >
                    <Plus className="w-5 h-5" />
                    <span>إضافة المهارة</span>
                  </button>
                </form>

                {/* Skill Badges */}
                <div className="bg-card border border-white/5 p-8 rounded-3xl">
                  <div className="flex flex-wrap gap-3">
                    {(cvData.skills || []).map((skill, idx) => (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-dark/70 border border-white/10 hover:border-gold/30 rounded-2xl py-2.5 px-4 flex items-center gap-3 group transition-all"
                      >
                        <div className="w-2 h-2 rounded-full bg-gold shrink-0" />
                        <span className="text-white font-medium text-xs sm:text-sm tracking-wide">{skill}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSkill(idx)}
                          className="text-white/30 hover:text-red-400 p-1 rounded-lg transition-colors cursor-pointer"
                          title="حذف المهارة"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    ))}
                  </div>

                  {(!cvData.skills || cvData.skills.length === 0) && (
                    <div className="text-center py-12 text-white/30 text-sm">
                      لم يتم إدخال أي مهارات بعد. أضف مهاراتك من الحقل أعلاه.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'profile' ? (
          <div className="max-w-4xl">
            <header className="mb-12">
              <h1 className="text-4xl font-serif text-white">CV & Profile Editor</h1>
              <p className="text-white/20 text-xs mt-2 italic">Update your professional information displayed on the website</p>
            </header>

            <form onSubmit={handleSaveProfile} className="space-y-8 bg-card p-10 rounded-[3rem] border border-white/5">
              <div className="grid grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="space-y-4">
                    <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Profile Image</label>
                    <div className="flex items-center gap-6">
                      <div className="w-32 h-32 rounded-3xl bg-dark/50 border border-white/10 overflow-hidden flex-shrink-0">
                        {cvData.profileImage ? (
                          <img src={cvData.profileImage} className="w-full h-full object-cover" alt="Profile" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/10">
                            <UserIcon className="w-12 h-12" />
                          </div>
                        )}
                      </div>
                      <div className="flex-grow space-y-3">
                        <div className="flex gap-3">
                          <label className="inline-block px-6 py-3 bg-white/5 border border-white/10 rounded-xl font-bold text-white cursor-pointer hover:border-gold transition-all text-sm">
                            Upload Photo
                            <input 
                              type="file" 
                              className="hidden" 
                              accept="image/*"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const reader = new FileReader();
                                  reader.onload = async () => {
                                    const result = reader.result as string;
                                    const compressedDataUrl = await compressImage(result);
                                    if (compressedDataUrl) {
                                      setCvData({...cvData, profileImage: compressedDataUrl});
                                    }
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                          </label>
                          {cvData.profileImage && (
                            <button 
                              type="button"
                              onClick={() => setCvData({...cvData, profileImage: ''})}
                              className="px-6 py-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl font-bold hover:bg-red-500 hover:text-white transition-all text-sm"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <p className="text-[10px] text-white/20">Recommended: Square aspect ratio (1:1)</p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Full Name</label>
                    <input 
                      value={cvData.name}
                      onChange={e => setCvData({...cvData, name: e.target.value})}
                      className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all"
                    />
                  </div>
                </div>
                
                <div className="space-y-8">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Professional Title</label>
                    <input 
                      value={cvData.title}
                      onChange={e => setCvData({...cvData, title: e.target.value})}
                      className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Profile Summary</label>
                    <textarea 
                      value={cvData.summary}
                      onChange={e => setCvData({...cvData, summary: e.target.value})}
                      rows={6}
                      className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all resize-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-white/5">
                <button 
                  type="submit"
                  className="px-10 py-5 bg-gold text-dark rounded-2xl font-bold hover:opacity-90 transition-all flex items-center gap-3 shadow-xl shadow-gold/10 cursor-pointer"
                >
                  <Save className="w-6 h-6" />
                  Save Profile Updates
                </button>
              </div>
            </form>
          </div>
        ) : activeTab === 'watermark' ? (
          <div className="max-w-5xl space-y-8" dir="rtl">
            <header className="pb-6 border-b border-white/5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-3xl sm:text-4xl font-serif text-white flex items-center gap-3">
                  <Shield className="w-8 h-8 text-gold" />
                  <span>التحكم في العلامة المائية (Watermark)</span>
                </h1>
                <p className="text-white/40 text-sm mt-2">
                  تحكم في نص وشفافية العلامة المائية المدمجة على جميع صور الحالات والبروفايل، أو قم بإزالتها بالكامل.
                </p>
              </div>
              <span
                className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                  cvData.watermarkEnabled !== false && (cvData.watermarkText ?? 'Dr sami ali').trim() !== ''
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-red-500/10 text-red-400 border-red-500/20'
                }`}
              >
                {cvData.watermarkEnabled !== false && (cvData.watermarkText ?? 'Dr sami ali').trim() !== ''
                  ? 'العلامة المائية مفعّلة'
                  : 'العلامة المائية مُزالة'}
              </span>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              {/* Controls Card */}
              <div className="bg-card border border-white/10 rounded-[2.5rem] p-8 space-y-6">
                {/* Enable / Disable Toggle */}
                <div className="flex items-center justify-between gap-4 p-5 rounded-2xl bg-dark/60 border border-white/10">
                  <div>
                    <div className="text-white font-bold text-base">حالة العلامة المائية</div>
                    <div className="text-white/40 text-xs mt-1">
                      {cvData.watermarkEnabled !== false
                        ? 'تظهر العلامة المائية على جميع صور الموقع'
                        : 'الصور معروضة بدون أي علامة مائية'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCvData((prev) => ({
                        ...prev,
                        watermarkEnabled: prev.watermarkEnabled === false,
                      }))
                    }
                    className={`relative w-16 h-9 rounded-full transition-colors cursor-pointer shrink-0 border ${
                      cvData.watermarkEnabled !== false
                        ? 'bg-gold border-gold'
                        : 'bg-white/10 border-white/15'
                    }`}
                    aria-label="تفعيل أو إيقاف العلامة المائية"
                  >
                    <span
                      className={`absolute top-1 w-7 h-7 rounded-full transition-all shadow-md ${
                        cvData.watermarkEnabled !== false
                          ? 'left-1 bg-dark'
                          : 'right-1 bg-white/60'
                      }`}
                    />
                  </button>
                </div>

                {/* Watermark Text Input */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-white/50">نص العلامة المائية</label>
                    <button
                      type="button"
                      onClick={() =>
                        setCvData((prev) => ({
                          ...prev,
                          watermarkEnabled: true,
                          watermarkText: 'Dr sami ali',
                        }))
                      }
                      className="text-[11px] font-bold text-gold hover:underline cursor-pointer"
                    >
                      استعادة: Dr sami ali
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    dir="ltr"
                    disabled={cvData.watermarkEnabled === false}
                    value={cvData.watermarkText ?? 'Dr sami ali'}
                    onChange={(e) =>
                      setCvData((prev) => ({
                        ...prev,
                        watermarkText: e.target.value,
                      }))
                    }
                    placeholder="Dr sami ali"
                    className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-base font-semibold disabled:opacity-40"
                  />
                  <p className="text-[11px] text-white/30">
                    اترك النص فارغاً أو أوقف التفعيل لإخفاء العلامة المائية.
                  </p>
                </div>

                {/* Watermark Opacity Slider */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-white/50">درجة الشفافية (الخفة / الوضوح)</label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gold">
                        {Math.round((cvData.watermarkOpacity ?? 0.16) * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCvData((prev) => ({
                            ...prev,
                            watermarkOpacity: 0.16,
                          }))
                        }
                        className="text-[11px] text-white/40 hover:text-gold cursor-pointer"
                      >
                        (خفيفة 16%)
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.01}
                    disabled={cvData.watermarkEnabled === false}
                    value={cvData.watermarkOpacity ?? 0.16}
                    onChange={(e) =>
                      setCvData((prev) => ({
                        ...prev,
                        watermarkOpacity: Number.parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#C5A059] cursor-pointer disabled:opacity-40"
                  />
                  <div className="flex justify-between text-[10px] text-white/30 font-semibold">
                    <span>خفيفة جداً (5%)</span>
                    <span>خفيفة افتراضياً (16%)</span>
                    <span>واضحة (60%)</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-4 border-t border-white/5 flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => handleSaveWatermark()}
                    className="flex-grow py-4 px-6 bg-gold text-dark rounded-2xl font-bold hover:opacity-95 transition-all flex items-center justify-center gap-2 shadow-xl shadow-gold/15 cursor-pointer"
                  >
                    <Save className="w-5 h-5" />
                    <span>حفظ وتطبيق على الموقع</span>
                  </button>

                  {cvData.watermarkEnabled !== false ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveWatermark(
                          { watermarkEnabled: false },
                          'تمت إزالة العلامة المائية عن جميع الصور وحفظ التغيير!'
                        )
                      }
                      className="py-4 px-5 bg-red-500/10 border border-red-500/25 text-red-400 hover:bg-red-500 hover:text-white rounded-2xl font-bold transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>إزالة العلامة المائية</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveWatermark(
                          {
                            watermarkEnabled: true,
                            watermarkText: (cvData.watermarkText ?? '').trim() || 'Dr sami ali',
                          },
                          'تم تفعيل العلامة المائية على جميع الصور وحفظ التغيير!'
                        )
                      }
                      className="py-4 px-5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500 hover:text-dark rounded-2xl font-bold transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
                    >
                      <Check className="w-4 h-4" />
                      <span>إعادة تفعيل العلامة</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview Card */}
              <div className="bg-card border border-white/10 rounded-[2.5rem] p-8 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-white">معاينة مباشرة على الصورة</h2>
                  <span className="text-[11px] text-white/40">تتحدث لحظياً</span>
                </div>
                <div className="aspect-[16/10] rounded-3xl overflow-hidden bg-dark border border-white/10">
                  <ProtectedImage
                    src={
                      cases[0]?.images?.[0] ||
                      cvData.profileImage ||
                      'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?auto=format&fit=crop&w=1200&q=80'
                    }
                    alt="Watermark Live Preview"
                    watermark={
                      cvData.watermarkEnabled === false
                        ? ''
                        : (cvData.watermarkText ?? 'Dr sami ali').trim()
                    }
                    watermarkOpacity={cvData.watermarkOpacity ?? 0.16}
                  />
                </div>
                <p className="text-xs text-white/40 leading-relaxed">
                  هذه المعاينة تطابق تماماً شكل الصور للزوار في معرض الحالات السريرية وصورة البروفايل. عند الضغط على «حفظ وتطبيق على الموقع» يتم حفظ الإعداد في قاعدة البيانات للجميع.
                </p>
              </div>
            </div>
          </div>
        ) : activeTab === 'analytics' ? (
          <div className="max-w-6xl space-y-8" dir="rtl">
            <header className="pb-6 border-b border-white/5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-3xl sm:text-4xl font-serif text-white flex items-center gap-3">
                  <BarChart3 className="w-8 h-8 text-gold" />
                  <span>زيارات الموقع اليوم والساعة بالظبط</span>
                </h1>
                <p className="text-white/40 text-sm mt-2">
                  متابعة حية لعدد زيارات الموقع اليوم، وأوقات الذروة بالساعة، والتوقيت الدقيق لكل زيارة ({visitsData?.timeZone || 'توقيتك المحلي'}).
                </p>
              </div>
              <button
                type="button"
                onClick={loadVisitsAnalytics}
                disabled={visitsLoading}
                className="px-5 py-3 bg-white/5 border border-white/15 text-white rounded-2xl font-bold hover:border-gold hover:text-gold transition-all flex items-center gap-2 cursor-pointer text-sm disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${visitsLoading ? 'animate-spin' : ''}`} />
                <span>{visitsLoading ? 'جاري التحديث...' : 'تحديث الإحصائيات'}</span>
              </button>
            </header>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-card border border-gold/25 rounded-3xl p-6 space-y-2">
                <div className="text-xs font-bold text-white/40">عدد زيارات اليوم</div>
                <div className="text-4xl font-serif font-bold text-gold">
                  {visitsData?.todayCount ?? 0}
                </div>
                <div className="text-[11px] text-white/35">
                  تاريخ اليوم: {visitsData?.dateKey || '—'}
                </div>
              </div>

              <div className="bg-card border border-white/10 rounded-3xl p-6 space-y-2">
                <div className="text-xs font-bold text-white/40">أكثر ساعة زيارة اليوم</div>
                <div className="text-lg font-bold text-white leading-snug">
                  {visitsData?.peakHour ? visitsData.peakHour.label : 'لا توجد زيارات بعد'}
                </div>
                <div className="text-[11px] text-gold font-semibold">
                  {visitsData?.peakHour ? `${visitsData.peakHour.count} زيارة في هذه الساعة` : 'في انتظار أول زيارة اليوم'}
                </div>
              </div>

              <div className="bg-card border border-white/10 rounded-3xl p-6 space-y-2">
                <div className="text-xs font-bold text-white/40">آخر زيارة اليوم (بالثانية)</div>
                <div className="text-xl font-bold text-white font-mono">
                  {visitsData?.recentToday?.[0]?.timeFormatted || '—'}
                </div>
                <div className="text-[11px] text-white/40">
                  {visitsData?.recentToday?.[0]
                    ? `عبر ${visitsData.recentToday[0].device === 'mobile' ? 'هاتف محمول' : 'كمبيوتر'}`
                    : 'لم تسجل زيارات اليوم بعد'}
                </div>
              </div>

              <div className="bg-card border border-white/10 rounded-3xl p-6 space-y-2">
                <div className="text-xs font-bold text-white/40">إجمالي الزيارات الكلي</div>
                <div className="text-4xl font-serif font-bold text-white">
                  {visitsData?.totalCount ?? 0}
                </div>
                <div className="text-[11px] text-white/35">
                  منذ تفعيل عداد الزيارات
                </div>
              </div>
            </div>

            {/* 24-Hour Distribution Chart */}
            <div className="bg-card border border-white/10 rounded-[2.5rem] p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">التوزيع بالساعة على مدار اليوم (24 ساعة)</h2>
                  <p className="text-xs text-white/40 mt-1">
                    كل عمود يمثل ساعة كاملة من اليوم بتوقيتك المحلي ({visitsData?.timeZone || 'Africa/Cairo'}).
                  </p>
                </div>
              </div>

              {(() => {
                const buckets = visitsData?.hourlyCounts || Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, label: `${hour}:00` }));
                const maxVal = Math.max(1, ...buckets.map((b) => b.count));
                return (
                  <div className="space-y-4">
                    <div className="grid grid-cols-12 sm:grid-cols-24 gap-1.5 items-end h-44 pt-6 px-2 bg-dark/50 rounded-2xl border border-white/5 pb-3" dir="ltr">
                      {buckets.map((b) => {
                        const heightPct = b.count > 0 ? Math.max(14, Math.round((b.count / maxVal) * 100)) : 4;
                        const isPeak = visitsData?.peakHour?.hour === b.hour && b.count > 0;
                        const shortLabel = b.hour === 0 ? '12a' : b.hour === 12 ? '12p' : b.hour > 12 ? `${b.hour - 12}p` : `${b.hour}a`;
                        return (
                          <div
                            key={b.hour}
                            title={`${b.label}: ${b.count} زيارة`}
                            className="flex flex-col items-center justify-end h-full gap-1.5 group"
                          >
                            <span className={`text-[10px] font-bold ${b.count > 0 ? 'text-gold' : 'text-transparent'}`}>
                              {b.count}
                            </span>
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition-all ${
                                isPeak
                                  ? 'bg-gold shadow-[0_0_16px_rgba(197,160,89,0.5)]'
                                  : b.count > 0
                                    ? 'bg-gold/65 group-hover:bg-gold'
                                    : 'bg-white/10'
                              }`}
                            />
                            <span className="text-[9px] text-white/35 font-mono">{shortLabel}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Active Hours Summary Chips */}
                    <div className="flex flex-wrap gap-2.5">
                      {buckets.filter((b) => b.count > 0).length > 0 ? (
                        buckets
                          .filter((b) => b.count > 0)
                          .map((b) => (
                            <div
                              key={`chip-${b.hour}`}
                              className="px-4 py-2 rounded-xl bg-dark/70 border border-gold/25 text-xs font-bold flex items-center gap-2"
                            >
                              <Clock className="w-3.5 h-3.5 text-gold" />
                              <span className="text-white">{b.label}</span>
                              <span className="px-2 py-0.5 rounded-full bg-gold/15 text-gold">
                                {b.count} {b.count === 1 ? 'زيارة' : 'زيارات'}
                              </span>
                            </div>
                          ))
                      ) : (
                        <div className="text-xs text-white/35">
                          لم يتم تسجيل زيارات في أي ساعة من اليوم حتى الآن.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Exact Minute/Second Visit Log Today */}
            <div className="bg-card border border-white/10 rounded-[2.5rem] p-8 space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="text-xl font-bold text-white">سجل توقيت الزيارات اليوم بالظبط</h2>
                  <p className="text-xs text-white/40 mt-1">
                    يعرض الساعة والدقيقة والثانية لكل زيارة اليوم (لا يتم احتساب دخولك كأدمن).
                  </p>
                </div>
                <span className="text-xs text-gold font-bold">
                  أحدث {visitsData?.recentToday?.length ?? 0} زيارة اليوم
                </span>
              </div>

              {visitsData && visitsData.recentToday.length > 0 ? (
                <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
                  {visitsData.recentToday.map((v, idx) => (
                    <div
                      key={`${v.timestamp}-${idx}`}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 rounded-2xl bg-dark/60 border border-white/5 hover:border-gold/25 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gold/10 border border-gold/20 flex items-center justify-center text-gold shrink-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-white font-bold text-sm font-mono">{v.timeFormatted}</div>
                          <div className="text-[11px] text-white/40">ضمن الفترة: {v.hourLabel}</div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white/70 font-semibold">
                        {v.device === 'mobile' ? (
                          <>
                            <Smartphone className="w-3.5 h-3.5 text-gold" />
                            <span>موبايل</span>
                          </>
                        ) : (
                          <>
                            <Monitor className="w-3.5 h-3.5 text-gold" />
                            <span>كمبيوتر</span>
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 bg-dark/40 rounded-2xl border border-dashed border-white/10 text-white/35 text-sm">
                  لا توجد زيارات مسجلة اليوم بعد. عند فتح أي زائر للموقع سيظهر هنا فوراً بالتوقيت الدقيق.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl space-y-8" dir="rtl">
            <header className="pb-6 border-b border-white/5">
              <h1 className="text-3xl sm:text-4xl font-serif text-white flex items-center gap-3">
                <Database className="w-8 h-8 text-gold" />
                <span>قاعدة بيانات MongoDB</span>
              </h1>
              <p className="text-white/40 text-sm mt-2">
                حالة الاتصال المباشر بقاعدة بيانات MongoDB التي تخزن الحالات السريرية والسيرة الذاتية.
              </p>
            </header>

            <div className="bg-card border border-white/10 rounded-3xl p-8 space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-4 pb-6 border-b border-white/5">
                <div>
                  <div className="text-xs text-white/40 font-bold mb-1">حالة الاتصال بقاعدة البيانات</div>
                  <div className="text-xl font-bold text-white">
                    {adminStatus?.mongoConnected
                      ? `متصل بنجاح بـ MongoDB (${adminStatus.database || 'sami_portfolio'})`
                      : adminStatus?.mongoConfigured
                        ? 'تمت إضافة الرابط ولكن تعذر الاتصال بـ MongoDB'
                        : 'في انتظار إضافة رابط الاتصال MONGODB_URI في إعدادات Secrets أو Environment Variables'}
                  </div>
                  {adminStatus?.mongoConnected && (
                    <div className="text-xs text-gold mt-2 font-semibold">
                      الحالات المحفوظة في MongoDB: {adminStatus.mongoCasesCount ?? 0} | السيرة الذاتية: {adminStatus.mongoHasProfile ? 'مفعّلة ✓' : 'غير محفوظة بعد'}
                    </div>
                  )}
                </div>
                <span
                  className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                    adminStatus?.mongoConnected
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-gold/10 text-gold border-gold/20'
                  }`}
                >
                  {adminStatus?.mongoConnected ? 'متصل' : 'غير متصل'}
                </span>
              </div>

              {(adminStatus?.mongoError || apiReachError) && !adminStatus?.mongoConnected && (
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-300 text-sm leading-relaxed flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-400" />
                  <span>{adminStatus?.mongoError || apiReachError}</span>
                </div>
              )}

              <div className="space-y-3 text-sm text-white/60 leading-relaxed">
                <p>1. تأكد من إضافة متغير <code className="text-gold font-mono">MONGODB_URI</code> في إعدادات AI Studio Secrets، وكذلك داخل <strong className="text-white">Environment Variables</strong> في منصة النشر الخارجية (مثل Vercel أو Render) عند النشر من GitHub.</p>
                <p>2. في MongoDB Atlas تأكد من السماح بالاتصال من <strong className="text-white">Network Access (<code className="text-gold font-mono">0.0.0.0/0</code>)</strong>.</p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const refreshed = await fetchAdminStatus(true);
                      setApiReachError(null);
                      setAdminStatus(refreshed);
                      if (refreshed.mongoConnected) {
                        triggerSaveNotice('تم الاتصال بـ MongoDB بنجاح!');
                      }
                    } catch (err) {
                      setApiReachError(err instanceof Error ? err.message : 'تعذر الوصول إلى خادم الـ API');
                    }
                  }}
                  className="px-6 py-4 bg-white/5 border border-white/15 text-white rounded-2xl font-bold hover:border-gold hover:text-gold transition-all flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إعادة فحص الاتصال</span>
                </button>
              </div>
            </div>

            {/* Full Backup & Database-free Mode Card */}
            <div className="bg-card border border-gold/25 rounded-3xl p-8 space-y-6">
              <div>
                <h2 className="text-2xl font-serif text-white flex items-center gap-3">
                  <Download className="w-6 h-6 text-gold" />
                  <span>النسخة الاحتياطية والتشغيل بدون قاعدة بيانات</span>
                </h2>
                <p className="text-white/50 text-sm mt-2 leading-relaxed">
                  حمّل جميع الحالات السريرية بكل صورها مع السيرة الذاتية وإعدادات العلامة المائية في ملف <code className="text-gold font-mono">portfolio-data.json</code> واحد.
                </p>
              </div>

              {backupProgress && (
                <div className="p-4 rounded-2xl bg-gold/10 border border-gold/30 text-gold text-sm font-bold">
                  {backupProgress}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={handleExportBackup}
                  className="px-6 py-4 bg-gold text-dark rounded-2xl font-bold hover:opacity-95 transition-all flex items-center gap-2.5 shadow-xl shadow-gold/15 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-5 h-5" />
                  <span>{backupBusy ? 'جاري التحميل...' : 'تحميل كل الحالات والصور (JSON)'}</span>
                </button>

                <label className={`px-6 py-4 bg-white/5 border border-white/15 text-white hover:border-gold hover:text-gold rounded-2xl font-bold transition-all flex items-center gap-2.5 ${backupBusy ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
                  <Upload className="w-5 h-5 text-gold" />
                  <span>رفع / استعادة ملف الحالات (JSON)</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    disabled={backupBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleImportBackup(file);
                    }}
                  />
                </label>
              </div>

              <div className="p-4 rounded-2xl bg-dark/60 border border-white/10 text-xs text-white/55 space-y-2 leading-relaxed">
                <p><strong className="text-gold">1. لإعادة الرفع لاحقاً:</strong> اضغط «رفع / استعادة ملف الحالات» واختر نفس الملف وسيتم استرجاع جميع الحالات والصور فوراً (سواء مع قاعدة بيانات أو في المتصفح بدون قاعدة بيانات).</p>
                <p><strong className="text-gold">2. لتشغيل الموقع لجميع الزوار بدون قاعدة بيانات نهائياً:</strong> ضع الملف المحمّل باسم <code className="text-gold font-mono">portfolio-data.json</code> داخل مجلد <code className="text-gold font-mono">public/</code> في المشروع، وسيقرأ الموقع جميع حالاتك وصورك منه تلقائياً بدون أي قاعدة بيانات.</p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Experience Add/Edit Modal */}
      {editingExp.isOpen && (
        <div className="fixed inset-0 z-[350] bg-dark/95 backdrop-blur-md flex items-center justify-center p-6" dir="ltr">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-surface border border-white/10 rounded-[2.5rem] w-full max-w-xl p-8 relative shadow-2xl"
          >
            <button
              onClick={() => setEditingExp({ isOpen: false, index: null, data: { role: '', clinic: '', period: '', description: '' } })}
              className="absolute top-6 right-6 text-white/40 hover:text-white cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            <h2 className="text-2xl font-serif text-white mb-6 flex items-center gap-2">
              <Briefcase className="w-6 h-6 text-gold" />
              <span>{editingExp.index === -1 || editingExp.index === null ? 'Add Clinical Experience' : 'Edit Clinical Experience'}</span>
            </h2>

            <form onSubmit={handleSaveExperience} className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Role / Position (المسمى الوظيفي)</label>
                <input
                  required
                  value={editingExp.data.role}
                  onChange={(e) => setEditingExp({
                    ...editingExp,
                    data: { ...editingExp.data, role: e.target.value }
                  })}
                  placeholder="e.g. First Operator, Resident Dentist..."
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Clinic / Hospital (المركز أو العيادة)</label>
                  <input
                    required
                    value={editingExp.data.clinic}
                    onChange={(e) => setEditingExp({
                      ...editingExp,
                      data: { ...editingExp.data, clinic: e.target.value }
                    })}
                    placeholder="e.g. Shenawi Dental Clinic"
                    className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Period / Duration (الفترة الزمنية)</label>
                  <input
                    required
                    value={editingExp.data.period}
                    onChange={(e) => setEditingExp({
                      ...editingExp,
                      data: { ...editingExp.data, period: e.target.value }
                    })}
                    placeholder="e.g. Present, 2024 - Present, 6 Months"
                    className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Clinical Description (تفاصيل العمل السريري)</label>
                <textarea
                  rows={4}
                  value={editingExp.data.description}
                  onChange={(e) => setEditingExp({
                    ...editingExp,
                    data: { ...editingExp.data, description: e.target.value }
                  })}
                  placeholder="Describe key responsibilities, procedures handled, patient care..."
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm resize-none"
                />
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="submit"
                  className="flex-grow py-4 bg-gold text-dark font-bold rounded-2xl hover:opacity-95 transition-all text-sm cursor-pointer shadow-lg shadow-gold/10"
                >
                  حفظ الخبرة / Save Experience
                </button>
                <button
                  type="button"
                  onClick={() => setEditingExp({ isOpen: false, index: null, data: { role: '', clinic: '', period: '', description: '' } })}
                  className="px-6 py-4 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white font-bold rounded-2xl transition-all text-sm cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Education Add/Edit Modal */}
      {editingEdu.isOpen && (
        <div className="fixed inset-0 z-[350] bg-dark/95 backdrop-blur-md flex items-center justify-center p-6" dir="ltr">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-surface border border-white/10 rounded-[2.5rem] w-full max-w-xl p-8 relative shadow-2xl"
          >
            <button
              onClick={() => setEditingEdu({ isOpen: false, index: null, data: { degree: '', institution: '', year: '' } })}
              className="absolute top-6 right-6 text-white/40 hover:text-white cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            <h2 className="text-2xl font-serif text-white mb-6 flex items-center gap-2">
              <GraduationCap className="w-6 h-6 text-gold" />
              <span>{editingEdu.index === -1 || editingEdu.index === null ? 'Add Education' : 'Edit Education'}</span>
            </h2>

            <form onSubmit={handleSaveEducation} className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Degree / Qualification (المؤهل الأكاديمي)</label>
                <input
                  required
                  value={editingEdu.data.degree}
                  onChange={(e) => setEditingEdu({
                    ...editingEdu,
                    data: { ...editingEdu.data, degree: e.target.value }
                  })}
                  placeholder="e.g. Bachelor of Oral and Dental Medicine"
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Institution / University (الجامعة أو الكلية)</label>
                <input
                  required
                  value={editingEdu.data.institution}
                  onChange={(e) => setEditingEdu({
                    ...editingEdu,
                    data: { ...editingEdu.data, institution: e.target.value }
                  })}
                  placeholder="e.g. Delta University"
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Year / Period (سنة التخرج أو الفترة)</label>
                <input
                  required
                  value={editingEdu.data.year}
                  onChange={(e) => setEditingEdu({
                    ...editingEdu,
                    data: { ...editingEdu.data, year: e.target.value }
                  })}
                  placeholder="e.g. 2019 - 2024"
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="submit"
                  className="flex-grow py-4 bg-gold text-dark font-bold rounded-2xl hover:opacity-95 transition-all text-sm cursor-pointer shadow-lg shadow-gold/10"
                >
                  حفظ المؤهل / Save Education
                </button>
                <button
                  type="button"
                  onClick={() => setEditingEdu({ isOpen: false, index: null, data: { degree: '', institution: '', year: '' } })}
                  className="px-6 py-4 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white font-bold rounded-2xl transition-all text-sm cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Certification Add/Edit Modal */}
      {editingCourse.isOpen && (
        <div className="fixed inset-0 z-[350] bg-dark/95 backdrop-blur-md flex items-center justify-center p-6" dir="ltr">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-surface border border-white/10 rounded-[2.5rem] w-full max-w-xl p-8 relative shadow-2xl"
          >
            <button
              onClick={() => setEditingCourse({ isOpen: false, index: null, data: { name: '', details: '' } })}
              className="absolute top-6 right-6 text-white/40 hover:text-white cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            <h2 className="text-2xl font-serif text-white mb-6 flex items-center gap-2">
              <Award className="w-6 h-6 text-gold" />
              <span>{editingCourse.index === -1 || editingCourse.index === null ? 'Add Certification' : 'Edit Certification'}</span>
            </h2>

            <form onSubmit={handleSaveCourse} className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Certification / Program Name (اسم الشهادة أو الدورة)</label>
                <input
                  required
                  value={editingCourse.data.name}
                  onChange={(e) => setEditingCourse({
                    ...editingCourse,
                    data: { ...editingCourse.data, name: e.target.value }
                  })}
                  placeholder="e.g. Mastering Basic & Advanced Endodontics Program"
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider">Details / Credit Hours (التفاصيل أو ساعات الاعتماد)</label>
                <input
                  required
                  value={editingCourse.data.details}
                  onChange={(e) => setEditingCourse({
                    ...editingCourse,
                    data: { ...editingCourse.data, details: e.target.value }
                  })}
                  placeholder="e.g. 60 Credit Hours / Digital Workflow"
                  className="w-full bg-dark/60 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all outline-none text-sm"
                />
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="submit"
                  className="flex-grow py-4 bg-gold text-dark font-bold rounded-2xl hover:opacity-95 transition-all text-sm cursor-pointer shadow-lg shadow-gold/10"
                >
                  حفظ الشهادة / Save Certification
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCourse({ isOpen: false, index: null, data: { name: '', details: '' } })}
                  className="px-6 py-4 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white font-bold rounded-2xl transition-all text-sm cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Editor Modal */}
      {isAdding && (
        <div className="fixed inset-0 z-[300] bg-dark/95 backdrop-blur-md flex items-center justify-center p-8">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-surface border border-white/10 rounded-[3rem] w-full max-w-2xl p-12 relative"
          >
            <button 
              onClick={() => setIsAdding(false)}
              className="absolute top-8 right-8 text-white/40 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>

            <h2 className="text-3xl font-serif text-white mb-8">
              {editingCase ? 'Edit Case' : 'Add New Case'}
            </h2>

            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Case Title</label>
                  <input 
                    required
                    value={formData.title}
                    onChange={e => setFormData({...formData, title: e.target.value})}
                    type="text" 
                    placeholder="e.g., Anterior Veneer Esthetics"
                    className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Category</label>
                  <select 
                    value={formData.category}
                    onChange={e => setFormData({...formData, category: e.target.value as any})}
                    className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all appearance-none outline-none"
                  >
                    {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-white/30 uppercase tracking-widest">Case Description</label>
                <textarea 
                  required
                  value={formData.description}
                  onChange={e => setFormData({...formData, description: e.target.value})}
                  rows={3}
                  className="w-full bg-dark/50 border border-white/10 rounded-2xl p-4 text-white focus:border-gold transition-all resize-none"
                />
              </div>

              <div className="space-y-6">
                <div className="flex justify-between items-center">
                   <label className="text-xs font-bold text-white/30 uppercase tracking-widest italic">Case Images (Up to 30)</label>
                   <span className="text-xs text-gold">{formData.images.length} / 30</span>
                </div>
                
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-4">
                  <AnimatePresence>
                    {formData.images.map((img, idx) => (
                      <motion.div 
                        key={idx}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        className="relative aspect-square bg-dark/50 rounded-2xl overflow-hidden group border border-white/5 shadow-lg"
                      >
                        <img src={img} className="w-full h-full object-cover" alt={`Preview ${idx + 1}`} />
                        <button 
                          type="button"
                          onClick={() => {
                            const newImages = [...formData.images];
                            newImages.splice(idx, 1);
                            setFormData({...formData, images: newImages});
                          }}
                          className="absolute inset-0 bg-red-500/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                        >
                          <Trash2 className="w-6 h-6" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  
                  {formData.images.length < 30 && (
                    <label className="aspect-square bg-dark/50 border-2 border-dashed border-white/10 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:border-gold/50 transition-all">
                      <Plus className="w-8 h-8 text-white/20 mb-1" />
                      <span className="text-[10px] text-white/30">Add Images</span>
                      <input 
                        type="file" 
                        multiple
                        accept="image/*,.heic,.heif"
                        className="hidden"
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []);
                          const remaining = 30 - formData.images.length;
                          const toProcess = files.slice(0, remaining);
                          
                          if (toProcess.length === 0) return;

                          const processFile = async (file: File): Promise<string> => {
                            let fileToRead = file;
                            
                            // Handle HEIC conversion
                            if (file.name.toLowerCase().endsWith('.heic') || file.name.toLowerCase().endsWith('.heif') || file.type === 'image/heic' || file.type === 'image/heif') {
                              try {
                                const blob = await heic2any({
                                  blob: file,
                                  toType: 'image/jpeg',
                                  quality: 0.8
                                });
                                const convertedBlob = Array.isArray(blob) ? blob[0] : blob;
                                fileToRead = new File([convertedBlob], file.name.replace(/\.(heic|heif)$/i, '.jpg'), { type: 'image/jpeg' });
                              } catch (err) {
                                console.error("HEIC conversion failed:", err);
                                // Continue with original file if conversion fails, though it might fail later
                              }
                            }

                            return new Promise((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = async () => {
                                try {
                                  const result = reader.result as string;
                                  const compressed = await compressImage(result);
                                  resolve(compressed);
                                } catch (err) {
                                  reject(err);
                                }
                              };
                              reader.onerror = reject;
                              reader.readAsDataURL(fileToRead);
                            });
                          };

                          try {
                            const newImages = await Promise.all(toProcess.map(processFile));
                            setFormData(prev => ({
                              ...prev,
                              images: [...prev.images, ...newImages].slice(0, 30)
                            }));
                          } catch (err) {
                            console.error("Error processing images:", err);
                            alert("Some images could not be processed.");
                          }
                          
                          // Reset input value to allow re-selecting same files
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              <button 
                type="submit"
                disabled={formData.images.length === 0}
                className="w-full bg-gold text-dark py-5 rounded-2xl font-bold flex items-center justify-center gap-3 hover:opacity-90 shadow-xl shadow-gold/20 disabled:opacity-50 disabled:cursor-not-allowed text-lg"
              >
                <Save className="w-6 h-6" />
                Save Case to Gallery
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
