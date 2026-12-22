'use client';

import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Car,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Account, Category, Transaction } from '@/types/database';
import { formatCompactKRW, formatKRW, shiftMonth } from '@/lib/format';
import QuickAddModal from './QuickAddModal';
import TransactionSearchModal from './TransactionSearchModal';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;

interface Props {
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  hideAmounts?: boolean;
  onUpdate: (id: string, payload: TransactionInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onBatchImport: (items: TransactionInput[]) => Promise<void>;
  onUpdateCategoryBudgets?: (updates: Record<string, number>) => Promise<void>;
}

type Filter = 'ALL' | 'VARIABLE' | 'FIXED' | 'INCOME' | 'TRANSFER';

function formatManUnit(amount: number, includeWon = false): string {
  const abs = Math.abs(amount);
  if (abs < 10_000) {
    return formatKRW(amount);
  }
  const manVal = Math.round(amount / 1_000) / 10;
  const formatted = Number.isInteger(manVal)
    ? manVal.toLocaleString('ko-KR')
    : manVal.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${formatted}만${includeWon ? '원' : ''}`;
}

function getTxVisual(categoryName: string, flowType: Transaction['flow_type']) {
  if (flowType === 'INCOME') {
    return {
      icon: Wallet,
      bg: 'bg-[#E8FAF2]',
      text: 'text-[#027E4D]',
    };
  }
  if (flowType === 'TRANSFER') {
    return {
      icon: ArrowLeftRight,
      bg: 'bg-[#F7F8FA]',
      text: 'text-[#4E5968]',
    };
  }
  if (/식비|외식|마트|커피/.test(categoryName)) {
    return {
      icon: ShoppingBasket,
      bg: 'bg-[#E8F3FF]',
      text: 'text-[#0059B9]',
    };
  }
  if (/생활|쇼핑|의류/.test(categoryName)) {
    return {
      icon: ShoppingBag,
      bg: 'bg-[#FFF0F1]',
      text: 'text-[#C93945]',
    };
  }
  if (/교통|차량|주유/.test(categoryName)) {
    return {
      icon: Car,
      bg: 'bg-[#F7F8FA]',
      text: 'text-[#4E5968]',
    };
  }
  if (/주거|관리/.test(categoryName)) {
    return {
      icon: Building2,
      bg: 'bg-[#E8FAF2]',
      text: 'text-[#027E4D]',
    };
  }
  if (/보험|세금/.test(categoryName)) {
    return {
      icon: ShieldCheck,
      bg: 'bg-[#FEF6E6]',
      text: 'text-[#B45309]',
    };
  }
  return {
    icon: ShoppingBag,
    bg: 'bg-[#F7F8FA]',
    text: 'text-[#4E5968]',
  };
}

export default function TransactionsView({
  monthKey,
  transactions,
  accounts,
  categories,
  hideAmounts = false,
  onUpdate,
  onDelete,
  onBatchImport,
}: Props) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [importing, setImporting] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedTrend, setSelectedTrend] = useState<{ baseMonth: string; key: string } | null>(null);

  const mask = (str: string) => (hideAmounts ? '••••원' : str);
  const monthNum = Number(monthKey.split('-')[1]);

  const monthAllTxs = useMemo(
    () => transactions.filter((t) => t.trans_date.startsWith(monthKey)),
    [transactions, monthKey]
  );

  const filteredTxs = useMemo(() => {
    return monthAllTxs.filter((t) => {
      if (filter === 'ALL') return true;
      if (filter === 'FIXED') return t.flow_type === 'EXPENSE' && t.expense_type === 'FIXED';
      if (filter === 'VARIABLE') return t.flow_type === 'EXPENSE' && t.expense_type !== 'FIXED';
      return t.flow_type === filter;
    });
  }, [monthAllTxs, filter]);

  // Tier 1 & Tier 2 데이터 계산
  const spendingStats = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    let expenseCount = 0;
    let uncategorizedSpent = 0;
    const catSpent = new Map<string, number>();

    monthAllTxs.forEach((t) => {
      if (t.flow_type === 'EXPENSE') {
        expenseCount += 1;
        if (t.expense_type === 'FIXED') fixed += t.amount;
        else variable += t.amount;
        if (t.category_id) {
          catSpent.set(t.category_id, (catSpent.get(t.category_id) ?? 0) + t.amount);
        } else {
          uncategorizedSpent += t.amount;
        }
      }
    });

    const totalExpense = fixed + variable;
    const fixedRatio = totalExpense > 0 ? Math.round((fixed / totalExpense) * 100) : 0;
    const varRatio = totalExpense > 0 ? 100 - fixedRatio : 0;

    const prevKey = shiftMonth(monthKey, -1);
    const prevExpense = transactions
      .filter((t) => t.trans_date.startsWith(prevKey) && t.flow_type === 'EXPENSE')
      .reduce((s, t) => s + t.amount, 0);
    const vsPrev = totalExpense - prevExpense;

    const spentCategoryRows = [
      ...categories
        .filter((c) => c.flow_type === 'EXPENSE')
        .map((c) => {
          const spent = catSpent.get(c.id) ?? 0;
          const sharePct = totalExpense > 0 ? Math.round((spent / totalExpense) * 100) : 0;
          return {
            id: c.id,
            name: c.name,
            spent,
            sharePct,
            sortOrder: c.sort_order,
          };
        }),
      ...(uncategorizedSpent > 0
        ? [
            {
              id: 'uncategorized',
              name: '미분류',
              spent: uncategorizedSpent,
              sharePct: totalExpense > 0 ? Math.round((uncategorizedSpent / totalExpense) * 100) : 0,
              sortOrder: Number.MAX_SAFE_INTEGER,
            },
          ]
        : []),
    ].sort((a, b) => b.spent - a.spent || a.sortOrder - b.sortOrder);

    const [y, m] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const now = new Date();
    const isCurrent = now.getFullYear() === y && now.getMonth() + 1 === m;
    const elapsedDays = isCurrent ? Math.max(1, now.getDate()) : daysInMonth;
    const dailyAvgExpense = totalExpense > 0 ? Math.round(totalExpense / elapsedDays) : 0;

    const topSpentCat =
      spentCategoryRows[0] && spentCategoryRows[0].spent > 0 ? spentCategoryRows[0] : null;

    return {
      fixed,
      variable,
      expenseCount,
      totalExpense,
      fixedRatio,
      varRatio,
      prevExpense,
      vsPrev,
      spentCategoryRows,
      dailyAvgExpense,
      topSpentCat,
    };
  }, [monthAllTxs, transactions, monthKey, categories]);

  // 최근 6개월 지출 추이 (고정비 / 변동비 비율 포함)
  const sixMonthBars = useMemo(() => {
    const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey, i - 5));
    const rows = keys.map((k) => {
      let fixed = 0;
      let variable = 0;
      transactions.forEach((t) => {
        if (t.trans_date.startsWith(k) && t.flow_type === 'EXPENSE') {
          if (t.expense_type === 'FIXED') fixed += t.amount;
          else variable += t.amount;
        }
      });
      const sum = fixed + variable;
      const fixedPct = sum > 0 ? Math.round((fixed / sum) * 100) : 0;
      const variablePct = sum > 0 ? 100 - fixedPct : 0;
      return {
        key: k,
        label: `${Number(k.split('-')[1])}월`,
        amount: sum,
        fixed,
        variable,
        fixedPct,
        variablePct,
        man: Math.round(sum / 10_000),
      };
    });

    const maxVal = Math.max(...rows.map((r) => r.amount), 1);
    const avg6m = rows.reduce((s, r) => s + r.amount, 0) / rows.length;

    return {
      rows: rows.map((r, idx) => ({
        ...r,
        heightPct: r.amount > 0 ? Math.max(12, Math.round((r.amount / maxVal) * 100)) : 6,
        isCurrent: idx === rows.length - 1,
      })),
      avg6m,
    };
  }, [monthKey, transactions]);

  const activeTrendBar = useMemo(() => {
    const targetKey =
      selectedTrend && selectedTrend.baseMonth === monthKey ? selectedTrend.key : monthKey;
    return (
      sixMonthBars.rows.find((r) => r.key === targetKey) ??
      sixMonthBars.rows[sixMonthBars.rows.length - 1]
    );
  }, [selectedTrend, monthKey, sixMonthBars.rows]);

  const activeTrendKey = activeTrendBar?.key ?? monthKey;

  const trendMonthSplit = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    const fixedItems: Transaction[] = [];
    const variableItems: Transaction[] = [];

    transactions.forEach((t) => {
      if (t.trans_date.startsWith(activeTrendKey) && t.flow_type === 'EXPENSE') {
        if (t.expense_type === 'FIXED') {
          fixed += t.amount;
          fixedItems.push(t);
        } else {
          variable += t.amount;
          variableItems.push(t);
        }
      }
    });

    fixedItems.sort((a, b) => b.amount - a.amount);
    variableItems.sort((a, b) => b.amount - a.amount);

    const totalExpense = fixed + variable;
    const fixedRatio = totalExpense > 0 ? Math.round((fixed / totalExpense) * 100) : 0;
    const varRatio = totalExpense > 0 ? 100 - fixedRatio : 0;
    const monthLabel = `${Number(activeTrendKey.split('-')[1])}월`;

    return {
      key: activeTrendKey,
      monthLabel,
      fixed,
      variable,
      totalExpense,
      fixedRatio,
      varRatio,
      fixedItems,
      variableItems,
    };
  }, [transactions, activeTrendKey]);

  // 지난달 반복 고정비 일괄 불러오기
  const handleImportRecurring = async () => {
    const prevKey = shiftMonth(monthKey, -1);
    const prevRecurring = transactions.filter(
      (t) =>
        t.trans_date.startsWith(prevKey) &&
        t.flow_type === 'EXPENSE' &&
        (t.is_recurring || t.expense_type === 'FIXED')
    );

    if (prevRecurring.length === 0) {
      alert('지난달에 등록된 고정비 내역이 없습니다.');
      return;
    }

    if (!confirm(`지난달 고정비 ${prevRecurring.length}건을 ${monthNum}월로 일괄 등록할까요?`)) {
      return;
    }

    const [y, m] = monthKey.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();

    setImporting(true);
    try {
      const payload = prevRecurring.map((t) => {
        const day = Math.min(Number(t.trans_date.slice(8, 10)), maxDay);
        return {
          account_id: t.account_id,
          to_account_id: null,
          category_id: t.category_id,
          trans_date: `${monthKey}-${String(day).padStart(2, '0')}`,
          amount: t.amount,
          flow_type: 'EXPENSE' as const,
          expense_type: 'FIXED' as const,
          is_recurring: true,
          memo: t.memo,
        };
      });
      await onBatchImport(payload);
    } finally {
      setImporting(false);
    }
  };

  const getAccountName = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '-';
  const getCategoryName = (id: string | null, ft: Transaction['flow_type']) =>
    ft === 'TRANSFER' ? '이체' : categories.find((c) => c.id === id)?.name ?? '미분류';

  const dateRangeText = useMemo(() => {
    if (monthAllTxs.length === 0) return `${monthNum}월 내역 없음`;
    return `${monthNum}월 기준 · 총 ${filteredTxs.length}건`;
  }, [monthAllTxs.length, monthNum, filteredTxs.length]);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* =====================================================================
          TIER 1: Hero Monthly Spending Summary + 3 KPIs
      ====================================================================== */}
      <section aria-label="이번 달 지출 요약" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Hero Spending Card (4 cols) */}
        <article className="col-span-12 lg:col-span-4 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#4E5968]">{monthNum}월 총 지출</span>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium tabular-nums whitespace-nowrap ${
                spendingStats.vsPrev <= 0
                  ? 'bg-[#E8FAF2] text-[#027E4D]'
                  : 'bg-[#FFF0F1] text-[#C93945]'
              }`}
            >
              전월 대비 {mask(formatCompactKRW(spendingStats.vsPrev, { showSign: true }))}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] tracking-[-0.5px] md:tracking-[-0.75px] font-extrabold text-[#181C23] tabular-nums">
              {mask(formatCompactKRW(spendingStats.totalExpense))}
            </p>
            <p className="text-[13px] text-[#4E5968]">
              하루 평균{' '}
              <span className="text-[#0059B9] font-semibold tabular-nums">
                {mask(formatKRW(spendingStats.dailyAvgExpense))}
              </span>{' '}
              지출 · 총 {spendingStats.expenseCount}건
            </p>
          </div>

          {/* Desktop Footer */}
          <div className="hidden md:flex pt-3 border-t border-[#E5E8EB] items-center justify-between gap-3 text-[12px] font-medium text-[#4E5968] tabular-nums">
            <span>
              지난달 지출{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(spendingStats.prevExpense, { omitWon: true }))}
              </strong>
            </span>
            <span>
              고정 · 변동{' '}
              <strong className="text-[#0059B9] font-semibold">
                {spendingStats.fixedRatio}% : {spendingStats.varRatio}%
              </strong>
            </span>
          </div>

          {/* Mobile Compact 3-Metric Strip */}
          <div className="md:hidden grid grid-cols-3 gap-2 bg-[#F7F8FA] rounded-[16px] p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">고정 지출</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(spendingStats.fixed, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">변동 지출</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(spendingStats.variable, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 text-right">
              <span className="text-[12px] text-[#4E5968]">전월 대비</span>
              <span
                className={`text-[13px] font-semibold tabular-nums ${
                  spendingStats.vsPrev <= 0 ? 'text-[#027E4D]' : 'text-[#C93945]'
                }`}
              >
                {mask(formatCompactKRW(spendingStats.vsPrev, { showSign: true, omitWon: true }))}
              </span>
            </div>
          </div>
        </article>

        {/* Supporting 3 KPIs (Desktop) */}
        <div className="hidden md:grid col-span-12 lg:col-span-8 grid-cols-1 sm:grid-cols-3 gap-5 items-stretch">
          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">고정 지출</span>
              <span className="text-[12px] font-medium text-[#4E5968] bg-[#F7F8FA] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                비중 {spendingStats.fixedRatio}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(spendingStats.fixed))}
              </p>
              <p className="text-[13px] text-[#4E5968]">주거 · 보험 · 통신 자동이체</p>
            </div>
          </div>

          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">변동 지출</span>
              <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                비중 {spendingStats.varRatio}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(spendingStats.variable))}
              </p>
              <p className="text-[13px] text-[#4E5968]">식비 · 쇼핑 · 교통 카드 결제</p>
            </div>
          </div>

          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">최다 지출</span>
              <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                {spendingStats.topSpentCat ? `비중 ${spendingStats.topSpentCat.sharePct}%` : '내역 없음'}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] truncate">
                {spendingStats.topSpentCat?.name ?? '없음'}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                {spendingStats.topSpentCat ? (
                  <>
                    <span className="tabular-nums font-medium text-[#181C23]">
                      {mask(formatKRW(spendingStats.topSpentCat.spent))}
                    </span>{' '}
                    사용
                  </>
                ) : (
                  '이번 달 지출 내역이 없습니다'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TIER 2: 6-Month Spending Trend (5 cols) + Category Spending (7 cols)
      ====================================================================== */}
      <section aria-label="월별 지출 추이와 카테고리별 지출" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* 6-Month Spending Trend (Mobile + Desktop) */}
        <article className="flex col-span-12 lg:col-span-5 bg-white rounded-[24px] p-5 md:p-6 flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5 md:gap-1">
              <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">월별 지출 추이</h2>
              <p className="text-[12px] md:text-[13px] text-[#4E5968]">
                최근 6개월 고정 · 변동 지출 흐름
              </p>
            </div>
            <span className="text-[12px] font-medium px-2.5 py-1 rounded-full whitespace-nowrap text-[#4E5968] bg-[#F7F8FA]">
              최근 6개월
            </span>
          </header>

          {/* Fixed vs Variable Legend */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4E5968]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#0059B9]" aria-hidden="true" />
                고정비
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#60A5FA]" aria-hidden="true" />
                변동비
              </span>
            </div>
            <span className="text-[11px] text-[#858E9A]">월 선택 시 아래 구성 연동</span>
          </div>

          {/* 6-Month Stacked Bar Chart */}
          <div>
            <div className="relative h-[124px]">
              <div className="grid grid-cols-6 gap-2 md:gap-3 items-end h-full">
                {sixMonthBars.rows.map((bar) => {
                  const isActive = activeTrendBar?.key === bar.key;
                  const fixedColor = isActive ? 'bg-[#0059B9]' : 'bg-[#0059B9]/45';
                  const variableColor = isActive ? 'bg-[#60A5FA]' : 'bg-[#60A5FA]/45';

                  return (
                    <button
                      key={bar.key}
                      type="button"
                      onClick={() => setSelectedTrend({ baseMonth: monthKey, key: bar.key })}
                      aria-pressed={isActive}
                      title={`${bar.label} 총 ${formatManUnit(bar.amount, true)} (고정 ${bar.fixedPct}% · 변동 ${bar.variablePct}%)`}
                      className="flex flex-col items-center justify-end h-full cursor-pointer group focus:outline-none"
                    >
                      <span
                        className={`text-[11px] font-medium tabular-nums leading-none mb-1.5 ${
                          isActive ? 'text-[#0059B9] font-semibold' : 'text-[#4E5968]'
                        }`}
                      >
                        {hideAmounts ? '••' : bar.man}
                      </span>

                      {bar.amount > 0 ? (
                        <div
                          className={`w-5 md:w-6 rounded-[6px] overflow-hidden flex flex-col transition-all ${
                            isActive ? 'ring-2 ring-[#0059B9]/25' : 'group-hover:opacity-90'
                          }`}
                          style={{ height: `${bar.heightPct}px` }}
                        >
                          {bar.variable > 0 && (
                            <div
                              className={`w-full ${variableColor}`}
                              style={{ height: `${bar.variablePct}%` }}
                            />
                          )}
                          {bar.fixed > 0 && (
                            <div
                              className={`w-full ${fixedColor} ${
                                bar.variable > 0 ? 'border-t border-white/80' : ''
                              }`}
                              style={{ height: `${bar.fixedPct}%` }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="w-5 md:w-6 h-[6px] rounded-[6px] bg-[#E6E8F2]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-6 gap-2 md:gap-3 mt-2">
              {sixMonthBars.rows.map((bar) => {
                const isActive = activeTrendBar?.key === bar.key;
                return (
                  <button
                    key={bar.key}
                    type="button"
                    onClick={() => setSelectedTrend({ baseMonth: monthKey, key: bar.key })}
                    className="flex flex-col items-center gap-0.5 cursor-pointer"
                  >
                    <span
                      className={`text-[12px] leading-tight ${
                        isActive ? 'text-[#181C23] font-bold' : 'text-[#4E5968]'
                      }`}
                    >
                      {bar.label}
                    </span>
                    <span
                      className={`text-[10px] tabular-nums leading-tight ${
                        isActive ? 'text-[#0059B9] font-semibold' : 'text-[#858E9A]'
                      }`}
                    >
                      {bar.amount > 0 ? `${bar.fixedPct}:${bar.variablePct}` : '-'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <footer className="bg-[#F7F8FA] rounded-[16px] p-3.5 md:p-4 flex flex-col gap-3">
            {activeTrendBar && (
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E5E8EB] text-[12px]">
                <span className="font-semibold text-[#181C23] shrink-0">
                  {activeTrendBar.label} 구성
                </span>
                <div className="flex items-center gap-3 tabular-nums flex-wrap justify-end">
                  <span className="inline-flex items-center gap-1 text-[#4E5968]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0059B9]" aria-hidden="true" />
                    고정{' '}
                    <strong className="text-[#181C23] font-semibold">
                      {mask(formatManUnit(activeTrendBar.fixed, true))}
                    </strong>
                    <span className="text-[#0059B9] font-medium">({activeTrendBar.fixedPct}%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#4E5968]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#60A5FA]" aria-hidden="true" />
                    변동{' '}
                    <strong className="text-[#181C23] font-semibold">
                      {mask(formatManUnit(activeTrendBar.variable, true))}
                    </strong>
                    <span className="text-[#3182F6] font-medium">({activeTrendBar.variablePct}%)</span>
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-[12px] text-[#4E5968]">6개월 평균 지출</span>
                <span className="text-[15px] font-bold text-[#181C23] tabular-nums">
                  {mask(formatManUnit(sixMonthBars.avg6m, true))}
                </span>
              </div>
              <div className="flex flex-col gap-1 text-right">
                <span className="text-[12px] text-[#4E5968]">
                  {spendingStats.vsPrev <= 0 ? '전월 대비 절감' : '전월 대비 증가'}
                </span>
                <span
                  className={`text-[15px] font-bold tabular-nums ${
                    spendingStats.vsPrev <= 0 ? 'text-[#027E4D]' : 'text-[#C93945]'
                  }`}
                >
                  {mask(formatCompactKRW(spendingStats.vsPrev, { showSign: true }))}
                </span>
              </div>
            </div>
          </footer>
        </article>

        {/* Category Spending Breakdown */}
        <article className="col-span-12 lg:col-span-7 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                카테고리별 지출
              </h2>
              <p className="hidden md:block text-[13px] text-[#4E5968]">
                {monthNum}월 총 지출 대비 카테고리별 사용 금액
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F7F8FA] text-[#4E5968] text-[12px] font-medium tabular-nums whitespace-nowrap">
              총 {mask(formatManUnit(spendingStats.totalExpense, true))}
            </span>
          </header>

          <ul className="flex flex-col gap-3.5">
            {spendingStats.spentCategoryRows.length === 0 ? (
              <li className="py-8 text-center text-sm text-[#858E9A]">
                등록된 지출 카테고리가 없습니다.
              </li>
            ) : (
              spendingStats.spentCategoryRows.map((cat, idx) => {
                const visual = getTxVisual(cat.name, 'EXPENSE');
                const Icon = visual.icon;
                const maxSpent = spendingStats.spentCategoryRows[0]?.spent || 1;
                const barWidth =
                  cat.spent > 0 ? Math.max(6, Math.round((cat.spent / maxSpent) * 100)) : 0;
                const isTop = idx === 0 && cat.spent > 0;

                return (
                  <li key={cat.id} className="flex flex-col gap-1.5 px-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${visual.bg} ${visual.text}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[14px] font-medium text-[#181C23] truncate">
                          {cat.name}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums ${
                            isTop
                              ? 'bg-[#E8F3FF] text-[#0059B9]'
                              : 'bg-[#F7F8FA] text-[#4E5968]'
                          }`}
                        >
                          {cat.sharePct}%
                        </span>
                      </div>

                      <span
                        className={`text-[13px] md:text-[14px] font-semibold tabular-nums shrink-0 ${
                          cat.spent > 0 ? 'text-[#181C23]' : 'text-[#858E9A]'
                        }`}
                      >
                        {mask(formatKRW(cat.spent))}
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-[#F2F4F6] overflow-hidden">
                      {barWidth > 0 && (
                        <div
                          className={`h-full rounded-full transition-all ${
                            isTop ? 'bg-[#0059B9]' : 'bg-[#3182F6]'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </article>
      </section>

      {/* =====================================================================
          Fixed vs Variable Expense Diagram & Item Breakdown (Synced with Trend)
      ====================================================================== */}
      <section aria-label="고정비 변동비 구성">
        <article className="bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4 md:gap-5">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                  {trendMonthSplit.monthLabel} 고정비 · 변동비 구성
                </h2>
                {activeTrendKey !== monthKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedTrend(null)}
                    className="text-[11px] font-medium text-[#0059B9] bg-[#F7F8FA] hover:bg-[#E8F3FF] px-2 py-0.5 rounded-full transition-colors cursor-pointer"
                  >
                    {monthNum}월로 돌아가기
                  </button>
                )}
              </div>
              <p className="hidden md:block text-[13px] text-[#4E5968]">
                월별 지출 추이에서 선택한 월의 고정비 · 변동비 비중과 세부 항목
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[12px] font-medium tabular-nums whitespace-nowrap shrink-0">
              고정 {trendMonthSplit.fixedRatio}% · 변동 {trendMonthSplit.varRatio}%
            </span>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 items-stretch">
            {/* Diagram Panel: Donut + Ratio Bar */}
            <div className="lg:col-span-4 bg-[#F7F8FA] rounded-[16px] p-5 flex flex-col justify-between gap-5">
              <div className="flex flex-col items-center justify-center flex-1 py-1">
                {(() => {
                  const r = 52;
                  const circumference = 2 * Math.PI * r;
                  const fixedLen =
                    trendMonthSplit.totalExpense > 0
                      ? (trendMonthSplit.fixed / trendMonthSplit.totalExpense) * circumference
                      : 0;
                  const varLen =
                    trendMonthSplit.totalExpense > 0 ? circumference - fixedLen : 0;
                  return (
                    <div className="relative w-36 h-36 md:w-44 md:h-44 shrink-0 flex items-center justify-center">
                      <svg
                        viewBox="0 0 140 140"
                        className="w-full h-full -rotate-90"
                        role="img"
                        aria-label="고정비 변동비 비율 도넛 차트"
                      >
                        <circle
                          cx="70"
                          cy="70"
                          r={r}
                          fill="none"
                          stroke="#E5E8EB"
                          strokeWidth="16"
                        />
                        {fixedLen > 0 && (
                          <circle
                            cx="70"
                            cy="70"
                            r={r}
                            fill="none"
                            stroke="#0059B9"
                            strokeWidth="16"
                            strokeDasharray={`${fixedLen} ${circumference}`}
                            strokeDashoffset={0}
                          />
                        )}
                        {varLen > 0 && (
                          <circle
                            cx="70"
                            cy="70"
                            r={r}
                            fill="none"
                            stroke="#60A5FA"
                            strokeWidth="16"
                            strokeDasharray={`${varLen} ${circumference}`}
                            strokeDashoffset={-fixedLen}
                          />
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                        <span className="text-[11px] md:text-[12px] font-medium text-[#4E5968]">
                          {trendMonthSplit.monthLabel} 총 지출
                        </span>
                        <span className="text-[16px] md:text-[19px] font-extrabold text-[#181C23] tabular-nums leading-tight mt-0.5">
                          {mask(formatCompactKRW(trendMonthSplit.totalExpense, { omitWon: true }))}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="w-full flex flex-col gap-2.5">
                <div className="w-full h-3 rounded-full bg-[#E5E8EB] overflow-hidden flex gap-0.5">
                  {trendMonthSplit.fixed > 0 && (
                    <div
                      className="h-full bg-[#0059B9] transition-all"
                      style={{ width: `${trendMonthSplit.fixedRatio}%` }}
                    />
                  )}
                  {trendMonthSplit.variable > 0 && (
                    <div
                      className="h-full bg-[#60A5FA] transition-all"
                      style={{ width: `${trendMonthSplit.varRatio}%` }}
                    />
                  )}
                </div>

                <div className="flex flex-col gap-1.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[#4E5968]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#0059B9]" aria-hidden="true" />
                      고정비 ({trendMonthSplit.fixedRatio}%)
                    </span>
                    <span className="font-semibold text-[#181C23] tabular-nums">
                      {mask(formatManUnit(trendMonthSplit.fixed, true))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[#4E5968]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#60A5FA]" aria-hidden="true" />
                      변동비 ({trendMonthSplit.varRatio}%)
                    </span>
                    <span className="font-semibold text-[#181C23] tabular-nums">
                      {mask(formatManUnit(trendMonthSplit.variable, true))}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Item Breakdown Lists (Fixed & Variable) */}
            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
              {([
                {
                  key: 'FIXED' as const,
                  title: '고정비 항목',
                  dotColor: 'bg-[#0059B9]',
                  amountColor: 'text-[#0059B9]',
                  total: trendMonthSplit.fixed,
                  items: trendMonthSplit.fixedItems,
                  emptyText: `${trendMonthSplit.monthLabel} 고정비 항목이 없습니다.`,
                },
                {
                  key: 'VARIABLE' as const,
                  title: '변동비 항목',
                  dotColor: 'bg-[#60A5FA]',
                  amountColor: 'text-[#3182F6]',
                  total: trendMonthSplit.variable,
                  items: trendMonthSplit.variableItems,
                  emptyText: `${trendMonthSplit.monthLabel} 변동비 항목이 없습니다.`,
                },
              ]).map((group) => {
                return (
                  <div
                    key={group.key}
                    className="bg-[#F7F8FA] rounded-[16px] p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E8EB]">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${group.dotColor}`} aria-hidden="true" />
                        <span className="text-[13px] font-bold text-[#181C23]">
                          {group.title}
                        </span>
                        <span className="text-[11px] font-medium text-[#4E5968] tabular-nums">
                          {group.items.length}건
                        </span>
                      </div>
                      <span className={`text-[13px] font-bold tabular-nums ${group.amountColor}`}>
                        {mask(formatKRW(group.total))}
                      </span>
                    </div>

                    {group.items.length === 0 ? (
                      <p className="py-4 text-center text-[12px] text-[#858E9A]">
                        {group.emptyText}
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-2 max-h-[252px] overflow-y-auto pr-1">
                        {group.items.map((t) => {
                          const catName = getCategoryName(t.category_id, t.flow_type);
                          const dateShort = t.trans_date.slice(5).replace('-', '.');
                          return (
                            <li key={t.id}>
                              <button
                                type="button"
                                onClick={() => setEditingTx(t)}
                                className="w-full flex items-center justify-between gap-2 text-left rounded-[10px] px-1.5 py-1 hover:bg-white transition-colors cursor-pointer"
                              >
                                <div className="flex flex-col min-w-0">
                                  <span className="text-[13px] font-medium text-[#181C23] truncate">
                                    {t.memo || catName}
                                  </span>
                                  <span className="text-[11px] text-[#4E5968] truncate">
                                    {dateShort} · {catName}
                                  </span>
                                </div>
                                <span className="text-[13px] font-semibold text-[#181C23] tabular-nums shrink-0">
                                  {mask(formatKRW(t.amount))}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </article>
      </section>

      {/* =====================================================================
          TIER 3: Detailed Expense Ledger
      ====================================================================== */}
      <section aria-label="지출 상세 내역">
        <article className="bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          {/* Mobile Header */}
          <header className="md:hidden flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <h2 className="text-[15px] font-bold text-[#181C23]">최근 지출 내역</h2>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="내역 검색"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#4E5968] hover:bg-[#F2F4F6] hover:text-[#181C23] transition-colors cursor-pointer"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
            </div>
            <div role="tablist" aria-label="지출 유형 필터" className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-0.5">
              {([
                ['ALL', '전체'],
                ['VARIABLE', '변동'],
                ['FIXED', '고정'],
              ] as [Filter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-full text-[12px] transition-colors cursor-pointer ${
                    filter === key
                      ? 'bg-white text-[#181C23] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                      : 'text-[#4E5968] font-medium hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {/* Desktop Header */}
          <header className="hidden md:flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1">
                  <h2 className="text-[17px] font-bold text-[#181C23]">최근 지출 내역</h2>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label="내역 검색"
                    title="내역 검색"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#4E5968] hover:bg-[#F2F4F6] hover:text-[#181C23] transition-colors cursor-pointer"
                  >
                    <Search className="w-[18px] h-[18px]" />
                  </button>
                </div>
                <p className="text-[13px] text-[#4E5968]">{dateRangeText}</p>
              </div>
              <button
                type="button"
                onClick={handleImportRecurring}
                disabled={importing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F7F8FA] hover:bg-[#E8F3FF] text-[#0059B9] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                title="지난달에 등록한 반복 고정비를 이번 달로 불러옵니다"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
                <span>지난달 고정비 불러오기</span>
              </button>
            </div>

            <div role="tablist" aria-label="지출 유형 필터" className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              {([
                ['ALL', '전체'],
                ['VARIABLE', '변동비'],
                ['FIXED', '고정비'],
                ['INCOME', '수입'],
                ['TRANSFER', '이체'],
              ] as [Filter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    filter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {filteredTxs.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#858E9A]">
              조건에 해당하는 거래 내역이 없습니다.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[#E5E8EB] max-h-[610px] md:max-h-[650px] overflow-y-auto pr-1">
              {filteredTxs.map((t) => {
                const catName = getCategoryName(t.category_id, t.flow_type);
                const visual = getTxVisual(catName, t.flow_type);
                const Icon = visual.icon;
                const dateShort = t.trans_date.slice(5).replace('-', '.');

                return (
                  <li
                    key={t.id}
                    onClick={() => setEditingTx(t)}
                    className="flex items-center justify-between gap-3 py-3 md:px-2 rounded-[12px] hover:bg-[#F7F8FA] transition-colors group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="hidden md:inline-block font-mono-num text-[12px] font-semibold text-[#4E5968] w-12 shrink-0 tabular-nums">
                        {dateShort}
                      </span>
                      <span
                        className={`w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center shrink-0 ${visual.bg} ${visual.text}`}
                      >
                        <Icon className="w-[18px] h-[18px] md:w-5 md:h-5" />
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[14px] font-medium text-[#181C23] truncate">
                          {t.memo || catName}
                        </span>
                        <span className="text-[12px] text-[#4E5968] truncate">
                          <span className="md:hidden">
                            {dateShort} · {catName}
                            {t.expense_type === 'FIXED' ? ' · 고정비' : ''}
                          </span>
                          <span className="hidden md:inline">
                            {catName} · {getAccountName(t.account_id)}
                            {t.flow_type === 'TRANSFER' && t.to_account_id
                              ? ` → ${getAccountName(t.to_account_id)}`
                              : ''}
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[15px] font-bold tabular-nums ${
                          t.flow_type === 'INCOME'
                            ? 'text-[#027E4D]'
                            : t.flow_type === 'TRANSFER'
                            ? 'text-[#4E5968]'
                            : 'text-[#181C23]'
                        }`}
                      >
                        {mask(
                          `${t.flow_type === 'INCOME' ? '+' : t.flow_type === 'EXPENSE' ? '-' : ''}${formatKRW(t.amount)}`
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTx(t);
                        }}
                        className="hidden md:inline-flex p-1.5 rounded-full text-[#858E9A] hover:text-[#0059B9] hover:bg-white md:opacity-0 md:group-hover:opacity-100 transition cursor-pointer"
                        aria-label="수정"
                        title="거래 수정"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm('이 거래를 삭제할까요?')) void onDelete(t.id);
                        }}
                        className="hidden md:inline-flex p-1.5 rounded-full text-[#858E9A] hover:text-[#C93945] hover:bg-white md:opacity-0 md:group-hover:opacity-100 transition cursor-pointer"
                        aria-label="삭제"
                        title="거래 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="md:hidden flex items-center justify-start pt-1">
            <button
              type="button"
              onClick={handleImportRecurring}
              disabled={importing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F7F8FA] text-[#4E5968] hover:text-[#0059B9] text-[12px] font-medium transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
              <span>지난달 고정비 불러오기</span>
            </button>
          </div>
        </article>
      </section>

      {searchOpen && (
        <TransactionSearchModal
          monthKey={monthKey}
          transactions={transactions}
          accounts={accounts}
          categories={categories}
          hideAmounts={hideAmounts}
          suspended={Boolean(editingTx)}
          onClose={() => setSearchOpen(false)}
          onSelect={(tx) => setEditingTx(tx)}
        />
      )}

      {editingTx && (
        <QuickAddModal
          key={editingTx.id}
          accounts={accounts}
          categories={categories}
          editingTransaction={editingTx}
          onClose={() => setEditingTx(null)}
          onSubmit={(payload) => onUpdate(editingTx.id, payload)}
          onDelete={() => onDelete(editingTx.id)}
        />
      )}
    </div>
  );
}
