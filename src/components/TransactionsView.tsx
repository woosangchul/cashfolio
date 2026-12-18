'use client';

import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Car,
  Check,
  Pencil,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Account, Category, Transaction } from '@/types/database';
import { formatCompactKRW, formatKRW, shiftMonth } from '@/lib/format';
import QuickAddModal from './QuickAddModal';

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
  onUpdateCategoryBudgets: (updates: Record<string, number>) => Promise<void>;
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
  onUpdateCategoryBudgets,
}: Props) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [importing, setImporting] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editingBudgets, setEditingBudgets] = useState(false);
  const [savingBudgets, setSavingBudgets] = useState(false);
  const [draftBudgets, setDraftBudgets] = useState<Record<string, string>>({});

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
    const catSpent = new Map<string, number>();

    monthAllTxs.forEach((t) => {
      if (t.flow_type === 'EXPENSE') {
        if (t.expense_type === 'FIXED') fixed += t.amount;
        else variable += t.amount;
        if (t.category_id) {
          catSpent.set(t.category_id, (catSpent.get(t.category_id) ?? 0) + t.amount);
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

    const categoryRows = categories
      .filter((c) => c.flow_type === 'EXPENSE')
      .map((c) => {
        const budget = c.monthly_budget;
        const spent = catSpent.get(c.id) ?? 0;
        const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
        const remaining = budget - spent;
        return { ...c, budget, spent, pct, remaining };
      })
      .filter((c) => c.budget > 0 || c.spent > 0)
      .sort((a, b) => b.pct - a.pct || b.spent - a.spent);

    const totalBudget = categoryRows.reduce((s, c) => s + c.budget, 0);
    const remainingBudget = totalBudget - totalExpense;
    const budgetUsedPct = totalBudget > 0 ? Math.round((totalExpense / totalBudget) * 100) : 0;

    const [y, m] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const now = new Date();
    const isCurrent = now.getFullYear() === y && now.getMonth() + 1 === m;
    const daysLeft = isCurrent ? Math.max(1, daysInMonth - now.getDate() + 1) : daysInMonth;
    const dailyAllowance = remainingBudget > 0 ? Math.round(remainingBudget / daysLeft) : 0;

    const topAlertCat = categoryRows[0] ?? null;

    return {
      fixed,
      variable,
      totalExpense,
      fixedRatio,
      varRatio,
      prevExpense,
      vsPrev,
      categoryRows,
      totalBudget,
      remainingBudget,
      budgetUsedPct,
      dailyAllowance,
      topAlertCat,
    };
  }, [monthAllTxs, transactions, monthKey, categories]);

  // 최근 6개월 지출 추이
  const sixMonthBars = useMemo(() => {
    const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey, i - 5));
    const rows = keys.map((k) => {
      const sum = transactions
        .filter((t) => t.trans_date.startsWith(k) && t.flow_type === 'EXPENSE')
        .reduce((s, t) => s + t.amount, 0);
      return {
        key: k,
        label: `${Number(k.split('-')[1])}월`,
        amount: sum,
        man: Math.round(sum / 10_000),
      };
    });

    const maxVal = Math.max(spendingStats.totalBudget, ...rows.map((r) => r.amount), 1);
    const budgetLineBottomPct =
      spendingStats.totalBudget > 0
        ? Math.min(99, Math.max(12, Math.round((spendingStats.totalBudget / maxVal) * 100)))
        : 75;
    const avg6m = rows.reduce((s, r) => s + r.amount, 0) / rows.length;

    return {
      rows: rows.map((r, idx) => ({
        ...r,
        heightPct: r.amount > 0 ? Math.max(10, Math.round((r.amount / maxVal) * 100)) : 6,
        isCurrent: idx === rows.length - 1,
        isOver: spendingStats.totalBudget > 0 && r.amount > spendingStats.totalBudget,
      })),
      budgetLineBottomPct,
      avg6m,
    };
  }, [monthKey, transactions, spendingStats.totalBudget]);

  const handleOpenBudgetEdit = async () => {
    if (!editingBudgets) {
      const drafts: Record<string, string> = {};
      categories
        .filter((c) => c.flow_type === 'EXPENSE')
        .forEach((c) => {
          drafts[c.id] = String(c.monthly_budget);
        });
      setDraftBudgets(drafts);
      setEditingBudgets(true);
    } else {
      const next: Record<string, number> = {};
      Object.entries(draftBudgets).forEach(([id, val]) => {
        const parsed = Number(val);
        if (!Number.isNaN(parsed) && parsed >= 0) next[id] = parsed;
      });
      setSavingBudgets(true);
      try {
        await onUpdateCategoryBudgets(next);
        setEditingBudgets(false);
      } finally {
        setSavingBudgets(false);
      }
    }
  };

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
          TIER 1: Hero Monthly Spending & Budget Summary + 3 KPIs
      ====================================================================== */}
      <section aria-label="이번 달 예산 및 지출 요약" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Hero Spending Card (4 cols) */}
        <article className="col-span-12 lg:col-span-4 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#4E5968]">{monthNum}월 총 지출</span>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium tabular-nums whitespace-nowrap ${
                spendingStats.budgetUsedPct > 100
                  ? 'bg-[#FFF0F1] text-[#C93945]'
                  : 'bg-[#E8F3FF] text-[#0059B9]'
              }`}
            >
              <span className="md:hidden">
                {spendingStats.remainingBudget >= 0
                  ? `${mask(formatKRW(spendingStats.remainingBudget))} 남음`
                  : `${mask(formatKRW(Math.abs(spendingStats.remainingBudget)))} 초과`}
              </span>
              <span className="hidden md:inline">예산 {spendingStats.budgetUsedPct}% 사용</span>
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] tracking-[-0.5px] md:tracking-[-0.75px] font-extrabold text-[#181C23] tabular-nums">
              {mask(formatCompactKRW(spendingStats.totalExpense))}
            </p>
            <p className="text-[13px] text-[#4E5968]">
              <span className="md:hidden">
                하루 약{' '}
                <span className="text-[#0059B9] font-semibold tabular-nums">
                  {mask(formatKRW(spendingStats.dailyAllowance))}
                </span>{' '}
                더 쓸 수 있어요
              </span>
              <span className="hidden md:inline">
                남은 예산{' '}
                <span className="text-[#0059B9] font-semibold tabular-nums">
                  {mask(formatKRW(spendingStats.remainingBudget))}
                </span>{' '}
                · 지난달보다{' '}
                <span
                  className={`font-semibold tabular-nums ${
                    spendingStats.vsPrev <= 0 ? 'text-[#027E4D]' : 'text-[#C93945]'
                  }`}
                >
                  {mask(formatCompactKRW(spendingStats.vsPrev, { showSign: true }))}
                </span>
              </span>
            </p>
          </div>

          {/* Desktop Footer */}
          <div className="hidden md:flex pt-3 border-t border-[#E5E8EB] items-center justify-between gap-3 text-[12px] font-medium text-[#4E5968] tabular-nums">
            <span>
              월 총예산{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(spendingStats.totalBudget, { omitWon: true }))}
              </strong>
            </span>
            <span>
              일 권장{' '}
              <strong className="text-[#0059B9] font-semibold">
                {mask(formatKRW(spendingStats.dailyAllowance))}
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
              <span className="text-[12px] text-[#4E5968]">예산 사용</span>
              <span className="text-[13px] font-semibold text-[#0059B9] tabular-nums">
                {spendingStats.budgetUsedPct}%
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
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">예산 주의</span>
              <span
                className={`text-[12px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${
                  spendingStats.topAlertCat && spendingStats.topAlertCat.pct >= 85
                    ? 'text-[#C93945] bg-[#FFF0F1]'
                    : 'text-[#027E4D] bg-[#E8FAF2]'
                }`}
              >
                {spendingStats.topAlertCat && spendingStats.topAlertCat.pct >= 85
                  ? spendingStats.topAlertCat.pct >= 100
                    ? '예산 초과'
                    : '한도 임박'
                  : '안정적'}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p
                className={`font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold truncate ${
                  spendingStats.topAlertCat && spendingStats.topAlertCat.pct >= 85
                    ? 'text-[#C93945]'
                    : 'text-[#181C23]'
                }`}
              >
                {spendingStats.topAlertCat?.name ?? '없음'}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                {spendingStats.topAlertCat && spendingStats.topAlertCat.budget > 0 ? (
                  <>
                    {spendingStats.topAlertCat.pct}% 사용 (
                    <span className="tabular-nums">
                      {mask(formatKRW(Math.max(0, spendingStats.topAlertCat.remaining)))}
                    </span>{' '}
                    남음)
                  </>
                ) : (
                  '예산 대비 여유 있음'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TIER 2: Category Budget Manager (7 cols) + 6-Month Spending Trend (5 cols)
      ====================================================================== */}
      <section aria-label="카테고리별 예산과 지출 추이" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Category Budget Manager */}
        <article className="col-span-12 lg:col-span-7 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                <span className="md:hidden">카테고리별 예산</span>
                <span className="hidden md:inline">카테고리별 예산 관리</span>
              </h2>
              <p className="hidden md:block text-[13px] text-[#4E5968]">
                한도 대비 지출 현황 및 잔여 예산
              </p>
            </div>
            <button
              type="button"
              disabled={savingBudgets}
              onClick={() => void handleOpenBudgetEdit()}
              className={`inline-flex items-center gap-1 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                editingBudgets
                  ? 'px-3 py-1 rounded-full bg-[#0059B9] text-white'
                  : 'text-[#0059B9] md:px-3 md:py-1 md:rounded-full md:bg-[#E8F3FF] md:hover:bg-[#BDDEFD]'
              }`}
            >
              {editingBudgets ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>저장 완료</span>
                </>
              ) : (
                <span>예산 수정</span>
              )}
            </button>
          </header>

          <ul className="flex flex-col gap-3.5">
            {spendingStats.categoryRows.length === 0 ? (
              <li className="py-8 text-center text-sm text-[#858E9A]">
                지출 카테고리 및 월 예산 내역이 없습니다.
              </li>
            ) : (
              spendingStats.categoryRows.map((cat, idx) => {
                const isWarning = cat.budget > 0 && cat.pct >= 85;
                const highlightCard = isWarning && idx === 0;
                const barWidth = cat.budget > 0 ? Math.min(100, cat.pct) : 100;

                return (
                  <li
                    key={cat.id}
                    className={`flex flex-col gap-1.5 ${
                      highlightCard ? 'p-3.5 rounded-[16px] bg-[#FFF0F1]' : 'px-0.5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[14px] truncate ${
                            highlightCard ? 'font-bold text-[#181C23]' : 'font-medium text-[#181C23]'
                          }`}
                        >
                          {cat.name}
                          {!highlightCard && (
                            <span className="hidden md:inline text-[#4E5968] font-normal">
                              {' '}
                              · {cat.default_expense_type === 'FIXED' ? '고정' : '변동'}
                            </span>
                          )}
                        </span>
                        {isWarning && (
                          <span
                            className={`text-[11px] font-medium text-[#C93945] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                              highlightCard ? 'bg-white' : 'bg-[#FFF0F1]'
                            }`}
                          >
                            <span className="hidden md:inline">
                              {cat.pct >= 100 ? '초과 ' : '한도 임박 '}
                            </span>
                            {cat.pct}%
                          </span>
                        )}
                      </div>

                      {editingBudgets ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[12px] text-[#4E5968] tabular-nums">월 한도:</span>
                          <input
                            type="number"
                            value={draftBudgets[cat.id] ?? String(cat.budget)}
                            onChange={(e) =>
                              setDraftBudgets((d) => ({ ...d, [cat.id]: e.target.value }))
                            }
                            className="w-24 h-7 px-2 rounded-[8px] border border-[#3182F6] bg-white text-right text-xs tabular-nums"
                          />
                        </div>
                      ) : (
                        <span
                          className={`text-[13px] font-semibold tabular-nums shrink-0 ${
                            isWarning ? 'text-[#C93945]' : 'text-[#181C23]'
                          }`}
                        >
                          <span className="md:hidden">
                            {mask(formatManUnit(cat.spent))}
                            {cat.budget > 0 && (
                              <span
                                className={
                                  isWarning ? 'text-[#C93945]/80 font-medium' : 'text-[#4E5968] font-normal'
                                }
                              >
                                {' '}
                                / {mask(formatManUnit(cat.budget))}
                              </span>
                            )}
                          </span>
                          <span className="hidden md:inline">
                            {mask(formatKRW(cat.spent))}
                            {cat.budget > 0 && (
                              <span className="text-[#4E5968] font-normal">
                                {' '}
                                / {mask(formatKRW(cat.budget))}
                              </span>
                            )}
                          </span>
                        </span>
                      )}
                    </div>

                    {cat.budget > 0 && (
                      <div
                        className={`w-full rounded-full overflow-hidden ${
                          highlightCard ? 'h-2.5 bg-white' : 'h-2 bg-[#F7F8FA]'
                        }`}
                      >
                        <div
                          className={`h-full rounded-full transition-all ${
                            isWarning ? 'bg-[#C93945]' : 'bg-[#3182F6]'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    )}

                    {highlightCard && (
                      <span className="hidden md:block text-[12px] font-medium text-[#C93945] tabular-nums">
                        {cat.remaining >= 0
                          ? `잔여 예산 ${mask(formatKRW(cat.remaining))} · ${
                              cat.default_expense_type === 'FIXED' ? '고정' : '변동'
                            } 지출`
                          : `예산 ${mask(formatKRW(Math.abs(cat.remaining)))} 초과`}
                      </span>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </article>

        {/* 6-Month Spending Trend (Mobile + Desktop) */}
        <article className="flex col-span-12 lg:col-span-5 bg-white rounded-[24px] p-5 md:p-6 flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5 md:gap-1">
              <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">월별 지출 추이</h2>
              <p className="text-[12px] md:text-[13px] text-[#4E5968]">
                점선 월예산 목표 ({mask(formatManUnit(spendingStats.totalBudget, true))})
              </p>
            </div>
            <span
              className={`text-[12px] font-medium px-2.5 py-1 rounded-full whitespace-nowrap ${
                spendingStats.remainingBudget >= 0
                  ? 'text-[#027E4D] bg-[#E8FAF2]'
                  : 'text-[#C93945] bg-[#FFF0F1]'
              }`}
            >
              {spendingStats.remainingBudget >= 0 ? '예산 이내' : '예산 초과'}
            </span>
          </header>

          {/* 6-Month Bar Chart with Budget Target Line */}
          <div className="pt-2">
            <div className="relative h-[124px]">
              {spendingStats.totalBudget > 0 && (
                <div
                  className="border-t border-dashed border-[#D0D5DD] w-full absolute inset-x-0 pointer-events-none"
                  style={{ bottom: `${sixMonthBars.budgetLineBottomPct}px` }}
                />
              )}
              <div className="grid grid-cols-6 gap-2 md:gap-3 items-end h-full">
                {sixMonthBars.rows.map((bar) => (
                  <div key={bar.key} className="flex flex-col items-center justify-end h-full">
                    <span
                      className={`text-[11px] font-medium tabular-nums leading-none mb-1.5 ${
                        bar.isCurrent ? 'text-[#0059B9] font-semibold' : 'text-[#4E5968]'
                      }`}
                    >
                      {hideAmounts ? '••' : bar.man}
                    </span>
                    <div
                      className={`w-5 md:w-6 rounded-[6px] transition-all ${
                        bar.isOver
                          ? 'bg-[#C93945]'
                          : bar.isCurrent
                          ? 'bg-[#3182F6]'
                          : 'bg-[#E6E8F2]'
                      }`}
                      style={{ height: `${bar.heightPct}px` }}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-6 gap-2 md:gap-3 mt-2">
              {sixMonthBars.rows.map((bar) => (
                <span
                  key={bar.key}
                  className={`text-center text-[12px] ${
                    bar.isCurrent ? 'text-[#181C23] font-bold' : 'text-[#4E5968]'
                  }`}
                >
                  {bar.label}
                </span>
              ))}
            </div>
          </div>

          <footer className="grid grid-cols-2 gap-3 bg-[#F7F8FA] rounded-[16px] p-3.5 md:p-4">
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
          </footer>
        </article>
      </section>

      {/* =====================================================================
          TIER 3: Detailed Expense Ledger
      ====================================================================== */}
      <section aria-label="지출 상세 내역">
        <article className="bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          {/* Mobile Header */}
          <header className="md:hidden flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#181C23]">최근 지출 내역</h2>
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
                <h2 className="text-[17px] font-bold text-[#181C23]">최근 지출 내역</h2>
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
            <ul className="flex flex-col divide-y divide-[#E5E8EB]">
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

      {editingTx && (
        <QuickAddModal
          key={editingTx.id}
          accounts={accounts}
          categories={categories}
          editingTransaction={editingTx}
          remainingBudget={spendingStats.remainingBudget}
          onClose={() => setEditingTx(null)}
          onSubmit={(payload) => onUpdate(editingTx.id, payload)}
          onDelete={() => onDelete(editingTx.id)}
        />
      )}
    </div>
  );
}
