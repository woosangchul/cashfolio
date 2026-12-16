export const AUTH_NEXT_COOKIE = 'asset_auth_next';

export function getSafeNextPath(nextParam: string | null | undefined): string {
  if (nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')) {
    return nextParam;
  }
  return '/';
}

/**
 * Resolves the exact `/auth/callback` URL for Supabase OAuth / email redirects
 * across local development (`localhost` / `127.0.0.1`) and Vercel deployments.
 *
 * Intentionally omits query parameters (such as `?next=...`) so strict
 * Supabase Redirect URL entries like `http://localhost:3000/auth/callback`
 * and `https://your-app.vercel.app/auth/callback` match without wildcards.
 */
export function getAuthCallbackUrl(): string {
  if (typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${origin}/auth/callback`;
    }
    const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
    const baseOrigin =
      origin && !hostname.endsWith('.vercel.app') && configuredOrigin
        ? configuredOrigin
        : origin || configuredOrigin || '';
    return `${baseOrigin}/auth/callback`;
  }

  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  if (configuredOrigin) return `${configuredOrigin}/auth/callback`;

  const vercelUrl = process.env.NEXT_PUBLIC_VERCEL_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    const normalized = vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`;
    return `${normalized.replace(/\/+$/, '')}/auth/callback`;
  }

  return 'http://localhost:3000/auth/callback';
}

export function setAuthNextCookie(nextPath: string): void {
  if (typeof document === 'undefined') return;
  const safe = getSafeNextPath(nextPath);
  if (safe === '/') {
    document.cookie = `${AUTH_NEXT_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
    return;
  }
  document.cookie = `${AUTH_NEXT_COOKIE}=${encodeURIComponent(safe)}; path=/; max-age=600; SameSite=Lax`;
}
