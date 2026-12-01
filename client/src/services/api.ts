import { DEFAULT_SETTINGS, type GameSettings, type UserProfile } from '@backrooms/shared';

const SETTINGS_KEY = 'backrooms_uz_settings_v1';
const TOKEN_KEY = 'backrooms_uz_token_v1';

function apiBase(): string {
  const custom = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL;
  if (custom) return `${custom.replace(/\/$/, '')}/api`;
  if (window.location.port === '5173') return '/api';
  return `${window.location.origin}/api`;
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function getSavedToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiRegister(
  username: string,
  displayName: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${apiBase()}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, displayName, password }),
  });
  const data = (await res.json()) as { token?: string; user?: UserProfile; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Ro\'yxatdan o\'tish amalga oshmadi.');
  }
  return { token: data.token, user: data.user };
}

export async function apiLogin(
  username: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${apiBase()}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as { token?: string; user?: UserProfile; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Kirish amalga oshmadi.');
  }
  return { token: data.token, user: data.user };
}

export async function apiGetMe(token: string): Promise<UserProfile | null> {
  try {
    const res = await fetch(`${apiBase()}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: UserProfile };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function apiRecordMatch(
  token: string,
  levelId: string,
  escaped: boolean,
  durationSeconds: number,
  revives = 0
): Promise<UserProfile | null> {
  try {
    const res = await fetch(`${apiBase()}/matches/record`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ levelId, escaped, durationSeconds, revives }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: UserProfile };
    return data.user ?? null;
  } catch {
    return null;
  }
}
