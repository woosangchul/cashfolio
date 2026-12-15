import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/server';

function getSafeNextPath(nextParam: string | null): string {
  if (nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')) {
    return nextParam;
  }
  return '/';
}

function getRedirectBase(request: Request, origin: string): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocalEnv = process.env.NODE_ENV === 'development';
  if (!isLocalEnv && forwardedHost) {
    return `https://${forwardedHost}`;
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
  const nextPath = getSafeNextPath(searchParams.get('next'));
  const redirectBase = getRedirectBase(request, origin);

  if (oauthError) {
    const loginUrl = new URL('/login', redirectBase);
    loginUrl.searchParams.set('error', errorDescription || oauthError);
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createClient();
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
    response.cookies.delete(DEMO_COOKIE_NAME);
    return response;
  }

  const loginUrl = new URL('/login', redirectBase);
  loginUrl.searchParams.set('error', authErrorMessage);
  return NextResponse.redirect(loginUrl);
}
