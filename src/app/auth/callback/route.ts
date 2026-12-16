import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { EmailOtpType } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { AUTH_NEXT_COOKIE, getSafeNextPath } from '@/lib/authRedirect';
import { DEMO_COOKIE_NAME } from '@/lib/demoData';

function getRedirectBase(request: Request, origin: string): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (
    forwardedHost &&
    !forwardedHost.startsWith('localhost') &&
    !forwardedHost.startsWith('127.0.0.1')
  ) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return origin;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const oauthError = searchParams.get('error');
  const errorDescription = searchParams.get('error_description');

  const cookieStore = await cookies();
  const cookieNext = cookieStore.get(AUTH_NEXT_COOKIE)?.value;
  const nextPath = getSafeNextPath(
    searchParams.get('next') ?? (cookieNext ? decodeURIComponent(cookieNext) : null)
  );
  const redirectBase = getRedirectBase(request, origin);

  if (oauthError) {
    const loginUrl = new URL('/login', redirectBase);
    loginUrl.searchParams.set('error', errorDescription || oauthError);
    const res = NextResponse.redirect(loginUrl);
    res.cookies.delete(AUTH_NEXT_COOKIE);
    return res;
  }

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          pendingCookies.push(...cookiesToSet);
        },
      },
    }
  );

  let authSucceeded = false;
  let authErrorMessage = 'auth_failed';

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      authSucceeded = true;
    } else {
      authErrorMessage = error.message;
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      authSucceeded = true;
    } else {
      authErrorMessage = error.message;
    }
  }

  if (authSucceeded) {
    const response = NextResponse.redirect(`${redirectBase}${nextPath}`);
    pendingCookies.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    response.cookies.delete(DEMO_COOKIE_NAME);
    response.cookies.delete(AUTH_NEXT_COOKIE);
    return response;
  }

  const loginUrl = new URL('/login', redirectBase);
  loginUrl.searchParams.set('error', authErrorMessage);
  const res = NextResponse.redirect(loginUrl);
  res.cookies.delete(AUTH_NEXT_COOKIE);
  return res;
}
