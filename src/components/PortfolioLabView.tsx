'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Briefcase,
  Target,
  TrendingUp,
  ShieldAlert,
  RefreshCw,
  BarChart3,
  CalendarDays,
  Flame,
  Scale,
  History,
  SlidersHorizontal,
  Database,
  BookOpen,
  RotateCcw,
  Trash2,
  LayoutGrid,
  ChevronDown,
  PieChart,
  Compass,
  X,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { type LabTabId } from './portfolio-lab/types';
import { computePortfolioLab } from './portfolio-lab/calculations';
import { usePortfolioLabData } from '@/hooks/usePortfolioLabData';
import { DashboardSection, HoldingsSection, TransactionsSection } from './portfolio-lab/OverviewSections';
import {
  BenchmarkSection,
  PerformanceSection,
  RebalancingSection,
  RiskSection,
  StrategySection,
} from './portfolio-lab/AnalyticsSections';
import {
  CalendarSection,
  FixedRatioSection,
  GoalsSimSection,
  MonthlySection,
} from './portfolio-lab/PlanningSections';
import { GuideSection, QuotesSection, SettingsSection } from './portfolio-lab/SystemSections';

type LabGroupId = 'overview' | 'analytics' | 'planning' | 'system';

interface LabGroupMeta {
  id: LabGroupId;
  label: string;
  shortLabel: string;
  accentDot: string;
  icon: typeof LayoutDashboard;
}

interface LabTabMeta {
  id: LabTabId;
  label: string;
  description: string;
  group: LabGroupId;
  icon: typeof LayoutDashboard;
}

const LAB_GROUPS: LabGroupMeta[] = [
  { id: 'overview', label: '자산 현황', shortLabel: '현황', accentDot: 'bg-[#0059B9]', icon: PieChart },
  { id: 'analytics', label: '성과 · 분석', shortLabel: '분석', accentDot: 'bg-[#027E4D]', icon: TrendingUp },
  { id: 'planning', label: '계획 · 시뮬', shortLabel: '계획', accentDot: 'bg-[#7C3AED]', icon: Compass },
  { id: 'system', label: '설정 · 관리', shortLabel: '관리', accentDot: 'bg-[#64748B]', icon: SlidersHorizontal },
];

const LAB_TABS: LabTabMeta[] = [
  // 현황 (3)
  {
    id: 'dashboard',
    label: '대시보드',
    description: '총자산, 누적 수익률, 테시스 비중과 핵심 알림을 한눈에 확인합니다.',
    group: 'overview',
    icon: LayoutDashboard,
  },
  {
    id: 'holdings',
    label: '보유종목',
    description: '종목별 평균단가, 평가손익, 비중 및 목표 대비 상태를 조회합니다.',
    group: 'overview',
    icon: Briefcase,
  },
  {
    id: 'transactions',
    label: '거래내역',
    description: '매수·매도·배당·입출금 원장과 이동평균·수수료 자동 계산을 관리합니다.',
    group: 'overview',
    icon: ArrowLeftRight,
  },
  // 분석 (5)
  {
    id: 'performance',
    label: '성과분석',
    description: 'TWR, CAGR, XIRR, 샤프지수 등 기간별 투자 성과를 정밀 분석합니다.',
    group: 'analytics',
    icon: TrendingUp,
  },
  {
    id: 'risk',
    label: '리스크관리',
    description: '종목 집중도(HHI), 최대낙폭(MDD), 변동성 경고 지표를 점검합니다.',
    group: 'analytics',
    icon: ShieldAlert,
  },
  {
    id: 'strategy',
    label: '전략관리',
    description: '투자 전략과 테시스별 목표 비중 구성을 설계하고 비교합니다.',
    group: 'analytics',
    icon: Target,
  },
  {
    id: 'rebalancing',
    label: '리밸런싱',
    description: '목표 비중 대비 괴리를 계산해 매수·매도 조정 수량을 제안합니다.',
    group: 'analytics',
    icon: RefreshCw,
  },
  {
    id: 'benchmark',
    label: '벤치마크',
    description: 'KOSPI, S&P500 등 주요 지수 대비 초과수익(Alpha)을 비교합니다.',
    group: 'analytics',
    icon: BarChart3,
  },
  // 계획 (4)
  {
    id: 'calendar',
    label: '적립캘린더',
    description: '24개월 정액(DCA)·가치평균(VA) 적립 스케줄을 시뮬레이션합니다.',
    group: 'planning',
    icon: CalendarDays,
  },
  {
    id: 'goals',
    label: '목표시뮬',
    description: '목표 자산과 FIRE 은퇴 시점을 복리 수익률 기준으로 예측합니다.',
    group: 'planning',
    icon: Flame,
  },
  {
    id: 'fixedRatio',
    label: '정률투자',
    description: '종목별 목표 비중·목표가에 맞춘 정률 매매 기준을 계산합니다.',
    group: 'planning',
    icon: Scale,
  },
  {
    id: 'monthly',
    label: '월별평가',
    description: '월간 자산 추이와 수익률 인덱스 히스토리를 기록·확인합니다.',
    group: 'planning',
    icon: History,
  },
  // 관리 (3)
  {
    id: 'settings',
    label: '설정',
    description: '환율, 수수료·세율, 전략 기준값과 9가지 입력 검증 상태를 관리합니다.',
    group: 'system',
    icon: SlidersHorizontal,
  },
  {
    id: 'quotes',
    label: '시세보강',
    description: '종목별 현재가, 시가총액 및 벤치마크 기준가를 직접 수정합니다.',
    group: 'system',
    icon: Database,
  },
  {
    id: 'guide',
    label: '가이드',
    description: '포트폴리오 시트 구조, 계산 공식 및 활용 팁을 안내합니다.',
    group: 'system',
    icon: BookOpen,
  },
];

