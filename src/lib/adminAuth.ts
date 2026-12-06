// Client-side static admin session & salted SHA-256 passcode verifier (no backend database)
const LEGACY_STATIC_AUTH_KEY = 'sami_static_admin_auth_v1';

const CONFIGURED_ADMIN_AUTH = {
  salt: 'c35cf7f80fe2005c0e3cd8847752bb05',
  sha256: '4b6cfaac1fa140853c30dd4140fa4ebf9e25a5e0c3b3c688e7dc394102206208',
  fallback: '3276893bba1edab9',
};

let adminSessionActive = false;

export interface AdminStatus {
  staticMode: true;
  configured: boolean;
}

function normalizePasscode(val: string): string {
  return val
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
}

async function computeHashes(
  passcode: string,
  salt: string
): Promise<{ sha256: string | null; fallback: string }> {
  const input = `${salt}:${passcode}`;

  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  const fallback = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;

  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return { sha256, fallback };
  }

  return { sha256: null, fallback };
}

export function getAdminToken(): string | null {
  return adminSessionActive ? 'static-session' : null;
}

export function clearLegacyAuthStorage(): void {
  try {
    localStorage.removeItem('sami_admin_auth');
    sessionStorage.removeItem('sami_admin_auth');
    localStorage.removeItem(LEGACY_STATIC_AUTH_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function fetchAdminStatus(): Promise<AdminStatus> {
  return {
    staticMode: true,
    configured: true,
  };
}

export async function claimAdminPasscode(passcode: string): Promise<string> {
  return loginAdminPasscode(passcode);
}

export async function loginAdminPasscode(passcode: string): Promise<string> {
  const clean = normalizePasscode(passcode);
  const { sha256, fallback } = await computeHashes(clean, CONFIGURED_ADMIN_AUTH.salt);
  const matched =
    sha256 !== null
      ? sha256 === CONFIGURED_ADMIN_AUTH.sha256
      : fallback === CONFIGURED_ADMIN_AUTH.fallback;

  if (!matched) {
    throw new Error('Invalid passcode');
  }
  adminSessionActive = true;
  return 'static-session';
}

export function logoutAdminSession(): void {
  adminSessionActive = false;
  clearLegacyAuthStorage();
}
