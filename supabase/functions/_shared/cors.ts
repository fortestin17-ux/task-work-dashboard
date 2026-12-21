/**
 * CORS for browser calls from Cloudflare Pages.
 * ALLOWED_ORIGINS (function secret) = comma-separated list, e.g.
 *   https://your-app.example.com,http://localhost:5173
 * Unset → any origin (auth is enforced by the JWT check, not by CORS).
 */
export function corsHeaders(request: Request): Record<string, string> {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  const origin = request.headers.get('Origin') ?? '';

  let allowOrigin = '*';
  if (configured.length > 0) {
    allowOrigin = configured.includes(origin) ? origin : configured[0] ?? 'null';
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
