'use client';

import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import type { CalendarPlan, FirePlan, LabState, RatioBasis } from './types';
import { addMonthsDate, calcNPER, calcPMT, normalizeNameKey, type LabComputed } from './calculations';
import { KpiCard, SectionCard, SignalBadge, fmtAxisWon, fmtPct, fmtWon } from './ui';
import { formatCompactKRW } from '@/lib/format';

/* ============================================================================
   9. 적립캘린더 (DCA / VA Calendar)
============================================================================ */
export function CalendarSection({
  state,
  computed,
  hideAmounts,
  onUpdateCalendar,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onUpdateCalendar: (patch: Partial<CalendarPlan>) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);
  const first12Reg = computed.calRows.slice(0, 12).reduce((s, r) => s + r.regular, 0);
  const first12Bonus = computed.calRows.slice(0, 12).reduce((s, r) => s + r.bonus, 0);

  const chartData = computed.calRows.map((r) => ({
    ym: r.ym.slice(2),
    누적적립: r.cumulative,
    VA목표곡선: r.vaTarget,
    실제평가: r.actualStock > 0 ? r.actualStock : null,
  }));

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <SectionCard title="적립 계획 & VA 설정" subtitle="연봉 상승률 자동 증액 · 분기 보너스 반영" className="lg:col-span-7">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              시작 월 적립액 (원)
              <input
                type="number"
                value={state.calendar.startMonthly}
                onChange={(e) => onUpdateCalendar({ startMonthly: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[#181C23] font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              연 증액률 (%)
              <input
                type="number"
                step="0.5"
                value={state.calendar.annualIncreasePct}
                onChange={(e) => onUpdateCalendar({ annualIncreasePct: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[#181C23] font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              분기 보너스 (원)
              <input
                type="number"
                value={state.calendar.quarterlyBonus}
                onChange={(e) => onUpdateCalendar({ quarterlyBonus: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[#181C23] font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              VA 목표 수익률 (연 %)
              <input
                type="number"
                step="0.5"
                value={state.calendar.vaTargetReturnPct}
                onChange={(e) => onUpdateCalendar({ vaTargetReturnPct: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#E8F3FF] text-[#0059B9] font-semibold tabular-nums outline-none"
              />
            </label>
          </div>
        </SectionCard>

        <div className="lg:col-span-5 grid grid-cols-3 gap-3">
          <KpiCard label="12개월 정기 합" value={mask(formatCompactKRW(first12Reg))} />
          <KpiCard label="12개월 보너스" value={mask(formatCompactKRW(first12Bonus))} />
          <KpiCard label="12개월 총 적립" value={mask(formatCompactKRW(first12Reg + first12Bonus))} tone="green" />
        </div>
      </div>

      <SectionCard title="VA 목표곡선 vs 누적 적립 (24개월)" subtitle="목표 = 전월 × (1 + R/12) + 적립 · 매수 = 목표 − 실제평가">
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" />
              <XAxis dataKey="ym" tick={{ fontSize: 11, fill: '#4E5968' }} />
              <YAxis tickFormatter={fmtAxisWon} tick={{ fontSize: 11, fill: '#4E5968' }} width={52} />
              <Tooltip formatter={(v: number) => [mask(fmtWon(v)), '']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="누적적립" stroke="#94A3B8" strokeWidth={2} strokeDasharray="4 4" dot={false} />
              <Line type="monotone" dataKey="VA목표곡선" stroke="#3182F6" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="실제평가" connectNulls stroke="#F04452" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full min-w-[740px] text-[12px] border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[8px]">월</th>
                <th className="py-2.5 px-3 text-right">정기 적립</th>
                <th className="py-2.5 px-3 text-right">보너스</th>
                <th className="py-2.5 px-3 text-right">누적 원금</th>
                <th className="py-2.5 px-3 text-right">목표가치 (VA)</th>
                <th className="py-2.5 px-3 text-right">실제평가 (주식)</th>
                <th className="py-2.5 px-3 rounded-tr-[8px]">이번달 VA 매수</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {computed.calRows.map((r) => (
                <tr key={r.ym} className="hover:bg-[#F7F8FA]">
                  <td className="py-2 px-3 font-mono-num">{r.ym}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{mask(fmtWon(r.regular))}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-[#858E9A]">{r.bonus ? mask(fmtWon(r.bonus)) : '-'}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-medium">{mask(fmtWon(r.cumulative))}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-[#0059B9] font-semibold">{mask(fmtWon(r.vaTarget))}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{r.actualStock > 0 ? mask(fmtWon(r.actualStock)) : '-'}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        r.vaAction === '운용 전'
                          ? 'bg-[#F2F4F6] text-[#858E9A]'
                          : r.vaDelta >= 0
                            ? 'bg-[#E8FAF2] text-[#027E4D]'
                            : 'bg-[#FFF0F1] text-[#C93945]'
                      }`}
                    >
                      {hideAmounts && r.vaAction !== '운용 전' ? (r.vaDelta >= 0 ? '매수 권장' : '매도 권장') : r.vaAction}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

/* ============================================================================
   10. 목표시뮬 (FIRE & Life Goals Simulation)
============================================================================ */
export function GoalsSimSection({
  state,
  computed,
  hideAmounts,
  onUpdateFire,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onUpdateFire: (patch: Partial<FirePlan>) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);
  const targetFireAsset = state.fire.annualExpense * 25;
  const shortfall = Math.max(0, targetFireAsset - computed.totalAsset);
  const monthlyRate = state.fire.expectedReturnPct / 100 / 12;
  const monthlySave = state.calendar.startMonthly;
  const nperMonths = calcNPER(monthlyRate, -monthlySave, -computed.totalAsset, targetFireAsset);
  const fireYears = nperMonths != null ? nperMonths / 12 : null;
  const fireDate = fireYears != null ? addMonthsDate(computed.todayStr, Math.round(fireYears * 12)) : '-';

  const scenarios = [300_000, 500_000, 1_000_000, 2_000_000].map((amt) => {
    const m = calcNPER(monthlyRate, -amt, -computed.totalAsset, targetFireAsset);
    const yrs = m != null ? m / 12 : null;
    return {
      amt,
      yrs,
      date: yrs != null ? addMonthsDate(computed.todayStr, Math.round(yrs * 12)) : '-',
    };
  });

  const projectionData = useMemo(() => {
    const pts: { year: string; 자산: number; 원금: number }[] = [];
    let bal = computed.totalAsset;
    let principal = computed.totalAsset;
    for (let y = 0; y <= 30; y += 1) {
      pts.push({ year: `${y}년`, 자산: Math.round(bal), 원금: Math.round(principal) });
      for (let m = 0; m < 12; m++) {
        bal = bal * (1 + monthlyRate) + monthlySave;
        principal += monthlySave;
      }
    }
    return pts;
  }, [computed.totalAsset, monthlyRate, monthlySave]);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard label="FIRE 필요 자산 (4% 룰)" value={mask(formatCompactKRW(targetFireAsset))} sub="연 지출 × 25배" />
        <KpiCard label="현재 자산" value={mask(formatCompactKRW(computed.totalAsset))} sub={`부족 ${mask(formatCompactKRW(shortfall))}`} />
        <KpiCard
          label="FIRE 도달 기간 (NPER)"
          value={fireYears == null ? '계산 불가' : `${fireYears.toFixed(1)}년`}
          sub={`월 ${formatCompactKRW(monthlySave)} · 연 ${state.fire.expectedReturnPct}% 가정`}
          tone="green"
        />
        <KpiCard label="가정 기준 도달 시점" value={fireDate} sub="시뮬레이션 (보장 아님)" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard title="FIRE 조건 & 시나리오 비교" subtitle="연 지출·수익률 수정 시 즉시 재계산" className="lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              목표 연 지출 (원)
              <input
                type="number"
                value={state.fire.annualExpense}
                onChange={(e) => onUpdateFire({ annualExpense: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[#181C23] font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[#4E5968]">
              가정 연 수익률 (%)
              <input
                type="number"
                step="0.5"
                value={state.fire.expectedReturnPct}
                onChange={(e) => onUpdateFire({ expectedReturnPct: Number(e.target.value) || 0 })}
                className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[#181C23] font-semibold tabular-nums outline-none"
              />
            </label>
          </div>
          <div className="space-y-2 pt-2">
            <p className="text-[12px] font-semibold text-[#4E5968]">월 적립액별 FIRE 도달 시점</p>
            {scenarios.map((sc) => (
              <div key={sc.amt} className="flex items-center justify-between px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[13px]">
                <span className="font-medium text-[#181C23]">월 {(sc.amt / 10_000).toLocaleString('ko-KR')}만</span>
                <span className="font-bold text-[#0059B9] tabular-nums">{sc.yrs == null ? '-' : `${sc.yrs.toFixed(1)}년`}</span>
                <span className="font-mono-num text-[12px] text-[#858E9A]">{sc.date}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="30년 복리 성장 시뮬레이션" subtitle="예상 총자산 vs 원금 누적" className="lg:col-span-7">
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={projectionData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#4E5968' }} interval={4} />
                <YAxis tickFormatter={fmtAxisWon} tick={{ fontSize: 11, fill: '#4E5968' }} width={54} />
                <Tooltip formatter={(v: number) => [mask(fmtWon(v)), '']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="자산" stroke="#3182F6" fill="#E8F3FF" strokeWidth={2.5} />
                <Area type="monotone" dataKey="원금" stroke="#94A3B8" fill="#F1F5F9" strokeWidth={1.8} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="결혼 · 주택 · 자녀 · 노후 자금 목표 (NPER · PMT)" subtitle="필요 금액과 목표 기간을 조정해 필요 월 적립액을 역산합니다">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[10px]">목표</th>
                <th className="py-2.5 px-3 text-right">필요 금액 (원)</th>
                <th className="py-2.5 px-3 text-right">목표 기간 (년)</th>
                <th className="py-2.5 px-3 text-right">도달 기간 (현재 적립액)</th>
                <th className="py-2.5 px-3 text-right rounded-tr-[10px]">필요 월 적립액 (PMT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {state.fire.goals.map((g) => {
                const reached = computed.totalAsset >= g.targetAmount;
                const nper = calcNPER(monthlyRate, -monthlySave, -computed.totalAsset, g.targetAmount);
                const pmt = reached ? 0 : calcPMT(monthlyRate, g.years * 12, -computed.totalAsset, g.targetAmount);
                return (
                  <tr key={g.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-2.5 px-3 font-semibold text-[#181C23]">{g.name}</td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        value={g.targetAmount}
                        onChange={(e) =>
                          onUpdateFire({
                            goals: state.fire.goals.map((item) =>
                              item.id === g.id ? { ...item, targetAmount: Number(e.target.value) || 0 } : item
                            ),
                          })
                        }
                        className="w-36 h-8 px-2 text-right rounded-[8px] bg-[#FFF8E6] tabular-nums font-medium outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={g.years}
                        onChange={(e) =>
                          onUpdateFire({
                            goals: state.fire.goals.map((item) =>
                              item.id === g.id ? { ...item, years: Math.max(1, Number(e.target.value) || 1) } : item
                            ),
                          })
                        }
                        className="w-16 h-8 px-2 text-right rounded-[8px] bg-[#FFF8E6] tabular-nums font-medium outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#027E4D]">
                      {reached ? '이미 도달' : nper == null ? '계산 불가' : `${(nper / 12).toFixed(1)}년`}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#0059B9]">
                      {pmt == null ? '-' : mask(fmtWon(Math.abs(pmt)))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

/* ============================================================================
   11. 정률투자 (Target Weight & Target Price)
============================================================================ */
export function FixedRatioSection({
  state,
  computed,
  hideAmounts,
  onUpdateTarget,
  onAddTarget,
  onDeleteTarget,
  onUpdateBasis,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onUpdateTarget: (id: string, patch: { name?: string; targetWeight?: number | null; targetPrice?: number | null }) => void;
  onAddTarget: () => void;
  onDeleteTarget: (id: string) => void;
  onUpdateBasis: (patch: { fixedRatioBasis?: RatioBasis; fixedRatioEnabled?: boolean; fixedRatioThresholdPp?: number }) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);
  const stockOnly = state.settings.fixedRatioBasis === '주식 평가액만';
  const basisAmt = stockOnly ? computed.totalStockEval : computed.totalAsset;
  const sumCurrentPct = state.targets.reduce((s, row) => {
    const key = normalizeNameKey(row.name);
    if (row.name.trim() === '현금') {
      if (stockOnly || computed.totalAsset <= 0) return s;
      return s + (computed.cashBalance / computed.totalAsset) * 100;
    }
    const h = computed.holdings.find((item) => item.key === key);
    if (!h) return s;
    return s + (stockOnly ? h.weightStockOnly : h.weightTotalAsset);
  }, 0);

  const cashRowCount = state.targets.filter((t) => t.name.trim() === '현금').length;
  const sumStatus =
    state.targets.every((t) => t.targetWeight == null)
      ? { level: 'warn' as const, label: '목표 비중을 입력하세요' }
      : cashRowCount > 1
        ? { level: 'warn' as const, label: "'현금' 행이 2개 이상입니다" }
        : Math.abs(computed.targetSumPct - 100) < 0.5
          ? { level: 'normal' as const, label: '정상 (100%)' }
          : { level: 'warn' as const, label: `합계 ${computed.targetSumPct.toFixed(1)}% (100% 권장)` };

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
        <div className="bg-white rounded-[20px] p-4 border border-[#ECEEF2] flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#4E5968]">임계값 (%p)</span>
          <input
            type="number"
            min={1}
            max={30}
            value={state.settings.fixedRatioThresholdPp}
            onChange={(e) => onUpdateBasis({ fixedRatioThresholdPp: Number(e.target.value) || 5 })}
            className="h-9 px-3 rounded-[10px] bg-[#FFF8E6] text-[14px] font-bold tabular-nums outline-none"
          />
        </div>
        <div className="bg-white rounded-[20px] p-4 border border-[#ECEEF2] flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#4E5968]">알림 활성화</span>
          <button
            type="button"
            onClick={() => onUpdateBasis({ fixedRatioEnabled: !state.settings.fixedRatioEnabled })}
            className={`h-9 px-3 rounded-[10px] text-[13px] font-bold cursor-pointer ${
              state.settings.fixedRatioEnabled ? 'bg-[#E8FAF2] text-[#027E4D]' : 'bg-[#F2F4F6] text-[#858E9A]'
            }`}
          >
            {state.settings.fixedRatioEnabled ? 'ON (알림 켜짐)' : 'OFF (비활성)'}
          </button>
        </div>
        <div className="bg-white rounded-[20px] p-4 border border-[#ECEEF2] flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-[#4E5968]">비중 기준 (v2.4)</span>
          <select
            value={state.settings.fixedRatioBasis}
            onChange={(e) => onUpdateBasis({ fixedRatioBasis: e.target.value as RatioBasis })}
            className="h-9 px-3 rounded-[10px] bg-[#E8F3FF] text-[#0059B9] text-[13px] font-bold outline-none cursor-pointer"
          >
            <option value="총자산 (현금 포함)">총자산 (현금 포함)</option>
            <option value="주식 평가액만">주식 평가액만</option>
          </select>
        </div>
      </div>

      <SectionCard
        title="종목별 목표 비중 · 목표 주가 설정"
        subtitle="보유 종목 또는 '현금' 입력 가능 · 목표 주가는 보유종목 기대수익률/가치가중 전략에 즉시 반영됩니다."
        right={
          <button
            type="button"
            onClick={onAddTarget}
            className="h-9 px-3.5 rounded-full bg-[#0059B9] hover:bg-[#1071E5] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> 행 추가
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[10px]">종목 (선택·입력)</th>
                <th className="py-2.5 px-2.5 text-right">목표 비중 (%)</th>
                <th className="py-2.5 px-2.5 text-right">목표 주가 (통화)</th>
                <th className="py-2.5 px-2.5 text-right">현재 비중</th>
                <th className="py-2.5 px-2.5 text-right">차이</th>
                <th className="py-2.5 px-2.5">목표 대비</th>
                <th className="py-2.5 px-2 rounded-tr-[10px]" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {state.targets.map((row) => {
                const isCash = row.name.trim() === '현금';
                const holding = !isCash ? computed.holdings.find((h) => h.key === normalizeNameKey(row.name)) : null;
                const currentPct = isCash
                  ? stockOnly || computed.totalAsset <= 0
                    ? null
                    : (computed.cashBalance / computed.totalAsset) * 100
                  : holding
                    ? stockOnly
                      ? holding.weightStockOnly
                      : holding.weightTotalAsset
                    : 0;
                const diffPp = currentPct != null && row.targetWeight != null ? currentPct - row.targetWeight : null;
                const diffWon = diffPp != null ? Math.round(((diffPp / 100) * basisAmt) / 10_000) * 10_000 : null;
                let msg = '';
                let badgeTone = 'bg-[#F2F4F6] text-[#858E9A]';
                if (!state.settings.fixedRatioEnabled) {
                  msg = '비활성';
                } else if (isCash && stockOnly) {
                  msg = '총자산 기준에서만';
                } else if (!isCash && !holding && row.name.trim()) {
                  msg = '보유 없음';
                } else if (row.targetWeight == null) {
                  msg = '목표 비중 입력';
                } else if (diffPp != null && Math.abs(diffPp) >= state.settings.fixedRatioThresholdPp) {
                  msg = diffPp > 0
                    ? `목표보다 ${mask(Math.abs(diffWon ?? 0).toLocaleString('ko-KR') + '원')} 많음`
                    : `목표보다 ${mask(Math.abs(diffWon ?? 0).toLocaleString('ko-KR') + '원')} 적음`;
                  badgeTone = diffPp > 0 ? 'bg-[#FFF0F1] text-[#C93945]' : 'bg-[#E8F3FF] text-[#0059B9]';
                } else {
                  msg = '목표 범위 안';
                  badgeTone = 'bg-[#E8FAF2] text-[#027E4D]';
                }

                return (
                  <tr key={row.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-2 px-3">
                      <input
                        list="lab-holding-names"
                        value={row.name}
                        onChange={(e) => onUpdateTarget(row.id, { name: e.target.value })}
                        placeholder="종목명 또는 현금"
                        className="h-8 px-2.5 rounded-[8px] bg-[#FFF8E6] text-[12px] font-medium w-44 outline-none"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <input
                        type="number"
                        step="0.5"
                        value={row.targetWeight ?? ''}
                        onChange={(e) => onUpdateTarget(row.id, { targetWeight: e.target.value === '' ? null : Number(e.target.value) })}
                        className="h-8 w-20 px-2 text-right rounded-[8px] bg-[#FFF8E6] tabular-nums outline-none"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <input
                        type="number"
                        step="any"
                        disabled={isCash}
                        value={isCash ? '' : (row.targetPrice ?? '')}
                        onChange={(e) => onUpdateTarget(row.id, { targetPrice: e.target.value === '' ? null : Number(e.target.value) })}
                        placeholder={isCash ? '-' : '목표가'}
                        className="h-8 w-24 px-2 text-right rounded-[8px] bg-[#FFF8E6] disabled:bg-[#F2F4F6] tabular-nums outline-none"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums">{currentPct == null ? '-' : `${currentPct.toFixed(1)}%`}</td>
                    <td className={`py-2 px-2.5 text-right tabular-nums font-semibold ${
                      diffPp == null ? 'text-[#858E9A]' : diffPp > 0 ? 'text-[#C93945]' : diffPp < 0 ? 'text-[#0059B9]' : ''
                    }`}>
                      {diffPp == null ? '-' : `${diffPp > 0 ? '+' : ''}${diffPp.toFixed(1)}%p`}
                    </td>
                    <td className="py-2 px-2.5">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badgeTone}`}>{msg}</span>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button type="button" onClick={() => onDeleteTarget(row.id)} className="p-1 text-[#858E9A] hover:text-[#C93945] cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <datalist id="lab-holding-names">
            {computed.holdings.map((h) => (
              <option key={h.key} value={h.name} />
            ))}
            <option value="현금" />
          </datalist>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#ECEEF2] text-[12px]">
          <div className="p-3 rounded-[12px] bg-[#F7F8FA]">
            <p className="text-[#858E9A]">목표 비중 합</p>
            <p className="text-[16px] font-bold tabular-nums mt-0.5">{computed.targetSumPct.toFixed(1)}%</p>
          </div>
          <div className="p-3 rounded-[12px] bg-[#F7F8FA]">
            <p className="text-[#858E9A]">현재 비중 합 (표 기준)</p>
            <p className="text-[16px] font-bold tabular-nums mt-0.5">{sumCurrentPct.toFixed(1)}%</p>
          </div>
          <div className="p-3 rounded-[12px] bg-[#F7F8FA] flex flex-col justify-between">
            <p className="text-[#858E9A]">검증 결과</p>
            <div className="mt-1"><SignalBadge signal={sumStatus} /></div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#F7F8FA]">
            <p className="text-[#858E9A]">목표 미입력 보유 종목</p>
            <p className="text-[16px] font-bold tabular-nums mt-0.5">{computed.missingTargetHoldingsCount}개</p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

/* ============================================================================
   12. 월별평가 (Monthly Valuation History)
============================================================================ */
export function MonthlySection({
  state,
  computed,
  hideAmounts,
  onUpdateMonthly,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onUpdateMonthly: (month: string, patch: { totalAsset?: number | null; stockEval?: number | null }) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const visibleRows = useMemo(() => {
    if (showAll) return computed.computedMonthly;
    return computed.computedMonthly.filter(
      (m) => m.ym >= '2025-11' && m.ym <= '2027-06'
    );
  }, [computed.computedMonthly, showAll]);

  const chartData = useMemo(
    () =>
      computed.computedMonthly
        .filter((m) => m.returnIndex != null)
        .map((m) => ({
          ym: m.ym.slice(2),
          수익률지수: Number((m.returnIndex ?? 1).toFixed(3)),
          Drawdown: Number(((m.drawdown ?? 0) * 100).toFixed(1)),
        })),
    [computed.computedMonthly]
  );

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <SectionCard
        title="수익률 지수 & Drawdown 추이"
        subtitle="수익률 지수(시작=1.000) 기준 · 자금 입출금 왜곡 제거"
      >
        <div className="h-[240px] w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center bg-[#F7F8FA] rounded-[16px] text-sm text-[#858E9A]">
              월별 스냅샷 데이터가 없습니다.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" />
                <XAxis dataKey="ym" tick={{ fontSize: 11, fill: '#4E5968' }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#3182F6' }} domain={['auto', 'auto']} />
                <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fontSize: 11, fill: '#C93945' }} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="left" type="monotone" dataKey="수익률지수" stroke="#3182F6" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line yAxisId="right" type="monotone" dataKey="Drawdown" stroke="#F04452" strokeWidth={1.8} strokeDasharray="4 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="월별 평가액 기록 (2023-05 ~ 2031-04)"
        subtitle="실제 엑셀 KOSPI 월말 종가 내장 · 총 자산 / 주식 평가 칸을 직접 수정해 테스트할 수 있습니다"
        right={
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="h-8 px-3 rounded-full bg-[#F7F8FA] text-[12px] font-medium text-[#181C23] cursor-pointer"
          >
            {showAll ? '최근 기간만 보기' : `전체 ${state.monthly.length}개월 보기`}
          </button>
        }
      >
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full min-w-[960px] text-[12px] border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[8px]">월말 날짜</th>
                <th className="py-2.5 px-2 text-right">총 자산 (수정)</th>
                <th className="py-2.5 px-2 text-right">순입금 (누적)</th>
                <th className="py-2.5 px-2 text-right">누적 수익률</th>
                <th className="py-2.5 px-2 text-right">Drawdown</th>
                <th className="py-2.5 px-2 text-right">KOSPI</th>
                <th className="py-2.5 px-2 text-right">KOSPI 환산</th>
                <th className="py-2.5 px-2 text-right">월간 수익률</th>
                <th className="py-2.5 px-2 text-right">수익률 지수</th>
                <th className="py-2.5 px-3 text-right rounded-tr-[8px]">주식 평가 (VA용)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {visibleRows.map((m) => (
                <tr key={m.month} className="hover:bg-[#F7F8FA]">
                  <td className="py-2 px-3 font-mono-num text-[#4E5968]">{m.month}</td>
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      placeholder="-"
                      value={m.totalAsset ?? ''}
                      onChange={(e) =>
                        onUpdateMonthly(m.month, {
                          totalAsset: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-28 h-7 px-2 text-right rounded-[6px] bg-[#FFF8E6] tabular-nums outline-none"
                    />
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">{mask(fmtWon(m.netDeposit))}</td>
                  <td className={`py-2 px-2 text-right tabular-nums font-semibold ${
                    m.cumReturn == null ? 'text-[#858E9A]' : m.cumReturn >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                  }`}>
                    {m.cumReturn == null ? '-' : fmtPct(m.cumReturn, 1)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-[#0059B9]">
                    {m.drawdown == null ? '-' : fmtPct(m.drawdown, 1, false)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-[#4E5968]">
                    {m.kospi != null ? m.kospi.toLocaleString('ko-KR', { minimumFractionDigits: 2 }) : '-'}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-[#858E9A]">
                    {m.kospiDca != null ? mask(fmtWon(m.kospiDca)) : '-'}
                  </td>
                  <td className={`py-2 px-2 text-right tabular-nums ${
                    m.monthlyReturn == null ? 'text-[#858E9A]' : m.monthlyReturn >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
                  }`}>
                    {m.monthlyReturn == null ? '-' : fmtPct(m.monthlyReturn, 1)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums font-semibold">
                    {m.returnIndex != null ? m.returnIndex.toFixed(3) : '-'}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      placeholder="-"
                      value={m.stockEval ?? ''}
                      onChange={(e) =>
                        onUpdateMonthly(m.month, {
                          stockEval: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-28 h-7 px-2 text-right rounded-[6px] bg-[#F7F8FA] tabular-nums outline-none"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
