import { Injectable, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth: Auth | null = null;
  private readonly provider = new GoogleAuthProvider();
  private customAdminToken: string | null = null;

  readonly currentUser = signal<User | null>(null);
  readonly authReady = signal(false);
  readonly adminVerified = signal(false);
  readonly adminEmail = signal('');
  readonly authError = signal<string | null>(null);
  readonly needsFirstRunSetup = signal(false);
  readonly firebaseConfigured = Boolean(
    environment.firebase?.apiKey && environment.firebase?.projectId,
  );

  constructor() {
    this.provider.setCustomParameters({ prompt: 'select_account' });
    void this.loadAuthConfig();

    if (!this.firebaseConfigured) {
      this.authReady.set(true);
      return;
    }

    try {
      const app = getApps().length ? getApp() : initializeApp(environment.firebase);
      this.auth = getAuth(app);
    } catch {
      this.auth = null;
      this.authReady.set(true);
      return;
    }

    onAuthStateChanged(this.auth, async (user) => {
      this.currentUser.set(user);
      if (this.customAdminToken) {
        this.authReady.set(true);
        return;
      }
      this.authError.set(null);
      if (!user) {
        this.adminVerified.set(false);
        this.adminEmail.set('');
        this.authReady.set(true);
        return;
      }

      try {
        const res = await this.authFetch('/api/admin/me');
        const data = (await res.json()) as {
          admin?: { email: string; role: string };
          error?: string;
        };
        if (!res.ok) {
          this.adminVerified.set(false);
          this.authError.set(data.error || 'This account is not authorized to access the admin dashboard.');
        } else {
          this.adminVerified.set(true);
          this.adminEmail.set(data.admin?.email ?? user.email ?? '');
        }
      } catch {
        this.adminVerified.set(false);
        this.authError.set('Unable to verify administrator session.');
      } finally {
        this.authReady.set(true);
      }
    });
  }

  async loadAuthConfig(): Promise<void> {
    try {
      const res = await fetch(`${environment.apiBaseUrl}/api/admin/auth-config`);
      if (!res.ok) return;
      const data = (await res.json()) as { needsFirstRunSetup?: boolean };
      if (typeof data.needsFirstRunSetup === 'boolean') {
        this.needsFirstRunSetup.set(data.needsFirstRunSetup);
      }
    } catch {
      // Ignore transient config failure
    }
  }

  async loginWithPassword(username: string, password: string, setupMode = false): Promise<boolean> {
    this.authError.set(null);
    const endpoint = setupMode ? '/api/admin/setup-password' : '/api/admin/login';
    try {
      const res = await fetch(`${environment.apiBaseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as {
        token?: string;
        admin?: { email: string };
        error?: string;
      };
      if (!res.ok || !data.token) {
        this.authError.set(data.error || 'Authentication failed.');
        if (res.status === 409 && setupMode) {
          this.needsFirstRunSetup.set(false);
        }
        return false;
      }
      this.customAdminToken = data.token;
      this.needsFirstRunSetup.set(false);
      this.adminVerified.set(true);
      this.adminEmail.set(data.admin?.email || username.trim());
      return true;
    } catch {
      this.authError.set('Unable to reach authentication server.');
      return false;
    }
  }

  async signInWithGoogle(): Promise<void> {
    this.authError.set(null);
    if (!this.auth) {
      this.authError.set(
        'Google Sign-In is not configured yet. Copy your Firebase web values into angular-frontend/src/environments/environment.ts, or sign in with username and password.',
      );
      return;
    }
    await signInWithPopup(this.auth, this.provider);
  }

  async logout(): Promise<void> {
    this.customAdminToken = null;
    if (this.auth?.currentUser) {
      await signOut(this.auth);
    }
    try {
      await fetch(`${environment.apiBaseUrl}/api/admin/logout`, { method: 'POST' });
    } catch {
      // Ignore transient logout errors
    }
    this.adminVerified.set(false);
    this.adminEmail.set('');
    this.authError.set(null);
  }

  async getIdToken(): Promise<string> {
    if (this.customAdminToken) {
      return this.customAdminToken;
    }
    const user = this.auth?.currentUser;
    if (!user) {
      throw new Error('Authentication required. Please sign in.');
    }
    return user.getIdToken();
  }

  async authFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await this.getIdToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(`${environment.apiBaseUrl}${path}`, { ...init, headers });
  }
}
