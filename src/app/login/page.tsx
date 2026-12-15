import LoginClient from './LoginClient';

interface LoginPageProps {
  searchParams: Promise<{ error?: string; next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return <LoginClient initialError={params.error} nextPath={params.next} />;
}
