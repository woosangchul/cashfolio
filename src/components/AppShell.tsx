'use client';

import Image from 'next/image';
import { useState } from 'react';
import {
  Home,
  ReceiptText,
  Landmark,
  Layers,
  Settings,
  Menu,
  Plus,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Eye,
  EyeOff,
  Flag,
  Calendar,
  Bell,
} from 'lucide-react';
import { clearDemoCookie, DEMO_STORAGE_KEY } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/client';
import { useLedgerData } from '@/hooks/useLedgerData';
import { formatMonthLabel, getMonthKey, shiftMonth } from '@/lib/format';
import DashboardView, { type AppTab } from './DashboardView';
import TransactionsView from './TransactionsView';
import PortfolioLabView from './PortfolioLabView';
import AccountsView, { type AccountsSubTab } from './AccountsView';
import SettingsView from './SettingsView';
import QuickAddModal from './QuickAddModal';
import DashboardModals, { useDashboardAlerts, type ActiveHeaderModal } from './DashboardModals';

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
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [accountsSubTab, setAccountsSubTab] = useState<AccountsSubTab>('accounts');
  const [focusedGoalId, setFocusedGoalId] = useState<string | null>(null);
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey(new Date()));
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveHeaderModal>(null);

  const openSavingsGoals = (goalId?: string) => {
    setFocusedGoalId(goalId ?? null);
    setAccountsSubTab('goals');
    setActiveTab('accounts');
  };

  // 순자산 실시간 산출 (입출금/현금/예수금 + 주식 평가액 + 카드/대출 음수 잔액)
  const stockEvalKRW = ledger.holdings.reduce((sum, h) => {
    const unitPrice = ledger.prices[h.ticker]?.close_price ?? h.avg_price;
    const fx = h.currency === 'USD' ? ledger.usdKrw : 1;
    return sum + h.quantity * unitPrice * fx;
  }, 0);

  const accountTotalKRW = ledger.accounts.reduce((sum, a) => sum + a.balance, 0);
  const netWorthKRW = accountTotalKRW + stockEvalKRW;

  const activeHousehold = ledger.households.find((h) => h.id === ledger.activeHouseholdId);
  const alerts = useDashboardAlerts({
    monthKey,
    transactions: ledger.transactions,
    categories: ledger.categories,
    accounts: ledger.accounts,
  });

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

  const desktopNavItems: { id: AppTab; label: string; icon: typeof Home; badge?: string }[] = [
    { id: 'dashboard', label: '홈 · 전체', icon: Home },
    { id: 'transactions', label: '소비 내역', icon: ReceiptText },
    { id: 'portfolioLab', label: '포트폴리오 관리', icon: Layers },
    { id: 'accounts', label: '계좌 · 대출', icon: Landmark },
    { id: 'settings', label: '설정', icon: Settings },
  ];

  const mobileNavItems: { id: AppTab; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: '홈', icon: Home },
    { id: 'transactions', label: '소비', icon: ReceiptText },
    { id: 'portfolioLab', label: '포트폴리오', icon: Layers },
    { id: 'accounts', label: '계좌', icon: Landmark },
    { id: 'settings', label: '전체', icon: Menu },
  ];

  const brandName = activeHousehold?.name?.replace(' (체험)', '') ?? '우리집 자산';
  const monthNum = Number(monthKey.split('-')[1]);

  return (
    <div className="min-h-screen flex bg-[#F2F4F6] text-[#181C23]">
      {/* Persistent Left Navigation Rail (Desktop / Tablet) */}
      <aside className="hidden md:flex w-[220px] shrink-0 bg-white border-r border-[#E5E8EB] p-5 flex-col justify-between min-h-screen sticky top-0 self-start z-30">
        <div className="flex flex-col gap-8">
          {/* Brand Identity */}
          <div className="flex items-center gap-3 px-1">
            <Image
              src="/icon-192.png"
              alt={brandName}
              width={36}
              height={36}
              className="w-9 h-9 rounded-[12px] object-cover shrink-0"
              priority
            />
            <div className="flex flex-col min-w-0">
              <span className="text-[15px] font-bold text-[#181C23] truncate" title={userEmail}>
                {brandName}
              </span>
              <span className="text-[12px] font-medium text-[#4E5968] truncate">가계 · 투자 통합</span>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="주 메뉴" className="flex flex-col gap-1">
            {desktopNavItems.map(({ id, label, icon: Icon, badge }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-[12px] text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E8F3FF] text-[#0059B9] text-[13px] font-semibold'
                      : 'text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23] text-[14px] font-medium'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.1 : 1.75} />
                  <span className="truncate flex-1">{label}</span>
                  {badge && (
                    <span className="px-1.5 py-0.5 rounded bg-[#FFF8E6] text-[#B45309] text-[10px] font-bold shrink-0">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Primary Quick-Entry CTA & Account Action */}
        <div className="pt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} />
            <span>내역 빠르게 쓰기</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-9 rounded-[12px] text-[12px] text-[#858E9A] hover:text-[#4E5968] hover:bg-[#F7F8FA] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isDemo ? '체험 종료 · 로그인' : '로그아웃'}
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Sticky Header */}
        <header className="md:hidden sticky top-0 z-20 bg-[#F2F4F6]/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Image
              src="/icon-192.png"
              alt={brandName}
              width={32}
              height={32}
              className="w-8 h-8 rounded-[12px] object-cover shrink-0"
              priority
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-[15px] font-bold text-[#181C23] whitespace-nowrap">
                {activeTab === 'transactions' ? '소비 내역' : brandName}
              </h1>
              <div className="inline-flex items-center text-[12px] font-medium text-[#4E5968] tabular-nums shrink-0">
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
                  aria-label="이전 달"
                  className="p-0.5 rounded-full hover:bg-white cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-0.5">{monthNum}월</span>
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
                  aria-label="다음 달"
                  className="p-0.5 rounded-full hover:bg-white cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setHideAmounts((v) => !v)}
              aria-pressed={hideAmounts}
              aria-label={hideAmounts ? '금액 표시' : '금액 숨기기'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
            >
              {hideAmounts ? <EyeOff className="w-[17px] h-[17px]" /> : <Eye className="w-[17px] h-[17px]" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('goals')}
              aria-label="모으기 목표 보기"
              aria-haspopup="dialog"
              className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
            >
              <Flag className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('schedule')}
              aria-label="다가오는 일정 보기"
              aria-haspopup="dialog"
              className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
            >
              <Calendar className="w-[17px] h-[17px]" />
              {alerts.hasScheduleDot && (
                <span aria-hidden="true" className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C93945]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('notifications')}
              aria-label="알림 보기"
              aria-haspopup="dialog"
              className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
            >
              <Bell className="w-[17px] h-[17px]" />
              {alerts.hasNotificationDot && (
                <span aria-hidden="true" className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C93945]" />
              )}
            </button>
          </div>
        </header>

        {/* Main Dashboard Canvas */}
        <main className="flex-1 min-w-0 w-full max-w-[1280px] mx-auto px-4 md:px-8 pt-1 md:pt-6 pb-32 md:pb-8 flex flex-col gap-4 md:gap-5">
          {/* Desktop Top Bar */}
          <header className="hidden md:flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center gap-1 bg-white rounded-full px-2 py-1">
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
                  aria-label="이전 달"
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-[18px] h-[18px]" />
                </button>
                <h1 className="text-[17px] font-bold text-[#181C23] px-1 tabular-nums">
                  {formatMonthLabel(monthKey)}
                </h1>
                <button
                  type="button"
                  onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
                  aria-label="다음 달"
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#4E5968] hover:bg-[#F7F8FA] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-[18px] h-[18px]" />
                </button>
              </div>

              <span className="font-mono-num text-[12px] font-semibold text-[#4E5968] bg-white px-3 py-1.5 rounded-full tabular-nums">
                USD {Math.round(ledger.usdKrw).toLocaleString('ko-KR')}원
              </span>

              {ledger.households.length > 1 && (
                <select
                  value={ledger.activeHouseholdId}
                  onChange={(e) => ledger.setActiveHouseholdId(e.target.value)}
                  className="text-[12px] font-semibold bg-white text-[#181C23] rounded-full px-3 py-1.5 outline-none cursor-pointer"
                >
                  {ledger.households.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHideAmounts((v) => !v)}
                aria-pressed={hideAmounts}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
              >
                {hideAmounts ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                <span className="text-[12px] font-medium">{hideAmounts ? '금액 숨김' : '금액 표시'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('goals')}
                aria-label="모으기 목표 보기"
                aria-haspopup="dialog"
                title="모으기 목표"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
              >
                <Flag className="w-[19px] h-[19px]" />
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('schedule')}
                aria-label="다가오는 일정 보기"
                aria-haspopup="dialog"
                title="다가오는 일정"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
              >
                <Calendar className="w-[19px] h-[19px]" />
                {alerts.hasScheduleDot && (
                  <span aria-hidden="true" className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#C93945]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('notifications')}
                aria-label="알림 보기"
                aria-haspopup="dialog"
                title="알림"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
              >
                <Bell className="w-[19px] h-[19px]" />
                {alerts.hasNotificationDot && (
                  <span aria-hidden="true" className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#C93945]" />
                )}
              </button>
            </div>
          </header>

          {isDemo && (
            <div className="px-4 py-2.5 rounded-[16px] bg-[#E8F3FF] flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] font-medium text-[#0059B9]">
                체험 모드로 둘러보는 중입니다 · 샘플 데이터로 자유롭게 테스트할 수 있으며 서버에는 저장되지 않습니다.
              </p>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-[10px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
              >
                로그인 / 회원가입
              </button>
            </div>
          )}

          {ledger.loading ? (
            <div className="py-24 text-center text-sm text-[#858E9A]">데이터를 불러오는 중...</div>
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
                  snapshots={ledger.snapshots}
                  savingsGoals={ledger.savingsGoals}
                  usdKrw={ledger.usdKrw}
                  netWorthKRW={netWorthKRW}
                  hideAmounts={hideAmounts}
                  targetAlloc={ledger.settings.target_alloc}
                  onSaveTargetAlloc={(target_alloc) =>
                    ledger.updateHouseholdSettings({ target_alloc })
                  }
                  onNavigateTab={setActiveTab}
                  onOpenSavingsGoals={openSavingsGoals}
                />
              )}
              {activeTab === 'transactions' && (
                <TransactionsView
                  monthKey={monthKey}
                  transactions={ledger.transactions}
                  accounts={ledger.accounts}
                  categories={ledger.categories}
                  hideAmounts={hideAmounts}
                  onUpdate={ledger.updateTransaction}
                  onDelete={ledger.deleteTransaction}
                  onBatchImport={ledger.addTransactionsBatch}
                  onUpdateCategoryBudgets={ledger.updateCategoryBudgets}
                />
              )}
              {activeTab === 'portfolioLab' && (
                <PortfolioLabView
                  householdId={ledger.activeHouseholdId}
                  isDemo={isDemo}
                  hideAmounts={hideAmounts}
                />
              )}
              {activeTab === 'accounts' && (
                <AccountsView
                  accounts={ledger.accounts}
                  holdings={ledger.holdings}
                  prices={ledger.prices}
                  transactions={ledger.transactions}
                  savingsGoals={ledger.savingsGoals}
                  monthKey={monthKey}
                  usdKrw={ledger.usdKrw}
                  hideAmounts={hideAmounts}
                  subTab={accountsSubTab}
                  onSubTabChange={setAccountsSubTab}
                  focusedGoalId={focusedGoalId}
                  onClearFocusedGoal={() => setFocusedGoalId(null)}
                  onAddAccount={ledger.addAccount}
                  onUpdateAccount={ledger.updateAccount}
                  onDeleteAccount={ledger.deleteAccount}
                  onAddTransaction={ledger.addTransaction}
                  onAddSavingsGoal={ledger.addSavingsGoal}
                  onUpdateSavingsGoal={ledger.updateSavingsGoal}
                  onDeleteSavingsGoal={ledger.deleteSavingsGoal}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  isDemo={isDemo}
                  householdId={ledger.activeHouseholdId}
                  members={ledger.members}
                  accounts={ledger.accounts}
                  categories={ledger.categories}
                  onAddAccount={async (p) => {
                    await ledger.addAccount(p);
                  }}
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

      {/* Thumb-Zone Quick Entry FAB (Mobile) */}
      <div className="md:hidden fixed bottom-20 right-4 z-30">
        <button
          type="button"
          onClick={() => setQuickAddOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-3 rounded-full bg-[#0059B9] hover:bg-[#1071E5] text-white shadow-lg transition-colors cursor-pointer"
        >
          <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} />
          <span className="text-[13px] font-semibold">내역 쓰기</span>
        </button>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="하단 탭 바"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E8EB] px-1 py-2 grid grid-cols-5"
      >
        {mobileNavItems.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 cursor-pointer ${
                active ? 'text-[#0059B9]' : 'text-[#4E5968]'
              }`}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.1 : 1.75} />
              <span className="text-[12px] font-medium">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals: Quick Add & Header Modals */}
      {quickAddOpen && (
        <QuickAddModal
          accounts={ledger.accounts}
          categories={ledger.categories}
          savingsGoals={ledger.savingsGoals}
          onClose={() => setQuickAddOpen(false)}
          onSubmit={ledger.addTransaction}
          onBatchSubmit={ledger.addTransactionsBatch}
        />
      )}

      <DashboardModals
        activeModal={activeModal}
        onClose={() => setActiveModal(null)}
        monthKey={monthKey}
        netWorthKRW={netWorthKRW}
        accounts={ledger.accounts}
        categories={ledger.categories}
        transactions={ledger.transactions}
        holdings={ledger.holdings}
        prices={ledger.prices}
        savingsGoals={ledger.savingsGoals}
        usdKrw={ledger.usdKrw}
        hideAmounts={hideAmounts}
        goalTargets={ledger.settings.goals}
        onSaveGoals={(goals) => ledger.updateHouseholdSettings({ goals })}
        onManageSavingsGoals={openSavingsGoals}
      />
    </div>
  );
}
