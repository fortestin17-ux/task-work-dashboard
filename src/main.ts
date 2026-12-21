import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PasswordRecovery } from './features/auth/PasswordRecovery';
import { createAppCore } from './legacy/core';
import { EnvConfigError, companyPath, getEnv, primePublicBrand, readAuthRedirect, reportClientError } from './lib/supabase';
import type { Json } from './lib/supabase/database.types';
import { tryBootPreview } from './previewBoot';


/**
 * Reports uncaught errors into public.client_errors (the no-third-party-account APM
 * alternative — 20261008030000_client_error_log.sql). Capped per page load so a render
 * loop that throws repeatedly can't flood the table; silently no-ops until AppCore has
 * resolved a workspace (startup/config errors are already shown to the user via showFatal).
 */
(function registerGlobalErrorHandler() {
  const MAX_REPORTS_PER_LOAD = 20;
  let reported = 0;

  function safeContext(extra: Record<string, unknown>): Json | null {
    try {
      return JSON.parse(
        JSON.stringify(extra, (_key, value) =>
          value instanceof Error ? { name: value.name, message: value.message } : value,
        ),
      ) as Json;
    } catch {
      return null;
    }
  }

  function report(
    kind: 'error' | 'unhandledrejection',
    message: string,
    stack: string | null | undefined,
    extra: Record<string, unknown>,
  ) {
    try { console.error('[global-error:' + kind + ']', extra); } catch (e) { /* console unavailable */ }
    if (reported >= MAX_REPORTS_PER_LOAD) return;
    const info = window.AppCore?.info();
    const workspaceId = info?.workspace?.id;
    if (!info || !workspaceId) return; // no resolved workspace yet — nothing to attribute the row to
    reported += 1;
    void reportClientError(workspaceId, info.appKey, info.email, {
      kind,
      message,
      stack: stack ?? null,
      context: safeContext(extra),
    });
  }

  window.addEventListener('error', (e) => {
    report('error', e.message, e.error && (e.error as Error).stack, { source: e.filename, line: e.lineno, col: e.colno });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason as { stack?: string; message?: string } | undefined;
    report('unhandledrejection', (reason && (reason.message || String(reason))) || 'unhandled rejection', reason?.stack, { reason });
  });
})();

/**
 * Boot order
 *   1. Read the auth redirect fragment (password reset links) before supabase-js consumes it.
 *   2. createAppCore(): restore the Supabase session and load settings, members and
 *      records for the workspace from Postgres.  ← EMPLOYEE-PC SYNC FIX: this runs on every PC
 *   3. Load the legacy UI scripts, which now read everything through window.AppCore.
 */

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(script);
  });
}

function showFatal(title: string, detail: string): void {
  document.documentElement.classList.remove('is-auth');
  const view = document.getElementById('loginView');
  const wrap = view?.querySelector('.wrap');
  if (!view || !wrap) {
    document.body.textContent = `${title}: ${detail}`;
    return;
  }
  view.style.display = '';
  const card = document.createElement('div');
  card.className = 'login-card';
  const heading = document.createElement('h1');
  heading.textContent = 'Task System';
  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.textContent = title;
  const body = document.createElement('div');
  body.className = 'msg';
  body.style.whiteSpace = 'pre-wrap';
  body.textContent = detail;
  card.append(heading, tag, body);
  wrap.replaceChildren(card);
}

function mountRecovery(linkError: string | null): void {
  document.documentElement.classList.remove('is-auth');
  const view = document.getElementById('loginView');
  const wrap = view?.querySelector('.wrap');
  if (!view || !wrap) return;
  view.style.display = '';
  const host = document.createElement('div');
  wrap.replaceChildren(host);
  createRoot(host).render(createElement(PasswordRecovery, { linkError }));
}

/**
 * Signed in with access to several companies and none chosen (fresh login, root URL, or a
 * /c/<slug> that is not theirs). Plain links to /c/<slug>: opening one is a full page load, so
 * the chosen company boots from scratch and nothing of another company is carried over.
 */
function mountCompanyChooser(): void {
  document.documentElement.classList.remove('is-auth');
  const view = document.getElementById('loginView');
  const wrap = view?.querySelector('.wrap');
  const core = window.AppCore;
  if (!view || !wrap || !core) return;
  view.style.display = '';

  const card = document.createElement('div');
  card.className = 'login-card';
  const heading = document.createElement('h1');
  heading.textContent = 'Select company';
  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.textContent = core.info().email ?? '';
  card.append(heading, tag);

  for (const company of core.info().workspaces) {
    const link = document.createElement('a');
    link.className = 'btn';
    link.href = companyPath(company.slug);
    link.textContent = company.name;
    link.style.display = 'block';
    link.style.margin = '8px 0';
    link.style.textAlign = 'center';
    card.append(link);
  }

  const out = document.createElement('button');
  out.type = 'button';
  out.className = 'btn';
  out.textContent = 'Sign out';
  out.style.marginTop = '12px';
  out.addEventListener('click', () => {
    void core.signOut().catch(() => undefined).finally(() => window.location.replace('/'));
  });
  card.append(out);
  wrap.replaceChildren(card);
}

async function main(): Promise<void> {
  // Demo mode (no VITE_SUPABASE_URL, or ?preview=admin|manager|employee): in-browser data, no Supabase.
  if (tryBootPreview()) return;

  const redirect = readAuthRedirect(window.location.hash);

  try {
    getEnv();
  } catch (err: unknown) {
    showFatal('Configuration error', err instanceof EnvConfigError ? err.message : String(err));
    return;
  }

  // Password-reset link: only the recovery screen is needed, not the dashboard data.
  if (redirect.isRecovery || redirect.errorDescription) {
    mountRecovery(redirect.errorDescription);
    return;
  }

  try {
    window.AppCore = await createAppCore();
  } catch (err: unknown) {
    showFatal('Startup error', err instanceof Error ? err.message : String(err));
    return;
  }

  // The page is already navigating to the user's only company (location.replace in init()).
  const bootState = window.AppCore.bootError();
  if (bootState === 'redirect') return;
  if (bootState === 'choose_company') {
    mountCompanyChooser();
    return;
  }

  try {
    // Both <script> tags are appended synchronously here (and have async=false), so the browser
    // fetches them in parallel while still executing i18next before app.js once both arrive —
    // app.js calls i18next.init() at load time and needs the global to already exist.
    //
    // primePublicBrand() rides along: app.js paints the sign-in screen from the brand cache the
    // moment it loads, so the workspace's own logo has to be in there first. It resolves to null
    // rather than throwing, and the scripts are already in flight, so it costs no extra wall time.
    await Promise.all([
      loadScript('/legacy/vendor/i18next.min.js'),
      loadScript('/legacy/i18n-extra.js'),
      primePublicBrand().then(() => loadScript('/legacy/app.js')),
    ]);
  } catch (err: unknown) {
    showFatal('Startup error', err instanceof Error ? err.message : String(err));
  }
}

void main();
