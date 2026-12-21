import { getSupabase } from './client';
import { companySlugFromPath, getEnv } from './env';

/**
 * The sign-in screen's copy of the workspace brand.
 *
 * Settings live in `workspace_settings`, which only members may read, so before a
 * sign-in the legacy app could only draw a generated initial badge — one logo on the
 * sign-in screen and a different one in the sidebar of the same browser. The
 * `public_brand()` RPC (20261105000000_public_brand.sql) returns just the four
 * BRAND_* values to `anon`, and this writes them into the cache key the legacy
 * `publicBrandCache()` already reads.
 *
 * Never throws and never blocks the boot: with no slug, no network or an older
 * database that has no such function, the app simply keeps the default brand.
 */

const CACHE_KEY = 'TASKSYS:work:publicBrand';

interface PublicBrand {
  readonly logo: string;
  readonly company: string;
  readonly system: string;
  readonly tagline: string;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Which workspace this browser is looking at, before anyone has signed in. */
function slugForBrand(): string | null {
  return companySlugFromPath() ?? getEnv().workspaceSlug;
}

export async function primePublicBrand(): Promise<PublicBrand | null> {
  const slug = slugForBrand();
  if (!slug) return null; // the bare root names no company — nothing to look up

  try {
    const { data, error } = await getSupabase().rpc('public_brand', {
      p_slug: slug,
      p_app_key: getEnv().appKey,
    });
    if (error || !data || typeof data !== 'object') return null;

    const row = data as Record<string, unknown>;
    // `company` falls back to the workspace's own name, the same rule the app uses.
    const brand: PublicBrand = {
      logo: str(row.logo),
      company: str(row.company) || str(row.name),
      system: str(row.system),
      tagline: str(row.tagline),
    };
    if (!brand.logo && !brand.company && !brand.system && !brand.tagline) return null;

    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(brand));
    } catch {
      /* private mode or quota — the screen just keeps its defaults */
    }
    return brand;
  } catch {
    return null;
  }
}
