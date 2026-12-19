'use client';

import { useState } from 'react';
import { RefreshCw, Search, BookOpen, ShieldAlert, Cpu, HelpCircle } from 'lucide-react';
import {
  BENCHMARK_OPTIONS,
  STRATEGIES,
  THESIS_LIST,
  type BenchmarkKey,
  type LabSettings,
  type LabState,
  type StrategyType,
} from './types';
import { isKoreanTicker, type LabComputed } from './calculations';
import { SectionCard, fmtPct } from './ui';

/* ============================================================================
   13. 설정 (Settings)
============================================================================ */
export function SettingsSection({
  state,
  computed,
  onUpdateSettings,
}: {
  state: LabState;
  computed: LabComputed;
  onUpdateSettings: (patch: Partial<LabSettings>) => void;
}) {
  const s = state.settings;
  const fieldCls = 'h-10 px-3 rounded-[10px] bg-[#FFF8E6] text-[13px] font-medium text-[#181C23] outline-none focus:ring-2 focus:ring-[#3182F6]';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
      <SectionCard title="기본 정보" subtitle="이름 · 시작일 · 기본 통화">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px] text-[#4E5968]">
          <label className="flex flex-col gap-1">
            사용자 이름
            <input value={s.userName} onChange={(e) => onUpdateSettings({ userName: e.target.value })} placeholder="본인 이름 입력" className={fieldCls} />
          </label>
          <label className="flex flex-col gap-1">
            기본 통화
            <select value={s.baseCurrency} onChange={(e) => onUpdateSettings({ baseCurrency: e.target.value as any })} className={fieldCls}>
              {['KRW', 'USD', 'EUR', 'JPY'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            시작 날짜 (직접 지정 · 선택)
            <input type="date" value={s.manualStartDate} onChange={(e) => onUpdateSettings({ manualStartDate: e.target.value })} className={fieldCls} />
          </label>
          <div className="flex flex-col gap-1">
            적용 시작 날짜 (자동)
            <div className="h-10 px-3 rounded-[10px] bg-[#F7F8FA] flex items-center font-mono-num text-[13px] font-semibold text-[#181C23]">
              {computed.startDate}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="전략 선택" subtitle="변경 즉시 리밸런싱 · 대시보드 재계산">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px] text-[#4E5968]">
          <label className="flex flex-col gap-1">
            선택 전략
            <select value={s.strategy} onChange={(e) => onUpdateSettings({ strategy: e.target.value as StrategyType })} className={fieldCls}>
              {STRATEGIES.map((st) => (
                <option key={st.id} value={st.id}>{st.id}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            벤치마크
            <select value={s.benchmark} onChange={(e) => onUpdateSettings({ benchmark: e.target.value as BenchmarkKey })} className={fieldCls}>
              {BENCHMARK_OPTIONS.map((bm) => (
                <option key={bm} value={bm}>{bm}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            DCA 매수 주기 (개월)
            <select value={s.dcaCycleMonths} onChange={(e) => onUpdateSettings({ dcaCycleMonths: Number(e.target.value) as 1 | 3 | 6 | 12 })} className={fieldCls}>
              {[1, 3, 6, 12].map((m) => (
                <option key={m} value={m}>{m}개월</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            DCA 매수 금액 (원)
            <input type="number" value={s.dcaAmount} onChange={(e) => onUpdateSettings({ dcaAmount: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
        </div>
      </SectionCard>

      <SectionCard title="세금 · 수수료" subtitle="거래내역 수수료·세금 자동 계산 기준">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12px] text-[#4E5968]">
          <label className="flex flex-col gap-1">
            국내 수수료율 (%)
            <input type="number" step="0.001" value={s.krFeePct} onChange={(e) => onUpdateSettings({ krFeePct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            국내 거래세율 (%·매도)
            <input type="number" step="0.01" value={s.krTaxPct} onChange={(e) => onUpdateSettings({ krTaxPct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            국내 배당세율 (%)
            <input type="number" step="0.1" value={s.krDivTaxPct} onChange={(e) => onUpdateSettings({ krDivTaxPct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            해외 수수료율 (%)
            <input type="number" step="0.01" value={s.usFeePct} onChange={(e) => onUpdateSettings({ usFeePct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            해외 배당원천징수 (%)
            <input type="number" step="0.5" value={s.usDivTaxPct} onChange={(e) => onUpdateSettings({ usDivTaxPct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
        </div>
      </SectionCard>

      <SectionCard title="분석 & 환율 (USD/KRW)" subtitle="Sharpe · 리밸런싱 · 수동 환율 덮어쓰기">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12px] text-[#4E5968]">
          <label className="flex flex-col gap-1">
            무위험 금리 (%)
            <input type="number" step="0.1" value={s.riskFreePct} onChange={(e) => onUpdateSettings({ riskFreePct: Number(e.target.value) || 0 })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            리밸런싱 주기 (개월)
            <input type="number" min={1} value={s.rebalanceCycleMonths} onChange={(e) => onUpdateSettings({ rebalanceCycleMonths: Math.max(1, Number(e.target.value) || 1) })} className={`${fieldCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            정률 임계값 (%p)
            <input type="number" min={1} value={s.fixedRatioThresholdPp} onChange={(e) => onUpdateSettings({ fixedRatioThresholdPp: Math.max(1, Number(e.target.value) || 5) })} className={`${fieldCls} tabular-nums`} />
          </label>
          <div className="flex flex-col gap-1">
            자동 환율 (USD/KRW)
            <div className="h-10 px-3 rounded-[10px] bg-[#F7F8FA] flex items-center tabular-nums font-semibold text-[#181C23]">
              {s.autoFx.toLocaleString('ko-KR', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            환율 수동 덮어쓰기
            <input type="number" step="0.1" placeholder="예: 1380" value={s.manualFx} onChange={(e) => onUpdateSettings({ manualFx: e.target.value })} className={`${fieldCls} tabular-nums`} />
          </label>
          <div className="flex flex-col gap-1">
            적용 환율
            <div className="h-10 px-3 rounded-[10px] bg-[#E8F3FF] text-[#0059B9] flex items-center tabular-nums font-bold">
              {computed.fx.toLocaleString('ko-KR', { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Thesis 목록 (참조)" subtitle="추천 9개 + 자유입력 가능" className="lg:col-span-2">
        <div className="flex flex-wrap gap-2">
          {THESIS_LIST.map((t, i) => (
            <span key={t} className="px-3 py-1.5 rounded-full bg-[#F7F8FA] text-[12px] font-medium text-[#181C23]">
              {i + 1}. {t}
            </span>
          ))}
        </div>
        <div className="pt-3 border-t border-[#ECEEF2] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#858E9A]">
          <span>통화 처리 룰: `.KS · .KQ · 6자리 숫자 · KRX:` → KRW / 그 외 Ticker → USD×적용환율</span>
          <span>도구 버전 v{s.version} (최신 v{s.latestVersion})</span>
        </div>
      </SectionCard>
    </div>
  );
}

/* ============================================================================
   14. 시세보강 (Price Enrichment & Benchmarks)
============================================================================ */
export function QuotesSection({
  state,
  computed,
  onUpdateQuote,
  onUpdateBenchmark,
  onTouchRefresh,
}: {
  state: LabState;
  computed: LabComputed;
  onUpdateQuote: (ticker: string, patch: { price?: number; marketCapEok?: number | null }) => void;
  onUpdateBenchmark: (key: string, patch: { current?: number; start?: number }) => void;
  onTouchRefresh: () => void;
}) {
  // 거래내역에 등장한 모든 고유 종목 수집
  const tickers = Array.from(
    new Map(
      state.txs
        .filter((t) => (t.type === '매수' || t.type === '매도') && t.ticker.trim())
        .map((t) => [t.ticker.trim().toUpperCase(), { ticker: t.ticker.trim().toUpperCase(), name: t.name.trim() }])
    ).values()
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
      <SectionCard
        title="종목 시세 보강 (직접 수정 테스트)"
        subtitle={`마지막 갱신: ${state.settings.lastAutoUpdate || '없음'} · 가격을 바꾸면 대시보드·리밸런싱·리스크가 즉시 바뀝니다`}
        className="lg:col-span-7"
        right={
          <button
            type="button"
            onClick={onTouchRefresh}
            className="h-9 px-3 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 갱신시각 업데이트
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-3 rounded-tl-[8px]">종목명</th>
                <th className="py-2.5 px-2.5">Ticker</th>
                <th className="py-2.5 px-2.5 text-right">현재가 (통화·수정)</th>
                <th className="py-2.5 px-3 text-right rounded-tr-[8px]">시총 (억·참조)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {tickers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#858E9A]">거래내역에 종목이 없습니다.</td>
                </tr>
              ) : (
                tickers.map(({ ticker, name }) => {
                  const q = state.quotes[ticker];
                  const isKR = isKoreanTicker(ticker);
                  return (
                    <tr key={ticker} className="hover:bg-[#F7F8FA]">
                      <td className="py-2 px-3 font-semibold text-[#181C23]">{name}</td>
                      <td className="py-2 px-2.5 font-mono-num text-[#4E5968]">
                        {ticker} <span className="text-[10px] text-[#858E9A]">({isKR ? 'KRW' : 'USD'})</span>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <input
                          type="number"
                          step="any"
                          value={q?.price ?? ''}
                          onChange={(e) => onUpdateQuote(ticker, { price: Number(e.target.value) || 0 })}
                          className="w-28 h-8 px-2 text-right rounded-[8px] bg-[#FFF8E6] tabular-nums font-semibold outline-none"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          placeholder="-"
                          value={q?.marketCapEok ?? ''}
                          onChange={(e) =>
                            onUpdateQuote(ticker, {
                              marketCapEok: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-28 h-8 px-2 text-right rounded-[8px] bg-[#F7F8FA] tabular-nums outline-none"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-[#858E9A]">
          적용 환율: <strong>{computed.fx.toLocaleString('ko-KR', { minimumFractionDigits: 2 })}원/USD</strong>
        </p>
      </SectionCard>

      <SectionCard title="벤치마크 시세 & 심볼" subtitle="엑셀 시세보강 시트 내장 기준값" className="lg:col-span-5">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="bg-[#1E3A5E] text-white text-left">
                <th className="py-2.5 px-2.5 rounded-tl-[8px]">벤치마크</th>
                <th className="py-2.5 px-2 text-right">현재</th>
                <th className="py-2.5 px-2 text-right">시작</th>
                <th className="py-2.5 px-2.5 text-right rounded-tr-[8px]">수익률</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {state.benchmarks.map((bm) => {
                const ret = bm.start > 0 ? (bm.current - bm.start) / bm.start : 0;
                return (
                  <tr key={bm.key} className="hover:bg-[#F7F8FA]">
                    <td className="py-2 px-2.5">
                      <p className="font-semibold text-[#181C23]">{bm.key}</p>
                      <p className="text-[10px] font-mono-num text-[#858E9A]">{bm.symbol}</p>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={bm.current}
                        onChange={(e) => onUpdateBenchmark(bm.key, { current: Number(e.target.value) || 0 })}
                        className="w-20 h-7 px-1.5 text-right rounded-[6px] bg-[#FFF8E6] tabular-nums outline-none"
                      />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={bm.start}
                        onChange={(e) => onUpdateBenchmark(bm.key, { start: Number(e.target.value) || 0 })}
                        className="w-20 h-7 px-1.5 text-right rounded-[6px] bg-[#F7F8FA] tabular-nums outline-none"
                      />
                    </td>
                    <td className={`py-2 px-2.5 text-right tabular-nums font-semibold ${ret >= 0 ? 'text-[#C93945]' : 'text-[#0059B9]'}`}>
                      {fmtPct(ret, 1)}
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
   15. 가이드 (Guide)
============================================================================ */
const GUIDE_SECTIONS = [
  {
    icon: BookOpen,
    title: '1. 데이터 정책 & 시작 가이드',
    items: [
      ['프로토타입 안내', '현재 화면은 DB 테이블을 만들기 전 UI/UX 테스트용으로, 브라우저 메모리에서만 동작합니다.'],
      ['이동평균 평단', '증권사 앱과 동일한 방식입니다. 매도 시 평단은 유지되며, 전량 매도 후 재매수하면 새로 계산됩니다.'],
      ['해외(미국) 주식', '단가는 달러($)로 입력하고, 실제 원화총액(L열)을 입력하면 환율 오차 없이 현금 잔고가 정확합니다.'],
    ],
  },
  {
    icon: Cpu,
    title: '2. 핵심 지표 용어 사전',
    items: [
      ['TWR (시간가중수익률)', '월간 구간 수익률을 이어 붙인 값으로, 자금 입출금 영향을 제거한 순수 운용 성적입니다.'],
      ['XIRR (내부수익률)', '현금흐름 시점을 반영한 실제 투자자 연환산 수익률입니다. 30일 미만은 계산하지 않습니다.'],
      ['CAGR (연평균 성장률)', '다년 누적 수익률을 연 단위로 환산한 복리 성장률입니다.'],
      ['MDD (최대낙폭)', '수익률 지수 기준 고점 대비 최대 하락 폭입니다 (입금액 기준 아님).'],
      ['HHI (집중도 지수)', '각 종목 비중 제곱의 합(0~1). 0.15 미만 분산 양호, 0.25 초과 집중 위험.'],
      ['Sharpe Ratio', '위험조정수익률. (연환산 수익률 - 무위험 금리) / 연 변동성. 1 이상 우수.'],
      ['Alpha (초과 수익)', '내 수익률 − 벤치마크 수익률. 양수면 시장을 상회한 성과.'],
      ['FIRE 4% 룰', '연 지출 × 25배 자산 도달 시 매년 4% 인출로 30년 이상 자산 유지 가능 가정.'],
    ],
  },
  {
    icon: HelpCircle,
    title: '3. v2.4 주요 기능 & FAQ',
    items: [
      ['정률투자 비중 기준', "'총자산 (현금 포함)' 선택 시 종목 매도로 현금이 늘어도 남은 종목 비중이 왜곡되지 않습니다."],
      ['현금 행 관리', "정률투자 표 종목명에 '현금'을 적으면 현금 목표 비중까지 합계 100% 안에서 관리할 수 있습니다."],
      ['액면분할 입력법', "매수 행 추가: 수량 = 보유수량 × (배수−1), 단가 = 0, 메모 = '분할' → 평단이 자동 조정됩니다."],
      ['미국 배당 세후 입력', '배당 행의 실제 원화총액(L열)에 세후 수령액을 넣으면 세금을 0으로 중복 차감 방지합니다.'],
    ],
  },
  {
    icon: ShieldAlert,
    title: '4. 면책 조항',
    items: [
      ['참고용 도구', '본 화면은 투자 교육 및 개인 기록 보조 목적이며, 산출 결과에 대한 투자 결정 책임은 본인에게 있습니다.'],
      ['테스트 시세', '현재 표시된 시세·벤치마크 값은 첨부 엑셀 기반 샘플/고정 데이터이며 실시간 매매에 부적합합니다.'],
    ],
  },
];

export function GuideSection() {
  const [q, setQ] = useState('');
  const filtered = GUIDE_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter(([k, v]) => !q.trim() || k.includes(q) || v.includes(q)),
  })).filter((sec) => sec.items.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#858E9A] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="용어·기능 검색 (예: XIRR, 현금, 분할)"
          className="w-full h-10 pl-10 pr-4 rounded-full bg-white border border-[#ECEEF2] text-[13px] outline-none focus:ring-2 focus:ring-[#3182F6]"
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
        {filtered.map((sec) => {
          const Icon = sec.icon;
          return (
            <SectionCard
              key={sec.title}
              title={sec.title}
              right={<Icon className="w-5 h-5 text-[#0059B9]" />}
            >
              <dl className="space-y-3">
                {sec.items.map(([term, desc]) => (
                  <div key={term} className="p-3 rounded-[14px] bg-[#F7F8FA]">
                    <dt className="text-[13px] font-bold text-[#181C23]">{term}</dt>
                    <dd className="text-[12px] text-[#4E5968] mt-1 leading-relaxed">{desc}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          );
        })}
      </div>
    </div>
  );
}
