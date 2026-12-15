import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { DEMO_COOKIE_NAME, DEMO_COOKIE_VALUE } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/server';

export default async function HomePage() {
  const supabase = await createClient();
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  const cookieStore = await cookies();
  const isDemoCookie = cookieStore.get(DEMO_COOKIE_NAME)?.value === DEMO_COOKIE_VALUE;

  if (!user && !isDemoCookie) {
    redirect('/login');
  }

  const isDemo = !user && isDemoCookie;

  return (
    <AppShell
      userId={user?.id ?? 'demo-user'}
      userEmail={user?.email ?? '체험 모드 (저장 안 됨)'}
      isDemo={isDemo}
    />
  );
}
