export interface SupabaseEnv {
  readonly supabaseUrl: string;
  readonly supabaseKey: string;
  readonly appKey: string;
  readonly workspaceSlug: string | null;
}

export class EnvConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvConfigError';
  }
}

let cached: SupabaseEnv | null = null;

/**
 * Which company (workspace) this browser is looking at.
 *
 * TWO-COMPANY SEPARATION: every table is scoped by workspace_id and RLS checks membership, so
 * two companies are two workspaces and their data can never mix. One deployment/domain serves
 * both; the company is chosen by the path, /c/<slug> (e.g. /c/mycompany, /c/othercompany).
 *
 * The path is only a request. Nothing is read from localStorage or the query string, and the
 * server never trusts the slug: resolveWorkspace() only returns a workspace the signed-in user
 * is an active member of, and RLS re-checks every row afterwards. Without a valid /c/<slug> the
 * user is sent to their only company, or to /select-company when they belong to several.
 */
export const COMPANY_ROUTE_PREFIX = '/c';
export const SELECT_COMPANY_PATH = '/select-company';
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const COMPANY_PATH_RE = /^\/c\/([^/]+)(?:\/.*)?$/;

function readSlug(value: string | null | undefined): string | null {
  const slug = (value ?? '').trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : null;
}

/** The company named by /c/<slug> in the address bar, or null (root, /select-company, junk). */
export function companySlugFromPath(): string | null {
  if (typeof window === 'undefined') return null;
  let raw: string;
  try {
    raw = decodeURIComponent(window.location.pathname);
  } catch {
    return null;
  }
  const match = COMPANY_PATH_RE.exec(raw);
  return match ? readSlug(match[1]) : null;
}

/** Relative path of a company's dashboard. Only ever built from a validated slug. */
export function companyPath(slug: string): string {
  const valid = readSlug(slug);
  return valid ? `${COMPANY_ROUTE_PREFIX}/${valid}` : '/';
}

/** A shareable link that opens this dashboard on one specific company. */
export function companyUrl(slug: string): string {
  const path = companyPath(slug);
  return typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
}

/** Puts the canonical /c/<slug> in the address bar without a reload (keeps query and hash). */
export function showCanonicalCompanyPath(slug: string): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const path = companyPath(slug);
  if (window.location.pathname === path) return;
  window.history.replaceState(window.history.state, '', path + window.location.search + window.location.hash);
}

/**
 * Build-time configuration (Vite inlines import.meta.env.VITE_* during `vite build`).
 *
 * EMPLOYEE-PC SYNC FIX: the backend address used to be typed into Settings and kept in
 * the admin browser's localStorage, so employee PCs never knew where the server was.
 * It is now compiled into the bundle from Cloudflare Pages environment variables, so
 * every PC that opens the site talks to the same Supabase project with zero setup.
 */
export function getEnv(): SupabaseEnv {
  if (cached) return cached;

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const appKey = (import.meta.env.VITE_APP_KEY ?? '').trim() || 'work';
  const workspaceSlug = (import.meta.env.VITE_WORKSPACE_SLUG ?? '').trim() || null;

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!supabaseKey) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  if (missing.length > 0) {
    throw new EnvConfigError(
      `Missing environment variable(s): ${missing.join(', ')}. ` +
        'Set them in .env.local for development or in Cloudflare Pages → Settings → Variables and Secrets, then rebuild.',
    );
  }
  if (!/^https:\/\/[^/]+$/.test(supabaseUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(supabaseUrl)) {
    throw new EnvConfigError(`VITE_SUPABASE_URL must look like https://<project-ref>.supabase.co (got "${supabaseUrl}").`);
  }
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(appKey)) {
    throw new EnvConfigError(`VITE_APP_KEY must be lowercase letters, digits or dashes (got "${appKey}").`);
  }

  cached = { supabaseUrl, supabaseKey, appKey, workspaceSlug };
  return cached;
}
