'use client';

import { useEffect, useMemo, useState } from 'react';
import { X, Pencil, Check } from 'lucide-react';
import type {
  Account,
  Category,
  GoalTargetsSettings,
  MarketPrice,
  PortfolioHolding,
  SavingsGoal,
  Transaction,
} from '@/types/database';
import { formatCompactKRW, formatKRW } from '@/lib/format';
import { getBackdropCloseProps } from '@/lib/modalBackdrop';
import { computeGoalStats } from './SavingsGoalsPanel';

export type ActiveHeaderModal = 'goals' | 'schedule' | 'notifications' | null;

interface ModalsProps {
  activeModal: ActiveHeaderModal;
  onClose: () => void;
  monthKey: string;
  netWorthKRW: number;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  savingsGoals: SavingsGoal[];
  usdKrw: number;
  hideAmounts: boolean;
  goalTargets: GoalTargetsSettings;
  onSaveGoals: (goals: GoalTargetsSettings) => Promise<void>;
  onManageSavingsGoals: (goalId?: string) => void;
}

export function useDashboardAlerts({
  transactions,
  categories,
  accounts,
}: {
  monthKey: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
}) {
  return useMemo(() => {
    // Upcoming schedule items built from recurring/fixed txs + card debts
    const todayDay = new Date().getDate();
    const recurringMap = new Map<string, { title: string; day: number; amount: number; kind: string; tone: 'blue' | 'green' | 'amber' | 'neutral' }>();

    transactions
      .filter((t) => t.is_recurring || t.expense_type === 'FIXED')
      .forEach((t) => {
        const day = Number(t.trans_date.slice(8, 10)) || 15;
        const key = t.memo || t.category_id || t.id;
        if (!recurringMap.has(key)) {
          recurringMap.set(key, {
            title: t.memo || categories.find((c) => c.id === t.category_id)?.name || '정기 지출',
            day,
            amount: t.flow_type === 'INCOME' ? t.amount : -t.amount,
            kind: t.flow_type === 'INCOME' ? '정기입금' : '고정지출',
            tone: t.flow_type === 'INCOME' ? 'green' : 'neutral',
          });
        }
      });

    accounts
      .filter((a) => a.type === 'CARD' && a.balance < 0)
      .forEach((card) => {
        recurringMap.set(`card-${card.id}`, {
          title: `${card.name} 대금 결제`,
          day: 25,
          amount: card.balance,
          kind: '카드결제',
          tone: 'amber',
        });
      });

    const scheduleItems = Array.from(recurringMap.values())
      .map((item) => {
        const diff = item.day >= todayDay ? item.day - todayDay : item.day + 30 - todayDay;
        return { ...item, dDay: diff };
      })
      .sort((a, b) => a.dDay - b.dDay)
      .slice(0, 5);

    const hasScheduleDot = scheduleItems.some((s) => s.dDay <= 7);
    const hasNotificationDot = hasScheduleDot;

    return { scheduleItems, hasScheduleDot, hasNotificationDot };
  }, [transactions, categories, accounts]);
}

