'use client';

import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { ArrowUpDown, Plus, Search, Trash2, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { THESIS_LIST, type LabState, type LabTx, type TxType } from './types';
import { isKoreanTicker, type LabComputed } from './calculations';
import { CHART_COLORS, KpiCard, SectionCard, SignalBadge, fmtAxisWon, fmtPct, fmtWon } from './ui';
import { formatCompactKRW, formatKRW, formatUSD } from '@/lib/format';
import { getBackdropCloseProps } from '@/lib/modalBackdrop';

/* ============================================================================
   1. 대시보드 (Dashboard)
============================================================================ */
export function DashboardSection({
  state,
  computed,
  hideAmounts,
  onNavigate,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onNavigate: (tab: LabState['settings']['strategy'] extends string ? any : never) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const assetTrendData = useMemo(() => {
    return computed.computedMonthly
      .filter((m) => m.totalAsset != null)
      .map((m) => ({
        ym: m.ym.slice(2),
        총자산: Math.round(m.totalAsset ?? 0),
        KOSPI환산: Math.round(m.kospiDca ?? 0),
      }));
  }, [computed.computedMonthly]);

  const monthlyDepositData = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of computed.computedTxs) {
      if (tx.type === '입금' && tx.date) {
        const ym = tx.date.slice(2, 7);
        map.set(ym, (map.get(ym) ?? 0) + tx.krwAmount);
      }
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([ym, amount]) => ({ ym, 적립액: Math.round(amount) }));
  }, [computed.computedTxs]);

  const activeThesisData = useMemo(
    () =>
      computed.thesisDist
        .filter((t) => t.pct > 0)
        .sort((a, b) => b.pct - a.pct)
        .map((t) => ({ name: t.name, 비중: Number(t.pct.toFixed(1)), 금액: Math.round(t.evalKRW) })),
    [computed.thesisDist]
  );

  const holdingsPieData = useMemo(
    () =>
      computed.holdings.slice(0, 8).map((h) => ({
        name: h.name,
        value: Math.round(h.evalKRW),
        pct: Number(h.weightStockOnly.toFixed(1)),
      })),
    [computed.holdings]
  );

  const critTxCount = computed.computedTxs.filter((t) => t.hasCriticalError).length;

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* KPI Grid (엑셀 대시보드 상단 12개 지표 + 실현손익 2개) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard
          label="총 자산 (평가 + 현금)"
          value={mask(formatCompactKRW(computed.totalAsset))}
          sub={mask(fmtWon(computed.totalAsset))}
          badge={
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                computed.cumReturn >= 0 ? 'bg-[#FFF0F1] text-[#C93945]' : 'bg-[#E8F3FF] text-[#0059B9]'
              }`}
            >
              {fmtPct(computed.cumReturn)}
            </span>
          }
        />
        <KpiCard
          label="총 입금액 (순입금)"
          value={mask(formatCompactKRW(computed.netDepositNow))}
          sub={`입금 ${state.txs.filter((t) => t.type === '입금').length}건 · 보유 ${computed.holdings.length}개`}
        />
        <KpiCard
          label="주식 평가 금액"
          value={mask(formatCompactKRW(computed.totalStockEval))}
          sub={`평가손익 ${mask(fmtWon(computed.totalStockProfit, true))}`}
          tone={computed.totalStockProfit >= 0 ? 'up' : 'down'}
        />
        <KpiCard
          label="현금 보유"
          value={mask(formatCompactKRW(computed.cashBalance))}
          sub={`비중 ${computed.totalAsset > 0 ? ((computed.cashBalance / computed.totalAsset) * 100).toFixed(1) : '0.0'}%`}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard
          label="최대 종목 비중"
          value={`${computed.top1Pct.toFixed(1)}%`}
          sub={computed.top1Holding?.name || '보유 없음'}
          badge={<SignalBadge signal={{ level: computed.risks.singleRisk.level, label: computed.risks.singleRisk.label }} />}
        />
        <KpiCard
          label="현재 Drawdown"
          value={fmtPct(computed.currentDrawdown, 1, false)}
          sub={`역대 MDD ${fmtPct(computed.mdd, 1, false)}`}
          badge={<SignalBadge signal={{ level: computed.risks.drawdownRisk.level, label: computed.risks.drawdownRisk.label }} />}
        />
        <KpiCard
          label="현재 전략 · 벤치마크"
          value={state.settings.strategy}
          sub={`BM: ${state.settings.benchmark} · 다음 적립 ${computed.nextBuyDate || '첫 매수 후'}`}
        />
        <KpiCard
          label="순실현손익 (세후·수수료후)"
          value={critTxCount > 0 ? '거래 확인 필요' : mask(fmtWon(computed.netRealizedPnL, true))}
          sub={critTxCount > 0 ? '거래내역 검증 열 확인' : `세전 실현 ${mask(fmtWon(computed.totalRealizedAll, true))}`}
          tone={computed.netRealizedPnL >= 0 ? 'up' : 'down'}
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard
          title="자산현황 추이 (총자산 vs KOSPI 동일적립 환산)"
          subtitle="월별평가 스냅샷 기준 · 동일 입금액을 KOSPI에 적립했을 때와 비교"
          className="lg:col-span-7"
          right={
            <button
              type="button"
              onClick={() => onNavigate('monthly')}
              className="text-[12px] font-semibold text-[#0059B9] hover:underline cursor-pointer"
            >
              월별평가 보기 →
            </button>
          }
        >
          {assetTrendData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-[#858E9A] bg-[#F7F8FA] rounded-[16px]">
              거래 입력 및 월별평가 기록 후 그래프가 표시됩니다.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={assetTrendData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" />
                  <XAxis dataKey="ym" tick={{ fontSize: 11, fill: '#4E5968' }} />
                  <YAxis tickFormatter={fmtAxisWon} tick={{ fontSize: 11, fill: '#4E5968' }} width={52} />
                  <Tooltip formatter={(v: number) => [mask(fmtWon(v)), '']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="총자산" stroke="#3182F6" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="KOSPI환산" stroke="#94A3B8" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="월별 적립 추이"
          subtitle="거래내역 '입금' 기준 월별 합계"
          className="lg:col-span-5"
        >
          {monthlyDepositData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-[#858E9A] bg-[#F7F8FA] rounded-[16px]">
              입금 기록이 없습니다.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyDepositData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" vertical={false} />
                  <XAxis dataKey="ym" tick={{ fontSize: 11, fill: '#4E5968' }} />
                  <YAxis tickFormatter={fmtAxisWon} tick={{ fontSize: 11, fill: '#4E5968' }} width={48} />
                  <Tooltip formatter={(v: number) => [mask(fmtWon(v)), '적립액']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                  <Bar dataKey="적립액" fill="#3182F6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Charts Row 2: Thesis 분포 + 보유 종목 비중 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard
          title="Thesis 분포 (투자 논거별)"
          subtitle="9개 핵심 thesis + 기타 · 단일 thesis 40% 이상 시 위험"
          className="lg:col-span-7"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="h-[240px] w-full">
              {activeThesisData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#858E9A] bg-[#F7F8FA] rounded-[16px]">
                  보유 종목 없음
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeThesisData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" horizontal={false} />
                    <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#4E5968' }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#181C23' }} width={96} />
                    <Tooltip formatter={(v: number) => [`${v}%`, '비중']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                    <Bar dataKey="비중" radius={[0, 6, 6, 0]}>
                      {activeThesisData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {computed.thesisDist.map((t) => (
                <div key={t.name} className="flex items-center justify-between px-3 py-2 rounded-[12px] bg-[#F7F8FA] text-[12px]">
                  <span className="text-[#4E5968] truncate pr-1">{t.name}</span>
                  <span className="font-semibold text-[#181C23] tabular-nums shrink-0">{t.pct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="보유 종목 비중" subtitle="주식 평가액 기준 상위 종목" className="lg:col-span-5">
          {holdingsPieData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-[#858E9A] bg-[#F7F8FA] rounded-[16px]">
              보유 종목 없음
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="h-[210px] w-full sm:w-[210px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={holdingsPieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={86} paddingAngle={2}>
                      {holdingsPieData.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => [mask(fmtWon(v)), '평가액']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="flex-1 w-full space-y-1.5 text-[12px]">
                {holdingsPieData.map((h, i) => (
                  <li key={h.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                      <span className="text-[#181C23] truncate">{h.name}</span>
                    </span>
                    <span className="font-semibold text-[#4E5968] tabular-nums shrink-0">{h.pct}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Bottom Row: 위험 신호등 + 입력 점검 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard title="위험 신호등" subtitle="핵심 리스크 임계치 실시간 감지" className="lg:col-span-5">
          <ul className="space-y-2.5">
            <li className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
              <span className="text-[13px] font-medium text-[#181C23]">단일 종목 비중 25%+</span>
              <SignalBadge signal={computed.risks.singleRisk} />
            </li>
            <li className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
              <span className="text-[13px] font-medium text-[#181C23]">Thesis 비중 40%+</span>
              <SignalBadge signal={computed.risks.thesisRisk} />
            </li>
            <li className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
              <span className="text-[13px] font-medium text-[#181C23]">현재 Drawdown -15% 이하</span>
              <SignalBadge signal={computed.risks.drawdownRisk} />
            </li>
          </ul>
          <button
            type="button"
            onClick={() => onNavigate('risk')}
            className="text-[12px] font-semibold text-[#0059B9] hover:underline self-end cursor-pointer"
          >
            리스크 관리 상세 →
          </button>
        </SectionCard>

        <SectionCard
          title="입력 점검 (9개 항목)"
          subtitle="빨간불은 계산이 틀리는 상태 · 노란불은 확인 권장"
          className="lg:col-span-7"
          right={
            <SignalBadge
              signal={
                computed.issueCheckCount === 0
                  ? { level: 'normal', label: '이상 없음' }
                  : { level: 'warn', label: `확인 항목 ${computed.issueCheckCount}건` }
              }
            />
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {computed.inputChecks.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[12px] font-medium text-[#4E5968] truncate">{item.name}</span>
                <SignalBadge signal={item.signal} />
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

/* ============================================================================
   2. 보유종목 (Holdings)
============================================================================ */
export function HoldingsSection({
  computed,
  hideAmounts,
  onNavigate,
}: {
  computed: LabComputed;
  hideAmounts: boolean;
  onNavigate: (tab: any) => void;
}) {
  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<'all' | 'KR' | 'US'>('all');
  const [sortBy, setSortBy] = useState<'evalKRW' | 'returnRate' | 'expectedReturn'>('evalKRW');
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const rows = useMemo(() => {
    return computed.holdings
      .filter((h) => (market === 'all' ? true : market === 'KR' ? h.isKR : !h.isKR))
      .filter((h) =>
        query.trim() === ''
          ? true
          : h.name.toLowerCase().includes(query.toLowerCase()) ||
            h.ticker.toLowerCase().includes(query.toLowerCase()) ||
            h.thesis.toLowerCase().includes(query.toLowerCase())
      )
      .sort((a, b) => {
        if (sortBy === 'returnRate') return b.returnRate - a.returnRate;
        if (sortBy === 'expectedReturn') return (b.expectedReturn ?? -999) - (a.expectedReturn ?? -999);
        return b.evalKRW - a.evalKRW;
      });
  }, [computed.holdings, market, query, sortBy]);

  return (
    <SectionCard
      title="보유 종목 상세"
      subtitle="거래내역 이동평균 기준 자동 산출 · 보유 수량 0 종목은 자동 제외(실현손익은 대시보드 유지)"
      right={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#858E9A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="종목·티커·thesis 검색"
              className="h-9 pl-8 pr-3 rounded-full bg-[#F7F8FA] text-[12px] outline-none focus:ring-2 focus:ring-[#3182F6] w-44"
            />
          </div>
          <div className="inline-flex p-1 rounded-full bg-[#F7F8FA] gap-0.5">
            {([['all', '전체'], ['KR', '국내'], ['US', '해외']] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMarket(k)}
                className={`px-2.5 py-1 rounded-full text-[12px] font-medium cursor-pointer ${
                  market === k ? 'bg-white text-[#181C23] font-semibold' : 'text-[#4E5968]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 px-3 rounded-full bg-[#F7F8FA] text-[12px] font-medium text-[#181C23] outline-none cursor-pointer"
          >
            <option value="evalKRW">평가액순</option>
            <option value="returnRate">수익률순</option>
            <option value="expectedReturn">기대수익률순</option>
          </select>
        </div>
      }
    >
      <div className="overflow-x-auto -mx-5 px-5 md:mx-0 md:px-0">
        <table className="w-full min-w-[1080px] text-[12px] border-collapse">
          <thead>
            <tr className="bg-[#1E3A5E] text-white text-left">
              <th className="py-2.5 px-3 rounded-tl-[10px] font-semibold">종목명</th>
              <th className="py-2.5 px-2.5 font-semibold">Ticker</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">수량</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">평균단가(원화)</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">현재가(원화)</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">현재가(통화)</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">평가금액</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">평가손익</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">수익률</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">비중</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">시총(참조)</th>
              <th className="py-2.5 px-2.5 font-semibold">Thesis</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">목표가(통화)</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">기대수익률</th>
              <th className="py-2.5 px-3 text-right rounded-tr-[10px] font-semibold">실현손익</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECEEF2]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={15} className="py-12 text-center text-[#858E9A]">
                  조건에 맞는 보유 종목이 없습니다.
                </td>
              </tr>
            ) : (
              rows.map((h) => (
                <tr key={h.key} className="hover:bg-[#F7F8FA] transition-colors">
                  <td className="py-2.5 px-3 font-semibold text-[#181C23] whitespace-nowrap">{h.name}</td>
                  <td className="py-2.5 px-2.5 font-mono-num text-[#4E5968] whitespace-nowrap">
                    <span className={`inline-block mr-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${h.isKR ? 'bg-[#F2F4F6] text-[#4E5968]' : 'bg-[#E8F3FF] text-[#0059B9]'}`}>
                      {h.isKR ? 'KR' : 'US'}
                    </span>
                    {h.ticker}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums">{h.qty.toLocaleString('ko-KR')}</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums">{mask(fmtWon(h.avgCostKRW))}</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums">{mask(fmtWon(h.currentPriceKRW))}</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-[#4E5968]">
                    {h.isKR ? formatKRW(h.currentPriceNative) : formatUSD(h.currentPriceNative)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold">{mask(fmtWon(h.evalKRW))}</td>
                  <td className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${h.profitKRW >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'}`}>
                    {mask(fmtWon(h.profitKRW, true))}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${h.returnRate >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'}`}>
                    {fmtPct(h.returnRate, 1)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums">{h.weightStockOnly.toFixed(1)}%</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-[#858E9A]">
                    {h.marketCapEok ? `${(h.marketCapEok / 10_000).toFixed(1)}조` : '-'}
                  </td>
                  <td className="py-2.5 px-2.5 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-full bg-[#F2F4F6] text-[#4E5968] text-[11px]">{h.thesis}</span>
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-[#4E5968]">
                    {h.targetPriceNative ? (h.isKR ? formatKRW(h.targetPriceNative) : formatUSD(h.targetPriceNative)) : (
                      <button type="button" onClick={() => onNavigate('fixedRatio')} className="text-[#0059B9] underline cursor-pointer">입력</button>
                    )}
                  </td>
                  <td className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                    h.expectedReturn == null ? 'text-[#858E9A]' : h.expectedReturn >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                  }`}>
                    {h.expectedReturn == null ? '-' : fmtPct(h.expectedReturn, 1)}
                  </td>
                  <td className={`py-2.5 px-3 text-right tabular-nums ${
                    h.realizedPnL === 0 ? 'text-[#858E9A]' : h.realizedPnL > 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                  }`}>
                    {h.realizedPnL === 0 ? '-' : mask(fmtWon(h.realizedPnL, true))}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-[#858E9A] flex items-center gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0" />
        목표 주가는 <strong>정률투자</strong> 탭에서 입력하면 자동 연동됩니다. 현재가는 <strong>시세보강</strong> 탭에서 직접 수정해 테스트할 수 있습니다.
      </p>
    </SectionCard>
  );
}

/* ============================================================================
   3. 거래내역 (Transactions)
============================================================================ */
export function TransactionsSection({
  state,
  computed,
  hideAmounts,
  onAddTx,
  onDeleteTx,
  onSortByDate,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onAddTx: (tx: Omit<LabTx, 'id'>) => void;
  onDeleteTx: (id: string) => void;
  onSortByDate: () => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | TxType>('all');
  const [showAutoCols, setShowAutoCols] = useState(true);
  const [form, setForm] = useState<{
    date: string;
    type: TxType;
    name: string;
    ticker: string;
    qty: string;
    price: string;
    thesis: string;
    memo: string;
    actualKrw: string;
  }>({
    date: computed.todayStr,
    type: '매수',
    name: '',
    ticker: '',
    qty: '',
    price: '',
    thesis: THESIS_LIST[2],
    memo: '',
    actualKrw: '',
  });

  const mask = (s: string) => (hideAmounts ? '••••' : s);

  const filtered = useMemo(
    () =>
      computed.computedTxs.filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter)),
    [computed.computedTxs, typeFilter]
  );

  const isFormUS = form.ticker.trim() !== '' && !isKoreanTicker(form.ticker);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const isCashFlow = form.type === '입금' || form.type === '출금';
    onAddTx({
      date: form.date,
      type: form.type,
      name: isCashFlow ? (form.name.trim() || `현금 ${form.type}`) : form.name,
      ticker: isCashFlow ? '' : form.ticker.trim().toUpperCase(),
      qty: Number(form.qty),
      price: isCashFlow ? 1 : Number(form.price),
      thesis: isCashFlow ? '' : form.thesis,
      memo: form.memo.trim(),
      actualKrw: form.actualKrw.trim() ? Number(form.actualKrw) : null,
    });
    setModalOpen(false);
    setForm((f) => ({ ...f, name: '', ticker: '', qty: '', price: '', memo: '', actualKrw: '' }));
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        title="거래 내역 (이동평균 · 자동 검증)"
        subtitle={`총 ${state.txs.length}/100건 · 수수료·세금·거래 후 평단·실현손익 자동 계산`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAutoCols((v) => !v)}
              className="h-9 px-3 rounded-full bg-[#F7F8FA] text-[#4E5968] text-[12px] font-medium cursor-pointer"
            >
              {showAutoCols ? '자동계산 열 숨기기' : '자동계산 열 보기'}
            </button>
            <button
              type="button"
              onClick={onSortByDate}
              className="h-9 px-3 rounded-full bg-[#F7F8FA] hover:bg-[#E5E8EB] text-[#181C23] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              날짜순 정렬
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="h-9 px-3.5 rounded-full bg-[#0059B9] hover:bg-[#1071E5] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              거래 추가
            </button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {(['all', '입금', '출금', '매수', '매도', '배당'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer ${
                typeFilter === t ? 'bg-[#181C23] text-white' : 'bg-[#F7F8FA] text-[#4E5968] hover:text-[#181C23]'
              }`}
            >
              {t === 'all' ? '전체' : t}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto -mx-5 px-5 md:mx-0 md:px-0">
          <table className="w-full min-w-[1040px] text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[10px] font-semibold">날짜</th>
                <th className="py-2.5 px-2 font-semibold">유형</th>
                <th className="py-2.5 px-2 font-semibold">종목명</th>
                <th className="py-2.5 px-2 font-semibold">Ticker</th>
                <th className="py-2.5 px-2 text-right font-semibold">수량/금액</th>
                <th className="py-2.5 px-2 text-right font-semibold">단가</th>
                <th className="py-2.5 px-2 text-right font-semibold">수수료</th>
                <th className="py-2.5 px-2 text-right font-semibold">세금</th>
                <th className="py-2.5 px-2 text-right font-semibold">원화총액</th>
                <th className="py-2.5 px-2 font-semibold">Thesis</th>
                <th className="py-2.5 px-2 font-semibold">메모</th>
                {showAutoCols && (
                  <>
                    <th className="py-2.5 px-2 text-right font-semibold bg-[#2A4C79]">잔량</th>
                    <th className="py-2.5 px-2 text-right font-semibold bg-[#2A4C79]">평단(원화)</th>
                    <th className="py-2.5 px-2 text-right font-semibold bg-[#2A4C79]">실현손익</th>
                  </>
                )}
                <th className="py-2.5 px-2 font-semibold">검증</th>
                <th className="py-2.5 px-2 rounded-tr-[10px]" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={showAutoCols ? 16 : 13} className="py-12 text-center text-[#858E9A]">
                    거래 내역이 없습니다. 우측 상단 <strong>거래 추가</strong> 버튼으로 테스트해 보세요.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const typeCls =
                    tx.type === '매수'
                      ? 'bg-[#FFF0F1] text-[#C93945]'
                      : tx.type === '매도'
                        ? 'bg-[#E8F3FF] text-[#0059B9]'
                        : tx.type === '배당'
                          ? 'bg-[#E8FAF2] text-[#027E4D]'
                          : 'bg-[#F2F4F6] text-[#4E5968]';
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-[#F7F8FA] transition-colors ${
                        tx.hasCriticalError ? 'bg-[#FFF5F5]' : tx.hasWarning ? 'bg-[#FFFDF2]' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono-num text-[#4E5968] whitespace-nowrap">{tx.date}</td>
                      <td className="py-2.5 px-2">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${typeCls}`}>{tx.type}</span>
                      </td>
                      <td className="py-2.5 px-2 font-medium text-[#181C23] whitespace-nowrap">{tx.name}</td>
                      <td className="py-2.5 px-2 font-mono-num text-[#4E5968] whitespace-nowrap">{tx.ticker || '-'}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {tx.type === '입금' || tx.type === '출금' ? mask(fmtWon(tx.qty)) : tx.qty.toLocaleString('ko-KR')}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#4E5968]">
                        {tx.type === '입금' || tx.type === '출금'
                          ? '-'
                          : tx.isKR
                            ? formatKRW(tx.price)
                            : formatUSD(tx.price)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#858E9A]">{tx.fee ? mask(fmtWon(tx.fee)) : '-'}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#858E9A]">{tx.tax ? mask(fmtWon(tx.tax)) : '-'}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums font-medium">{mask(fmtWon(tx.krwAmount))}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap text-[#4E5968]">{tx.thesis || '-'}</td>
                      <td className="py-2.5 px-2 text-[#4E5968] max-w-[160px] truncate">{tx.memo || '-'}</td>
                      {showAutoCols && (
                        <>
                          <td className="py-2.5 px-2 text-right tabular-nums bg-[#F7F9FC]">{tx.qtyAfter ?? '-'}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums bg-[#F7F9FC]">
                            {tx.avgPriceAfter != null ? mask(fmtWon(tx.avgPriceAfter)) : '-'}
                          </td>
                          <td className={`py-2.5 px-2 text-right tabular-nums bg-[#F7F9FC] font-semibold ${
                            tx.realizedPnL == null ? 'text-[#858E9A]' : tx.realizedPnL >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                          }`}>
                            {tx.realizedPnL != null ? mask(fmtWon(tx.realizedPnL, true)) : '-'}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        {tx.hasCriticalError ? (
                          <span className="inline-flex items-center gap-1 text-[#C93945] font-semibold text-[11px]">
                            <AlertTriangle className="w-3.5 h-3.5" /> {tx.validation}
                          </span>
                        ) : tx.hasWarning ? (
                          <span className="inline-flex items-center gap-1 text-[#B45309] font-medium text-[11px]">
                            <AlertTriangle className="w-3.5 h-3.5" /> {tx.validation}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#027E4D] text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> 정상
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteTx(tx.id)}
                          aria-label="거래 삭제"
                          className="p-1 text-[#858E9A] hover:text-[#C93945] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          {...getBackdropCloseProps(() => setModalOpen(false))}
          className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-4"
        >
          <form
            onSubmit={submit}
            className="w-full max-w-[460px] bg-white rounded-t-[24px] md:rounded-[24px] p-6 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-[#181C23]">테스트 거래 추가 (메모리 저장)</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="w-8 h-8 rounded-full bg-[#F7F8FA] flex items-center justify-center cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-[12px] bg-[#F7F8FA]">
              {(['입금', '출금', '매수', '매도', '배당'] as TxType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, type: t }))}
                  className={`py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                    form.type === t ? 'bg-white text-[#0059B9] shadow-xs' : 'text-[#4E5968]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              required
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              className="w-full h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm"
            />
            {form.type === '입금' || form.type === '출금' ? (
              <input
                required
                type="number"
                placeholder="금액 (원)"
                value={form.qty}
                onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                className="w-full h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm tabular-nums"
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    required
                    placeholder="종목명 (예: 삼성전자)"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm"
                  />
                  <input
                    required
                    placeholder="Ticker (예: 005930.KS, NVDA)"
                    value={form.ticker}
                    onChange={(e) => setForm((f) => ({ ...f, ticker: e.target.value }))}
                    className="h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    required
                    type="number"
                    step="any"
                    placeholder="수량"
                    value={form.qty}
                    onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                    className="h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm tabular-nums"
                  />
                  <input
                    required
                    type="number"
                    step="any"
                    placeholder={isFormUS ? '단가 (USD)' : '단가 (KRW)'}
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    className="h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm tabular-nums"
                  />
                </div>
                {(isFormUS || form.type === '배당') && (
                  <input
                    type="number"
                    placeholder={form.type === '배당' ? '세후 실수령 원화총액 (L열 · 선택)' : '실제 원화총액 (L열 · 비우면 현재환율 추정)'}
                    value={form.actualKrw}
                    onChange={(e) => setForm((f) => ({ ...f, actualKrw: e.target.value }))}
                    className="w-full h-10 px-3 rounded-[12px] bg-[#FFF8E6] text-sm tabular-nums"
                  />
                )}
                <select
                  value={form.thesis}
                  onChange={(e) => setForm((f) => ({ ...f, thesis: e.target.value }))}
                  className="w-full h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm"
                >
                  {THESIS_LIST.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                  <option value="기타">기타</option>
                </select>
              </>
            )}
            <input
              placeholder="메모 (선택)"
              value={form.memo}
              onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
              className="w-full h-10 px-3 rounded-[12px] bg-[#F7F8FA] text-sm"
            />
            <button
              type="submit"
              className="w-full h-11 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-sm font-semibold cursor-pointer"
            >
              추가하기 (DB 미저장)
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
