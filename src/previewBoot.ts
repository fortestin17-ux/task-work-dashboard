import type { LegacyUser, AppCoreApi, PullResult, RemoteChange, SignInResult } from './legacy/types';
import type { RecordDoc } from './lib/supabase';

/**
 * Demo mode: runs the same UI (public/legacy/app.js) against an in-browser AppCore stub, so the
 * app works with no database. It starts automatically when VITE_SUPABASE_URL is not set, and can
 * be forced with ?preview=admin|manager|employee to switch the demo user. Records and settings
 * are kept in localStorage; nothing leaves the browser.
 */

type PersonaKey = 'admin' | 'manager' | 'employee';

const PERSONAS: Record<PersonaKey, LegacyUser> = {
  admin: {
    id: 'alex', uid: 'demo-admin-uid', email: 'alex@demo.local', name: 'Alex (Demo Admin)',
    empCode: 'ALEX', role: 'admin', active: true, grants: '*', menus: null,
  },
  manager: {
    id: 'sam', uid: 'demo-manager-uid', email: 'sam@demo.local', name: 'Sam (Demo Manager)',
    empCode: 'SAM', role: 'manager', active: true,
    grants: { chat: ['read'], calendar: ['read'], tasks: ['read'] }, menus: null,
  },
  employee: {
    id: 'jo', uid: 'demo-employee-uid', email: 'jo@demo.local', name: 'Jo (Demo Employee)',
    empCode: 'JO', role: 'employee', active: true, grants: { chat: ['read'] }, menus: null,
  },
};

function isPersonaKey(value: string): value is PersonaKey {
  return value === 'admin' || value === 'manager' || value === 'employee';
}

function showPreviewBanner(): void {
  const banner = document.createElement('div');
  banner.textContent = 'DEMO MODE — sample data stored in this browser only, no database connected';
  banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9998;text-align:center;'
    + 'background:#1d4ed8;color:#fff;font:700 12px sans-serif;padding:5px;';
  document.body.appendChild(banner);
}

function showPersonaSwitcher(persona: PersonaKey): void {
  window.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:9999;display:flex;gap:6px;'
      + 'background:#111;padding:6px;border-radius:8px;font-family:sans-serif;font-size:12px';
    (Object.keys(PERSONAS) as PersonaKey[]).forEach((key) => {
      const b = document.createElement('button');
      b.textContent = key + (key === persona ? ' ✓' : '');
      b.style.cssText = 'padding:5px 9px;border-radius:5px;border:none;cursor:pointer;'
        + (key === persona ? 'background:#2563eb;color:#fff' : 'background:#333;color:#ddd');
      b.onclick = () => { location.search = `?preview=${key}`; };
      bar.appendChild(b);
    });
    document.body.appendChild(bar);
  });
}

