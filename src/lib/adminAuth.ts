// In-memory Bearer token store (never persisted to localStorage or sessionStorage)
let adminBearerToken: string | null = null;

export interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  configured: boolean;
  mongoConfigured: boolean;
  mongoConnected: boolean;
  mongoError?: string | null;
  database: string | null;
  mongoCasesCount?: number;
  mongoHasProfile?: boolean;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export function setAdminToken(token: string | null): void {
  adminBearerToken = token;
}

export function clearLegacyAuthStorage(): void {
  try {
    localStorage.removeItem('sami_admin_auth');
    sessionStorage.removeItem('sami_admin_auth');
  } catch {
    // Ignore storage errors
  }
}

export function getAdminAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (adminBearerToken) {
    headers['Authorization'] = `Bearer ${adminBearerToken}`;
  }
  return headers;
}

export async function fetchAdminStatus(retry = false): Promise<AdminStatus> {
  const url = retry ? '/api/admin/status?retry=1' : '/api/admin/status';
  const res = await fetch(url, { cache: 'no-store' });
  const text = await res.text();
  let parsed: AdminStatus | null = null;
  try {
    parsed = JSON.parse(text) as AdminStatus;
  } catch {
    parsed = null;
  }
  if (!res.ok || !parsed || typeof parsed.mongoConnected !== 'boolean') {
    throw new Error(`API status error (${res.status})`);
  }
  return parsed;
}

export async function claimAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const text = await res.text();
  let data: { token?: string; error?: string } = {};
  try {
    data = JSON.parse(text) as { token?: string; error?: string };
  } catch {
    // Non-JSON response
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || `Failed to set admin password (${res.status})`);
  }
  adminBearerToken = data.token;
  return data.token;
}

export async function loginAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const text = await res.text();
  let data: { token?: string; error?: string; needsClaim?: boolean } = {};
  try {
    data = JSON.parse(text) as { token?: string; error?: string; needsClaim?: boolean };
  } catch {
    // Non-JSON response
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || `Invalid password (${res.status})`);
  }
  adminBearerToken = data.token;
  return data.token;
}

export function logoutAdminSession(): void {
  adminBearerToken = null;
  clearLegacyAuthStorage();
}
