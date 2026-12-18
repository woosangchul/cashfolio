'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import { getAuthCallbackUrl, getSafeNextPath, setAuthNextCookie } from '@/lib/authRedirect';
import { clearDemoCookie, enableDemoCookie } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'signup';

interface LoginClientProps {
  initialError?: string;
  nextPath?: string;
}

function translateAuthError(raw?: string): string | null {
  if (!raw) return null;
  if (raw === 'auth_failed') {
    return '인증 처리 중 오류가 발생했습니다. 다시 시도해 주세요.';
  }
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return '이메일 또는 비밀번호가 올바르지 않습니다.';
  }
  if (lower.includes('email not confirmed')) {
    return '이메일 인증이 아직 완료되지 않았습니다. 메일함을 확인해 주세요.';
  }
  if (lower.includes('user already registered')) {
    return '이미 가입된 이메일입니다. 로그인 탭에서 로그인해 주세요.';
  }
  if (lower.includes('password should be at least')) {
    return '비밀번호는 최소 6자 이상이어야 합니다.';
  }
  if (lower.includes('unsupported provider') || lower.includes('provider is not enabled')) {
    return '해당 소셜 로그인이 Supabase에 아직 설정되지 않았습니다. 이메일 로그인이나 체험 모드를 이용해 주세요.';
  }
  if (lower.includes('rate limit')) {
    return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
  }
  return raw;
}

