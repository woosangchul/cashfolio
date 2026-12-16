# 자산가계부 (Asset Ledger)

반응형 웹 + PWA 기반의 **가계부(고정비·변동비 현금흐름) + 국내외 주식 포트폴리오 통합 자산관리** 프로젝트입니다.

## 기술 스택
- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend / DB / Auth**: Supabase (PostgreSQL, Auth OAuth, RLS, PL/pgSQL 트리거·RPC)
- **Batch**: Python (`yfinance`, `supabase-py`) + GitHub Actions

## 빠른 시작 (Antigravity / 로컬)

1. **패키지 설치**
   ```bash
   npm install
   ```

2. **환경변수 설정**
   `.env.local.example`을 `.env.local`로 복사하고 Supabase URL, Anon Key, 그리고 캡처 이미지 자동 등록을 사용할 경우 `GEMINI_API_KEY`를 입력합니다.
   ```bash
   cp .env.local.example .env.local
   ```

3. **Supabase DB 및 Google/Kakao OAuth 초기화**
   - Supabase 대시보드 > **SQL Editor**에서 `supabase/schema.sql` 전체를 실행합니다.
   - **Authentication > Providers**에서 Kakao / Google OAuth를 활성화합니다.
     - Google Cloud Console 승인된 리디렉션 URI: `https://<PROJECT_ID>.supabase.co/auth/v1/callback`
   - **Authentication > URL Configuration** 설정 (로컬 + Vercel 동시 지원):
     - **Site URL**: 프로덕션 Vercel 도메인 (예: `https://<YOUR_APP>.vercel.app`)
     - **Redirect URLs**에 아래 주소를 모두 등록합니다:
       - `http://localhost:3000/auth/callback`
       - `http://localhost:3000/**`
       - `https://<YOUR_APP>.vercel.app/auth/callback`
       - `https://*.vercel.app/auth/callback` (Vercel Preview 브랜치 배포에서도 로그인 사용 시)

4. **개발 서버 실행**
   ```bash
   npm run dev
   ```

5. **주가·환율 일일 배치 (선택)**
   - GitHub Repository > `Settings > Secrets and variables > Actions`에 아래 시크릿 등록:
     - `SUPABASE_URL`
     - `SUPABASE_SERVICE_ROLE_KEY`
   - 로컬 수동 테스트:
     ```bash
     pip install -r scripts/requirements.txt
     python scripts/sync_prices.py
     ```
