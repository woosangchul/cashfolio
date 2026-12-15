'use client';

import { useState } from 'react';
import {
  Home,
  List,
  Plus,
  TrendingUp,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Wallet,
} from 'lucide-react';
import { clearDemoCookie, DEMO_STORAGE_KEY } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/client';
import { useLedgerData } from '@/hooks/useLedgerData';
import { formatKRW, getMonthKey, shiftMonth } from '@/lib/format';
import DashboardView from './DashboardView';
import TransactionsView from './TransactionsView';
import PortfolioView from './PortfolioView';
import SettingsView from './SettingsView';
import QuickAddModal from './QuickAddModal';

type Tab = 'dashboard' | 'transactions' | 'portfolio' | 'settings';

export default function AppShell({
  userId,
  userEmail,
  isDemo = false,
}: {
  userId: string;
  userEmail: string;
  isDemo?: boolean;
}) {
  const supabase = createClient();
  const ledger = useLedgerData(userId, isDemo);
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey(new Date()));
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // 순자산 실시간 산출 (입출금/현금/예수금 + 주식 평가액 + 카드 음수 잔액)
  const stockEvalKRW = ledger.holdings.reduce((sum, h) => {
    const unitPrice = ledger.prices[h.ticker]?.close_price ?? h.avg_price;
    const fx = h.currency === 'USD' ? ledger.usdKrw : 1;
    return sum + h.quantity * unitPrice * fx;
  }, 0);

  const accountTotalKRW = ledger.accounts.reduce((sum, a) => sum + a.balance, 0);
  const netWorthKRW = accountTotalKRW + stockEvalKRW;

  const activeHousehold = ledger.households.find((h) => h.id === ledger.activeHouseholdId);

  const handleLogout = async () => {
    clearDemoCookie();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_STORAGE_KEY);
    }
    if (!isDemo) {
      await supabase.auth.signOut();
    }
    window.location.href = '/login';
  };

  const navItems: { id: Tab; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: '홈', icon: Home },
    { id: 'transactions', label: '내역', icon: List },
    { id: 'portfolio', label: '주식', icon: TrendingUp },
    { id: 'settings', label: '설정', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-[#F7F8FA]">
      {/* 데스크톱 좌측 사이드바 */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-[#ECEEF2] fixed inset-y-0 left-0 z-30">
        <div className="p-6 border-b border-[#ECEEF2]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#3182F6] text-white flex items-center justify-center">
              <Wallet className="w-4 h-4" strokeWidth={2} />
            </div>
            <div>
              <p className="text-sm font-bold text-[#191F28] truncate max-w-[160px]">
                {activeHousehold?.name ?? '자산가계부'}
              </p>
              <p className="text-[11px] text-[#8B95A1] truncate max-w-[160px]">{userEmail}</p>
            </div>
          </div>

          <div className="mt-5 p-3.5 rounded-2xl bg-[#F7F8FA]">
            <p className="text-[11px] font-medium text-[#6B7684]">총 순자산</p>
            <p className="text-lg font-bold text-[#191F28] tabular-nums mt-0.5">
              {formatKRW(netWorthKRW)}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#3182F6]/10 text-[#3182F6] font-semibold'
                    : 'text-[#4E5968] hover:bg-[#F7F8FA]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#ECEEF2] space-y-2">
          <button
            onClick={() => setQuickAddOpen(true)}
            className="w-full h-11 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white text-sm font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} />
            거래 입력
          </button>
          <button
            onClick={handleLogout}
            className="w-full h-9 rounded-xl text-xs text-[#8B95A1] hover:text-[#4E5968] hover:bg-[#F7F8FA] flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isDemo ? '체험 종료 · 로그인' : '로그아웃'}
          </button>
        </div>
      </aside>

      {/* 메인 콘텐츠 영역 */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* 상단 헤더 */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-[#ECEEF2] px-4 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
              className="p-1.5 rounded-lg hover:bg-[#F2F4F6] text-[#4E5968] cursor-pointer"
              aria-label="이전 달"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-base font-bold tabular-nums text-[#191F28] min-w-[82px] text-center">
              {monthKey.replace('-', '.')}
            </span>
            <button
              onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
              className="p-1.5 rounded-lg hover:bg-[#F2F4F6] text-[#4E5968] cursor-pointer"
              aria-label="다음 달"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {ledger.households.length > 1 && (
            <select
              value={ledger.activeHouseholdId}
              onChange={(e) => ledger.setActiveHouseholdId(e.target.value)}
              className="text-xs font-medium bg-[#F2F4F6] text-[#333D4B] rounded-lg px-2.5 py-1.5 outline-none"
            >
              {ledger.households.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          )}
        </header>

        {/* 본문 */}
        <main className="flex-1 p-4 lg:p-8 pb-24 lg:pb-10 max-w-6xl w-full mx-auto">
          {isDemo && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-[#3182F6]/10 border border-[#3182F6]/20 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium text-[#1B64DA]">
                체험 모드로 둘러보는 중입니다 · 샘플 데이터로 자유롭게 테스트할 수 있으며 서버에는 저장되지 않습니다.
              </p>
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-lg bg-[#3182F6] hover:bg-[#1B64DA] text-white text-xs font-semibold transition cursor-pointer shrink-0"
              >
                로그인 / 회원가입
              </button>
            </div>
          )}
          {ledger.loading ? (
            <div className="py-24 text-center text-sm text-[#8B95A1]">데이터를 불러오는 중...</div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  monthKey={monthKey}
                  transactions={ledger.transactions}
                  accounts={ledger.accounts}
                  categories={ledger.categories}
                  holdings={ledger.holdings}
                  prices={ledger.prices}
                  usdKrw={ledger.usdKrw}
                  netWorthKRW={netWorthKRW}
                />
              )}
              {activeTab === 'transactions' && (
                <TransactionsView
                  monthKey={monthKey}
                  transactions={ledger.transactions}
                  accounts={ledger.accounts}
                  categories={ledger.categories}
                  onUpdate={ledger.updateTransaction}
                  onDelete={ledger.deleteTransaction}
                  onBatchImport={ledger.addTransactionsBatch}
                />
              )}
              {activeTab === 'portfolio' && (
                <PortfolioView
                  accounts={ledger.accounts}
                  holdings={ledger.holdings}
                  prices={ledger.prices}
                  usdKrw={ledger.usdKrw}
                  onUpsertHolding={ledger.upsertHolding}
                  onDeleteHolding={ledger.deleteHolding}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  isDemo={isDemo}
                  members={ledger.members}
                  accounts={ledger.accounts}
                  categories={ledger.categories}
                  onAddAccount={ledger.addAccount}
                  onUpdateBalance={ledger.updateAccountBalance}
                  onAddCategory={ledger.addCategory}
                  onCreateInvite={ledger.createInviteCode}
                  onAcceptInvite={ledger.acceptInviteCode}
                  onLogout={handleLogout}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* 모바일 하단 5탭 네비게이션 */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#ECEEF2] h-16 px-2 flex items-center justify-around z-30">
        {navItems.slice(0, 2).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-medium px-3 py-1 ${
              activeTab === id ? 'text-[#3182F6]' : 'text-[#8B95A1]'
            }`}
          >
            <Icon className="w-5 h-5" strokeWidth={1.75} />
            {label}
          </button>
        ))}

        <button
          onClick={() => setQuickAddOpen(true)}
          className="w-12 h-12 -mt-5 rounded-full bg-[#3182F6] text-white shadow-md flex items-center justify-center active:scale-95 transition"
          aria-label="빠른 거래 입력"
        >
          <Plus className="w-6 h-6" strokeWidth={2.2} />
        </button>

        {navItems.slice(2).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-medium px-3 py-1 ${
              activeTab === id ? 'text-[#3182F6]' : 'text-[#8B95A1]'
            }`}
          >
            <Icon className="w-5 h-5" strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </nav>

      {/* 빠른 거래 입력 모달 / 바텀시트 */}
      {quickAddOpen && (
        <QuickAddModal
          accounts={ledger.accounts}
          categories={ledger.categories}
          onClose={() => setQuickAddOpen(false)}
          onSubmit={ledger.addTransaction}
          onBatchSubmit={ledger.addTransactionsBatch}
        />
      )}
    </div>
  );
}