const TAB_MAP: Record<LabTabId, LabTabMeta> = LAB_TABS.reduce(
  (acc, tab) => {
    acc[tab.id] = tab;
    return acc;
  },
  {} as Record<LabTabId, LabTabMeta>
);

const TABS_BY_GROUP: Record<LabGroupId, LabTabMeta[]> = {
  overview: LAB_TABS.filter((t) => t.group === 'overview'),
  analytics: LAB_TABS.filter((t) => t.group === 'analytics'),
  planning: LAB_TABS.filter((t) => t.group === 'planning'),
  system: LAB_TABS.filter((t) => t.group === 'system'),
};

export default function PortfolioLabView({
  householdId,
  isDemo = false,
  hideAmounts = false,
}: {
  householdId: string;
  isDemo?: boolean;
  hideAmounts?: boolean;
}) {
  const [subTab, setSubTab] = useState<LabTabId>('dashboard');
  const [lastTabByGroup, setLastTabByGroup] = useState<Record<LabGroupId, LabTabId>>({
    overview: 'dashboard',
    analytics: 'performance',
    planning: 'calendar',
    system: 'settings',
  });
  const [menuOpen, setMenuOpen] = useState(false);

  const lab = usePortfolioLabData(householdId, isDemo);
  const { state, dbStatus, syncState, errorMsg } = lab;

  const computed = useMemo(() => computePortfolioLab(state), [state]);

  const activeTabMeta = TAB_MAP[subTab];
  const activeGroup = activeTabMeta.group;
  const activeGroupTabs = TABS_BY_GROUP[activeGroup];

  // 리스크 경고 건수 계산
  const riskAlertCount = useMemo(() => {
    const r = computed.risks;
    return [r.singleRisk, r.top5Risk, r.hhiRisk, r.thesisRisk, r.drawdownRisk, r.mddRisk].filter(
      (item) => item.level === 'risk'
    ).length;
  }, [computed.risks]);

  const handleSelectTab = (nextTab: LabTabId) => {
    const grp = TAB_MAP[nextTab].group;
    setSubTab(nextTab);
    setLastTabByGroup((prev) => ({ ...prev, [grp]: nextTab }));
    setMenuOpen(false);
  };

  const handleSelectGroup = (grp: LabGroupId) => {
    if (grp === activeGroup) return;
    setSubTab(lastTabByGroup[grp] ?? TABS_BY_GROUP[grp][0].id);
    setMenuOpen(false);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleLoadSample = () => {
    if (
      state.txs.length > 0 &&
      !confirm('현재 저장된 포트폴리오 데이터를 샘플 데이터로 덮어쓸까요?')
    ) {
      return;
    }
    void lab.loadSampleData();
  };
  const handleClearEmpty = () => {
    if (confirm('포트폴리오 관리의 모든 거래·목표·시세 데이터를 초기화할까요?')) {
      void lab.clearAllData();
    }
  };

  const getTabBadge = (tabId: LabTabId): { text: string; tone: 'neutral' | 'risk' | 'warn' } | null => {
    if (tabId === 'holdings' && computed.holdings.length > 0) {
      return { text: String(computed.holdings.length), tone: 'neutral' };
    }
    if (tabId === 'transactions' && state.txs.length > 0) {
      return { text: String(state.txs.length), tone: 'neutral' };
    }
    if (tabId === 'risk' && riskAlertCount > 0) {
      return { text: String(riskAlertCount), tone: 'risk' };
    }
    if (tabId === 'settings' && computed.issueCheckCount > 0) {
      return { text: String(computed.issueCheckCount), tone: 'warn' };
    }
    return null;
  };

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* Unified Two-Tier Navigation Header */}
      <section className="bg-white rounded-[24px] border border-[#ECEEF2] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {/* Top Row: Title, Contextual Subtitle & Utility Actions */}
        <div className="px-4 md:px-6 pt-4 md:pt-5 pb-3.5 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[18px] md:text-[20px] font-bold tracking-[-0.02em] text-[#181C23]">
                  포트폴리오 관리
                </h2>
                {dbStatus === 'loading' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F2F4F6] text-[#6B7684] text-[11px] font-semibold">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    불러오는 중
                  </span>
                )}
                {dbStatus === 'connected' && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      syncState === 'error'
                        ? 'bg-[#FDECEF] text-[#C93945]'
                        : syncState === 'saving'
                          ? 'bg-[#E8F3FF] text-[#0059B9]'
                          : 'bg-[#E8F7F0] text-[#027E4D]'
                    }`}
                  >
                    {syncState === 'saving' ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        DB 저장 중
                      </>
                    ) : syncState === 'error' ? (
                      <>
                        <AlertTriangle className="w-3 h-3" />
                        저장 오류
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        {syncState === 'saved' ? 'DB 저장됨' : '독립 DB · 가족공유'}
                      </>
                    )}
                  </span>
                )}
                {dbStatus === 'demo' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[11px] font-semibold">
                    체험 모드 · 로컬 저장
                  </span>
                )}
                {dbStatus === 'table_missing' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF4E5] text-[#B45309] text-[11px] font-semibold">
                    <AlertTriangle className="w-3 h-3" />
                    DB 테이블 미생성 · 로컬 임시저장
                  </span>
                )}
                {dbStatus === 'error' && (
                  <button
                    type="button"
                    onClick={() => void lab.reload()}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDECEF] text-[#C93945] text-[11px] font-semibold cursor-pointer"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    DB 연결 오류 · 재시도
                  </button>
                )}
              </div>
              <p className="text-[12px] md:text-[13px] text-[#6B7684] leading-relaxed">
                {activeTabMeta.description}
              </p>
            </div>

            {/* Right Utility Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className={`h-8 px-3 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  menuOpen
                    ? 'bg-[#181C23] text-white'
                    : 'bg-[#F2F4F6] hover:bg-[#E5E8EB] text-[#333D4B]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>전체 메뉴</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-[#E5E8EB] mx-0.5" />

              <button
                type="button"
                onClick={handleLoadSample}
                title="샘플 데이터 복원"
                className="h-8 px-2.5 rounded-[10px] text-[#4E5968] hover:text-[#0059B9] hover:bg-[#E8F3FF]/70 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">샘플 복원</span>
              </button>
              <button
                type="button"
                onClick={handleClearEmpty}
                title="빈 시트로 초기화"
                className="h-8 px-2.5 rounded-[10px] text-[#6B7684] hover:text-[#C93945] hover:bg-[#FDECEF]/70 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">빈 시트</span>
              </button>
            </div>
          </div>

          {/* Tier 1: 4-Category Segmented Control */}
          <div className="flex items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="포트폴리오 대분류"
              className="w-full sm:w-auto grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-[14px] bg-[#F2F4F6]"
            >
              {LAB_GROUPS.map((grp) => {
                const Icon = grp.icon;
                const isActive = activeGroup === grp.id;
                const hasAlert =
                  (grp.id === 'analytics' && riskAlertCount > 0) ||
                  (grp.id === 'system' && computed.issueCheckCount > 0);
                return (
                  <button
                    key={grp.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectGroup(grp.id)}
                    className={`relative inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#181C23] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-[#6B7684] hover:text-[#181C23]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#0059B9]' : 'text-[#8B95A1]'}`}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    <span className="hidden sm:inline">{grp.label}</span>
                    <span className="sm:hidden">{grp.shortLabel}</span>
                    {hasAlert && (
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          grp.id === 'analytics' ? 'bg-[#C93945]' : 'bg-[#D97706]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="hidden lg:flex items-center gap-1.5 text-[12px] text-[#8B95A1] tabular-nums">
              <span>{LAB_GROUPS.find((g) => g.id === activeGroup)?.label}</span>
              <span>/</span>
              <span className="font-semibold text-[#333D4B]">{activeTabMeta.label}</span>
            </div>
          </div>
        </div>

        {/* Tier 2: Clean Contextual Sub-Tabs (3~5 items only) */}
        <nav
          aria-label="세부 메뉴"
          className="border-t border-[#F2F4F6] bg-[#FAFBFD] px-4 md:px-6 flex items-center gap-5 md:gap-6 overflow-x-auto"
        >
          {activeGroupTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = subTab === tab.id;
            const badge = getTabBadge(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative shrink-0 inline-flex items-center gap-1.5 py-3 text-[13px] transition-colors cursor-pointer ${
                  isActive
                    ? 'font-bold text-[#0059B9]'
                    : 'font-medium text-[#6B7684] hover:text-[#181C23]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={isActive ? 2.2 : 1.75} />
                <span>{tab.label}</span>
                {badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums ${
                      badge.tone === 'risk'
                        ? 'bg-[#FDECEF] text-[#C93945]'
                        : badge.tone === 'warn'
                          ? 'bg-[#FFF4E5] text-[#B45309]'
                          : isActive
                            ? 'bg-[#E8F3FF] text-[#0059B9]'
                            : 'bg-[#ECEEF2] text-[#4E5968]'
                    }`}
                  >
                    {badge.text}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0 h-[2.5px] rounded-full bg-[#0059B9]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Expandable Quick Directory (All 15 Views in 4 Clean Columns) */}
        {menuOpen && (
          <div className="border-t border-[#E5E8EB] bg-white px-4 md:px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[12px] font-semibold text-[#4E5968]">
                전체 화면 바로가기 · 15개 기능
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="전체 메뉴 닫기"
                className="w-7 h-7 rounded-full hover:bg-[#F2F4F6] text-[#6B7684] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {LAB_GROUPS.map((grp) => (
                <div key={grp.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 px-2 pb-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${grp.accentDot}`} />
                    <span className="text-[11px] font-bold text-[#6B7684] tracking-wide">
                      {grp.label}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {TABS_BY_GROUP[grp.id].map((tab) => {
                      const Icon = tab.icon;
                      const isActive = subTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleSelectTab(tab.id)}
                          className={`w-full flex items-start gap-2.5 p-2 rounded-[12px] text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#E8F3FF] text-[#0059B9]'
                              : 'hover:bg-[#F7F8FA] text-[#181C23]'
                          }`}
                        >
                          <div
                            className={`w-7 h-7 rounded-[9px] shrink-0 inline-flex items-center justify-center mt-0.5 ${
                              isActive
                                ? 'bg-[#0059B9] text-white'
                                : 'bg-[#F2F4F6] text-[#4E5968]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-[13px] font-semibold leading-tight">
                              {tab.label}
                            </span>
                            <span className="text-[11px] text-[#6B7684] line-clamp-1 mt-0.5">
                              {tab.description}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* DB 마이그레이션 안내 배너 (테이블 미생성 시) */}
      {dbStatus === 'table_missing' && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-[20px] px-4 md:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-bold text-[#92400E]">
              Supabase에 포트폴리오 관리 전용 테이블(pm_*)을 먼저 생성해 주세요
            </span>
            <p className="text-[12px] text-[#B45309]">
              <code className="px-1.5 py-0.5 rounded bg-white/80 font-mono text-[11px]">
                supabase/migrations/20261220_add_portfolio_manager.sql
              </code>{' '}
              파일을 Supabase SQL Editor에서 실행하면 기존 주식·가계부 데이터와 무관하게 DB에 자동 저장됩니다. (실행 전까지는 브라우저 로컬에 임시 저장됩니다.)
            </p>
          </div>
          <button
            type="button"
            onClick={() => void lab.reload()}
            className="h-8 px-3 rounded-[10px] bg-[#92400E] hover:bg-[#78350F] text-white text-[12px] font-semibold cursor-pointer shrink-0 transition-colors"
          >
            다시 연결 확인
          </button>
        </div>
      )}

      {errorMsg && dbStatus !== 'table_missing' && (
        <div className="bg-[#FDECEF] border border-[#F8C6CE] rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-3 text-[12px] text-[#C93945]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void lab.reload()}
            className="px-2.5 py-1 rounded-[8px] bg-white font-semibold cursor-pointer shrink-0"
          >
            다시 불러오기
          </button>
        </div>
      )}

      {/* Active Section */}
      {dbStatus === 'loading' ? (
        <div className="bg-white rounded-[24px] border border-[#ECEEF2] py-20 flex items-center justify-center gap-2 text-[13px] text-[#6B7684]">
          <Loader2 className="w-4 h-4 animate-spin text-[#0059B9]" />
          <span>포트폴리오 데이터를 불러오는 중...</span>
        </div>
      ) : (
      <>
      {subTab === 'dashboard' && (
        <DashboardSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onNavigate={handleSelectTab}
        />
      )}
      {subTab === 'holdings' && (
        <HoldingsSection
          computed={computed}
          hideAmounts={hideAmounts}
          onNavigate={handleSelectTab}
        />
      )}
      {subTab === 'transactions' && (
        <TransactionsSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onAddTx={(tx) => void lab.addTx(tx)}
          onDeleteTx={(id) => void lab.deleteTx(id)}
          onSortByDate={() => void lab.sortTxsByDate()}
        />
      )}
      {subTab === 'strategy' && (
        <StrategySection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onChangeStrategy={(strategy) => lab.updateSettings({ strategy })}
          onNavigate={handleSelectTab}
        />
      )}
      {subTab === 'performance' && (
        <PerformanceSection state={state} computed={computed} hideAmounts={hideAmounts} />
      )}
      {subTab === 'risk' && (
        <RiskSection computed={computed} hideAmounts={hideAmounts} />
      )}
      {subTab === 'rebalancing' && (
        <RebalancingSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onUpdateLastRebalance={(lastRebalanceDate) => lab.updateSettings({ lastRebalanceDate })}
          onChangeStrategy={(strategy) => lab.updateSettings({ strategy })}
        />
      )}
      {subTab === 'benchmark' && (
        <BenchmarkSection
          state={state}
          computed={computed}
          onChangeBm={lab.changeBm}
        />
      )}
      {subTab === 'calendar' && (
        <CalendarSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onUpdateCalendar={lab.updateCalendar}
        />
      )}
      {subTab === 'goals' && (
        <GoalsSimSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onUpdateFire={lab.updateFire}
        />
      )}
      {subTab === 'fixedRatio' && (
        <FixedRatioSection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onUpdateTarget={lab.updateTarget}
          onAddTarget={() => void lab.addTarget()}
          onDeleteTarget={(id) => void lab.deleteTarget(id)}
          onUpdateBasis={lab.updateSettings}
        />
      )}
      {subTab === 'monthly' && (
        <MonthlySection
          state={state}
          computed={computed}
          hideAmounts={hideAmounts}
          onUpdateMonthly={lab.updateMonthly}
        />
      )}
      {subTab === 'settings' && (
        <SettingsSection
          state={state}
          computed={computed}
          onUpdateSettings={lab.updateSettings}
        />
      )}
      {subTab === 'quotes' && (
        <QuotesSection
          state={state}
          computed={computed}
          onUpdateQuote={lab.updateQuote}
          onUpdateBenchmark={lab.updateBenchmark}
          onTouchRefresh={lab.touchRefresh}
        />
      )}
      {subTab === 'guide' && <GuideSection />}
      </>
      )}
    </div>
  );
}