function buildPreviewCore(persona: PersonaKey): AppCoreApi {
  const me = PERSONAS[persona];
  const ws = { id: 'demo-ws', slug: 'demo', name: 'Demo Workspace (preview)' };
  const STORE = 'TASKSYS:demo:records';
  const SETTINGS = 'TASKSYS:demo:settings';
  let records: Record<string, RecordDoc[]> = {};
  let settingsDoc: Record<string, unknown> = { DEMO_MODE: true, DEMO_EXPIRE_HOURS: 0 };
  try { records = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, RecordDoc[]>; } catch { records = {}; }
  try { settingsDoc = { ...settingsDoc, ...(JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Record<string, unknown>) }; } catch { /* keep defaults */ }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(records)); } catch { /* storage full or blocked */ } };
  const arr = (m: string): RecordDoc[] => records[m] ?? (records[m] = []);
  const disabled = (what: string) => Promise.reject(new Error(`preview: ${what} disabled`));

  return {
    appKey: 'work',
    info() {
      return {
        supabaseUrl: 'preview://local',
        appKey: 'work',
        workspace: ws,
        workspaces: [{ ...ws, url: '/' }],
        email: me.email,
        role: me.role,
        realtime: 'idle',
      };
    },
    bootError() { return null; },
    currentUser() { return me; },
    users() { return [me]; },
    saveUsers() { return Promise.resolve(); },
    settings() { return settingsDoc as ReturnType<AppCoreApi['settings']>; },
    saveSettings(next: unknown) {
      settingsDoc = { ...settingsDoc, ...(next as Record<string, unknown>) };
      try { localStorage.setItem(SETTINGS, JSON.stringify(settingsDoc)); } catch { /* ignore */ }
      return Promise.resolve();
    },
    signIn(): Promise<SignInResult> {
      return Promise.resolve({ ok: false, reason: 'bad_credentials', message: 'preview: login disabled' });
    },
    signInWithGoogle() { return disabled('google sign-in') as Promise<void>; },
    signOut() { return Promise.resolve(); },
    switchWorkspace() { return Promise.resolve(false); },
    sendPasswordReset() { return Promise.resolve(); },
    ping() { return Promise.resolve(0); },
    admin: {
      createUser() { return disabled('admin actions') as Promise<{ userId: string; existingUser: boolean }>; },
      setRole() { return disabled('admin actions') as Promise<void>; },
      setPassword() { return disabled('admin actions') as Promise<void>; },
      setActive() { return disabled('admin actions') as Promise<void>; },
      deleteUser() { return disabled('admin actions') as Promise<void>; },
    },
    records: {
      modules() { return Object.keys(records); },
      read(m) { return arr(m).slice(); },
      put(m, rec) {
        const doc = rec as RecordDoc;
        const a = arr(m);
        const i = a.findIndex((r) => r.id === doc.id);
        if (i >= 0) a[i] = doc; else a.push(doc);
        persist();
      },
      drop(m, id) { records[m] = arr(m).filter((r) => r.id !== id); persist(); },
      seed(m, rows) { records[m] = ((rows as RecordDoc[]) || []).slice(); persist(); },
      upsert(m, r) {
        const doc = r as RecordDoc;
        const a = arr(m);
        const i = a.findIndex((row) => row.id === doc.id);
        if (i >= 0) a[i] = doc; else a.push(doc);
        persist();
        return Promise.resolve(doc);
      },
      remove(m, id) { records[m] = arr(m).filter((r) => r.id !== id); persist(); return Promise.resolve(); },
      pull(): Promise<PullResult> { return Promise.resolve({ created: 0, updated: 0, deleted: 0, conflicts: 0 }); },
      importRows() { return Promise.resolve(0); },
      purgeDemo() { return Promise.resolve(0); },
      resetAll() { for (const k of Object.keys(records)) delete records[k]; persist(); return Promise.resolve(0); },
    },
    files: {
      upload() { return disabled('file upload') as Promise<{ path: string; name: string; type: string; size: number }>; },
      signedUrl() { return Promise.resolve(''); },
      remove() { return Promise.resolve(); },
    },
    audit: {
      rows() { return []; },
      push() { /* no-op in preview */ },
      remove() { return Promise.resolve(); },
    },
    scores() { return {}; },
    saveScore() { return Promise.resolve(); },
    refreshScores() { return Promise.resolve(); },
    realtime: {
      start() { /* no realtime in preview mode */ },
      stop() {},
      status() { return 'idle'; },
    },
    legacyLocalData() { return null; },
    importLegacyLocalData() { return Promise.resolve(0); },
    clearLegacyLocalData() {},
    onRemoteChange(_handler: (change: RemoteChange) => void) { /* no realtime in preview mode — never fires */ },
  };
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(el);
  });
}

/** Returns true (and takes over boot) if `?preview=` is present; false means boot normally. */
export function tryBootPreview(): boolean {
  const raw = new URLSearchParams(location.search).get('preview');
  const noBackend = !(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const persona: PersonaKey = raw && isPersonaKey(raw) ? raw : 'admin';
  if (!(raw && isPersonaKey(raw)) && !noBackend) return false;

  showPreviewBanner();
  showPersonaSwitcher(persona);
  window.AppCore = buildPreviewCore(persona);

  void loadScript('/legacy/vendor/i18next.min.js')
    .then(() => loadScript('/legacy/i18n-extra.js'))
    .then(() => loadScript('/legacy/app.js'))
    .then(() => {
      const legacy = window as unknown as { go?: (route: string) => void };
      legacy.go?.('calendar');
      // Live cross-tab updates for this preview only (the real app gets this from Supabase
      // Realtime via AppCore.onRemoteChange, not localStorage polling).
      window.addEventListener('storage', (e) => {
        if (!e.key || e.key.indexOf('chatMock') < 0) return;
        const w = window as unknown as { CHAT?: { state: unknown }; route?: string; render?: () => void };
        if (w.CHAT) w.CHAT.state = null;
        if (w.route === 'chat') w.render?.();
      });
    });

  return true;
}
