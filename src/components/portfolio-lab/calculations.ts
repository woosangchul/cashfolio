import {
  THESIS_LIST,
  type BenchmarkKey,
  type LabState,
  type LabTx,
} from './types';

export const KR_TICKER_RE = /\.K[SQ]$|^\d{1,6}$|^KRX:/i;

export function isKoreanTicker(ticker: string): boolean {
  return KR_TICKER_RE.test((ticker || '').trim().toUpperCase());
}

export function normalizeNameKey(name: string): string {
  return (name || '').toUpperCase().replace(/\s+/g, '');
}

export function getEffectiveFx(state: LabState): number {
  const manual = Number(state.settings.manualFx);
  if (state.settings.manualFx.trim() !== '' && Number.isFinite(manual) && manual > 0) {
    return manual;
  }
  return state.settings.autoFx > 0 ? state.settings.autoFx : 1400;
}

export function getTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysBetween(startStr: string, endStr: string): number {
  const a = new Date(startStr + 'T00:00:00').getTime();
  const b = new Date(endStr + 'T00:00:00').getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function addMonthsDate(dateStr: string, months: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 엑셀 NPER 함수 구현 */
export function calcNPER(rate: number, pmt: number, pv: number, fv: number): number | null {
  if (!Number.isFinite(rate) || !Number.isFinite(pmt) || !Number.isFinite(pv) || !Number.isFinite(fv)) {
    return null;
  }
  if (rate === 0) {
    if (pmt === 0) return null;
    const n = -(pv + fv) / pmt;
    return n > 0 ? n : null;
  }
  const num = pmt - fv * rate;
  const den = pv * rate + pmt;
  if (den === 0 || num / den <= 0) return null;
  const n = Math.log(num / den) / Math.log(1 + rate);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** 엑셀 PMT 함수 구현 */
export function calcPMT(rate: number, nper: number, pv: number, fv: number): number | null {
  if (!Number.isFinite(rate) || !Number.isFinite(nper) || nper <= 0) return null;
  if (rate === 0) return -(pv + fv) / nper;
  const pvif = Math.pow(1 + rate, nper);
  return (rate * (fv + pv * pvif)) / (pvif - 1);
}

/** XIRR (Newton-Raphson) */
export function calcXIRR(cashflows: { date: string; amount: number }[]): number | null {
  if (cashflows.length < 2) return null;
  const hasPos = cashflows.some((c) => c.amount > 0);
  const hasNeg = cashflows.some((c) => c.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const t0 = new Date(cashflows[0].date + 'T00:00:00').getTime();
  const pts = cashflows.map((c) => ({
    t: (new Date(c.date + 'T00:00:00').getTime() - t0) / (365 * 86_400_000),
    a: c.amount,
  }));

  let rate = 0.1;
  for (let iter = 0; iter < 80; iter++) {
    let f = 0;
    let df = 0;
    for (const p of pts) {
      const base = 1 + rate;
      if (base <= 0) return null;
      const denom = Math.pow(base, p.t);
      f += p.a / denom;
      df += (-p.t * p.a) / (denom * base);
    }
    if (Math.abs(f) < 1e-6) {
      return Number.isFinite(rate) && rate > -0.99 && rate < 50 ? rate : null;
    }
    if (Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.99) {
      rate = rate / 2;
    } else {
      rate = next;
    }
  }
  return null;
}

export interface ComputedTx extends LabTx {
  isKR: boolean;
  krwAmount: number;
  fee: number;
  tax: number;
  qtyAfter: number | null;
  costAfter: number | null;
  avgPriceAfter: number | null;
  realizedPnL: number | null;
  validation: string;
  hasCriticalError: boolean;
  hasWarning: boolean;
}

export interface ComputedHolding {
  key: string;
  name: string;
  ticker: string;
  isKR: boolean;
  qty: number;
  avgCostKRW: number;
  currentPriceKRW: number;
  currentPriceNative: number;
  evalKRW: number;
  profitKRW: number;
  returnRate: number;
  weightStockOnly: number; // %
  weightTotalAsset: number; // %
  marketCapEok: number | null;
  thesis: string;
  targetPriceNative: number | null;
  expectedReturn: number | null; // ratio
  realizedPnL: number;
  hasQuote: boolean;
}

export interface ComputedMonthly {
  month: string; // YYYY-MM-DD
  ym: string; // YYYY-MM
  totalAsset: number | null;
  stockEval: number | null;
  netDeposit: number;
  cumReturn: number | null;
  drawdown: number | null;
  kospi: number | null;
  kospiDca: number | null;
  monthlyReturn: number | null;
  returnIndex: number | null;
}

export interface SignalResult {
  level: 'normal' | 'warn' | 'risk';
  label: string;
  detail?: string;
}

export function computePortfolioLab(state: LabState) {
  const fx = getEffectiveFx(state);
  const { settings } = state;
  const todayStr = getTodayStr();

  // 1) 거래내역 계산 (이동평균 + 자동 수수료/세금 + 검증)
  const stateByKey = new Map<string, { qty: number; cost: number; lastDate: string; firstTicker: string; firstThesis: string; realized: number; name: string }>();
  let totalDeposit = 0;
  let totalWithdraw = 0;
  let totalBuyKrw = 0;
  let totalSellKrw = 0;
  let totalDivKrw = 0;
  let totalFee = 0;
  let totalTax = 0;
  let sellFee = 0;
  let sellTax = 0;
  let buyCount = 0;
  let lastBuyDate = '';

  const computedTxs: ComputedTx[] = state.txs.map((tx) => {
    const isKR = isKoreanTicker(tx.ticker);
    const key = normalizeNameKey(tx.name);
    const issues: string[] = [];
    let isWarnOnly = true;

    let krwAmount = 0;
    if (tx.type === '입금' || tx.type === '출금') {
      krwAmount = tx.qty * (tx.price > 0 ? tx.price : 1);
    } else if (isKR) {
      krwAmount = tx.qty * tx.price;
    } else if (tx.actualKrw != null && tx.actualKrw > 0) {
      krwAmount = tx.actualKrw;
    } else {
      krwAmount = tx.qty * tx.price * fx;
    }

    const feeRate = isKR ? settings.krFeePct : settings.usFeePct;
    const fee =
      tx.type === '매수' || tx.type === '매도'
        ? Math.round((krwAmount * feeRate) / 100)
        : 0;

    let tax = 0;
    if (tx.type === '매도') {
      tax = isKR ? Math.round((krwAmount * settings.krTaxPct) / 100) : 0;
    } else if (tx.type === '배당') {
      if (tx.actualKrw != null && tx.actualKrw > 0) {
        tax = 0; // 세후 실수령액 입력 시 0 처리
      } else {
        const divTaxRate = isKR ? settings.krDivTaxPct : settings.usDivTaxPct;
        tax = Math.round((krwAmount * divTaxRate) / 100);
      }
    }

    if (tx.type === '입금') totalDeposit += krwAmount;
    if (tx.type === '출금') totalWithdraw += krwAmount;
    if (tx.type === '매수') {
      totalBuyKrw += krwAmount;
      buyCount += 1;
      if (tx.date && (!lastBuyDate || tx.date > lastBuyDate)) lastBuyDate = tx.date;
    }
    if (tx.type === '매도') {
      totalSellKrw += krwAmount;
      sellFee += fee;
      sellTax += tax;
    }
    if (tx.type === '배당') totalDivKrw += krwAmount;
    totalFee += fee;
    totalTax += tax;

    let qtyAfter: number | null = null;
    let costAfter: number | null = null;
    let avgPriceAfter: number | null = null;
    let realizedPnL: number | null = null;

    if (tx.type === '매수' || tx.type === '매도') {
      if (!key) {
        issues.push('종목명 없음');
        isWarnOnly = false;
      }
      if (!tx.date || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) {
        issues.push('날짜 형식 오류');
        isWarnOnly = false;
      }
      const prev = stateByKey.get(key) ?? {
        qty: 0,
        cost: 0,
        lastDate: '',
        firstTicker: '',
        firstThesis: '',
        realized: 0,
        name: tx.name.trim(),
      };
      if (prev.lastDate && tx.date && tx.date < prev.lastDate) {
        issues.push('날짜 역순');
        isWarnOnly = false;
      }
      if (!Number.isFinite(tx.qty) || tx.qty <= 0) {
        issues.push('수량 오류');
        isWarnOnly = false;
      }
      if (!Number.isFinite(krwAmount) || krwAmount <= 0) {
        issues.push('대금 0/오류');
        isWarnOnly = false;
      }
      if (tx.name !== tx.name.trim()) {
        issues.push('종목명 앞뒤 공백');
      }
      if (!isKR && (tx.actualKrw == null || tx.actualKrw <= 0)) {
        issues.push('미국 원화총액(L) 미입력');
      }

      if (tx.type === '매수') {
        if (Number.isFinite(tx.qty) && tx.qty > 0) {
          qtyAfter = Number((prev.qty + tx.qty).toFixed(6));
          costAfter = prev.cost + krwAmount;
          avgPriceAfter = qtyAfter > 0 ? costAfter / qtyAfter : 0;
          stateByKey.set(key, {
            qty: qtyAfter,
            cost: costAfter,
            lastDate: tx.date > prev.lastDate ? tx.date : prev.lastDate,
            firstTicker: prev.firstTicker || tx.ticker.trim().toUpperCase(),
            firstThesis: prev.firstThesis || tx.thesis.trim(),
            realized: prev.realized,
            name: prev.name || tx.name.trim(),
          });
        }
      } else {
        if (prev.qty <= 0) {
          issues.push('보유 없는 매도');
          isWarnOnly = false;
        } else if (tx.qty > prev.qty + 0.0000005) {
          issues.push('매도>잔량');
          isWarnOnly = false;
        } else {
          qtyAfter = Number(Math.max(0, prev.qty - tx.qty).toFixed(6));
          const soldCost = (prev.cost / prev.qty) * tx.qty;
          costAfter = qtyAfter === 0 ? 0 : prev.cost * (1 - tx.qty / prev.qty);
          avgPriceAfter = qtyAfter === 0 ? 0 : costAfter / qtyAfter;
          realizedPnL = krwAmount - soldCost;
          stateByKey.set(key, {
            qty: qtyAfter,
            cost: costAfter,
            lastDate: tx.date > prev.lastDate ? tx.date : prev.lastDate,
            firstTicker: prev.firstTicker || tx.ticker.trim().toUpperCase(),
            firstThesis: prev.firstThesis || tx.thesis.trim(),
            realized: prev.realized + realizedPnL,
            name: prev.name || tx.name.trim(),
          });
        }
      }
    }

    const criticalMarkers = ['종목명 없음', '날짜 형식 오류', '날짜 역순', '수량 오류', '대금 0/오류', '보유 없는 매도', '매도>잔량'];
    const hasCriticalError = issues.some((i) => criticalMarkers.includes(i));
    const hasWarning = issues.length > 0 && !hasCriticalError;

    return {
      ...tx,
      isKR,
      krwAmount,
      fee,
      tax,
      qtyAfter,
      costAfter,
      avgPriceAfter,
      realizedPnL,
      validation: issues.join(' · '),
      hasCriticalError,
      hasWarning,
    };
  });

  // 2) 보유 종목 산출 (잔량 > 0)
  const targetByName = new Map(state.targets.map((t) => [normalizeNameKey(t.name), t]));
  const rawHoldings: Omit<ComputedHolding, 'weightStockOnly' | 'weightTotalAsset'>[] = [];
  let totalStockEval = 0;
  let totalStockCost = 0;
  let totalRealizedAll = 0;

  for (const [key, entry] of stateByKey.entries()) {
    totalRealizedAll += entry.realized;
    if (entry.qty <= 0) continue;
    const isKR = isKoreanTicker(entry.firstTicker);
    const quote = state.quotes[entry.firstTicker];
    const hasQuote = Boolean(quote && quote.price > 0);
    const priceNative = hasQuote ? quote.price : 0;
    const priceKRW = isKR ? priceNative : priceNative * fx;
    const evalKRW = entry.qty * priceKRW;
    const avgCostKRW = entry.qty > 0 ? entry.cost / entry.qty : 0;
    const profitKRW = evalKRW - entry.cost;
    const returnRate = entry.cost > 0 ? profitKRW / entry.cost : 0;
    const tgt = targetByName.get(key);
    const targetPriceNative = tgt?.targetPrice ?? null;
    const targetPriceKRW =
      targetPriceNative && targetPriceNative > 0
        ? isKR
          ? targetPriceNative
          : targetPriceNative * fx
        : null;
    const expectedReturn =
      targetPriceKRW && priceKRW > 0 ? (targetPriceKRW - priceKRW) / priceKRW : null;

    totalStockEval += evalKRW;
    totalStockCost += entry.cost;

    rawHoldings.push({
      key,
      name: entry.name,
      ticker: entry.firstTicker,
      isKR,
      qty: entry.qty,
      avgCostKRW,
      currentPriceKRW: priceKRW,
      currentPriceNative: priceNative,
      evalKRW,
      profitKRW,
      returnRate,
      marketCapEok: quote?.marketCapEok ?? null,
      thesis: entry.firstThesis || '기타',
      targetPriceNative,
      expectedReturn,
      realizedPnL: entry.realized,
      hasQuote,
    });
  }

  const netDepositNow = totalDeposit - totalWithdraw;
  const cashBalance = totalDeposit - totalWithdraw - totalBuyKrw + totalSellKrw - totalFee - totalTax + totalDivKrw;
  const totalAsset = totalStockEval + cashBalance;
  const cumReturn = netDepositNow > 0 ? (totalAsset - netDepositNow) / netDepositNow : 0;
  const evalReturn = totalStockCost > 0 ? (totalStockEval - totalStockCost) / totalStockCost : 0;
  const totalStockProfit = totalStockEval - totalStockCost;
  const netRealizedPnL = totalRealizedAll - sellFee - sellTax;

  const holdings: ComputedHolding[] = rawHoldings
    .map((h) => ({
      ...h,
      weightStockOnly: totalStockEval > 0 ? (h.evalKRW / totalStockEval) * 100 : 0,
      weightTotalAsset: totalAsset > 0 ? (h.evalKRW / totalAsset) * 100 : 0,
    }))
    .sort((a, b) => b.evalKRW - a.evalKRW);

  // 3) thesis 분포 & 집중도
  const thesisMap = new Map<string, number>();
  for (const t of THESIS_LIST) thesisMap.set(t, 0);
  let knownSum = 0;
  for (const h of holdings) {
    if ((THESIS_LIST as readonly string[]).includes(h.thesis)) {
      thesisMap.set(h.thesis, (thesisMap.get(h.thesis) ?? 0) + h.evalKRW);
      knownSum += h.evalKRW;
    }
  }
  const etcEval = Math.max(0, totalStockEval - knownSum);
  const thesisDist = [
    ...THESIS_LIST.map((name) => ({
      name,
      evalKRW: thesisMap.get(name) ?? 0,
      pct: totalStockEval > 0 ? ((thesisMap.get(name) ?? 0) / totalStockEval) * 100 : 0,
    })),
    {
      name: '기타',
      evalKRW: etcEval,
      pct: totalStockEval > 0 ? (etcEval / totalStockEval) * 100 : 0,
    },
  ];
  const maxThesis = thesisDist.reduce(
    (best, cur) => (cur.pct > best.pct ? cur : best),
    { name: '-', evalKRW: 0, pct: 0 }
  );

  // 4) 집중도 & HHI
  const sortedWeights = holdings.map((h) => h.weightStockOnly / 100).sort((a, b) => b - a);
  const top1Holding = holdings[0] ?? null;
  const top1Pct = top1Holding ? top1Holding.weightStockOnly : 0;
  const top5Pct = sortedWeights.slice(0, 5).reduce((s, w) => s + w, 0) * 100;
  const hhi = sortedWeights.reduce((s, w) => s + w * w, 0);

  // 5) 월별 평가 시계열 (누적 순입금, 월간 수익률, 수익률 지수, drawdown, KOSPI 동일적립)
  let prevValidAsset = 0;
  let prevValidDeposit = 0;
  let hasPrevValid = false;
  let prevKospi: number | null = null;
  let prevKospiDca: number | null = null;
  let prevDepositForKospi = 0;
  let lastIndex: number | null = null;
  let maxIndexSoFar = 0;
  const monthlyReturnsList: number[] = [];

  const computedMonthly: ComputedMonthly[] = state.monthly.map((row) => {
    const netDeposit = computedTxs
      .filter((t) => (t.type === '입금' || t.type === '출금') && t.date && t.date <= row.month)
      .reduce((s, t) => s + (t.type === '입금' ? t.krwAmount : -t.krwAmount), 0);

    const cumRet =
      row.totalAsset != null && netDeposit > 0 ? (row.totalAsset - netDeposit) / netDeposit : null;

    let monthlyReturn: number | null = null;
    if (row.totalAsset != null) {
      if (!hasPrevValid) {
        if (netDeposit > 0) monthlyReturn = row.totalAsset / netDeposit - 1;
      } else {
        const base = prevValidAsset + (netDeposit - prevValidDeposit);
        if (base > 0) monthlyReturn = row.totalAsset / base - 1;
      }
      prevValidAsset = row.totalAsset;
      prevValidDeposit = netDeposit;
      hasPrevValid = true;
    }

    if (monthlyReturn != null) {
      monthlyReturnsList.push(monthlyReturn);
      lastIndex = lastIndex == null ? 1 + monthlyReturn : lastIndex * (1 + monthlyReturn);
    }

    const returnIndex = row.totalAsset != null ? lastIndex : null;
    if (returnIndex != null && returnIndex > maxIndexSoFar) maxIndexSoFar = returnIndex;
    const drawdown =
      returnIndex != null && maxIndexSoFar > 0 ? returnIndex / maxIndexSoFar - 1 : null;

    let kospiDca: number | null = null;
    if (row.kospi != null && netDeposit > 0) {
      if (prevKospi != null && prevKospiDca != null && prevKospi > 0) {
        kospiDca = (prevKospiDca + (netDeposit - prevDepositForKospi)) * (row.kospi / prevKospi);
      } else {
        kospiDca = netDeposit;
      }
      prevKospi = row.kospi;
      prevKospiDca = kospiDca;
      prevDepositForKospi = netDeposit;
    }

    return {
      month: row.month,
      ym: row.month.slice(0, 7),
      totalAsset: row.totalAsset,
      stockEval: row.stockEval,
      netDeposit,
      cumReturn: cumRet,
      drawdown,
      kospi: row.kospi,
      kospiDca,
      monthlyReturn,
      returnIndex,
    };
  });

  const validIndices = computedMonthly.filter((m) => m.returnIndex != null).map((m) => m.returnIndex as number);
  const validDrawdowns = computedMonthly.filter((m) => m.drawdown != null).map((m) => m.drawdown as number);
  const peakIndex = validIndices.length ? Math.max(...validIndices) : 1;
  const currentDrawdown = validDrawdowns.length ? Math.min(0, validDrawdowns[validDrawdowns.length - 1]) : 0;
  const mdd = validDrawdowns.length ? Math.min(...validDrawdowns) : 0;
  const twr = validIndices.length ? validIndices[validIndices.length - 1] - 1 : 0;

  // 6) 성과 지표 (시작일, 경과일, CAGR, XIRR, Sharpe, 벤치마크)
  const txDates = computedTxs.map((t) => t.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const startDate =
    settings.manualStartDate && /^\d{4}-\d{2}-\d{2}$/.test(settings.manualStartDate)
      ? settings.manualStartDate
      : txDates[0] || todayStr;
  const elapsedDays = Math.max(0, daysBetween(startDate, todayStr));
  const cagr =
    elapsedDays >= 365 && netDepositNow > 0 && cumReturn > -1
      ? Math.pow(1 + cumReturn, 365 / elapsedDays) - 1
      : null;

  const cashflows = computedTxs
    .filter((t) => (t.type === '입금' || t.type === '출금') && t.date && t.krwAmount > 0)
    .map((t) => ({
      date: t.date,
      amount: t.type === '입금' ? -t.krwAmount : t.krwAmount,
    }));
  if (cashflows.length > 0 && totalAsset > 0) {
    cashflows.push({ date: todayStr, amount: totalAsset });
  }
  const xirr =
    elapsedDays >= 30 && totalAsset > 0 && cashflows.length >= 2 ? calcXIRR(cashflows) : null;

  // 월간 수익률 표준편차 -> 연 변동성
  let annualVol: number | null = null;
  if (monthlyReturnsList.length >= 3) {
    const mean = monthlyReturnsList.reduce((s, x) => s + x, 0) / monthlyReturnsList.length;
    const variance =
      monthlyReturnsList.reduce((s, x) => s + (x - mean) * (x - mean), 0) /
      (monthlyReturnsList.length - 1);
    annualVol = Math.sqrt(variance) * Math.sqrt(12);
  }
  const annualizedTwr =
    monthlyReturnsList.length >= 12 ? Math.pow(1 + twr, 12 / monthlyReturnsList.length) - 1 : twr;
  const sharpe =
    elapsedDays >= 365 && annualVol != null && annualVol > 0
      ? (annualizedTwr - settings.riskFreePct / 100) / annualVol
      : null;

  const getBmReturn = (key: BenchmarkKey): number | null => {
    if (key === '없음') return null;
    const bm = state.benchmarks.find((b) => b.key === key);
    if (!bm || bm.start <= 0 || bm.current <= 0) return null;
    return (bm.current - bm.start) / bm.start;
  };
  const selectedBm = state.benchmarks.find((b) => b.key === settings.benchmark) ?? null;
  const bmReturn = getBmReturn(settings.benchmark);
  const alpha = bmReturn != null ? cumReturn - bmReturn : null;

  // 7) 위험 신호등
  const singleRisk: SignalResult =
    top1Pct > 25
      ? { level: 'risk', label: '위험', detail: `${top1Pct.toFixed(1)}%` }
      : top1Pct > 15
        ? { level: 'warn', label: '주의', detail: `${top1Pct.toFixed(1)}%` }
        : { level: 'normal', label: '정상', detail: `${top1Pct.toFixed(1)}%` };
  const top5Risk: SignalResult =
    top5Pct > 80
      ? { level: 'risk', label: '위험', detail: `${top5Pct.toFixed(1)}%` }
      : top5Pct > 60
        ? { level: 'warn', label: '주의', detail: `${top5Pct.toFixed(1)}%` }
        : { level: 'normal', label: '정상', detail: `${top5Pct.toFixed(1)}%` };
  const hhiRisk: SignalResult =
    hhi > 0.25
      ? { level: 'risk', label: '집중 위험', detail: hhi.toFixed(4) }
      : hhi > 0.15
        ? { level: 'warn', label: '보통', detail: hhi.toFixed(4) }
        : { level: 'normal', label: '분산 양호', detail: hhi.toFixed(4) };
  const thesisRisk: SignalResult =
    maxThesis.pct > 40
      ? { level: 'risk', label: '위험', detail: `${maxThesis.name} ${maxThesis.pct.toFixed(1)}%` }
      : maxThesis.pct > 30
        ? { level: 'warn', label: '주의', detail: `${maxThesis.name} ${maxThesis.pct.toFixed(1)}%` }
        : { level: 'normal', label: '정상', detail: `${maxThesis.pct.toFixed(1)}%` };
  const drawdownRisk: SignalResult =
    currentDrawdown < -0.15
      ? { level: 'risk', label: '위험', detail: `${(currentDrawdown * 100).toFixed(1)}%` }
      : currentDrawdown < -0.1
        ? { level: 'warn', label: '주의', detail: `${(currentDrawdown * 100).toFixed(1)}%` }
        : { level: 'normal', label: '정상', detail: `${(currentDrawdown * 100).toFixed(1)}%` };
  const mddRisk: SignalResult =
    mdd < -0.2
      ? { level: 'risk', label: '위험', detail: `${(mdd * 100).toFixed(1)}%` }
      : mdd < -0.1
        ? { level: 'warn', label: '주의', detail: `${(mdd * 100).toFixed(1)}%` }
        : { level: 'normal', label: '정상', detail: `${(mdd * 100).toFixed(1)}%` };

  // 8) 정률투자 합계 검증
  const targetSumPct = state.targets.reduce((s, t) => {
    if (settings.fixedRatioBasis === '주식 평가액만' && t.name.trim() === '현금') return s;
    return s + (t.targetWeight ?? 0);
  }, 0);
  const missingTargetHoldingsCount = holdings.filter(
    (h) => !state.targets.some((t) => normalizeNameKey(t.name) === h.key && t.targetWeight != null)
  ).length;

  // 9) 입력 점검 (9개)
  const critTxCount = computedTxs.filter((t) => t.hasCriticalError).length;
  const warnTxCount = computedTxs.filter((t) => t.hasWarning).length;
  const noQuoteCount = holdings.filter((h) => !h.hasQuote).length;
  const daysSinceUpdate = settings.lastAutoUpdate
    ? Math.max(0, daysBetween(settings.lastAutoUpdate.slice(0, 10), todayStr))
    : 999;

  const inputChecks: { name: string; signal: SignalResult }[] = [
    {
      name: '거래내역 오류·경고',
      signal:
        critTxCount > 0
          ? { level: 'risk', label: `오류 ${critTxCount}건` }
          : warnTxCount > 0
            ? { level: 'warn', label: `경고 ${warnTxCount}건` }
            : { level: 'normal', label: '없음' },
    },
    {
      name: '현금 잔고',
      signal:
        cashBalance < 0
          ? { level: 'risk', label: '음수 (입금 누락?)' }
          : { level: 'normal', label: '정상' },
    },
    {
      name: '시세 조회',
      signal:
        noQuoteCount > 0
          ? { level: 'warn', label: `누락 ${noQuoteCount}개` }
          : { level: 'normal', label: '정상' },
    },
    {
      name: '환율 자동 조회',
      signal: fx > 0 ? { level: 'normal', label: '정상' } : { level: 'warn', label: '수동 입력 필요' },
    },
    {
      name: '자동 갱신',
      signal:
        !settings.lastAutoUpdate
          ? { level: 'risk', label: '미설치' }
          : daysSinceUpdate > 2
            ? { level: 'warn', label: `${daysSinceUpdate}일 전` }
            : { level: 'normal', label: '정상' },
    },
    {
      name: '거래 건수 한도',
      signal:
        state.txs.length > 100
          ? { level: 'risk', label: `${state.txs.length}/100 초과` }
          : state.txs.length >= 90
            ? { level: 'warn', label: `${state.txs.length}/100건` }
            : { level: 'normal', label: '정상' },
    },
    {
      name: '보유 종목 한도',
      signal:
        holdings.length > 50
          ? { level: 'risk', label: `${holdings.length}/50 초과` }
          : { level: 'normal', label: '정상' },
    },
    {
      name: '정률 목표 비중',
      signal:
        settings.strategy !== '정률'
          ? { level: 'normal', label: '해당 없음' }
          : Math.abs(targetSumPct - 100) < 0.5
            ? { level: 'normal', label: '정상 (100%)' }
            : { level: 'warn', label: `합계 ${targetSumPct.toFixed(1)}%` },
    },
    {
      name: '설정 시트',
      signal: settings.userName.trim()
        ? { level: 'normal', label: '정상' }
        : { level: 'warn', label: '이름 미입력' },
    },
  ];
  const issueCheckCount = inputChecks.filter((c) => c.signal.level !== 'normal').length;

  // 10) 전략 추적 & 리밸런싱 계산
  const nextBuyDate = lastBuyDate ? addMonthsDate(lastBuyDate, settings.dcaCycleMonths) : '';
  const buyDDay = nextBuyDate ? daysBetween(todayStr, nextBuyDate) : null;
  const boughtThisMonth =
    lastBuyDate !== '' && lastBuyDate.slice(0, 7) === todayStr.slice(0, 7);

  const nextRebalanceDate =
    settings.lastRebalanceDate && /^\d{4}-\d{2}-\d{2}$/.test(settings.lastRebalanceDate)
      ? addMonthsDate(settings.lastRebalanceDate, settings.rebalanceCycleMonths)
      : addMonthsDate(startDate, settings.rebalanceCycleMonths);
  const rebalanceDDay = nextRebalanceDate ? daysBetween(todayStr, nextRebalanceDate) : null;

  const positiveExpectedSum = holdings.reduce(
    (s, h) => s + (h.expectedReturn && h.expectedReturn > 0 ? h.expectedReturn : 0),
    0
  );

  const useTotalAssetBasis =
    settings.strategy === '정률' && settings.fixedRatioBasis !== '주식 평가액만';
  const basisAmount = useTotalAssetBasis ? totalAsset : totalStockEval;

  const rebalancingRows = holdings.map((h) => {
    let targetPct: number | null = null;
    if (settings.strategy === '정액매수') {
      targetPct = totalStockCost > 0 ? ((h.qty * h.avgCostKRW) / totalStockCost) * 100 : 0;
    } else if (settings.strategy === '동일비중') {
      targetPct = holdings.length > 0 ? 100 / holdings.length : 0;
    } else if (settings.strategy === '가치가중') {
      targetPct =
        positiveExpectedSum > 0 && h.expectedReturn && h.expectedReturn > 0
          ? (h.expectedReturn / positiveExpectedSum) * 100
          : 0;
    } else if (settings.strategy === '정률') {
      const tgt = targetByName.get(h.key);
      targetPct = tgt?.targetWeight ?? null;
    } else if (settings.strategy === '점증평가') {
      targetPct = h.weightStockOnly;
    }

    const currentPct = useTotalAssetBasis ? h.weightTotalAsset : h.weightStockOnly;
    const diffPp = targetPct != null ? currentPct - targetPct : null;
    const diffKrw =
      diffPp != null ? Math.round(((diffPp / 100) * basisAmount) / 10_000) * 10_000 : null;
    let actionLabel = '';
    if (targetPct == null) {
      actionLabel = '목표 비중 미입력';
    } else if (diffPp != null && Math.abs(diffPp) >= settings.fixedRatioThresholdPp) {
      actionLabel =
        diffPp > 0
          ? `목표보다 ${(Math.abs(diffKrw ?? 0)).toLocaleString('ko-KR')}원 많음`
          : `목표보다 ${(Math.abs(diffKrw ?? 0)).toLocaleString('ko-KR')}원 적음`;
    } else {
      actionLabel = '목표 범위 안';
    }

    return {
      ...h,
      targetPct,
      currentPct,
      diffPp,
      diffKrw,
      actionLabel,
      status:
        targetPct == null
          ? ('empty' as const)
          : diffPp != null && diffPp >= settings.fixedRatioThresholdPp
            ? ('over' as const)
            : diffPp != null && diffPp <= -settings.fixedRatioThresholdPp
              ? ('under' as const)
              : ('ok' as const),
    };
  });

  // 11) 적립 캘린더 (24개월)
  const calRows: {
    ym: string;
    regular: number;
    bonus: number;
    cumulative: number;
    vaTarget: number;
    actualStock: number;
    vaAction: string;
    vaDelta: number;
  }[] = [];
  let prevReg = state.calendar.startMonthly;
  let prevCum = 0;
  let prevVa = 0;
  const calStart = new Date(startDate + 'T00:00:00');
  const startY = Number.isNaN(calStart.getTime()) ? new Date().getFullYear() : calStart.getFullYear();
  const startM = Number.isNaN(calStart.getTime()) ? new Date().getMonth() : calStart.getMonth();

  for (let i = 0; i < 24; i++) {
    const d = new Date(startY, startM + i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const regular = i === 0 ? state.calendar.startMonthly : prevReg * (1 + (i % 12 === 0 ? state.calendar.annualIncreasePct / 100 : 0));
    const bonus = (i + 1) % 3 === 0 ? state.calendar.quarterlyBonus : 0;
    const cumulative = prevCum + regular + bonus;
    const vaTarget =
      i === 0
        ? regular + bonus
        : prevVa * (1 + state.calendar.vaTargetReturnPct / 100 / 12) + regular + bonus;
    const mRec = computedMonthly.find((m) => m.ym === ym);
    const actualStock = mRec?.stockEval ?? 0;
    const vaDelta = vaTarget - actualStock;
    const vaAction =
      actualStock <= 0
        ? '운용 전'
        : vaDelta >= 0
          ? `매수 ${Math.round(vaDelta).toLocaleString('ko-KR')}원`
          : `매도 ${Math.round(-vaDelta).toLocaleString('ko-KR')}원`;

    calRows.push({
      ym,
      regular: Math.round(regular),
      bonus: Math.round(bonus),
      cumulative: Math.round(cumulative),
      vaTarget: Math.round(vaTarget),
      actualStock: Math.round(actualStock),
      vaAction,
      vaDelta: Math.round(vaDelta),
    });

    prevReg = regular;
    prevCum = cumulative;
    prevVa = vaTarget;
  }

  return {
    fx,
    startDate,
    todayStr,
    elapsedDays,
    computedTxs,
    holdings,
    totalDeposit,
    totalWithdraw,
    netDepositNow,
    totalBuyKrw,
    totalSellKrw,
    totalDivKrw,
    totalFee,
    totalTax,
    sellFee,
    sellTax,
    buyCount,
    lastBuyDate,
    nextBuyDate,
    buyDDay,
    boughtThisMonth,
    nextRebalanceDate,
    rebalanceDDay,
    totalStockEval,
    totalStockCost,
    totalStockProfit,
    cashBalance,
    totalAsset,
    cumReturn,
    evalReturn,
    totalRealizedAll,
    netRealizedPnL,
    thesisDist,
    maxThesis,
    top1Holding,
    top1Pct,
    top5Pct,
    hhi,
    computedMonthly,
    peakIndex,
    currentDrawdown,
    mdd,
    twr,
    cagr,
    xirr,
    cashflows,
    annualVol,
    annualizedTwr,
    sharpe,
    selectedBm,
    bmReturn,
    alpha,
    getBmReturn,
    risks: {
      singleRisk,
      top5Risk,
      hhiRisk,
      thesisRisk,
      drawdownRisk,
      mddRisk,
    },
    inputChecks,
    issueCheckCount,
    targetSumPct,
    missingTargetHoldingsCount,
    rebalancingRows,
    calRows,
  };
}

export type LabComputed = ReturnType<typeof computePortfolioLab>;
