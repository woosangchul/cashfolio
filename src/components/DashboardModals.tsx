'use client';

import { useEffect, useMemo, useState } from 'react';
import { X, Pencil, Check } from 'lucide-react';
import type { Account, Category, MarketPrice, PortfolioHolding, Transaction } from '@/types/database';
import { formatCompactKRW, formatKRW } from '@/lib/format';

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
  usdKrw: number;
  hideAmounts: boolean;
}

const GOALS_STORAGE_KEY = 'asset_ledger_goals_v1';

interface GoalTargets {
  netWorth: number;
  emergency: number;
  income: number;
  invest: number;
}

const DEFAULT_TARGETS: GoalTargets = {
  netWorth: 150_000_000,
  emergency: 25_000_000,
  income: 3_000_000,
  invest: 100_000_000,
};

export function useDashboardAlerts({
  monthKey,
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
    const monthTxs = transactions.filter((t) => t.trans_date.startsWith(monthKey));
    const catSpent = new Map<string, number>();
    monthTxs.forEach((t) => {
      if (t.flow_type === 'EXPENSE' && t.category_id) {
        catSpent.set(t.category_id, (catSpent.get(t.category_id) ?? 0) + t.amount);
      }
    });

    const budgetAlerts = categories
      .filter((c) => c.flow_type === 'EXPENSE' && c.monthly_budget > 0)
      .map((c) => {
        const spent = catSpent.get(c.id) ?? 0;
        const pct = Math.round((spent / c.monthly_budget) * 100);
        return { id: c.id, name: c.name, spent, budget: c.monthly_budget, pct };
      })
      .filter((item) => item.pct >= 80)
      .sort((a, b) => b.pct - a.pct);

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
    const hasNotificationDot = budgetAlerts.length > 0 || hasScheduleDot;

    return { budgetAlerts, scheduleItems, hasScheduleDot, hasNotificationDot };
  }, [monthKey, transactions, categories, accounts]);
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
  usdKrw,
  hideAmounts,
}: ModalsProps) {
  const [targets, setTargets] = useState<GoalTargets>(DEFAULT_TARGETS);
  const [editingGoal, setEditingGoal] = useState<keyof GoalTargets | null>(null);
  const [editGoalInput, setEditGoalInput] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(GOALS_STORAGE_KEY);
      if (saved) setTargets({ ...DEFAULT_TARGETS, ...JSON.parse(saved) });
    } catch {
      // ignore invalid storage
    }
  }, []);

  useEffect(() => {
    if (!activeModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal, onClose]);

  const { budgetAlerts, scheduleItems } = useDashboardAlerts({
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
        title: `순자산 ${formatCompactKRW(targets.netWorth)} 달성`,
        current: Math.max(0, netWorthKRW),
        target: targets.netWorth,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          netWorthKRW >= targets.netWorth
            ? '목표 달성!'
            : `목표까지 ${mask(formatCompactKRW(targets.netWorth - netWorthKRW))} 남음`,
      },
      {
        key: 'emergency' as const,
        title: `예금 · 비상금 ${formatCompactKRW(targets.emergency)}`,
        current: emergencyCash,
        target: targets.emergency,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          emergencyCash >= targets.emergency
            ? '비상금 준비 완료'
            : `목표까지 ${mask(formatCompactKRW(targets.emergency - emergencyCash))} 남음`,
      },
      {
        key: 'invest' as const,
        title: `투자 · 연금 운용 ${formatCompactKRW(targets.invest)}`,
        current: investValue,
        target: targets.invest,
        barColor: 'bg-[#3182F6]',
        textColor: 'text-[#0059B9]',
        hint:
          investValue >= targets.invest
            ? '목표 달성!'
            : `잔여 ${mask(formatCompactKRW(targets.invest - investValue))}`,
      },
      {
        key: 'income' as const,
        title: `연간 배당 · 이자 인컴 ${formatCompactKRW(targets.income)}`,
        current: dividendIncome,
        target: targets.income,
        barColor: 'bg-[#027E4D]',
        textColor: 'text-[#027E4D]',
        hint: `세전 월평균 ${mask(formatCompactKRW(Math.round(dividendIncome / 12)))}`,
      },
    ];
  }, [accounts, holdings, prices, usdKrw, monthKey, categories, transactions, targets, netWorthKRW, hideAmounts]);

  const saveGoalTarget = (key: keyof GoalTargets) => {
    const num = Number(editGoalInput);
    if (Number.isNaN(num) || num <= 0) return;
    const next = { ...targets, [key]: num };
    setTargets(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(next));
    }
    setEditingGoal(null);
  };

  if (!activeModal) return null;

  const netScheduledFlow = scheduleItems.reduce((s, item) => s + item.amount, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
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
                <p className="text-[13px] text-[#4E5968]">순자산, 비상금, 투자, 배당 인컴 목표</p>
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
                          onClick={() => saveGoalTarget(g.key)}
                          className="px-2.5 h-8 rounded-[8px] bg-[#0059B9] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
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
                <p className="text-[13px] text-[#4E5968]">예산 한도 임박 및 주요 자산 알림</p>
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
              {budgetAlerts.map((alert) => (
                <li
                  key={alert.id}
                  className="p-3.5 rounded-[16px] bg-[#FFF0F1] flex items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[14px] font-semibold text-[#C93945]">
                      {alert.name} 예산 {alert.pct}% 도달
                    </span>
                    <span className="text-[12px] text-[#4E5968] tabular-nums">
                      {mask(formatKRW(alert.spent))} / {mask(formatKRW(alert.budget))}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[#C93945] text-[12px] font-semibold">
                    {alert.pct >= 100 ? '초과' : '임박'}
                  </span>
                </li>
              ))}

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
