'use client';

import { useMemo, useState } from 'react';
import { Calendar, Plus, Trash2, X } from 'lucide-react';
import type {
  Account,
  Category,
  MarketPrice,
  MarketType,
  PortfolioHolding,
  TargetAllocSettings,
  TaxLimitSettings,
  Transaction,
} from '@/types/database';
import { formatCompactKRW, formatKRW, formatPercent, formatUSD } from '@/lib/format';

interface Props {
  accounts: Account[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  transactions: Transaction[];
  categories: Category[];
  monthKey: string;
  usdKrw: number;
  hideAmounts?: boolean;
  targetAlloc: TargetAllocSettings;
  taxLimit: TaxLimitSettings;
  onSaveTaxLimit: (next: TaxLimitSettings) => Promise<void>;
  onUpsertHolding: (
    payload: Omit<PortfolioHolding, 'id' | 'household_id'> & { id?: string }
  ) => Promise<void>;
  onDeleteHolding: (id: string) => Promise<void>;
}

export default function PortfolioView({
  accounts,
  holdings,
  prices,
  transactions,
  categories,
  monthKey,
  usdKrw,
  hideAmounts = false,
  targetAlloc,
  taxLimit,
  onSaveTaxLimit,
  onUpsertHolding,
  onDeleteHolding,
}: Props) {
  const [marketFilter, setMarketFilter] = useState<'all' | 'US' | 'KR'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [dividendModalOpen, setDividendModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState(false);
  const [taxInput, setTaxInput] = useState(() => String(taxLimit.contributed));

  const brokerageAccounts = accounts.filter((a) => a.type === 'BROKERAGE');

  const [form, setForm] = useState({
    account_id: brokerageAccounts[0]?.id ?? accounts[0]?.id ?? '',
    ticker: '',
    name: '',
    market: 'KRX' as MarketType,
    quantity: '',
    avg_price: '',
  });

  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  const enriched = useMemo(() => {
    let totalEval = 0;
    let totalCost = 0;
    let usEval = 0;
    let usCost = 0;
    let krEval = 0;
    let krCost = 0;

    const rows = holdings.map((h) => {
      const currentPrice = prices[h.ticker]?.close_price ?? h.avg_price;
      const fx = h.currency === 'USD' ? usdKrw : 1;
      const costKRW = h.quantity * h.avg_price * fx;
      const evalKRW = h.quantity * currentPrice * fx;
      const profitKRW = evalKRW - costKRW;
      const returnRate = costKRW > 0 ? (profitKRW / costKRW) * 100 : 0;

      totalEval += evalKRW;
      totalCost += costKRW;
      if (h.market === 'US') {
        usEval += evalKRW;
        usCost += costKRW;
      } else {
        krEval += evalKRW;
        krCost += costKRW;
      }

      return { ...h, currentPrice, costKRW, evalKRW, profitKRW, returnRate };
    });

    const sortedRows = rows
      .map((r) => ({
        ...r,
        weight: totalEval > 0 ? (r.evalKRW / totalEval) * 100 : 0,
      }))
      .sort((a, b) => b.returnRate - a.returnRate);

    const totalProfit = totalEval - totalCost;
    const totalReturn = totalCost > 0 ? (totalProfit / totalCost) * 100 : 0;
    const usReturn = usCost > 0 ? ((usEval - usCost) / usCost) * 100 : 0;
    const krReturn = krCost > 0 ? ((krEval - krCost) / krCost) * 100 : 0;

    const brokerageCash = accounts
      .filter((a) => a.type === 'BROKERAGE' && a.balance > 0)
      .reduce((s, a) => s + a.balance, 0);
    const pensionCash = accounts
      .filter((a) => a.type !== 'BROKERAGE' && a.balance > 0 && /연금|isa|irp/i.test(a.name))
      .reduce((s, a) => s + a.balance, 0);
    const cashBank = accounts
      .filter((a) => a.type !== 'CARD' && a.type !== 'BROKERAGE' && a.balance > 0 && !/연금|isa|irp/i.test(a.name))
      .reduce((s, a) => s + a.balance, 0);

    const totalPositiveAssets = totalEval + brokerageCash + pensionCash + cashBank;
    const investTotal = totalEval + brokerageCash + pensionCash;
    const investShare = totalPositiveAssets > 0 ? Math.round((investTotal / totalPositiveAssets) * 100) : 0;

    return {
      rows: sortedRows,
      totalEval,
      totalCost,
      totalProfit,
      totalReturn,
      usEval,
      usReturn,
      krEval,
      krReturn,
      brokerageCash,
      pensionCash,
      cashBank,
      totalPositiveAssets,
      investTotal,
      investShare,
    };
  }, [holdings, prices, usdKrw, accounts]);

  // 배당 / 이자 내역 집계
  const dividendSummary = useMemo(() => {
    const yearPrefix = monthKey.slice(0, 4);
    const dividendCatIds = new Set(
      categories
        .filter((c) => c.flow_type === 'INCOME' && /배당|이자|금융/.test(c.name))
        .map((c) => c.id)
    );

    const dividendTxs = transactions
      .filter(
        (t) =>
          t.trans_date.startsWith(yearPrefix) &&
          t.flow_type === 'INCOME' &&
          ((t.category_id && dividendCatIds.has(t.category_id)) || /배당|이자/.test(t.memo))
      )
      .sort((a, b) => b.trans_date.localeCompare(a.trans_date));

    const annualTotal = dividendTxs.reduce((s, t) => s + t.amount, 0);
    const goalAmount = 3_000_000;
    const goalPct = Math.min(100, Math.round((annualTotal / goalAmount) * 100));
    const monthlyAvg = annualTotal / 12;

    return { dividendTxs, annualTotal, goalAmount, goalPct, monthlyAvg };
  }, [transactions, categories, monthKey]);

  const rebalancingRows = useMemo(() => {
    const total = enriched.totalPositiveAssets;
    const items = [
      {
        name: '해외 주식 · ETF',
        actualPct: total > 0 ? Math.round((enriched.usEval / total) * 100) : 0,
        targetPct: targetAlloc.usStock,
      },
      {
        name: '국내 주식 · ETF',
        actualPct: total > 0 ? Math.round((enriched.krEval / total) * 100) : 0,
        targetPct: targetAlloc.krStock,
      },
      {
        name: '예금 · CMA · 현금',
        actualPct: total > 0 ? Math.round(((enriched.cashBank + enriched.pensionCash) / total) * 100) : 0,
        targetPct: targetAlloc.cash,
      },
      {
        name: '증권 예수금',
        actualPct: total > 0 ? Math.round((enriched.brokerageCash / total) * 100) : 0,
        targetPct: targetAlloc.brokerCash,
      },
    ];
    const maxAbsDiff = Math.max(...items.map((i) => Math.abs(i.actualPct - i.targetPct)));
    return { items, maxAbsDiff };
  }, [enriched, targetAlloc]);

  const filteredHoldings = useMemo(() => {
    return enriched.rows.filter((r) => {
      if (marketFilter === 'US') return r.market === 'US';
      if (marketFilter === 'KR') return r.market === 'KRX';
      return true;
    });
  }, [enriched.rows, marketFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpsertHolding({
      account_id: form.account_id,
      ticker: form.ticker.trim().toUpperCase(),
      name: form.name.trim(),
      market: form.market,
      currency: form.market === 'US' ? 'USD' : 'KRW',
      quantity: Number(form.quantity),
      avg_price: Number(form.avg_price),
    });
    setModalOpen(false);
    setForm((f) => ({ ...f, ticker: '', name: '', quantity: '', avg_price: '' }));
  };

  const taxPct = taxLimit.cap > 0 ? Math.min(100, Math.round((taxLimit.contributed / taxLimit.cap) * 100)) : 0;
  const taxRemaining = Math.max(0, taxLimit.cap - taxLimit.contributed);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* =====================================================================
          TIER 1: Hero Portfolio Summary + 3 KPIs
      ====================================================================== */}
      <section aria-label="투자 포트폴리오 요약" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Hero Portfolio Card (4 cols) */}
        <article className="col-span-12 lg:col-span-4 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#4E5968]">총 투자 · 연금</span>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium tabular-nums whitespace-nowrap ${
                enriched.totalReturn >= 0
                  ? 'bg-[#FFF0F1] text-[#C93945]'
                  : 'bg-[#E8F3FF] text-[#0059B9]'
              }`}
            >
              수익률 {formatPercent(enriched.totalReturn)}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] tracking-[-0.5px] md:tracking-[-0.75px] font-extrabold text-[#181C23] tabular-nums">
              {mask(formatCompactKRW(enriched.investTotal))}
            </p>
            <p className="text-[13px] text-[#4E5968]">
              총 평가손익{' '}
              <span
                className={`font-semibold tabular-nums ${
                  enriched.totalProfit >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                }`}
              >
                {mask(formatCompactKRW(enriched.totalProfit, { showSign: true }))}
              </span>
            </p>
          </div>

          {/* Desktop Footer Strip */}
          <div className="hidden md:flex pt-3 border-t border-[#E5E8EB] items-center justify-between gap-3 text-[12px] font-medium tabular-nums">
            <span className="text-[#4E5968]">
              투자 비중 <strong className="text-[#181C23] font-semibold">{enriched.investShare}%</strong>
            </span>
            <span className="text-[#0059B9]">
              예수금 <strong className="font-semibold">{mask(formatCompactKRW(enriched.brokerageCash))}</strong>
            </span>
          </div>

          {/* Mobile Compact 3-Metric Strip */}
          <div className="md:hidden grid grid-cols-3 gap-2 bg-[#F7F8FA] rounded-[16px] p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">해외 주식</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(enriched.usEval, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">국내 주식</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(enriched.krEval, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 text-right">
              <span className="text-[12px] text-[#4E5968]">연 배당</span>
              <span className="text-[13px] font-semibold text-[#027E4D] tabular-nums">
                {mask(formatCompactKRW(dividendSummary.annualTotal, { omitWon: true }))}
              </span>
            </div>
          </div>
        </article>

        {/* Supporting 3 KPIs (Desktop) */}
        <div className="hidden md:grid col-span-12 lg:col-span-8 grid-cols-1 sm:grid-cols-3 gap-5 items-stretch">
          {/* KPI 1: 해외 주식 · ETF */}
          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">해외 주식 · ETF</span>
              <span
                className={`text-[12px] font-medium px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap ${
                  enriched.usReturn >= 0 ? 'text-[#C93945] bg-[#FFF0F1]' : 'text-[#0059B9] bg-[#E8F3FF]'
                }`}
              >
                {formatPercent(enriched.usReturn)}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(enriched.usEval))}
              </p>
              <p className="text-[13px] text-[#4E5968] truncate">
                {enriched.rows
                  .filter((r) => r.market === 'US')
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join(' · ') || '보유 해외 종목 없음'}
              </p>
            </div>
          </div>

          {/* KPI 2: 국내 주식 · ETF */}
          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">국내 주식 · ETF</span>
              <span
                className={`text-[12px] font-medium px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap ${
                  enriched.krReturn >= 0 ? 'text-[#C93945] bg-[#FFF0F1]' : 'text-[#0059B9] bg-[#E8F3FF]'
                }`}
              >
                {formatPercent(enriched.krReturn)}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(enriched.krEval))}
              </p>
              <p className="text-[13px] text-[#4E5968] truncate">
                {enriched.rows
                  .filter((r) => r.market === 'KRX')
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join(' · ') || '보유 국내 종목 없음'}
              </p>
            </div>
          </div>

          {/* KPI 3: 연간 배당 · 이자 */}
          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">연간 배당 · 이자</span>
              <span className="text-[12px] font-medium text-[#027E4D] bg-[#E8FAF2] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                목표 {dividendSummary.goalPct}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#027E4D] tabular-nums">
                {mask(formatCompactKRW(dividendSummary.annualTotal))}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                세전 월평균 <span className="tabular-nums">{mask(formatCompactKRW(dividendSummary.monthlyAvg))}</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TIER 2: Holdings List (7 cols) + Rebalancing & Tax-Advantaged (5 cols)
      ====================================================================== */}
      <section aria-label="보유 종목 및 리밸런싱" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Holdings List */}
        <article className="col-span-12 lg:col-span-7 bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                  <span className="md:hidden">보유 종목</span>
                  <span className="hidden md:inline">보유 종목 상세</span>
                </h2>
                <p className="hidden md:block text-[13px] text-[#4E5968]">
                  원화 환산 평가액 · 수익률 높은 순
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F3FF] text-[#0059B9] hover:bg-[#0059B9] hover:text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>종목 추가</span>
              </button>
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
                  aria-selected={marketFilter === key}
                  onClick={() => setMarketFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    marketFilter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {filteredHoldings.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#858E9A]">
              보유 종목을 추가하면 원화 환산 수익률이 자동 계산됩니다.
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-[#E5E8EB]">
              {filteredHoldings.map((row) => {
                const isUp = row.profitKRW >= 0;
                return (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-3 md:px-2 rounded-[12px] hover:bg-[#F7F8FA] transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono-num text-[12px] font-semibold w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center shrink-0 ${
                          row.market === 'US'
                            ? 'bg-[#E8F3FF] text-[#0059B9]'
                            : 'bg-[#F7F8FA] text-[#4E5968]'
                        }`}
                      >
                        {row.market === 'US' ? 'US' : 'KR'}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[14px] font-medium text-[#181C23] truncate">
                          {row.name}{' '}
                          <span className="hidden md:inline text-[#4E5968] tabular-nums">
                            비중 {row.weight.toFixed(1)}%
                          </span>
                        </span>
                        <span className="text-[12px] text-[#4E5968] tabular-nums truncate">
                          <span className="md:hidden">
                            {row.quantity}주 · 비중 {row.weight.toFixed(1)}%
                          </span>
                          <span className="hidden md:inline">
                            {row.quantity}주 · 평균{' '}
                            {row.currency === 'USD' ? formatUSD(row.avg_price) : formatKRW(row.avg_price)} → 현재{' '}
                            {row.currency === 'USD' ? formatUSD(row.currentPrice) : formatKRW(row.currentPrice)}
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className="text-[15px] font-bold text-[#181C23] tabular-nums">
                          {mask(formatCompactKRW(row.evalKRW))}
                        </p>
                        <p
                          className={`text-[12px] font-medium tabular-nums ${
                            isUp ? 'text-[#C93945]' : 'text-[#3182F6]'
                          }`}
                        >
                          {formatPercent(row.returnRate)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => confirm(`${row.name} 종목을 삭제할까요?`) && onDeleteHolding(row.id)}
                        className="p-1.5 rounded-full text-[#858E9A] hover:text-[#C93945] hover:bg-white md:opacity-0 md:group-hover:opacity-100 transition cursor-pointer"
                        aria-label={`${row.name} 삭제`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Right Column: Rebalancing Guide + Tax-Advantaged & Dividend */}
        <div className="col-span-12 lg:col-span-5 flex flex-col gap-4 md:gap-5">
          {/* Rebalancing Guide (Desktop) */}
          <article className="hidden md:flex bg-white rounded-[24px] p-6 flex-col gap-4">
            <header className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-[17px] font-bold text-[#181C23]">리밸런싱 가이드</h2>
                <p className="text-[13px] text-[#4E5968]">목표 비중 대비 과부족</p>
              </div>
              <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2.5 py-1 rounded-full whitespace-nowrap">
                최대 {rebalancingRows.maxAbsDiff}%p 차이
              </span>
            </header>

            <ul className="flex flex-col gap-3">
              {rebalancingRows.items.map((item) => {
                const diff = item.actualPct - item.targetPct;
                return (
                  <li key={item.name} className="flex items-center justify-between gap-2">
                    <span className="text-[14px] text-[#181C23]">{item.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-[#4E5968] tabular-nums">
                        {item.actualPct}% / {item.targetPct}%
                      </span>
                      {diff === 0 ? (
                        <span className="text-[12px] font-medium text-[#027E4D] bg-[#E8FAF2] px-2 py-0.5 rounded-full whitespace-nowrap">
                          딱 맞음
                        </span>
                      ) : diff < 0 ? (
                        <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                          {diff}%p 부족
                        </span>
                      ) : (
                        <span className="text-[12px] font-medium text-[#181C23] bg-[#F7F8FA] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                          +{diff}%p
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>

          {/* Tax-Advantaged Limit & Dividend Tracker */}
          <article className="flex-1 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <header className="flex items-center justify-between">
                <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                  <span className="md:hidden">절세 한도 · 배당</span>
                  <span className="hidden md:inline">절세 · 배당 현황</span>
                </h2>
                <span className="text-[12px] font-medium text-[#027E4D] bg-[#E8FAF2] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                  순항 중
                </span>
              </header>

              <div className="bg-[#F7F8FA] rounded-[16px] p-3.5 md:p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-medium text-[#181C23]">연금저축 · ISA 한도</span>
                  <button
                    type="button"
                    onClick={() => {
                      setTaxInput(String(taxLimit.contributed));
                      setEditingTax((v) => !v);
                    }}
                    className="text-[13px] font-semibold text-[#0059B9] tabular-nums hover:underline cursor-pointer"
                    title="올해 납입액 수정"
                  >
                    {taxPct}%
                  </button>
                </div>

                {editingTax && (
                  <div className="flex items-center gap-2 py-1">
                    <input
                      type="number"
                      value={taxInput}
                      onChange={(e) => setTaxInput(e.target.value)}
                      className="flex-1 h-8 px-2.5 rounded-[8px] border border-[#3182F6] bg-white text-xs tabular-nums"
                      placeholder="올해 납입액 (원)"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = Number(taxInput) || 0;
                        void onSaveTaxLimit({ ...taxLimit, contributed: val }).then(() => {
                          setEditingTax(false);
                        });
                      }}
                      className="px-2.5 h-8 rounded-[8px] bg-[#0059B9] text-white text-xs font-semibold cursor-pointer"
                    >
                      저장
                    </button>
                  </div>
                )}

                <div className="w-full h-2 rounded-full bg-[#ECEDF7] overflow-hidden">
                  <div className="h-full bg-[#3182F6] rounded-full" style={{ width: `${taxPct}%` }} />
                </div>
                <span className="text-[12px] text-[#4E5968] tabular-nums">
                  {mask(formatCompactKRW(taxLimit.contributed))} / {mask(formatCompactKRW(taxLimit.cap))} (잔여{' '}
                  {mask(formatCompactKRW(taxRemaining))})
                </span>
              </div>

              {dividendSummary.dividendTxs[0] && (
                <div className="hidden md:flex items-center justify-between gap-3 p-3.5 rounded-[16px] bg-[#F7F8FA]">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num text-[12px] font-semibold px-2 py-1 rounded-[8px] bg-[#E8FAF2] text-[#027E4D] tabular-nums">
                      {dividendSummary.dividendTxs[0].trans_date.slice(5).replace('-', '.')}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-medium text-[#181C23] truncate">
                        {dividendSummary.dividendTxs[0].memo || '최근 배당 · 이자 입금'}
                      </span>
                      <span className="text-[12px] text-[#4E5968]">배당 · 금융 소득</span>
                    </div>
                  </div>
                  <span className="text-[15px] font-bold text-[#027E4D] tabular-nums shrink-0">
                    {mask(formatKRW(dividendSummary.dividendTxs[0].amount, true))}
                  </span>
                </div>
              )}
            </div>

            <footer className="pt-3 border-t border-[#E5E8EB] flex items-center justify-between">
              <span className="text-[12px] text-[#4E5968]">
                연간 배당 목표{' '}
                <strong className="text-[#181C23] tabular-nums">
                  {mask(formatCompactKRW(dividendSummary.annualTotal, { omitWon: true }))} /{' '}
                  {mask(formatCompactKRW(dividendSummary.goalAmount))}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setDividendModalOpen(true)}
                className="text-[13px] font-semibold text-[#0059B9] hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5" />
                배당 캘린더
              </button>
            </footer>
          </article>
        </div>
      </section>

      {/* 보유 종목 추가/수정 모달 */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-4"
        >
          <form
            onSubmit={handleAdd}
            className="w-full max-w-[430px] md:max-w-[460px] bg-white rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 shadow-2xl"
          >
            <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-[17px] text-[#181C23]">보유 종목 추가/수정</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[12px] bg-[#F7F8FA]">
              {(['KRX', 'US'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setForm((f) => ({ ...f, market: m }))}
                  className={`py-2 rounded-[8px] text-xs font-semibold transition cursor-pointer ${
                    form.market === m
                      ? 'bg-white text-[#0059B9] shadow-xs'
                      : 'text-[#4E5968]'
                  }`}
                >
                  {m === 'KRX' ? '국내 주식 (KRW)' : '해외 주식 (USD)'}
                </button>
              ))}
            </div>

            <input
              required
              placeholder={form.market === 'KRX' ? '티커 (예: 005930.KS)' : '티커 (예: AAPL, NVDA)'}
              value={form.ticker}
              onChange={(e) => setForm((f) => ({ ...f, ticker: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F8FA] border-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
            <input
              required
              placeholder="종목명 (예: 삼성전자, 애플)"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F8FA] border-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="any"
                placeholder="보유 수량"
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F8FA] border-0 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
              <input
                required
                type="number"
                step="any"
                placeholder={`평균 매입가 (${form.market === 'US' ? 'USD' : 'KRW'})`}
                value={form.avg_price}
                onChange={(e) => setForm((f) => ({ ...f, avg_price: e.target.value }))}
                className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F8FA] border-0 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </div>

            <select
              value={form.account_id}
              onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F8FA] border-0 text-sm focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="w-full h-11 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              저장하기
            </button>
          </form>
        </div>
      )}

      {/* 배당 캘린더 / 입금 내역 모달 */}
      {dividendModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDividendModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-4"
        >
          <div className="w-full max-w-[430px] md:max-w-[520px] bg-white rounded-t-[24px] md:rounded-[24px] p-6 flex flex-col gap-4 shadow-2xl">
            <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
            <header className="flex items-start justify-between">
              <div>
                <h3 className="text-[17px] font-bold text-[#181C23]">배당 · 이자 수령 내역</h3>
                <p className="text-[13px] text-[#4E5968] mt-0.5">
                  올해 누적 {mask(formatKRW(dividendSummary.annualTotal))} 수령
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDividendModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {dividendSummary.dividendTxs.length === 0 ? (
                <li className="py-8 text-center text-sm text-[#858E9A]">
                  올해 기록된 배당·이자 입금 내역이 없습니다.
                </li>
              ) : (
                dividendSummary.dividendTxs.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between p-3 rounded-[16px] bg-[#F7F8FA]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-num text-[12px] font-semibold px-2 py-1 rounded-[8px] bg-[#E8FAF2] text-[#027E4D]">
                        {tx.trans_date.slice(5).replace('-', '.')}
                      </span>
                      <span className="text-[14px] font-medium text-[#181C23] truncate">
                        {tx.memo || '배당/이자 입금'}
                      </span>
                    </div>
                    <span className="text-[14px] font-bold text-[#027E4D] tabular-nums shrink-0">
                      {mask(formatKRW(tx.amount, true))}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
