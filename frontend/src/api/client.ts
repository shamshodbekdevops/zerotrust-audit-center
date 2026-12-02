const TOKEN_STORAGE_KEY = 'zt_audit_access_token';
const USER_STORAGE_KEY = 'zt_audit_user';
const SESSION_STORAGE_KEY = 'zt_audit_session_id';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAuth(token: string, user: unknown, sessionId?: string | null) {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  if (sessionId) {
    sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  }
}

export function clearStoredAuth() {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(USER_STORAGE_KEY);
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

export function getStoredUser<T>(): T | null {
  const raw = sessionStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const resp = await fetch(path, {
    ...options,
    headers,
  });

  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const body = await resp.json();
      detail = body.detail || body.reason || detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }

  return (await resp.json()) as T;
}
