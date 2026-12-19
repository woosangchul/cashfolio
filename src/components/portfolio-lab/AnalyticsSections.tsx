'use client';

import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import {
  BENCHMARK_OPTIONS,
  STRATEGIES,
  type BenchmarkKey,
  type LabState,
  type StrategyType,
} from './types';
import type { LabComputed } from './calculations';
import { CHART_COLORS, KpiCard, SectionCard, SignalBadge, fmtPct, fmtWon } from './ui';
import { formatCompactKRW } from '@/lib/format';

/* ============================================================================
   4. 전략관리 (Strategy)
============================================================================ */
export function StrategySection({
  state,
  computed,
  hideAmounts,
  onChangeStrategy,
  onNavigate,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onChangeStrategy: (s: StrategyType) => void;
  onNavigate: (tab: any) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);
  const vaTargetCum = state.settings.dcaAmount * computed.buyCount;
  const vaDiff = vaTargetCum - computed.totalBuyKrw;

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard label="선택 전략" value={state.settings.strategy} sub={`매수 주기 ${state.settings.dcaCycleMonths}개월`} />
        <KpiCard label="매수 금액 (회당)" value={mask(formatCompactKRW(state.settings.dcaAmount))} sub={mask(fmtWon(state.settings.dcaAmount))} />
        <KpiCard
          label="다음 매수일"
          value={computed.nextBuyDate || '첫 매수 후 표시'}
          sub={computed.buyDDay == null ? '—' : computed.buyDDay >= 0 ? `D-${computed.buyDDay}` : `D+${-computed.buyDDay} (지남)`}
        />
        <KpiCard
          label="이번 달 매수 여부"
          value={!computed.lastBuyDate ? '미시작' : computed.boughtThisMonth ? '완료' : '미완료'}
          sub={computed.lastBuyDate ? `마지막 ${computed.lastBuyDate}` : '거래 입력 필요'}
          tone={computed.boughtThisMonth ? 'green' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard title="5대 투자 전략 전환" subtitle="전략을 바꿔도 과거 거래·보유 데이터는 그대로 유지되며 리밸런싱 목표 비중만 자동 재계산됩니다." className="lg:col-span-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STRATEGIES.map((st) => {
              const active = state.settings.strategy === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onChangeStrategy(st.id)}
                  className={`text-left p-4 rounded-[18px] border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#E8F3FF] border-[#3182F6] ring-1 ring-[#3182F6]'
                      : 'bg-[#F7F8FA] border-transparent hover:border-[#D1D6DB]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[14px] font-bold ${active ? 'text-[#0059B9]' : 'text-[#181C23]'}`}>
                      {st.label}
                    </span>
                    {active && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0059B9] text-white text-[11px] font-semibold">
                        <Check className="w-3 h-3" /> 사용 중
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] font-medium text-[#4E5968] mt-1">{st.shortDesc}</p>
                  <p className="text-[11px] text-[#858E9A] mt-1.5 leading-relaxed">{st.detail}</p>
                </button>
              );
            })}
          </div>
        </SectionCard>

        <div className="lg:col-span-4 flex flex-col gap-4">
          <SectionCard title="누적 매수 현황" subtitle="거래내역 '매수' 기준">
            <div className="space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[#4E5968]">누적 매수 횟수</span>
                <span className="font-bold text-[#181C23] tabular-nums">{computed.buyCount}회</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[#4E5968]">누적 매수 금액</span>
                <span className="font-bold text-[#181C23] tabular-nums">{mask(fmtWon(computed.totalBuyKrw))}</span>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="VA 모드 보조" subtitle="점증평가 누적 기준">
            <div className="space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[#4E5968]">VA 목표 가치 (누적)</span>
                <span className="font-bold tabular-nums">{mask(fmtWon(vaTargetCum))}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[#4E5968]">목표 대비 차이</span>
                <span className={`font-bold tabular-nums ${vaDiff >= 0 ? 'text-[#0059B9]' : 'text-[#C93945]'}`}>
                  {mask(fmtWon(vaDiff, true))}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="w-full h-10 rounded-[12px] bg-[#F2F4F6] hover:bg-[#E5E8EB] text-[12px] font-semibold text-[#181C23] cursor-pointer"
              >
                적립캘린더 VA 열 열기 →
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   5. 성과분석 (Performance)
============================================================================ */
export function PerformanceSection({
  state,
  computed,
  hideAmounts,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
}) {
  const [showCf, setShowCf] = useState(false);
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const sharpeGrade =
    computed.sharpe == null
      ? '단기·해석 신중'
      : computed.sharpe > 2
        ? '매우 우수'
        : computed.sharpe > 1
          ? '우수'
          : computed.sharpe > 0
            ? '보통'
            : '미달';

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard
          label="누적 수익률 (단순)"
          value={fmtPct(computed.cumReturn)}
          sub="(총자산 - 순입금) / 순입금"
          tone={computed.cumReturn >= 0 ? 'up' : 'down'}
        />
        <KpiCard
          label="평가 수익률 (원가 대비)"
          value={fmtPct(computed.evalReturn)}
          sub="자금 입출 무관 · 보유종목 기준"
          tone={computed.evalReturn >= 0 ? 'up' : 'down'}
        />
        <KpiCard
          label="TWR (시간가중)"
          value={fmtPct(computed.twr)}
          sub="월별평가 수익률 지수 체인"
          tone={computed.twr >= 0 ? 'up' : 'down'}
        />
        <KpiCard
          label="XIRR (금액가중·연환산)"
          value={computed.xirr == null ? '기간 부족' : fmtPct(computed.xirr)}
          sub={computed.elapsedDays < 30 ? '30일 미만 미계산' : computed.elapsedDays < 365 ? '1년 미만 과장 주의' : '정상 연환산'}
          tone={computed.xirr == null ? 'default' : computed.xirr >= 0 ? 'up' : 'down'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5">
        <SectionCard title="CAGR (연평균 성장률)" subtitle="다년 복리 수익률">
          <div className="space-y-2.5 text-[13px]">
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">시작 날짜</span>
              <span className="font-mono-num font-semibold">{computed.startDate}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">오늘 날짜</span>
              <span className="font-mono-num font-semibold">{computed.todayStr}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">경과 일수</span>
              <span className="font-semibold tabular-nums">{computed.elapsedDays.toLocaleString('ko-KR')}일</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[#4E5968]">CAGR</span>
              <span className="font-bold text-[#181C23] tabular-nums">
                {computed.cagr == null ? (computed.elapsedDays <= 30 ? '기간 부족' : '단기·연환산 보류') : fmtPct(computed.cagr)}
              </span>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="벤치마크 비교 & Alpha" subtitle={`선택 BM: ${state.settings.benchmark}`}>
          <div className="space-y-2.5 text-[13px]">
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">BM 현재가</span>
              <span className="font-semibold tabular-nums">
                {computed.selectedBm ? computed.selectedBm.current.toLocaleString('ko-KR', { minimumFractionDigits: 2 }) : '-'}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">BM 시작가</span>
              <span className="font-semibold tabular-nums">
                {computed.selectedBm ? computed.selectedBm.start.toLocaleString('ko-KR', { minimumFractionDigits: 2 }) : '-'}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">BM 수익률</span>
              <span className="font-semibold tabular-nums">{computed.bmReturn == null ? '데이터 없음' : fmtPct(computed.bmReturn)}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[#4E5968]">Alpha (초과 수익)</span>
              <span className={`font-bold tabular-nums ${computed.alpha == null ? '' : computed.alpha >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'}`}>
                {computed.alpha == null ? '데이터 없음' : fmtPct(computed.alpha)}
              </span>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Sharpe Ratio" subtitle="위험 대비 초과수익률">
          <div className="space-y-2.5 text-[13px]">
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">연환산 수익률 (TWR)</span>
              <span className="font-semibold tabular-nums">{fmtPct(computed.annualizedTwr)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">무위험 금리</span>
              <span className="font-semibold tabular-nums">{state.settings.riskFreePct.toFixed(1)}%</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F2F4F6]">
              <span className="text-[#4E5968]">연 변동성 (표준편차×√12)</span>
              <span className="font-semibold tabular-nums">
                {computed.annualVol == null ? '월별 3개월 미만' : `${(computed.annualVol * 100).toFixed(1)}%`}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[#4E5968]">Sharpe Ratio</span>
              <span className="font-bold tabular-nums">
                {computed.sharpe == null ? '계산 보류' : computed.sharpe.toFixed(2)}{' '}
                <span className="text-[11px] font-medium text-[#858E9A]">({sharpeGrade})</span>
              </span>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="XIRR 계산 자료 (현금흐름)"
        subtitle="입금(-), 출금(+), 오늘 총자산(+) 기준 자동 생성"
        right={
          <button
            type="button"
            onClick={() => setShowCf((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F7F8FA] text-[12px] font-medium text-[#181C23] cursor-pointer"
          >
            {showCf ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showCf ? '접기' : `현금흐름 ${computed.cashflows.length}건 보기`}
          </button>
        }
      >
        {showCf && (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="bg-[#1E3A5E] text-white text-left">
                  <th className="py-2 px-3 rounded-tl-[8px]">날짜</th>
                  <th className="py-2 px-3 text-right rounded-tr-[8px]">금액 (원)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2]">
                {computed.cashflows.map((cf, i) => (
                  <tr key={i} className={i === computed.cashflows.length - 1 ? 'bg-[#E8F3FF] font-semibold' : ''}>
                    <td className="py-2 px-3 font-mono-num">{cf.date} {i === computed.cashflows.length - 1 ? '(평가 종료)' : ''}</td>
                    <td className={`py-2 px-3 text-right tabular-nums ${cf.amount >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'}`}>
                      {mask(fmtWon(cf.amount, true))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

/* ============================================================================
   6. 리스크관리 (Risk Management)
============================================================================ */
export function RiskSection({
  computed,
  hideAmounts,
}: {
  computed: LabComputed;
  hideAmounts: boolean;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const thesisChart = useMemo(
    () =>
      computed.thesisDist
        .filter((t) => t.pct > 0)
        .sort((a, b) => b.pct - a.pct)
        .map((t) => ({ name: t.name, 비중: Number(t.pct.toFixed(1)) })),
    [computed.thesisDist]
  );

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard
          label="Top 1 종목 비중"
          value={`${computed.top1Pct.toFixed(1)}%`}
          sub={computed.top1Holding?.name || '-'}
          badge={<SignalBadge signal={{ level: computed.risks.singleRisk.level, label: computed.risks.singleRisk.label }} />}
        />
        <KpiCard
          label="Top 5 합계 비중"
          value={`${computed.top5Pct.toFixed(1)}%`}
          sub="80% 이상이면 위험"
          badge={<SignalBadge signal={{ level: computed.risks.top5Risk.level, label: computed.risks.top5Risk.label }} />}
        />
        <KpiCard
          label="HHI 집중도 지수"
          value={computed.hhi.toFixed(4)}
          sub="<0.15 분산 양호 · >0.25 위험"
          badge={<SignalBadge signal={{ level: computed.risks.hhiRisk.level, label: computed.risks.hhiRisk.label }} />}
        />
        <KpiCard
          label="MDD (역대 최대낙폭)"
          value={fmtPct(computed.mdd, 1, false)}
          sub={`현재 DD ${fmtPct(computed.currentDrawdown, 1, false)} · 최고지수 ${computed.peakIndex.toFixed(3)}`}
          badge={<SignalBadge signal={{ level: computed.risks.mddRisk.level, label: computed.risks.mddRisk.label }} />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        <SectionCard title="Thesis 집중도" subtitle="동일 투자 논거 40%+ 노출 시 위험 신호" className="lg:col-span-7">
          <div className="h-[260px] w-full">
            {thesisChart.length === 0 ? (
              <div className="h-full flex items-center justify-center bg-[#F7F8FA] rounded-[16px] text-sm text-[#858E9A]">
                보유 종목 없음
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={thesisChart} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#4E5968' }} interval={0} angle={-18} textAnchor="end" />
                  <YAxis unit="%" tick={{ fontSize: 11, fill: '#4E5968' }} />
                  <Tooltip formatter={(v: number) => [`${v}%`, '비중']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                  <Bar dataKey="비중" radius={[6, 6, 0, 0]}>
                    {thesisChart.map((row, i) => (
                      <Cell key={i} fill={row.비중 > 40 ? '#F04452' : row.비중 > 30 ? '#F59E0B' : CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <p className="text-[12px] text-[#4E5968]">
            최대 thesis: <strong>{computed.maxThesis.name}</strong> ({computed.maxThesis.pct.toFixed(1)}%)
          </p>
        </SectionCard>

        <SectionCard title="위험 신호등 (5종)" subtitle="포트폴리오 리스크 체크리스트" className="lg:col-span-5">
          <ul className="space-y-2.5">
            {[
              { name: '단일 종목 25%+', s: computed.risks.singleRisk },
              { name: 'Top 5 합계 80%+', s: computed.risks.top5Risk },
              { name: 'HHI 0.25+', s: computed.risks.hhiRisk },
              { name: '최대 thesis 40%+', s: computed.risks.thesisRisk },
              { name: 'MDD -20% 이하', s: computed.risks.mddRisk },
            ].map((item) => (
              <li key={item.name} className="flex items-center justify-between p-3 rounded-[14px] bg-[#F7F8FA]">
                <span className="text-[13px] font-medium text-[#181C23]">{item.name}</span>
                <SignalBadge signal={item.s} />
              </li>
            ))}
          </ul>
          <div className="pt-2 border-t border-[#ECEEF2] grid grid-cols-2 gap-2 text-[12px]">
            <div className="p-2.5 rounded-[12px] bg-[#F7F8FA]">
              <p className="text-[#858E9A]">총 원금 (입금)</p>
              <p className="font-bold tabular-nums mt-0.5">{mask(fmtWon(computed.netDepositNow))}</p>
            </div>
            <div className="p-2.5 rounded-[12px] bg-[#F7F8FA]">
              <p className="text-[#858E9A]">현재 총자산</p>
              <p className="font-bold tabular-nums mt-0.5">{mask(fmtWon(computed.totalAsset))}</p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

/* ============================================================================
   7. 리밸런싱 (Rebalancing)
============================================================================ */
export function RebalancingSection({
  state,
  computed,
  hideAmounts,
  onUpdateLastRebalance,
  onChangeStrategy,
}: {
  state: LabState;
  computed: LabComputed;
  hideAmounts: boolean;
  onUpdateLastRebalance: (date: string) => void;
  onChangeStrategy: (s: StrategyType) => void;
}) {
  const mask = (s: string) => (hideAmounts ? '••••원' : s);

  const chartData = useMemo(
    () =>
      computed.rebalancingRows.map((r) => ({
        name: r.name,
        목표: r.targetPct != null ? Number(r.targetPct.toFixed(1)) : 0,
        현재: Number(r.currentPct.toFixed(1)),
      })),
    [computed.rebalancingRows]
  );

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard label="리밸런싱 주기" value={`${state.settings.rebalanceCycleMonths}개월`} sub={`임계값 ±${state.settings.fixedRatioThresholdPp}%p`} />
        <div className="bg-white rounded-[20px] p-4 md:p-5 border border-[#ECEEF2] flex flex-col justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#4E5968]">마지막 리밸런싱 (수정 가능)</span>
          <input
            type="date"
            value={state.settings.lastRebalanceDate}
            onChange={(e) => onUpdateLastRebalance(e.target.value)}
            className="h-9 px-2.5 rounded-[10px] bg-[#FFF8E6] text-[13px] font-mono-num font-semibold text-[#181C23] outline-none"
          />
        </div>
        <KpiCard
          label="다음 리밸런싱"
          value={computed.nextRebalanceDate || '-'}
          sub={computed.rebalanceDDay == null ? '-' : computed.rebalanceDDay >= 0 ? `D-${computed.rebalanceDDay}` : `D+${-computed.rebalanceDDay}`}
        />
        <div className="bg-white rounded-[20px] p-4 md:p-5 border border-[#ECEEF2] flex flex-col justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#4E5968]">현재 활성 전략</span>
          <select
            value={state.settings.strategy}
            onChange={(e) => onChangeStrategy(e.target.value as StrategyType)}
            className="h-9 px-2.5 rounded-[10px] bg-[#E8F3FF] text-[#0059B9] text-[13px] font-bold outline-none cursor-pointer"
          >
            {STRATEGIES.map((s) => (
              <option key={s.id} value={s.id}>{s.id}</option>
            ))}
          </select>
        </div>
      </div>

      <SectionCard
        title={`종목별 목표 vs 현재 비중 (${state.settings.strategy})`}
        subtitle={
          state.settings.strategy === '정률'
            ? `비중 기준: ${state.settings.fixedRatioBasis} · 정률투자 표 연동`
            : state.settings.strategy === '가치가중'
              ? '양수 기대수익률 종목 비례 가중'
              : state.settings.strategy === '동일비중'
                ? `보유 종목 ${computed.holdings.length}개 균등(1/N) 배분`
                : state.settings.strategy === '점증평가'
                  ? '종목 비중 현재 유지 · 이번 달 적립액은 적립캘린더 VA 열 참고'
                  : '매수 원가 비율 기준'
        }
      >
        <div className="h-[240px] w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center bg-[#F7F8FA] rounded-[16px] text-sm text-[#858E9A]">
              보유 종목 없음
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#4E5968' }} interval={0} angle={-15} textAnchor="end" />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#4E5968' }} />
                <Tooltip formatter={(v: number) => [`${v}%`, '']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="목표" fill="#CBD5E1" radius={[5, 5, 0, 0]} />
                <Bar dataKey="현재" fill="#3182F6" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[10px]">종목명</th>
                <th className="py-2.5 px-3 text-right">목표 비중</th>
                <th className="py-2.5 px-3 text-right">현재 비중</th>
                <th className="py-2.5 px-3 text-right">차이</th>
                <th className="py-2.5 px-3 rounded-tr-[10px]">목표 대비 차이</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {computed.rebalancingRows.map((r) => (
                <tr key={r.key} className="hover:bg-[#F7F8FA]">
                  <td className="py-2.5 px-3 font-semibold text-[#181C23]">{r.name}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{r.targetPct != null ? `${r.targetPct.toFixed(1)}%` : '-'}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{r.currentPct.toFixed(1)}%</td>
                  <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${
                    r.diffPp == null ? 'text-[#858E9A]' : r.diffPp > 0 ? 'text-[#C93945]' : r.diffPp < 0 ? 'text-[#0059B9]' : ''
                  }`}>
                    {r.diffPp == null ? '-' : `${r.diffPp > 0 ? '+' : ''}${r.diffPp.toFixed(1)}%p`}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        r.status === 'over'
                          ? 'bg-[#FFF0F1] text-[#C93945]'
                          : r.status === 'under'
                            ? 'bg-[#E8F3FF] text-[#0059B9]'
                            : r.status === 'ok'
                              ? 'bg-[#E8FAF2] text-[#027E4D]'
                              : 'bg-[#F2F4F6] text-[#858E9A]'
                      }`}
                    >
                      {hideAmounts && r.status !== 'ok' && r.status !== 'empty'
                        ? r.status === 'over'
                          ? '목표 초과'
                          : '목표 미만'
                        : r.actionLabel}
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
   8. 벤치마크비교 (Benchmark Comparison)
============================================================================ */
export function BenchmarkSection({
  state,
  computed,
  onChangeBm,
}: {
  state: LabState;
  computed: LabComputed;
  onChangeBm: (slot: 'bm1' | 'bm2' | 'bm3', key: BenchmarkKey) => void;
}) {
  const bm1Ret = computed.getBmReturn(state.settings.benchmark);
  const bm2Ret = computed.getBmReturn(state.bm2);
  const bm3Ret = computed.getBmReturn(state.bm3);

  const overlayData = useMemo(() => {
    const validMonths = computed.computedMonthly.filter((m) => m.totalAsset != null);
    if (validMonths.length === 0) return [];
    const baseIdx = validMonths[0].returnIndex ?? 1;
    const findBm = (key: BenchmarkKey) => state.benchmarks.find((b) => b.key === key);
    const bm1 = findBm(state.settings.benchmark);
    const bm2 = findBm(state.bm2);
    const bm3 = findBm(state.bm3);
    const firstYm = validMonths[0].ym;
    const bm1Base = bm1?.monthlyHistory?.[firstYm];
    const bm2Base = bm2?.monthlyHistory?.[firstYm];
    const bm3Base = bm3?.monthlyHistory?.[firstYm];

    return validMonths.map((m) => {
      const myRet = m.returnIndex != null ? ((m.returnIndex / baseIdx) - 1) * 100 : 0;
      const b1Val = bm1?.monthlyHistory?.[m.ym];
      const b2Val = bm2?.monthlyHistory?.[m.ym];
      const b3Val = bm3?.monthlyHistory?.[m.ym];
      return {
        ym: m.ym.slice(2),
        내포트폴리오: Number(myRet.toFixed(1)),
        ...(state.settings.benchmark !== '없음' && b1Val && bm1Base
          ? { [state.settings.benchmark]: Number((((b1Val / bm1Base) - 1) * 100).toFixed(1)) }
          : {}),
        ...(state.bm2 !== '없음' && b2Val && bm2Base
          ? { [state.bm2]: Number((((b2Val / bm2Base) - 1) * 100).toFixed(1)) }
          : {}),
        ...(state.bm3 !== '없음' && b3Val && bm3Base
          ? { [state.bm3]: Number((((b3Val / bm3Base) - 1) * 100).toFixed(1)) }
          : {}),
      };
    });
  }, [computed.computedMonthly, state.benchmarks, state.settings.benchmark, state.bm2, state.bm3]);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
        {([
          ['bm1', '벤치마크 1 (설정 동기화)', state.settings.benchmark, bm1Ret],
          ['bm2', '벤치마크 2', state.bm2, bm2Ret],
          ['bm3', '벤치마크 3', state.bm3, bm3Ret],
        ] as const).map(([slot, label, val, ret]) => (
          <div key={slot} className="bg-white rounded-[20px] p-4 border border-[#ECEEF2] flex flex-col gap-2">
            <span className="text-[12px] font-semibold text-[#4E5968]">{label}</span>
            <select
              value={val}
              onChange={(e) => onChangeBm(slot, e.target.value as BenchmarkKey)}
              className="h-9 px-3 rounded-[10px] bg-[#FFF8E6] text-[13px] font-semibold outline-none cursor-pointer"
            >
              {BENCHMARK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <div className="flex items-center justify-between text-[12px] pt-1">
              <span className="text-[#858E9A]">수익률 {ret == null ? '-' : fmtPct(ret, 1)}</span>
              <span className={`font-semibold tabular-nums ${
                ret == null ? 'text-[#858E9A]' : computed.twr - ret >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'
              }`}>
                Alpha {ret == null ? '-' : fmtPct(computed.twr - ret, 1)}
              </span>
            </div>
          </div>
        ))}
      </div>

      <SectionCard title="누적 수익률 오버레이 비교 (%)" subtitle="시작 월 = 0% 기준 상대 성과">
        {overlayData.length === 0 ? (
          <div className="h-[280px] flex items-center justify-center bg-[#F7F8FA] rounded-[16px] text-sm text-[#858E9A]">
            월별평가 기록이 없습니다.
          </div>
        ) : (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overlayData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" />
                <XAxis dataKey="ym" tick={{ fontSize: 11, fill: '#4E5968' }} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#4E5968' }} width={46} />
                <Tooltip formatter={(v: number) => [`${v}%`, '']} contentStyle={{ borderRadius: 12, border: '1px solid #ECEEF2', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="내포트폴리오" stroke="#181C23" strokeWidth={2.5} dot={{ r: 3 }} />
                {state.settings.benchmark !== '없음' && (
                  <Line type="monotone" dataKey={state.settings.benchmark} stroke="#3182F6" strokeWidth={2} dot={false} />
                )}
                {state.bm2 !== '없음' && state.bm2 !== state.settings.benchmark && (
                  <Line type="monotone" dataKey={state.bm2} stroke="#F04452" strokeWidth={1.8} strokeDasharray="4 4" dot={false} />
                )}
                {state.bm3 !== '없음' && state.bm3 !== state.settings.benchmark && state.bm3 !== state.bm2 && (
                  <Line type="monotone" dataKey={state.bm3} stroke="#027E4D" strokeWidth={1.8} strokeDasharray="2 3" dot={false} />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
