// Client-side static admin session & salted SHA-256 passcode verifier (no backend database)
const STATIC_ADMIN_AUTH_KEY = 'sami_static_admin_auth_v1';

let adminSessionActive = false;

export interface AdminStatus {
  staticMode: true;
  configured: boolean;
}

interface StoredStaticAuth {
  salt: string;
  hash: string;
  claimedAt: number;
}

function normalizePasscode(val: string): string {
  return val
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
}

function generateSalt(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function hashPasscode(passcode: string, salt: string): Promise<string> {
  const input = `${salt}:${passcode}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback if WebCrypto subtle is unavailable in insecure HTTP context
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function readStoredStaticAuth(): StoredStaticAuth | null {
  try {
    const raw = localStorage.getItem(STATIC_ADMIN_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredStaticAuth;
    if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function getAdminToken(): string | null {
  return adminSessionActive ? 'static-session' : null;
}

export function clearLegacyAuthStorage(): void {
  try {
    localStorage.removeItem('sami_admin_auth');
    sessionStorage.removeItem('sami_admin_auth');
  } catch {
    // Ignore storage errors
  }
}

export async function fetchAdminStatus(): Promise<AdminStatus> {
  return {
    staticMode: true,
    configured: Boolean(readStoredStaticAuth()),
  };
}

export async function claimAdminPasscode(passcode: string): Promise<string> {
  const clean = normalizePasscode(passcode);
  if (clean.length < 6 || clean.length > 128) {
    throw new Error('Passcode must be between 6 and 128 characters.');
  }
  const salt = generateSalt();
  const hash = await hashPasscode(clean, salt);
  const record: StoredStaticAuth = {
    salt,
    hash,
    claimedAt: Date.now(),
  };
  localStorage.setItem(STATIC_ADMIN_AUTH_KEY, JSON.stringify(record));
  adminSessionActive = true;
  return 'static-session';
}

export async function loginAdminPasscode(passcode: string): Promise<string> {
  const clean = normalizePasscode(passcode);
  const stored = readStoredStaticAuth();
  if (!stored) {
    throw new Error('Admin passcode not yet configured');
  }
  const attemptHash = await hashPasscode(clean, stored.salt);
  if (attemptHash !== stored.hash) {
    throw new Error('Invalid passcode');
  }
  adminSessionActive = true;
  return 'static-session';
}

export function logoutAdminSession(): void {
  adminSessionActive = false;
  clearLegacyAuthStorage();
}