export default function DashboardModals({
  activeModal,
  onClose,
  monthKey,
  netWorthKRW,
  accounts,
  categories,
  transactions,
  holdings,
  prices,
  savingsGoals,
  usdKrw,
  hideAmounts,
  goalTargets,
  onSaveGoals,
  onManageSavingsGoals,
}: ModalsProps) {
  const [editingGoal, setEditingGoal] = useState<keyof GoalTargetsSettings | null>(null);
  const [editGoalInput, setEditGoalInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  useEffect(() => {
    if (!activeModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal, onClose]);

  const { scheduleItems } = useDashboardAlerts({
    monthKey,
    transactions,
    categories,
    accounts,
  });

  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  const goalItems = useMemo(() => {
    const emergencyCash = accounts
      .filter((a) => a.type === 'BANK' && a.balance > 0)
      .reduce((s, a) => s + a.balance, 0);

    const investValue =
      holdings.reduce((s, h) => {
        const p = prices[h.ticker]?.close_price ?? h.avg_price;
        return s + h.quantity * p * (h.currency === 'USD' ? usdKrw : 1);
      }, 0) +
      accounts
        .filter((a) => a.type === 'BROKERAGE' && a.balance > 0)
        .reduce((s, a) => s + a.balance, 0);

    const yearPrefix = monthKey.slice(0, 4);
    const dividendCatIds = new Set(
      categories
        .filter((c) => c.flow_type === 'INCOME' && /배당|이자|금융/.test(c.name))
        .map((c) => c.id)
    );
    const dividendIncome = transactions
      .filter(
        (t) =>
          t.trans_date.startsWith(yearPrefix) &&
          t.flow_type === 'INCOME' &&
          ((t.category_id && dividendCatIds.has(t.category_id)) || /배당|이자/.test(t.memo))
      )
      .reduce((s, t) => s + t.amount, 0);

    return [
      {
        key: 'netWorth' as const,
        title: `순자산 ${formatCompactKRW(goalTargets.netWorth)} 달성`,
        current: Math.max(0, netWorthKRW),
        target: goalTargets.netWorth,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          netWorthKRW >= goalTargets.netWorth
            ? '목표 달성!'
            : `목표까지 ${mask(formatCompactKRW(goalTargets.netWorth - netWorthKRW))} 남음`,
      },
      {
        key: 'emergency' as const,
        title: `예금 · 비상금 ${formatCompactKRW(goalTargets.emergency)}`,
        current: emergencyCash,
        target: goalTargets.emergency,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          emergencyCash >= goalTargets.emergency
            ? '비상금 준비 완료'
            : `목표까지 ${mask(formatCompactKRW(goalTargets.emergency - emergencyCash))} 남음`,
      },
      {
        key: 'invest' as const,
        title: `투자 · 연금 운용 ${formatCompactKRW(goalTargets.invest)}`,
        current: investValue,
        target: goalTargets.invest,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          investValue >= goalTargets.invest
            ? '목표 달성!'
            : `잔여 ${mask(formatCompactKRW(goalTargets.invest - investValue))}`,
      },
      {
        key: 'income' as const,
        title: `연간 배당 · 이자 인컴 ${formatCompactKRW(goalTargets.income)}`,
        current: dividendIncome,
        target: goalTargets.income,
        barColor: 'bg-[#027E4D]',
        textColor: 'text-[#027E4D]',
        hint: `세전 월평균 ${mask(formatCompactKRW(Math.round(dividendIncome / 12)))}`,
      },
    ];
  }, [accounts, holdings, prices, usdKrw, monthKey, categories, transactions, goalTargets, netWorthKRW, hideAmounts]);

  const saveGoalTarget = async (key: keyof GoalTargetsSettings) => {
    const num = Number(editGoalInput);
    if (Number.isNaN(num) || num <= 0) return;
    setSavingGoal(true);
    try {
      await onSaveGoals({ ...goalTargets, [key]: num });
      setEditingGoal(null);
    } finally {
      setSavingGoal(false);
    }
  };

  if (!activeModal) return null;

  const netScheduledFlow = scheduleItems.reduce((s, item) => s + item.amount, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      {...getBackdropCloseProps(onClose)}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[430px] md:max-w-[560px] bg-white rounded-t-[24px] md:rounded-[24px] p-5 md:p-6 pb-8 md:pb-6 shadow-2xl flex flex-col gap-5 max-h-[88vh] overflow-y-auto">
        <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto shrink-0" aria-hidden="true" />

        {activeModal === 'goals' && (
          <>
            <header className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-bold text-[#181C23]">모으기 목표</h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#E8FAF2] text-[#027E4D] text-[12px] font-medium">
                    순항 중
                  </span>
                </div>
                <p className="text-[13px] text-[#4E5968]">목적별 저축과 장기 자산 목표</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="모으기 목표 닫기"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] hover:text-[#181C23] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            {/* 목적별 저축 요약 (전용 계좌 연결) */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-[#181C23]">
                  목적별 저축 ({savingsGoals.filter((g) => g.status !== 'DONE').length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onManageSavingsGoals();
                  }}
                  className="text-[12px] font-semibold text-[#0059B9] hover:underline cursor-pointer"
                >
                  계좌 · 목적별 저축에서 관리 ›
                </button>
              </div>

              {savingsGoals.filter((g) => g.status !== 'DONE').length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onManageSavingsGoals();
                  }}
                  className="bg-[#F7F8FA] hover:bg-[#EEF2F7] rounded-[16px] p-3.5 text-left text-[13px] text-[#4E5968] flex items-center justify-between cursor-pointer"
                >
                  <span>✈️ 여행·구매 목적별 저축을 추가해 보세요</span>
                  <span className="text-[#0059B9] font-semibold shrink-0">+ 추가</span>
                </button>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {savingsGoals
                    .filter((g) => g.status !== 'DONE')
                    .map((g) => {
                      const acc = accounts.find((a) => a.id === g.account_id);
                      const stats = computeGoalStats(g, acc);
                      return (
                        <li key={g.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onManageSavingsGoals(g.id);
                            }}
                            className="w-full text-left bg-[#F7F8FA] hover:bg-[#EEF2F7] rounded-[16px] p-3.5 flex flex-col gap-2 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[14px] font-medium text-[#181C23] truncate">
                                {g.emoji} {g.name}
                              </span>
                              <span className="text-[13px] font-semibold text-[#0059B9] tabular-nums shrink-0">
                                {stats.pct}%
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#ECEDF7] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  g.status === 'SPENDING' ? 'bg-[#F59E0B]' : 'bg-[#3182F6]'
                                }`}
                                style={{ width: `${stats.pct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[12px] text-[#4E5968] tabular-nums">
                              <span>
                                {mask(formatCompactKRW(stats.currentBalance))} /{' '}
                                {mask(formatCompactKRW(g.target_amount))}
                              </span>
                              <span>{acc?.name ?? '전용 계좌'}</span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                </ul>
              )}
            </div>

            <div className="pt-2 border-t border-[#E5E8EB]">
              <span className="text-[13px] font-bold text-[#4E5968]">장기 자산 목표</span>
            </div>

            <ul className="flex flex-col gap-3">
              {goalItems.map((g) => {
                const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
                const isEditing = editingGoal === g.key;
                return (
                  <li key={g.key} className="bg-[#F7F8FA] rounded-[16px] p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-medium text-[#181C23]">{g.title}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[13px] font-semibold tabular-nums ${g.textColor}`}>
                          {pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGoal(isEditing ? null : g.key);
                            setEditGoalInput(String(g.target));
                          }}
                          className="w-6 h-6 rounded-full hover:bg-white text-[#858E9A] hover:text-[#181C23] flex items-center justify-center cursor-pointer"
                          title="목표 금액 수정"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="flex items-center gap-2 py-1">
                        <input
                          type="number"
                          value={editGoalInput}
                          onChange={(e) => setEditGoalInput(e.target.value)}
                          className="flex-1 h-8 px-2.5 rounded-[8px] border border-[#3182F6] bg-white text-xs tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={savingGoal}
                          onClick={() => void saveGoalTarget(g.key)}
                          className="px-2.5 h-8 rounded-[8px] bg-[#0059B9] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          저장
                        </button>
                      </div>
                    )}

                    <div className="w-full h-2 rounded-full bg-[#ECEDF7] overflow-hidden">
                      <div className={`h-full ${g.barColor} rounded-full`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-[#4E5968] text-[12px]">
                      <span className="tabular-nums">
                        {mask(formatCompactKRW(g.current))} / {mask(formatCompactKRW(g.target))}
                      </span>
                      <span className="tabular-nums">{g.hint}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {activeModal === 'schedule' && (
          <>
            <header className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-[17px] font-bold text-[#181C23]">다가오는 일정</h2>
                <p className="text-[13px] text-[#4E5968]">정기 고정지출 · 자동이체 · 카드 결제일</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="다가오는 일정 닫기"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] hover:text-[#181C23] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <ul className="flex flex-col gap-2.5">
              {scheduleItems.length === 0 ? (
                <li className="py-8 text-center text-sm text-[#858E9A]">
                  등록된 반복 고정 일정이 없습니다.
                </li>
              ) : (
                scheduleItems.map((item, idx) => {
                  const badgeStyle =
                    item.tone === 'green'
                      ? 'bg-[#E8FAF2] text-[#027E4D]'
                      : item.tone === 'amber'
                      ? 'bg-[#FEF6E6] text-[#B45309]'
                      : item.dDay <= 3
                      ? 'bg-[#E8F3FF] text-[#0059B9]'
                      : 'bg-[#ECEDF7] text-[#4E5968]';

                  return (
                    <li
                      key={`${item.title}-${idx}`}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-[16px] bg-[#F7F8FA]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono-num text-[12px] font-semibold px-2 py-1 rounded-[8px] shrink-0 ${badgeStyle}`}
                        >
                          {item.dDay === 0 ? 'D-Day' : `D-${item.dDay}`}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[14px] font-medium text-[#181C23] truncate">
                            {item.title}
                          </span>
                          <span className="text-[12px] text-[#4E5968]">
                            매월 {item.day}일 · {item.kind}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[15px] font-bold tabular-nums shrink-0 ${
                          item.amount > 0 ? 'text-[#027E4D]' : 'text-[#181C23]'
                        }`}
                      >
                        {mask(formatKRW(item.amount, item.amount > 0))}
                      </span>
                    </li>
                  );
                })
              )}
            </ul>

            <footer className="pt-3 border-t border-[#E5E8EB] flex items-center justify-between">
              <span className="text-[12px] text-[#4E5968]">
                예정 순현금 흐름{' '}
                <strong className="text-[#181C23] tabular-nums">
                  {mask(formatKRW(netScheduledFlow, netScheduledFlow > 0))}
                </strong>
              </span>
              <button
                type="button"
                onClick={onClose}
                className="text-[#0059B9] text-[13px] font-semibold hover:underline cursor-pointer"
              >
                확인
              </button>
            </footer>
          </>
        )}

        {activeModal === 'notifications' && (
          <>
            <header className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-[17px] font-bold text-[#181C23]">알림 센터</h2>
                <p className="text-[13px] text-[#4E5968]">다가오는 일정 및 주요 자산 알림</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="알림 닫기"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] hover:text-[#181C23] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <ul className="flex flex-col gap-2.5">
              {scheduleItems
                .filter((s) => s.dDay <= 7)
                .map((s, idx) => (
                  <li
                    key={`notif-sched-${idx}`}
                    className="p-3.5 rounded-[16px] bg-[#F7F8FA] flex items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[14px] font-medium text-[#181C23]">
                        {s.title} 예정 ({s.dDay === 0 ? '오늘' : `${s.dDay}일 후`})
                      </span>
                      <span className="text-[12px] text-[#4E5968]">{s.kind}</span>
                    </div>
                    <span className="text-[13px] font-bold text-[#181C23] tabular-nums">
                      {mask(formatKRW(Math.abs(s.amount)))}
                    </span>
                  </li>
                ))}

              <li className="p-3.5 rounded-[16px] bg-[#E8F3FF] flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-medium text-[#0059B9]">적용 원/달러 환율</span>
                  <span className="text-[12px] text-[#4E5968]">해외 주식 원화 환산 기준</span>
                </div>
                <span className="font-mono-num text-[13px] font-semibold text-[#0059B9]">
                  {Math.round(usdKrw).toLocaleString('ko-KR')}원
                </span>
              </li>
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
