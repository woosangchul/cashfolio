'use client';

import { useMemo, useState } from 'react';
import type {
  Account,
  Category,
  MarketPrice,
  MonthlySnapshot,
  PortfolioHolding,
  SavingsGoal,
  TargetAllocSettings,
  Transaction,
} from '@/types/database';
import { formatCompactKRW, formatKRW, formatPercent, formatUSD, shiftMonth } from '@/lib/format';
import { getAccountBadgeMeta } from './AccountsView';
import { computeGoalStats } from './SavingsGoalsPanel';

export type AppTab = 'dashboard' | 'transactions' | 'portfolioLab' | 'accounts' | 'settings';

interface Props {
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  snapshots?: MonthlySnapshot[];
  savingsGoals: SavingsGoal[];
  usdKrw: number;
  netWorthKRW: number;
  hideAmounts?: boolean;
  targetAlloc: TargetAllocSettings;
  onSaveTargetAlloc: (next: TargetAllocSettings) => Promise<void>;
  onNavigateTab: (tab: AppTab) => void;
  onOpenSavingsGoals: (goalId?: string) => void;
}

function formatYAxisTick(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 100_000_000) {
    return `${(val / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`;
  }
  if (abs >= 10_000) {
    return `${Math.round(val / 10_000).toLocaleString('ko-KR')}만`;
  }
  return `${Math.round(val).toLocaleString('ko-KR')}`;
}

