import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_COOKIE_NAME, DEMO_COOKIE_VALUE } from '@/lib/demoData';

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // OAuth / 이메일 콜백 라우트는 코드 교환 및 쿠키 설정이 먼저 완료되도록 미들웨어 간섭 제외
  if (pathname.startsWith('/auth/')) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  const isDemo = request.cookies.get(DEMO_COOKIE_NAME)?.value === DEMO_COOKIE_VALUE;
  const isAuthRoute = pathname.startsWith('/login') || pathname.startsWith('/auth');
  const isApiRoute = pathname.startsWith('/api/');

  if (!user && !isDemo && !isAuthRoute && !isApiRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    if (pathname !== '/') {
      url.searchParams.set('next', `${pathname}${search}`);
    }
    return NextResponse.redirect(url);
  }

  if (user && pathname.startsWith('/login')) {
    const nextParam = request.nextUrl.searchParams.get('next');
    const safeNext =
      nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
    const url = new URL(safeNext, request.url);
    const redirectResponse = NextResponse.redirect(url);
    if (isDemo) {
      redirectResponse.cookies.delete(DEMO_COOKIE_NAME);
    }
    return redirectResponse;
  }

  if (user && isDemo) {
    response.cookies.delete(DEMO_COOKIE_NAME);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|.*\\.png$).*)'],
};
