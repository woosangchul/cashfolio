'use client';

import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import type { Account, Category, MarketPrice, PortfolioHolding, Transaction } from '@/types/database';
import { formatKRW, shiftMonth } from '@/lib/format';

interface Props {
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  usdKrw: number;
  netWorthKRW: number;
}

export default function DashboardView({
  monthKey,
  transactions,
  accounts,
  categories,
  holdings,
  prices,
  usdKrw,
  netWorthKRW,
}: Props) {
  const monthTxs = useMemo(
    () => transactions.filter((t) => t.trans_date.startsWith(monthKey)),
    [transactions, monthKey]
  );

  const summary = useMemo(() => {
    let income = 0;
    let fixed = 0;
    let variable = 0;

    monthTxs.forEach((t) => {
      if (t.flow_type === 'INCOME') income += t.amount;
      if (t.flow_type === 'EXPENSE') {
        if (t.expense_type === 'FIXED') fixed += t.amount;
        else variable += t.amount;
      }
    });

    const expense = fixed + variable;
    const fixedRatio = expense > 0 ? Math.round((fixed / expense) * 100) : 0;
    return { income, expense, fixed, variable, fixedRatio, cashflow: income - expense };
  }, [monthTxs]);

  // 최근 12개월 고정비/변동비 추이
  const trendData = useMemo(() => {
    const keys = Array.from({ length: 12 }, (_, i) => shiftMonth(monthKey, i - 11));
    return keys.map((k) => {
      let fixed = 0;
      let variable = 0;
      transactions.forEach((t) => {
        if (t.trans_date.startsWith(k) && t.flow_type === 'EXPENSE') {
          if (t.expense_type === 'FIXED') fixed += t.amount;
          else variable += t.amount;
        }
      });
      return {
        month: `${Number(k.split('-')[1])}월`,
        고정비: Math.round(fixed / 10000),
        변동비: Math.round(variable / 10000),
      };
    });
  }, [transactions, monthKey]);

  // TOP 5 지출 카테고리
  const topCategories = useMemo(() => {
    const map = new Map<string, number>();
    monthTxs.forEach((t) => {
      if (t.flow_type === 'EXPENSE' && t.category_id) {
        map.set(t.category_id, (map.get(t.category_id) ?? 0) + t.amount);
      }
    });
    return Array.from(map.entries())
      .map(([catId, spent]) => {
        const cat = categories.find((c) => c.id === catId);
        return {
          id: catId,
          name: cat?.name ?? '미분류',
          spent,
          budget: cat?.monthly_budget ?? 0,
        };
      })
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5);
  }, [monthTxs, categories]);

  // 자산군 배분 (현금·예금 / 국내주식 / 해외주식)
  const assetAllocation = useMemo(() => {
    const cash = accounts
      .filter((a) => a.type !== 'CARD' && a.balance > 0)
      .reduce((s, a) => s + a.balance, 0);

    let krStock = 0;
    let usStock = 0;
    holdings.forEach((h) => {
      const price = prices[h.ticker]?.close_price ?? h.avg_price;
      if (h.market === 'KRX') krStock += h.quantity * price;
      else usStock += h.quantity * price * usdKrw;
    });

    const total = cash + krStock + usStock;
    return [
      { name: '현금 · 예수금', value: Math.round(cash), color: '#8B95A1' },
      { name: '국내 주식', value: Math.round(krStock), color: '#3182F6' },
      { name: '해외 주식', value: Math.round(usStock), color: '#1B64DA' },
    ].filter((d) => d.value > 0 || total === 0);
  }, [accounts, holdings, prices, usdKrw]);

  const cardDebt = accounts
    .filter((a) => a.type === 'CARD')
    .reduce((s, a) => s + a.balance, 0);

  return (
    <div className="space-y-5">
      {/* 상단 핵심 요약 카드 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7684]">총 순자산 (현금 + 주식 - 카드미결제)</p>
          <p className="text-3xl font-bold text-[#191F28] tabular-nums mt-1.5">
            {formatKRW(netWorthKRW)}
          </p>
          <div className="mt-4 pt-4 border-t border-[#F2F4F6] flex justify-between text-xs text-[#6B7684]">
            <span>카드 미결제 누적</span>
            <span className="font-semibold text-[#191F28] tabular-nums">{formatKRW(cardDebt)}</span>
          </div>
        </section>

        <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7684]">{Number(monthKey.split('-')[1])}월 현금흐름</p>
          <div className="grid grid-cols-3 gap-2 mt-3">
            <div>
              <p className="text-[11px] text-[#8B95A1]">수입</p>
              <p className="text-base font-bold text-[#3182F6] tabular-nums mt-0.5">
                {formatKRW(summary.income)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#8B95A1]">지출</p>
              <p className="text-base font-bold text-[#191F28] tabular-nums mt-0.5">
                {formatKRW(summary.expense)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#8B95A1]">잔여 여력</p>
              <p
                className={`text-base font-bold tabular-nums mt-0.5 ${
                  summary.cashflow >= 0 ? 'text-[#191F28]' : 'text-[#F04452]'
                }`}
              >
                {formatKRW(summary.cashflow, true)}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* 고정비 vs 변동비 비중 + 12개월 추이 */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <section className="lg:col-span-2 bg-white border border-[#ECEEF2] rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#191F28]">고정비 vs 변동비</h2>
            <p className="text-xs text-[#8B95A1] mt-0.5">이번 달 지출 구조</p>

            <div className="mt-5 h-3 w-full bg-[#F2F4F6] rounded-full overflow-hidden flex">
              <div
                style={{ width: `${summary.fixedRatio}%` }}
                className="bg-[#3182F6] transition-all"
              />
              <div
                style={{ width: `${summary.expense > 0 ? 100 - summary.fixedRatio : 0}%` }}
                className="bg-[#B0C4DE] transition-all"
              />
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#4E5968]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#3182F6]" />
                  고정비 ({summary.fixedRatio}%)
                </span>
                <span className="font-bold tabular-nums">{formatKRW(summary.fixed)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#4E5968]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#B0C4DE]" />
                  변동비 ({summary.expense > 0 ? 100 - summary.fixedRatio : 0}%)
                </span>
                <span className="font-bold tabular-nums">{formatKRW(summary.variable)}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-3 bg-white border border-[#ECEEF2] rounded-2xl p-6">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="text-sm font-bold text-[#191F28]">최근 12개월 지출 추이</h2>
            <span className="text-[11px] text-[#8B95A1]">단위: 만 원</span>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData} barSize={14}>
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  interval={0}
                  stroke="#8B95A1"
                />
                <YAxis axisLine={false} tickLine={false} fontSize={11} stroke="#8B95A1" width={36} />
                <Tooltip
                  cursor={{ fill: '#F7F8FA' }}
                  contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }}
                />
                <Bar dataKey="고정비" stackId="a" fill="#3182F6" radius={[0, 0, 4, 4]} />
                <Bar dataKey="변동비" stackId="a" fill="#B0C4DE" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 카테고리 TOP 5 + 자산 배분 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
          <h2 className="text-sm font-bold text-[#191F28] mb-4">카테고리별 지출 TOP 5</h2>
          {topCategories.length === 0 ? (
            <p className="text-xs text-[#8B95A1] py-8 text-center">이번 달 지출 내역이 없습니다.</p>
          ) : (
            <div className="space-y-4">
              {topCategories.map((c) => {
                const ratio = c.budget > 0 ? Math.min(100, Math.round((c.spent / c.budget) * 100)) : 0;
                const over = c.budget > 0 && c.spent > c.budget;
                return (
                  <div key={c.id}>
                    <div className="flex justify-between text-sm mb-1.5">
                      <span className="font-medium text-[#333D4B]">{c.name}</span>
                      <span className="tabular-nums font-semibold">
                        {formatKRW(c.spent)}
                        {c.budget > 0 && (
                          <span className="text-xs font-normal text-[#8B95A1]">
                            {' '}/ {formatKRW(c.budget)}
                          </span>
                        )}
                      </span>
                    </div>
                    {c.budget > 0 && (
                      <div className="h-1.5 bg-[#F2F4F6] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${ratio}%` }}
                          className={`h-full rounded-full ${over ? 'bg-[#F04452]' : 'bg-[#3182F6]'}`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6">
          <h2 className="text-sm font-bold text-[#191F28] mb-4">전체 자산 배분</h2>
          <div className="flex items-center gap-6">
            <div className="w-40 h-40 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={assetAllocation}
                    dataKey="value"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={2}
                  >
                    {assetAllocation.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatKRW(Number(value ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-2.5 text-sm">
              {assetAllocation.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[#4E5968]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: item.color }} />
                    {item.name}
                  </span>
                  <span className="font-semibold tabular-nums">{formatKRW(item.value)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