export default function DashboardView({
  monthKey,
  transactions,
  accounts,
  categories,
  holdings,
  prices,
  snapshots = [],
  savingsGoals,
  usdKrw,
  netWorthKRW,
  hideAmounts = false,
  targetAlloc,
  onSaveTargetAlloc,
  onNavigateTab,
  onOpenSavingsGoals,
}: Props) {
  const [period, setPeriod] = useState<'6m' | '1y'>('1y');
  const [compareTarget, setCompareTarget] = useState(false);
  const [acctFilter, setAcctFilter] = useState<'all' | 'asset' | 'debt'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'US' | 'KR'>('all');

  const mask = (str: string) => (hideAmounts ? '••••원' : str);
  const monthNum = Number(monthKey.split('-')[1]);

  // 1. 보유 주식 평가 및 계좌별 주식 평가액
  const portfolioSummary = useMemo(() => {
    let usEval = 0;
    let krEval = 0;
    let totalCost = 0;
    const byAccount = new Map<string, number>();

    const rows = holdings.map((h) => {
      const currentPrice = prices[h.ticker]?.close_price ?? h.avg_price;
      const fx = h.currency === 'USD' ? usdKrw : 1;
      const evalKRW = h.quantity * currentPrice * fx;
      const costKRW = h.quantity * h.avg_price * fx;
      const profitKRW = evalKRW - costKRW;
      const returnRate = costKRW > 0 ? (profitKRW / costKRW) * 100 : 0;

      if (h.market === 'US') usEval += evalKRW;
      else krEval += evalKRW;
      totalCost += costKRW;
      byAccount.set(h.account_id, (byAccount.get(h.account_id) ?? 0) + evalKRW);

      return {
        ...h,
        currentPrice,
        evalKRW,
        costKRW,
        returnRate,
      };
    });

    const totalEval = usEval + krEval;
    const enrichedRows = rows
      .map((r) => ({
        ...r,
        weight: totalEval > 0 ? (r.evalKRW / totalEval) * 100 : 0,
      }))
      .sort((a, b) => b.evalKRW - a.evalKRW);

    const totalReturnRate = totalCost > 0 ? ((totalEval - totalCost) / totalCost) * 100 : 0;

    return {
      rows: enrichedRows,
      usEval,
      krEval,
      totalEval,
      totalCost,
      totalReturnRate,
      byAccount,
    };
  }, [holdings, prices, usdKrw]);

  // 2. 총자산 / 총부채 / 투자·연금 요약
  const balanceSummary = useMemo(() => {
    let cashBank = 0;
    let brokerageCash = 0;
    let pensionCash = 0;
    let cardDebt = 0;
    let otherDebt = 0;

    accounts.forEach((a) => {
      if (a.type === 'CARD' || a.balance < 0) {
        const abs = Math.abs(Math.min(0, a.balance));
        if (a.type === 'CARD') cardDebt += abs;
        else otherDebt += abs;
        return;
      }
      if (a.type === 'BROKERAGE') {
        brokerageCash += a.balance;
      } else if (/연금|isa|irp/i.test(a.name)) {
        pensionCash += a.balance;
      } else {
        cashBank += a.balance;
      }
    });

    const totalAssets = cashBank + brokerageCash + pensionCash + portfolioSummary.totalEval;
    const totalDebt = cardDebt + otherDebt;
    const investTotal = portfolioSummary.totalEval + brokerageCash + pensionCash;
    const investShare = totalAssets > 0 ? Math.round((investTotal / totalAssets) * 100) : 0;
    const debtRatio = totalAssets > 0 ? ((totalDebt / totalAssets) * 100).toFixed(1) : '0.0';

    return {
      cashBank,
      brokerageCash,
      pensionCash,
      cardDebt,
      otherDebt,
      totalAssets,
      totalDebt,
      investTotal,
      investShare,
      debtRatio,
    };
  }, [accounts, portfolioSummary.totalEval]);

  // 3. 이번 달 수입/지출/고정비/변동비/투자이체
  const monthSummary = useMemo(() => {
    const monthTxs = transactions.filter((t) => t.trans_date.startsWith(monthKey));
    const brokerageIds = new Set(accounts.filter((a) => a.type === 'BROKERAGE').map((a) => a.id));

    let income = 0;
    let fixed = 0;
    let variable = 0;
    let investTransfer = 0;

    monthTxs.forEach((t) => {
      if (t.flow_type === 'INCOME') income += t.amount;
      else if (t.flow_type === 'EXPENSE') {
        if (t.expense_type === 'FIXED') fixed += t.amount;
        else variable += t.amount;
      } else if (t.flow_type === 'TRANSFER' && t.to_account_id && brokerageIds.has(t.to_account_id)) {
        investTransfer += t.amount;
      }
    });

    const expense = fixed + variable;
    const cashflow = income - expense;
    const savingsRate = income > 0 ? Math.max(0, Math.round((cashflow / income) * 100)) : 0;
    const fixedRatio = expense > 0 ? Math.round((fixed / expense) * 100) : 0;
    const effectiveSaveOrInvest = investTransfer > 0 ? investTransfer : Math.max(0, cashflow);

    const allocTotal = fixed + variable + effectiveSaveOrInvest;
    const fixedBarPct = allocTotal > 0 ? Math.round((fixed / allocTotal) * 100) : 33;
    const varBarPct = allocTotal > 0 ? Math.round((variable / allocTotal) * 100) : 33;
    const saveBarPct = allocTotal > 0 ? Math.max(0, 100 - fixedBarPct - varBarPct) : 34;

    return {
      monthTxs,
      income,
      fixed,
      variable,
      expense,
      cashflow,
      savingsRate,
      fixedRatio,
      investTransfer,
      effectiveSaveOrInvest,
      fixedBarPct,
      varBarPct,
      saveBarPct,
    };
  }, [transactions, monthKey, accounts]);

  // 4. 12개월 순자산 성장 & 현금흐름 추이
  const historySeries = useMemo(() => {
    const keys = Array.from({ length: 12 }, (_, i) => shiftMonth(monthKey, i - 11));
    const monthlyStats = keys.map((k) => {
      let income = 0;
      let expense = 0;
      transactions.forEach((t) => {
        if (!t.trans_date.startsWith(k)) return;
        if (t.flow_type === 'INCOME') income += t.amount;
        else if (t.flow_type === 'EXPENSE') expense += t.amount;
      });
      return { key: k, label: `${Number(k.split('-')[1])}월`, income, expense };
    });

    const incomeMonths = monthlyStats.filter((m) => m.income > 0);
    const avgIncome =
      incomeMonths.length > 0
        ? incomeMonths.reduce((s, m) => s + m.income, 0) / incomeMonths.length
        : 0;

    // Walk backwards from current netWorthKRW (preferring monthly_snapshots when present)
    const snapMap = new Map(
      snapshots.map((s) => [s.snapshot_month.slice(0, 7), s])
    );

    const points: { key: string; label: string; netWorth: number; totalAsset: number; income: number; expense: number }[] =
      new Array(monthlyStats.length);

    let runningNet = netWorthKRW;
    for (let i = monthlyStats.length - 1; i >= 0; i--) {
      const m = monthlyStats[i];
      const snap = i < monthlyStats.length - 1 ? snapMap.get(m.key) : undefined;
      const pointNet = snap ? snap.net_worth_krw : runningNet;
      const pointAsset = snap
        ? snap.cash_and_bank_krw + snap.stock_eval_krw
        : runningNet + balanceSummary.totalDebt;

      points[i] = {
        key: m.key,
        label: m.label,
        netWorth: Math.round(pointNet),
        totalAsset: Math.round(pointAsset),
        income: m.income,
        expense: m.expense,
      };
      const inferredIncome = m.income > 0 ? m.income : m.expense > 0 ? avgIncome : 0;
      const monthDelta = inferredIncome - m.expense;
      runningNet = (snap ? snap.net_worth_krw : runningNet) - monthDelta;
    }

    return points;
  }, [monthKey, transactions, snapshots, netWorthKRW, balanceSummary.totalDebt]);

  const activeTrendPoints = useMemo(
    () => (period === '6m' ? historySeries.slice(-6) : historySeries),
    [historySeries, period]
  );

  const momDelta = useMemo(() => {
    if (historySeries.length < 2) return { diff: 0, pct: 0 };
    const curr = historySeries[historySeries.length - 1].netWorth;
    const prev = historySeries[historySeries.length - 2].netWorth;
    const diff = curr - prev;
    const pct = prev !== 0 ? (diff / Math.abs(prev)) * 100 : 0;
    return { diff, pct };
  }, [historySeries]);

  const periodDelta = useMemo(() => {
    if (activeTrendPoints.length === 0) return { start: netWorthKRW, growth: 0 };
    const start = activeTrendPoints[0].netWorth;
    const end = activeTrendPoints[activeTrendPoints.length - 1].netWorth;
    return { start, growth: end - start };
  }, [activeTrendPoints, netWorthKRW]);

  // 5. SVG 추이 차트 좌표 계산 (Desktop 600x180 & Mobile 320x120)
  const desktopChart = useMemo(() => {
    const pts = activeTrendPoints;
    if (pts.length === 0) return null;
    const allVals = pts.flatMap((p) => [p.netWorth, p.totalAsset]);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const span = rawMax - rawMin || Math.max(Math.abs(rawMax) * 0.1, 10_000_000);
    const minV = rawMin - span * 0.15;
    const maxV = rawMax + span * 0.12;
    const range = maxV - minV || 1;

    const xLeft = 58;
    const xRight = 576;
    const yTop = 20;
    const yBottom = 136;

    const coords = pts.map((p, idx) => {
      const x = pts.length === 1 ? (xLeft + xRight) / 2 : xLeft + (idx / (pts.length - 1)) * (xRight - xLeft);
      const yNet = yBottom - ((p.netWorth - minV) / range) * (yBottom - yTop);
      const yAsset = yBottom - ((p.totalAsset - minV) / range) * (yBottom - yTop);
      return { ...p, x, yNet, yAsset };
    });

    const netLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yNet.toFixed(1)}`).join(' ');
    const assetLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yAsset.toFixed(1)}`).join(' ');
    const areaPath = `${netLine} L ${coords[coords.length - 1].x.toFixed(1)} ${yBottom} L ${coords[0].x.toFixed(1)} ${yBottom} Z`;

    const yMid = (minV + maxV) / 2;
    return { coords, netLine, assetLine, areaPath, ticks: [maxV, yMid, minV] };
  }, [activeTrendPoints]);

  // 6. 자산 배분 도넛 데이터
  const allocationSlices = useMemo(() => {
    const raw = [
      { key: 'usStock' as const, name: '해외 주식 · ETF', value: Math.round(portfolioSummary.usEval), color: '#5E6AD2', target: targetAlloc.usStock },
      { key: 'krStock' as const, name: '국내 주식 · ETF', value: Math.round(portfolioSummary.krEval), color: '#3182F6', target: targetAlloc.krStock },
      { key: 'cash' as const, name: '예금 · CMA · 현금', value: Math.round(balanceSummary.cashBank + balanceSummary.pensionCash), color: '#14B8A6', target: targetAlloc.cash },
      { key: 'brokerCash' as const, name: '증권 예수금', value: Math.round(balanceSummary.brokerageCash), color: '#027E4D', target: targetAlloc.brokerCash },
    ].filter((s) => s.value > 0);

    const total = raw.reduce((s, r) => s + r.value, 0);
    const circumference = 2 * Math.PI * 46; // ~289.03
    let cumulativeOffset = 0;

    return raw.map((item) => {
      const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
      const dashLen = total > 0 ? (item.value / total) * circumference : 0;
      const slice = {
        ...item,
        pct,
        diff: pct - item.target,
        dashArray: `${dashLen.toFixed(2)} ${circumference.toFixed(2)}`,
        dashOffset: (-cumulativeOffset).toFixed(2),
      };
      cumulativeOffset += dashLen;
      return slice;
    });
  }, [portfolioSummary.usEval, portfolioSummary.krEval, balanceSummary.cashBank, balanceSummary.pensionCash, balanceSummary.brokerageCash, targetAlloc]);

  // 7. 계좌 / 주식 필터링 리스트
  const filteredAccounts = useMemo(() => {
    return accounts
      .map((a) => {
        const stockEval = portfolioSummary.byAccount.get(a.id) ?? 0;
        const displayBalance = a.balance + stockEval;
        const isDebt = a.type === 'CARD' || displayBalance < 0;
        return { ...a, stockEval, displayBalance, isDebt };
      })
      .filter((a) => {
        if (acctFilter === 'asset') return !a.isDebt;
        if (acctFilter === 'debt') return a.isDebt;
        return true;
      });
  }, [accounts, portfolioSummary.byAccount, acctFilter]);

  const filteredStocks = useMemo(() => {
    return portfolioSummary.rows.filter((s) => {
      if (stockFilter === 'US') return s.market === 'US';
      if (stockFilter === 'KR') return s.market === 'KRX';
      return true;
    });
  }, [portfolioSummary.rows, stockFilter]);

  // 8. 6개월 현금흐름 막대 차트 (수입 vs 지출)
  const cashflowBars = useMemo(() => {
    const last6 = historySeries.slice(-6);
    const maxVal = Math.max(1, ...last6.flatMap((m) => [m.income, m.expense]));
    return last6.map((m) => ({
      ...m,
      incomePct: m.income > 0 ? Math.max(8, Math.round((m.income / maxVal) * 100)) : 4,
      expensePct: m.expense > 0 ? Math.max(8, Math.round((m.expense / maxVal) * 100)) : 4,
    }));
  }, [historySeries]);

  // 9. 카테고리별 지출 (소비 내역과 동일 기준: 예산 없이 사용 금액만)
  const categorySpending = useMemo(() => {
    const spentMap = new Map<string, number>();
    let uncategorized = 0;
    monthSummary.monthTxs.forEach((t) => {
      if (t.flow_type !== 'EXPENSE') return;
      if (t.category_id) {
        spentMap.set(t.category_id, (spentMap.get(t.category_id) ?? 0) + t.amount);
      } else {
        uncategorized += t.amount;
      }
    });

    const rows = categories
      .filter((c) => c.flow_type === 'EXPENSE')
      .map((c) => ({ id: c.id, name: c.name, spent: spentMap.get(c.id) ?? 0 }))
      .filter((c) => c.spent > 0);
    if (uncategorized > 0) {
      rows.push({ id: '__uncategorized', name: '미분류', spent: uncategorized });
    }
    rows.sort((a, b) => b.spent - a.spent);

    const totalExpense = rows.reduce((s, r) => s + r.spent, 0);
    const maxSpent = rows[0]?.spent || 1;
    const items = rows.slice(0, 5).map((r) => ({
      ...r,
      sharePct: totalExpense > 0 ? Math.round((r.spent / totalExpense) * 100) : 0,
      barPct: Math.max(6, Math.round((r.spent / maxSpent) * 100)),
    }));

    return { items, totalExpense, hiddenCount: Math.max(0, rows.length - items.length) };
  }, [categories, monthSummary.monthTxs]);

  // 10. 목적별 저축 요약 (전용 계좌 연결 A안)
  const savingsSummary = useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const activeGoals = savingsGoals.filter((g) => g.status !== 'DONE');
    const goalByAccId = new Map<string, SavingsGoal>();
    const seenAccs = new Set<string>();
    let goalTotal = 0;

    activeGoals.forEach((g) => {
      if (!goalByAccId.has(g.account_id)) goalByAccId.set(g.account_id, g);
      if (seenAccs.has(g.account_id)) return;
      seenAccs.add(g.account_id);
      const acc = accMap.get(g.account_id);
      if (acc && acc.balance > 0) goalTotal += acc.balance;
    });

    const freeCash = Math.max(0, balanceSummary.cashBank - goalTotal);
    const allocPct =
      balanceSummary.cashBank > 0
        ? Math.min(100, Math.round((goalTotal / balanceSummary.cashBank) * 100))
        : 0;

    return {
      accMap,
      activeGoals,
      goalByAccId,
      goalTotal,
      freeCash,
      allocPct,
    };
  }, [accounts, savingsGoals, balanceSummary.cashBank]);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* =====================================================================
          TIER 1: Hero Net Worth Anchor + Supporting KPIs
      ====================================================================== */}
      <section aria-label="핵심 자산 요약" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Hero Net Worth Card */}
        <article className="col-span-12 lg:col-span-4 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#4E5968]">총 순자산</span>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium tabular-nums whitespace-nowrap ${
                momDelta.diff >= 0
                  ? 'bg-[#FFF0F1] text-[#C93945]'
                  : 'bg-[#E8F3FF] text-[#0059B9]'
              }`}
            >
              전월 {formatPercent(momDelta.pct)}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] tracking-[-0.5px] md:tracking-[-0.75px] font-extrabold text-[#181C23] tabular-nums">
              {mask(formatCompactKRW(netWorthKRW))}
            </p>
            <p className="text-[13px] text-[#4E5968]">
              {momDelta.diff >= 0 ? '지난달보다 ' : '지난달보다 '}
              <span
                className={`font-semibold tabular-nums ${
                  momDelta.diff >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                }`}
              >
                {mask(formatCompactKRW(momDelta.diff, { showSign: true }))}
              </span>
              {momDelta.diff >= 0 ? ' 늘었어요' : ' 줄었어요'}
            </p>
          </div>

          {/* Desktop Footer Strip */}
          <div className="hidden md:flex pt-3 border-t border-[#E5E8EB] items-center justify-between gap-3 text-[12px] font-medium text-[#4E5968] tabular-nums">
            <span>
              총자산{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(balanceSummary.totalAssets, { omitWon: true }))}
              </strong>
            </span>
            <span>
              총부채{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(balanceSummary.totalDebt, { omitWon: true }))}
              </strong>
            </span>
          </div>

          {/* Mobile Compact 3-Metric Strip */}
          <div className="md:hidden grid grid-cols-3 gap-2 bg-[#F7F8FA] rounded-[16px] p-3">
            <button
              type="button"
              onClick={() => onNavigateTab('portfolioLab')}
              className="flex flex-col gap-0.5 text-left cursor-pointer"
            >
              <span className="text-[12px] font-medium text-[#4E5968]">투자 · 연금</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.investTotal, { omitWon: true }))}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('accounts')}
              className="flex flex-col gap-0.5 text-left cursor-pointer"
            >
              <span className="text-[12px] font-medium text-[#4E5968]">총 부채</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.totalDebt, { omitWon: true }))}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('accounts')}
              className="flex flex-col gap-0.5 text-right cursor-pointer"
            >
              <span className="text-[12px] font-medium text-[#4E5968]">남은 돈</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.cashBank, { omitWon: true }))}
              </span>
            </button>
          </div>
        </article>

        {/* Supporting 3 KPIs (Desktop / Tablet) */}
        <div className="hidden md:grid col-span-12 lg:col-span-8 grid-cols-1 sm:grid-cols-3 gap-5 items-stretch">
          {/* KPI 1: 투자 · 연금 */}
          <button
            type="button"
            onClick={() => onNavigateTab('portfolioLab')}
            className="h-full text-left bg-white hover:bg-[#F7F8FA] rounded-[24px] p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
          >
            <header className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">투자 · 연금</span>
              <span
                className={`text-[12px] font-medium px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap ${
                  portfolioSummary.totalReturnRate >= 0
                    ? 'bg-[#FFF0F1] text-[#C93945]'
                    : 'bg-[#E8F3FF] text-[#0059B9]'
                }`}
              >
                {formatPercent(portfolioSummary.totalReturnRate)}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.investTotal))}
              </p>
              <p className="text-[13px] text-[#4E5968]">총자산의 {balanceSummary.investShare}% 운용</p>
            </div>
          </button>

          {/* KPI 2: 총 부채 */}
          <button
            type="button"
            onClick={() => onNavigateTab('accounts')}
            className="h-full text-left bg-white hover:bg-[#F7F8FA] rounded-[24px] p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
          >
            <header className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">총 부채</span>
              <span className="text-[12px] font-medium text-[#4E5968] bg-[#F7F8FA] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                부채율 {balanceSummary.debtRatio}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.totalDebt))}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                카드 <span className="tabular-nums">{mask(formatKRW(balanceSummary.cardDebt))}</span> 포함
              </p>
            </div>
          </button>

          {/* KPI 3: 남은 돈 (보정 반영된 입출금 · 현금 통장 잔액 합계) */}
          <button
            type="button"
            onClick={() => onNavigateTab('accounts')}
            className="h-full text-left bg-white hover:bg-[#F7F8FA] rounded-[24px] p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
          >
            <header className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">
                남은 돈
              </span>
              <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2 py-0.5 rounded-full whitespace-nowrap">
                통장 잔액
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(balanceSummary.cashBank))}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                {monthNum}월 수입 <span className="tabular-nums">{mask(formatCompactKRW(monthSummary.income, { omitWon: true }))}</span> · 지출{' '}
                <span className="tabular-nums">{mask(formatCompactKRW(monthSummary.expense, { omitWon: true }))}</span>
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* =====================================================================
          PURPOSE SAVINGS: 목적별 저축 (전용 계좌 연결)
      ====================================================================== */}
      <section aria-label="목적별 저축" className="bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] md:text-[17px] font-bold text-[#181C23]">목적별 저축</h2>
              {savingsSummary.activeGoals.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[12px] font-medium tabular-nums">
                  {savingsSummary.activeGoals.length}건 진행 중
                </span>
              )}
            </div>
            <p className="text-[12px] md:text-[13px] text-[#4E5968]">
              여행 · 구매 전용 계좌별 모으기 현황 (예금 내 구분 · 이중계산 없음)
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenSavingsGoals()}
            className="inline-flex items-center px-3 py-1.5 rounded-full bg-[#E8F3FF] hover:bg-[#0059B9] text-[#0059B9] hover:text-white text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {savingsSummary.activeGoals.length > 0 ? '목표 관리 ›' : '+ 목표 추가'}
          </button>
        </header>

        {savingsSummary.activeGoals.length === 0 ? (
          <button
            type="button"
            onClick={() => onOpenSavingsGoals()}
            className="w-full text-left bg-[#F7F8FA] hover:bg-[#EEF2F7] rounded-[16px] p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-lg shrink-0">
                ✈️
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[#181C23]">
                  여행 · 구매 목적별 저축을 추가해 보세요
                </p>
                <p className="text-[12px] text-[#4E5968]">
                  전용 계좌를 연결하면 잔액과 목표 달성률이 자동으로 연동됩니다.
                </p>
              </div>
            </div>
            <span className="text-[12px] font-semibold text-[#0059B9] shrink-0">시작하기 ›</span>
          </button>
        ) : (
          <>
            <div className="bg-[#F7F8FA] rounded-[16px] p-3.5 md:p-4 flex flex-col gap-2">
              <div className="w-full h-2.5 rounded-full overflow-hidden flex gap-0.5 bg-[#E5E8EB]">
                <div
                  className="bg-[#3182F6] h-full transition-all"
                  style={{ width: `${savingsSummary.allocPct}%` }}
                />
                <div className="bg-[#94A3B8]/50 h-full flex-1" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4E5968] tabular-nums">
                <span>
                  목적별 저축{' '}
                  <strong className="text-[#0059B9] font-semibold">
                    {mask(formatCompactKRW(savingsSummary.goalTotal))}
                  </strong>{' '}
                  ({savingsSummary.allocPct}%)
                </span>
                <span>
                  자유롭게 쓸 예금{' '}
                  <strong className="text-[#181C23] font-semibold">
                    {mask(formatCompactKRW(savingsSummary.freeCash))}
                  </strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {savingsSummary.activeGoals.slice(0, 3).map((goal) => {
                const acc = savingsSummary.accMap.get(goal.account_id);
                const stats = computeGoalStats(goal, acc);
                return (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => onOpenSavingsGoals(goal.id)}
                    className="text-left bg-[#F7F8FA] hover:bg-[#EEF2F7] rounded-[16px] p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-base shrink-0">
                          {goal.emoji}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[14px] font-semibold text-[#181C23] truncate">
                            {goal.name}
                          </span>
                          <span className="text-[11px] text-[#4E5968] truncate">
                            {acc?.name ?? '전용 계좌'}
                            {stats.dDay != null
                              ? ` · ${stats.dDay >= 0 ? `D-${stats.dDay}` : `D+${Math.abs(stats.dDay)}`}`
                              : ''}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${stats.statusBadge.bg} ${stats.statusBadge.text}`}
                      >
                        {stats.statusBadge.label}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-[14px] font-bold text-[#181C23]">
                          {mask(formatCompactKRW(stats.currentBalance))}{' '}
                          <span className="text-[12px] font-normal text-[#4E5968]">
                            / {mask(formatCompactKRW(goal.target_amount, { omitWon: true }))}
                          </span>
                        </span>
                        <span className="text-[12px] font-semibold text-[#0059B9]">{stats.pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#ECEDF7] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            goal.status === 'SPENDING' ? 'bg-[#F59E0B]' : 'bg-[#3182F6]'
                          }`}
                          style={{ width: `${stats.pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* =====================================================================
          TIER 2: Cashflow & Category Spending
      ====================================================================== */}
      <section aria-label="소비, 예산 및 목표 관리" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Monthly Spending & Cashflow (Unified PC & Mobile) */}
        <article className="flex col-span-12 lg:col-span-6 bg-white rounded-[24px] p-5 md:p-6 flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] font-bold text-[#181C23]">이번 달 소비 · 현금흐름</h2>
              <p className="text-[13px] text-[#4E5968]">고정비 · 변동비 및 최근 6개월 수입 · 지출</p>
            </div>
            <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2.5 py-1 rounded-full tabular-nums">
              고정비 {monthSummary.fixedRatio}%
            </span>
          </header>

          {/* Segmented Allocation Bar */}
          <div className="flex flex-col gap-3 bg-[#F7F8FA] rounded-[16px] p-4">
            <div className="w-full h-3 rounded-full overflow-hidden flex gap-0.5">
              <div className="bg-[#4E5968] h-full transition-all" style={{ width: `${monthSummary.fixedBarPct}%` }} />
              <div className="bg-[#3182F6] h-full transition-all" style={{ width: `${monthSummary.varBarPct}%` }} />
              <div className="bg-[#027E4D] h-full transition-all" style={{ width: `${monthSummary.saveBarPct}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] text-[#4E5968]">고정비</span>
                <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                  {mask(formatKRW(monthSummary.fixed))}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] text-[#4E5968]">변동비</span>
                <span className="text-[13px] font-semibold text-[#0059B9] tabular-nums">
                  {mask(formatKRW(monthSummary.variable))}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 text-right">
                <span className="text-[12px] text-[#4E5968]">
                  {monthSummary.investTransfer > 0 ? '투자이체' : '잔여저축'}
                </span>
                <span className="text-[13px] font-semibold text-[#027E4D] tabular-nums">
                  {mask(formatKRW(monthSummary.effectiveSaveOrInvest))}
                </span>
              </div>
            </div>
          </div>

          {/* 6-Month Grouped Bar Chart (Green = 수입, Blue = 지출) */}
          <div className="grid grid-cols-6 gap-3 items-end pt-2">
            {cashflowBars.map((bar, idx) => {
              const isCurrent = idx === cashflowBars.length - 1;
              return (
                <div
                  key={bar.key}
                  className="flex flex-col items-center gap-1.5"
                  title={`${bar.label} 수입 ${mask(formatKRW(bar.income))} / 지출 ${mask(formatKRW(bar.expense))}`}
                >
                  <div className="flex items-end gap-1 h-24">
                    <div
                      className="w-2.5 bg-[#027E4D] rounded-t-[4px] transition-all"
                      style={{ height: `${bar.incomePct}%` }}
                    />
                    <div
                      className="w-2.5 bg-[#3182F6] rounded-t-[4px] transition-all"
                      style={{ height: `${bar.expensePct}%` }}
                    />
                  </div>
                  <span
                    className={`text-[12px] ${
                      isCurrent ? 'text-[#181C23] font-semibold' : 'text-[#4E5968]'
                    }`}
                  >
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </article>

        {/* Category Spending (소비 내역의 카테고리별 지출과 동일 기준) */}
        <article className="col-span-12 lg:col-span-6 bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] md:text-[17px] font-bold text-[#181C23]">
                카테고리별 지출
              </h2>
              <p className="text-[12px] md:text-[13px] text-[#4E5968]">
                {monthNum}월 지출이 많은 순 상위 5개
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F7F8FA] hover:bg-[#ECEEF2] text-[#4E5968] text-[12px] font-medium tabular-nums whitespace-nowrap cursor-pointer transition-colors"
            >
              총 {mask(formatCompactKRW(categorySpending.totalExpense))}
            </button>
          </header>

          <ul className="flex flex-col gap-3">
            {categorySpending.items.length === 0 ? (
              <li className="py-8 text-center text-sm text-[#858E9A]">
                이번 달 지출 내역이 없습니다.
              </li>
            ) : (
              categorySpending.items.map((cat, idx) => {
                const isTop = idx === 0;
                return (
                  <li key={cat.id} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[14px] font-medium text-[#181C23] truncate">
                          {cat.name}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 tabular-nums ${
                            isTop ? 'bg-[#E8F3FF] text-[#0059B9]' : 'bg-[#F7F8FA] text-[#4E5968]'
                          }`}
                        >
                          {cat.sharePct}%
                        </span>
                      </div>
                      <span className="text-[13px] font-semibold text-[#181C23] tabular-nums shrink-0">
                        {mask(formatKRW(cat.spent))}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F2F4F6] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isTop ? 'bg-[#0059B9]' : 'bg-[#3182F6]'
                        }`}
                        style={{ width: `${cat.barPct}%` }}
                      />
                    </div>
                  </li>
                );
              })
            )}
          </ul>

          {categorySpending.hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('transactions')}
              className="mt-auto text-[12px] font-medium text-[#4E5968] hover:text-[#181C23] cursor-pointer text-left"
            >
              외 {categorySpending.hiddenCount}개 카테고리 · 소비 내역에서 전체 보기 ›
            </button>
          )}
        </article>
      </section>

      {/* =====================================================================
          TIER 3: Growth Trend (7 cols) & Asset Allocation Donut (5 cols)
          (Unified PC & Mobile)
      ====================================================================== */}
      <section aria-label="자산 추이와 배분" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Net Worth Growth Chart */}
        <article className="col-span-12 lg:col-span-7 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] font-bold text-[#181C23]">순자산 성장 추이</h2>
              <p className="text-[13px] text-[#4E5968]">실선 순자산 · 점선 총자산</p>
            </div>
            <div role="tablist" aria-label="기간 선택" className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={period === '6m'}
                onClick={() => setPeriod('6m')}
                className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  period === '6m' ? 'bg-white text-[#181C23] font-semibold' : 'text-[#4E5968] hover:text-[#181C23]'
                }`}
              >
                6개월
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={period === '1y'}
                onClick={() => setPeriod('1y')}
                className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  period === '1y' ? 'bg-white text-[#181C23] font-semibold' : 'text-[#4E5968] hover:text-[#181C23]'
                }`}
              >
                1년
              </button>
            </div>
          </header>

          {desktopChart && (
            <div className="w-full">
              <svg
                viewBox="0 0 600 180"
                className="w-full h-44 overflow-visible"
                role="img"
                aria-label="순자산 및 총자산 성장 추이 차트"
              >
                <defs>
                  <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3182F6" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#3182F6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Grid Lines */}
                <line x1="48" y1="20" x2="585" y2="20" stroke="#E5E8EB" strokeWidth="1" />
                <line x1="48" y1="78" x2="585" y2="78" stroke="#E5E8EB" strokeWidth="1" />
                <line x1="48" y1="136" x2="585" y2="136" stroke="#E5E8EB" strokeWidth="1" />

                {/* Y-Axis Labels */}
                <text x="40" y="24" textAnchor="end" fill="#4E5968" fontSize="11">
                  {hideAmounts ? '••' : formatYAxisTick(desktopChart.ticks[0])}
                </text>
                <text x="40" y="82" textAnchor="end" fill="#4E5968" fontSize="11">
                  {hideAmounts ? '••' : formatYAxisTick(desktopChart.ticks[1])}
                </text>
                <text x="40" y="140" textAnchor="end" fill="#4E5968" fontSize="11">
                  {hideAmounts ? '••' : formatYAxisTick(desktopChart.ticks[2])}
                </text>

                {/* Area Fill */}
                <path d={desktopChart.areaPath} fill="url(#netWorthFill)" />

                {/* Total Asset Dashed Line */}
                <path
                  d={desktopChart.assetLine}
                  fill="none"
                  stroke="#858E9A"
                  strokeWidth="1.75"
                  strokeDasharray="4 4"
                />

                {/* Net Worth Solid Line */}
                <path
                  d={desktopChart.netLine}
                  fill="none"
                  stroke="#3182F6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Data Dots & X-Axis Labels */}
                {desktopChart.coords.map((c, idx) => {
                  const isLast = idx === desktopChart.coords.length - 1;
                  const showLabel = period === '6m' || idx % 2 === 0 || isLast;
                  return (
                    <g key={c.key}>
                      {(showLabel || isLast) && (
                        <circle
                          cx={c.x}
                          cy={c.yNet}
                          r={isLast ? 5 : 3}
                          fill={isLast ? '#3182F6' : '#FFFFFF'}
                          stroke={isLast ? '#FFFFFF' : '#3182F6'}
                          strokeWidth="2"
                        >
                          <title>{`${c.label}: 순자산 ${mask(formatCompactKRW(c.netWorth))}`}</title>
                        </circle>
                      )}
                      {showLabel && (
                        <text
                          x={c.x}
                          y="160"
                          textAnchor="middle"
                          fill={isLast ? '#181C23' : '#4E5968'}
                          fontWeight={isLast ? '700' : '400'}
                          fontSize="11"
                        >
                          {c.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <footer className="grid grid-cols-3 gap-3 bg-[#F7F8FA] rounded-[16px] p-4">
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">
                {period === '6m' ? '6개월 전 순자산' : '연초 순자산'}
              </span>
              <span className="text-[15px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(periodDelta.start))}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">
                {period === '6m' ? '기간 순증가' : '연간 순증가'}
              </span>
              <span
                className={`text-[15px] font-bold tabular-nums ${
                  periodDelta.growth >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                }`}
              >
                {mask(formatCompactKRW(periodDelta.growth, { showSign: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">총 부채 현황</span>
              <span className="text-[15px] font-bold text-[#0059B9] tabular-nums">
                {mask(formatCompactKRW(-balanceSummary.totalDebt))}
              </span>
            </div>
          </footer>
        </article>

        {/* Asset Allocation Donut */}
        <article className="col-span-12 lg:col-span-5 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] font-bold text-[#181C23]">자산 배분 · 리밸런싱</h2>
              <p className="text-[13px] text-[#4E5968]">
                {compareTarget ? '현재 비중 vs 목표 비중 차이' : '전체 자산 구성 비중'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCompareTarget((v) => !v)}
              aria-pressed={compareTarget}
              className={`inline-flex items-center justify-center px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                compareTarget
                  ? 'bg-[#0059B9] text-white'
                  : 'bg-[#E8F3FF] text-[#0059B9] hover:bg-[#BDDEFD]'
              }`}
            >
              목표 비교
            </button>
          </header>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Donut SVG */}
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90" role="img" aria-label="자산 배분 도넛 차트">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#F2F4F6" strokeWidth="16" />
                {allocationSlices.map((slice) => (
                  <circle
                    key={slice.key}
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke={slice.color}
                    strokeWidth="16"
                    strokeDasharray={slice.dashArray}
                    strokeDashoffset={slice.dashOffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[12px] font-medium text-[#4E5968]">총자산</span>
                <span className="text-[14px] font-bold text-[#181C23] tabular-nums">
                  {mask(formatCompactKRW(balanceSummary.totalAssets, { shortEok: true, omitWon: true }))}
                </span>
              </div>
            </div>

            {/* Allocation Legend */}
            <ul className="w-full sm:flex-1 flex flex-col gap-3">
              {allocationSlices.length === 0 ? (
                <li className="text-xs text-[#858E9A]">자산 데이터가 없습니다.</li>
              ) : (
                allocationSlices.map((slice) => (
                  <li key={slice.key} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="text-[13px] text-[#181C23] truncate">{slice.name}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                        {slice.pct}%
                      </span>
                      {compareTarget ? (
                        <span
                          className={`text-[12px] font-medium tabular-nums ml-1 ${
                            slice.diff === 0
                              ? 'text-[#027E4D]'
                              : slice.diff > 0
                              ? 'text-[#C93945]'
                              : 'text-[#0059B9]'
                          }`}
                        >
                          {slice.diff === 0 ? '딱 맞음' : `${slice.diff > 0 ? '+' : ''}${slice.diff}%p`}
                        </span>
                      ) : (
                        <span className="text-[12px] text-[#4E5968] tabular-nums ml-1">
                          / {slice.target}%
                        </span>
                      )}
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>

          {compareTarget && (
            <div className="bg-[#F7F8FA] rounded-[16px] p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              {(
                [
                  ['usStock', '해외'],
                  ['krStock', '국내'],
                  ['cash', '현금'],
                  ['brokerCash', '예수금'],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className="flex flex-col gap-1 text-[#4E5968]">
                  <span>목표 {lbl} (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={targetAlloc[k]}
                    onChange={(e) => {
                      const next = { ...targetAlloc, [k]: Number(e.target.value) || 0 };
                      void onSaveTargetAlloc(next);
                    }}
                    className="h-7 px-2 rounded-[8px] border border-[#E5E8EB] bg-white text-[#181C23] font-semibold tabular-nums text-xs"
                  />
                </label>
              ))}
            </div>
          )}
        </article>
      </section>

      {/* =====================================================================
          TIER 4: Core Holdings (Accounts & Debt | Stocks & ETFs)
          (Unified PC & Mobile)
      ====================================================================== */}
      <section aria-label="계좌 및 투자 보유 현황" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Accounts & Debt */}
        <article className="col-span-12 lg:col-span-6 bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] font-bold text-[#181C23]">내 계좌 · 부채</h2>
              <p className="text-[13px] text-[#4E5968]">현금, 증권, 절세통장, 카드 · 대출</p>
            </div>
            <div role="tablist" aria-label="계좌 유형 필터" className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              {([
                ['all', '전체'],
                ['asset', '자산'],
                ['debt', '부채'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={acctFilter === key}
                  onClick={() => setAcctFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    acctFilter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          <ul className="flex flex-col gap-1">
            {filteredAccounts.length === 0 ? (
              <li className="py-8 text-center text-sm text-[#858E9A]">해당 계좌가 없습니다.</li>
            ) : (
              filteredAccounts.map((acc, idx) => {
                const meta = getAccountBadgeMeta(acc);
                const linkedGoal = savingsSummary.goalByAccId.get(acc.id);
                const showDivider = acc.isDebt && idx > 0 && !filteredAccounts[idx - 1].isDebt;
                return (
                  <li
                    key={acc.id}
                    className={`flex items-center justify-between gap-3 p-2 rounded-[12px] hover:bg-[#F7F8FA] transition-colors ${
                      showDivider ? 'border-t border-[#E5E8EB] pt-3 mt-1' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[12px] font-semibold ${meta.bg} ${meta.text}`}
                      >
                        {meta.badge}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[14px] font-medium text-[#181C23] truncate">{acc.name}</span>
                          {linkedGoal && (
                            <button
                              type="button"
                              onClick={() => onOpenSavingsGoals(linkedGoal.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[11px] font-semibold cursor-pointer hover:bg-[#D5E8FF]"
                            >
                              <span>{linkedGoal.emoji}</span>
                              <span className="truncate max-w-[120px]">{linkedGoal.name}</span>
                            </button>
                          )}
                        </div>
                        <span className="text-[12px] text-[#4E5968] truncate">
                          {acc.owner_name || '공동'} ·{' '}
                          {acc.stockEval > 0
                            ? `예수금 ${mask(formatCompactKRW(acc.balance, { omitWon: true }))} 포함`
                            : meta.label}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-[15px] font-bold tabular-nums shrink-0 ${
                        acc.type === 'CARD'
                          ? 'text-[#B45309]'
                          : acc.isDebt
                          ? 'text-[#C93945]'
                          : 'text-[#181C23]'
                      }`}
                    >
                      {mask(formatKRW(acc.displayBalance))}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </article>

        {/* Stocks & ETFs */}
        <article className="col-span-12 lg:col-span-6 bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[17px] font-bold text-[#181C23]">내 주식 · ETF</h2>
              <p className="text-[13px] text-[#4E5968]">원화 환산 기준 · 상승 빨강</p>
            </div>
            <div role="tablist" aria-label="시장 필터" className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              {([
                ['all', '전체'],
                ['US', '해외'],
                ['KR', '국내'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={stockFilter === key}
                  onClick={() => setStockFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    stockFilter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          <ul className="flex flex-col gap-1">
            {filteredStocks.length === 0 ? (
              <li className="py-8 text-center text-sm text-[#858E9A]">보유 종목이 없습니다.</li>
            ) : (
              filteredStocks.map((h) => (
                <li
                  key={h.id}
                  className="flex items-center justify-between gap-3 p-2 rounded-[12px] hover:bg-[#F7F8FA] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono-num text-[12px] font-semibold w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        h.market === 'US' ? 'bg-[#E8F3FF] text-[#0059B9]' : 'bg-[#F7F8FA] text-[#4E5968]'
                      }`}
                    >
                      {h.market === 'US' ? 'US' : 'KR'}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-medium text-[#181C23] truncate">
                        {h.name}{' '}
                        <span className="text-[#4E5968] tabular-nums">{h.weight.toFixed(1)}%</span>
                      </span>
                      <span className="text-[12px] text-[#4E5968] tabular-nums truncate">
                        {h.quantity}주 ·{' '}
                        {h.currency === 'USD' ? formatUSD(h.avg_price) : formatKRW(h.avg_price)} →{' '}
                        {h.currency === 'USD' ? formatUSD(h.currentPrice) : formatKRW(h.currentPrice)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[15px] font-bold text-[#181C23] tabular-nums">
                      {mask(formatCompactKRW(h.evalKRW))}
                    </p>
                    <p
                      className={`text-[12px] font-medium tabular-nums ${
                        h.returnRate >= 0 ? 'text-[#C93945]' : 'text-[#3182F6]'
                      }`}
                    >
                      {formatPercent(h.returnRate)}
                    </p>
                  </div>
                </li>
              ))
            )}
          </ul>
        </article>
      </section>
    </div>
  );
}
