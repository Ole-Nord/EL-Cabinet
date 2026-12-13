import { AuthRequiredError } from './driveApi';

// Google Identity Services, token model (A3): an access token lives about an
// hour and there is no refresh token. Before expiry we ask GIS again without a
// prompt; if that fails the UI shows "Sign in again". Work goes on locally.

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const TOKEN_KEY = 'pd.googleToken';
const REFRESH_MARGIN_MS = 5 * 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
}
interface TokenClient {
  callback: (r: TokenResponse) => void;
  error_callback?: (e: { type: string }) => void;
  requestAccessToken(overrides?: { prompt?: string }): void;
}
interface GoogleAccounts {
  oauth2: {
    initTokenClient(cfg: {
      client_id: string;
      scope: string;
      callback: (r: TokenResponse) => void;
      error_callback?: (e: { type: string }) => void;
    }): TokenClient;
    revoke(token: string, done?: () => void): void;
  };
}
declare global {
  interface Window {
    google?: { accounts: GoogleAccounts };
  }
}

export type AuthStatus = 'unconfigured' | 'signedOut' | 'signingIn' | 'signedIn' | 'expired';

interface StoredToken {
  token: string;
  expiresAt: number;
}

let gisPromise: Promise<GoogleAccounts> | undefined;
function loadGis(): Promise<GoogleAccounts> {
  gisPromise ??= new Promise<GoogleAccounts>((resolve, reject) => {
    if (window.google?.accounts) return resolve(window.google.accounts);
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (window.google?.accounts ? resolve(window.google.accounts) : reject(new Error('GIS not available')));
    s.onerror = () => {
      gisPromise = undefined;
      reject(new Error('Cannot load Google sign-in (offline?)'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

export class GoogleAuth {
  status: AuthStatus;
  private stored: StoredToken | null = null;
  private client?: TokenClient;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<(s: AuthStatus) => void>();

  constructor(private clientId: string) {
    this.status = clientId ? 'signedOut' : 'unconfigured';
    if (!clientId) return;
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      if (raw) this.stored = JSON.parse(raw) as StoredToken;
    } catch {
      this.stored = null;
    }
    if (this.stored && this.stored.expiresAt > Date.now() + 60_000) {
      this.status = 'signedIn';
      this.scheduleRefresh();
    } else if (this.stored) {
      this.status = 'expired';
    }
  }

  onChange(fn: (s: AuthStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(status: AuthStatus) {
    this.status = status;
    for (const fn of this.listeners) fn(status);
  }

  private async tokenClient(): Promise<TokenClient> {
    if (this.client) return this.client;
    const gis = await loadGis();
    this.client = gis.oauth2.initTokenClient({ client_id: this.clientId, scope: DRIVE_SCOPE, callback: () => {} });
    return this.client;
  }

  /** One GIS token request. `prompt: ''` = no consent screen if already granted. */
  private async request(prompt: '' | 'consent' | 'select_account'): Promise<void> {
    const client = await this.tokenClient();
    await new Promise<void>((resolve, reject) => {
      client.callback = (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error ?? 'no token'));
        const seconds = Number(r.expires_in ?? 3600);
        this.stored = { token: r.access_token, expiresAt: Date.now() + seconds * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(this.stored));
        resolve();
      };
      client.error_callback = (e) => reject(new Error(e.type));
      client.requestAccessToken({ prompt });
    });
    this.set('signedIn');
    this.scheduleRefresh();
  }

  /** Must be called from a click (GIS opens a popup). */
  async signIn(): Promise<void> {
    if (!this.clientId) return;
    const wasExpired = this.status === 'expired';
    this.set('signingIn');
    try {
      await this.request(wasExpired ? '' : 'select_account');
    } catch (e) {
      this.set(wasExpired ? 'expired' : 'signedOut');
      throw e;
    }
  }

  private scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    if (!this.stored) return;
    const delay = Math.max(0, this.stored.expiresAt - Date.now() - REFRESH_MARGIN_MS);
    this.refreshTimer = setTimeout(() => void this.silentRefresh(), delay);
  }

  /** Quiet token renewal; on failure the user sees "Sign in again". */
  async silentRefresh(): Promise<boolean> {
    try {
      await this.request('');
      return true;
    } catch {
      this.markExpired();
      return false;
    }
  }

  markExpired() {
    clearTimeout(this.refreshTimer);
    if (this.status !== 'unconfigured') this.set('expired');
  }

  /** A valid token, or AuthRequiredError. Never opens a popup by itself. */
  async getToken(): Promise<string> {
    if (this.stored && this.stored.expiresAt > Date.now() + 30_000) return this.stored.token;
    this.markExpired();
    throw new AuthRequiredError();
  }

  signOut() {
    clearTimeout(this.refreshTimer);
    const token = this.stored?.token;
    this.stored = null;
    localStorage.removeItem(TOKEN_KEY);
    if (token) void loadGis().then((g) => g.oauth2.revoke(token)).catch(() => {});
    this.set(this.clientId ? 'signedOut' : 'unconfigured');
  }
}
