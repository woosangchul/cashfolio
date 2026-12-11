'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Wallet } from 'lucide-react';

export default function LoginPage() {
  const supabase = createClient();
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);

  const handleOAuth = async (provider: 'kakao' | 'google') => {
    setLoadingProvider(provider);
    await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-5 bg-[#F7F8FA]">
      <div className="w-full max-w-[400px] bg-white border border-[#ECEEF2] rounded-3xl p-8 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#3182F6]/10 text-[#3182F6] flex items-center justify-center mb-6">
          <Wallet className="w-6 h-6" strokeWidth={1.75} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#191F28]">
          현금흐름부터 주식까지
          <br />한눈에 보는 자산가계부
        </h1>
        <p className="text-sm text-[#6B7684] mt-2 leading-relaxed">
          매달 고정비·변동비 지출과 국내외 주식 포트폴리오를
          <br />모바일과 웹에서 가족과 함께 관리하세요.
        </p>

        <div className="mt-8 space-y-3">
          <button
            onClick={() => handleOAuth('kakao')}
            disabled={loadingProvider !== null}
            className="w-full h-12 rounded-xl bg-[#FEE500] hover:bg-[#FDD800] text-[#191F28] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loadingProvider === 'kakao' ? '연결 중...' : '카카오로 3초 만에 시작하기'}
          </button>

          <button
            onClick={() => handleOAuth('google')}
            disabled={loadingProvider !== null}
            className="w-full h-12 rounded-xl bg-white hover:bg-[#F7F8FA] border border-[#E5E8EB] text-[#191F28] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loadingProvider === 'google' ? '연결 중...' : 'Google 계정으로 계속하기'}
          </button>
        </div>

        <p className="text-xs text-[#8B95A1] text-center mt-6">
          로그인 시 개인 전용 가계부가 자동 생성되며,
          <br />초대 코드로 가족 가계부에 합류할 수 있습니다.
        </p>
      </div>
    </main>
  );
}
