'use client';

import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { Account, MarketPrice, MarketType, PortfolioHolding } from '@/types/database';
import { formatKRW, formatPercent, formatUSD } from '@/lib/format';

interface Props {
  accounts: Account[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  usdKrw: number;
  onUpsertHolding: (
    payload: Omit<PortfolioHolding, 'id' | 'household_id'> & { id?: string }
  ) => Promise<void>;
  onDeleteHolding: (id: string) => Promise<void>;
}

export default function PortfolioView({
  accounts,
  holdings,
  prices,
  usdKrw,
  onUpsertHolding,
  onDeleteHolding,
}: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const brokerageAccounts = accounts.filter((a) => a.type === 'BROKERAGE');

  const [form, setForm] = useState({
    account_id: brokerageAccounts[0]?.id ?? accounts[0]?.id ?? '',
    ticker: '',
    name: '',
    market: 'KRX' as MarketType,
    quantity: '',
    avg_price: '',
  });

  const enriched = useMemo(() => {
    let totalEval = 0;
    let totalCost = 0;

    const rows = holdings.map((h) => {
      const currentPrice = prices[h.ticker]?.close_price ?? h.avg_price;
      const fx = h.currency === 'USD' ? usdKrw : 1;
      const costKRW = h.quantity * h.avg_price * fx;
      const evalKRW = h.quantity * currentPrice * fx;
      const profitKRW = evalKRW - costKRW;
      const returnRate = costKRW > 0 ? (profitKRW / costKRW) * 100 : 0;

      totalEval += evalKRW;
      totalCost += costKRW;
      return { ...h, currentPrice, costKRW, evalKRW, profitKRW, returnRate };
    });

    const totalProfit = totalEval - totalCost;
    const totalReturn = totalCost > 0 ? (totalProfit / totalCost) * 100 : 0;

    return { rows, totalEval, totalCost, totalProfit, totalReturn };
  }, [holdings, prices, usdKrw]);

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

  return (
    <div className="space-y-5">
      {/* 포트폴리오 요약 배너 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#6B7684]">
              총 주식 평가금액 · 기준 환율 {usdKrw.toLocaleString('ko-KR')}원/USD
            </p>
            <p className="text-3xl font-bold text-[#191F28] tabular-nums mt-1">
              {formatKRW(enriched.totalEval)}
            </p>
            <p
              className={`text-sm font-semibold tabular-nums mt-1 ${
                enriched.totalProfit >= 0 ? 'text-[#F04452]' : 'text-[#3182F6]'
              }`}
            >
              {formatKRW(enriched.totalProfit, true)} ({formatPercent(enriched.totalReturn)})
            </p>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            종목 추가
          </button>
        </div>
      </section>

      {/* 보유 종목 리스트 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F2F4F6] flex justify-between items-center">
          <h2 className="text-sm font-bold text-[#191F28]">보유 종목 ({enriched.rows.length})</h2>
          <span className="text-xs text-[#8B95A1]">상승 빨강 · 하락 파랑</span>
        </div>

        {enriched.rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#8B95A1]">
            보유 종목을 추가하면 원화 환산 수익률이 자동 계산됩니다.
          </p>
        ) : (
          <div className="divide-y divide-[#F2F4F6]">
            {enriched.rows.map((row) => {
              const weight = enriched.totalEval > 0 ? (row.evalKRW / enriched.totalEval) * 100 : 0;
              const isUp = row.profitKRW >= 0;
              return (
                <div key={row.id} className="px-5 lg:px-6 py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#191F28]">{row.name}</span>
                      <span className="text-[11px] font-medium text-[#8B95A1]">{row.ticker}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F2F4F6] text-[#4E5968]">
                        비중 {weight.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7684] tabular-nums mt-1">
                      {row.quantity}주 · 평단{' '}
                      {row.currency === 'USD' ? formatUSD(row.avg_price) : formatKRW(row.avg_price)} · 현재가{' '}
                      {row.currency === 'USD' ? formatUSD(row.currentPrice) : formatKRW(row.currentPrice)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#191F28] tabular-nums">
                        {formatKRW(row.evalKRW)}
                      </p>
                      <p
                        className={`text-xs font-semibold tabular-nums ${
                          isUp ? 'text-[#F04452]' : 'text-[#3182F6]'
                        }`}
                      >
                        {formatPercent(row.returnRate)} ({formatKRW(row.profitKRW, true)})
                      </p>
                    </div>
                    <button
                      onClick={() => confirm(`${row.name} 종목을 삭제할까요?`) && onDeleteHolding(row.id)}
                      className="p-1.5 text-[#B0B8C1] hover:text-[#F04452] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 계좌별 현금 및 카드 미결제 잔액 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
        <h2 className="text-sm font-bold text-[#191F28] mb-3">계좌 및 카드 잔액 현황</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {accounts.map((a) => (
            <div key={a.id} className="p-4 rounded-xl bg-[#F7F8FA]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#6B7684]">{a.name}</span>
                <span className="text-[10px] text-[#8B95A1]">{a.type}</span>
              </div>
              <p
                className={`text-base font-bold tabular-nums mt-1.5 ${
                  a.balance < 0 ? 'text-[#F04452]' : 'text-[#191F28]'
                }`}
              >
                {formatKRW(a.balance)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 종목 추가 모달 */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={handleAdd} className="w-full max-w-md bg-white rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base">보유 종목 추가/수정</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-[#8B95A1]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['KRX', 'US'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setForm((f) => ({ ...f, market: m }))}
                  className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    form.market === m
                      ? 'border-[#3182F6] bg-[#3182F6]/10 text-[#3182F6]'
                      : 'border-[#E5E8EB] text-[#6B7684]'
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
              className="w-full h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
            />
            <input
              required
              placeholder="종목명 (예: 삼성전자, 애플)"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="any"
                placeholder="보유 수량"
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                className="w-full h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
              />
              <input
                required
                type="number"
                step="any"
                placeholder={`평균 매입가 (${form.market === 'US' ? 'USD' : 'KRW'})`}
                value={form.avg_price}
                onChange={(e) => setForm((f) => ({ ...f, avg_price: e.target.value }))}
                className="w-full h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
              />
            </div>

            <select
              value={form.account_id}
              onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#3182F6] text-white text-sm font-semibold cursor-pointer"
            >
              저장하기
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