export default function LoginClient({ initialError, nextPath = '/' }: LoginClientProps) {
  const supabase = createClient();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    translateAuthError(initialError)
  );
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const safeNext = getSafeNextPath(nextPath);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setNoticeMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setErrorMessage('비밀번호는 6자 이상으로 설정해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMessage(translateAuthError(error.message));
          return;
        }
        clearDemoCookie();
        window.location.href = safeNext;
        return;
      }

      const trimmedName = displayName.trim();
      setAuthNextCookie(safeNext);
      const callbackUrl = getAuthCallbackUrl();
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: callbackUrl,
          data: trimmedName ? { full_name: trimmedName } : undefined,
        },
      });
      if (error) {
        setErrorMessage(translateAuthError(error.message));
        return;
      }

      if (data.session) {
        clearDemoCookie();
        window.location.href = safeNext;
      } else {
        setNoticeMessage(
          '가입 확인 메일을 발송했습니다. 메일함의 인증 링크를 눌러 로그인을 완료해 주세요.'
        );
        setMode('signin');
      }
    } catch {
      setErrorMessage('네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuth = async (provider: 'kakao' | 'google') => {
    setErrorMessage(null);
    setNoticeMessage(null);
    setLoadingProvider(provider);

    try {
      setAuthNextCookie(safeNext);
      const callbackUrl = getAuthCallbackUrl();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: callbackUrl },
      });
      if (error) {
        setErrorMessage(translateAuthError(error.message));
        setLoadingProvider(null);
      }
    } catch {
      setErrorMessage('소셜 로그인 연결 중 오류가 발생했습니다.');
      setLoadingProvider(null);
    }
  };

  const handleDemoStart = () => {
    enableDemoCookie();
    window.location.href = safeNext;
  };

  const isBusy = submitting || loadingProvider !== null;

  return (
    <main className="min-h-screen flex items-center justify-center p-5 bg-[#F7F8FA]">
      <div className="w-full max-w-[420px] bg-white border border-[#ECEEF2] rounded-3xl p-7 sm:p-8 shadow-sm">
        <Image
          src="/icon-192.png"
          alt="자산가계부"
          width={48}
          height={48}
          className="w-12 h-12 rounded-2xl object-cover mb-5"
          priority
        />

        <h1 className="text-2xl font-bold tracking-tight text-[#191F28]">
          현금흐름부터 주식까지
          <br />한눈에 보는 자산가계부
        </h1>
        <p className="text-sm text-[#6B7684] mt-2 leading-relaxed">
          매달 고정비·변동비 지출과 국내외 주식 포트폴리오를
          <br />모바일과 웹에서 가족과 함께 관리하세요.
        </p>

        {/* 로그인 / 회원가입 탭 */}
        <div className="grid grid-cols-2 p-1 bg-[#F2F4F6] rounded-xl text-xs font-semibold mt-6">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMessage(null);
            }}
            className={`py-2 rounded-lg transition cursor-pointer ${
              mode === 'signin'
                ? 'bg-white text-[#191F28] shadow-xs'
                : 'text-[#6B7684] hover:text-[#191F28]'
            }`}
          >
            이메일 로그인
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMessage(null);
            }}
            className={`py-2 rounded-lg transition cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-[#191F28] shadow-xs'
                : 'text-[#6B7684] hover:text-[#191F28]'
            }`}
          >
            회원가입
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#F04452]/10 border border-[#F04452]/20 text-xs font-medium text-[#F04452] leading-relaxed"
          >
            {errorMessage}
          </div>
        )}

        {noticeMessage && (
          <div
            role="status"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#3182F6]/10 border border-[#3182F6]/20 text-xs font-medium text-[#1B64DA] leading-relaxed"
          >
            {noticeMessage}
          </div>
        )}

        {/* 이메일 인증 폼 */}
        <form onSubmit={handleEmailAuth} className="mt-4 space-y-2.5">
          {mode === 'signup' && (
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="이름 또는 닉네임 (선택)"
              autoComplete="name"
              disabled={isBusy}
              className="w-full h-11 px-3.5 rounded-xl border border-[#E5E8EB] text-sm text-[#191F28] placeholder:text-[#8B95A1] focus:outline-none focus:border-[#3182F6] transition"
            />
          )}

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="이메일 주소"
            autoComplete="email"
            disabled={isBusy}
            className="w-full h-11 px-3.5 rounded-xl border border-[#E5E8EB] text-sm text-[#191F28] placeholder:text-[#8B95A1] focus:outline-none focus:border-[#3182F6] transition"
          />

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? '비밀번호 (6자 이상)' : '비밀번호'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              disabled={isBusy}
              className="w-full h-11 pl-3.5 pr-10 rounded-xl border border-[#E5E8EB] text-sm text-[#191F28] placeholder:text-[#8B95A1] focus:outline-none focus:border-[#3182F6] transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B95A1] hover:text-[#4E5968] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full h-11 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white font-semibold text-sm transition disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? mode === 'signin'
                ? '로그인 중...'
                : '가입 처리 중...'
              : mode === 'signin'
              ? '이메일로 로그인'
              : '회원가입'}
          </button>
        </form>

        {/* 구분선 */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#ECEEF2]" />
          <span className="text-[11px] font-medium text-[#8B95A1]">또는 간편 로그인</span>
          <div className="h-px flex-1 bg-[#ECEEF2]" />
        </div>

        {/* 소셜 로그인 */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => handleOAuth('kakao')}
            disabled={isBusy}
            className="w-full h-11 rounded-xl bg-[#FEE500] hover:bg-[#FDD800] text-[#191F28] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loadingProvider === 'kakao' ? '카카오 연결 중...' : '카카오로 3초 만에 시작하기'}
          </button>

          <button
            type="button"
            onClick={() => handleOAuth('google')}
            disabled={isBusy}
            className="w-full h-11 rounded-xl bg-white hover:bg-[#F7F8FA] border border-[#E5E8EB] text-[#191F28] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loadingProvider === 'google' ? 'Google 연결 중...' : 'Google 계정으로 계속하기'}
          </button>
        </div>

        {/* 데모 / 게스트 체험 모드 */}
        <div className="mt-5 pt-5 border-t border-[#F2F4F6]">
          <button
            type="button"
            onClick={handleDemoStart}
            disabled={isBusy}
            className="w-full h-11 rounded-xl bg-[#F2F4F6] hover:bg-[#E5E8EB] text-[#333D4B] font-semibold text-sm transition flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#3182F6]" />
            로그인 없이 둘러보기 (체험 모드)
          </button>
          <p className="text-[11px] text-[#8B95A1] text-center mt-2.5 leading-relaxed">
            체험 모드는 샘플 데이터로 동작하며 서버에 저장되지 않습니다.
            <br />
            로그인 시 개인 전용 가계부가 자동 생성됩니다.
          </p>
        </div>
      </div>
    </main>
  );
}
