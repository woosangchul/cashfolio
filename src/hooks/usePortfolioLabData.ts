'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  createEmptyState,
  createSampleState,
  type BenchmarkKey,
  type BenchmarkQuote,
  type CalendarPlan,
  type FirePlan,
  type LabSettings,
  type LabState,
  type LabTx,
  type MonthlyRecord,
  type QuoteRow,
  type TargetConfigRow,
  type TxType,
} from '@/components/portfolio-lab/types';
import { getTodayStr } from '@/components/portfolio-lab/calculations';

export type PortfolioDbStatus =
  | 'loading'
  | 'connected'
  | 'demo'
  | 'table_missing'
  | 'error';

export type PortfolioSyncState = 'idle' | 'saving' | 'saved' | 'error';

const DEMO_KEY = 'pm_standalone_demo_v1';
const localKey = (householdId: string) => `pm_standalone_local_${householdId}`;

interface DbPortfolioRow {
  id: string;
  household_id: string;
  name: string;
  settings: Partial<LabSettings> | null;
  calendar_plan: Partial<CalendarPlan> | null;
  fire_plan: Partial<FirePlan> | null;
  bm2: string | null;
  bm3: string | null;
  benchmarks: BenchmarkQuote[] | null;
}

interface DbTxRow {
  id: string;
  tx_date: string;
  tx_type: string;
  name: string;
  ticker: string;
  qty: number | string;
  price: number | string;
  thesis: string;
  memo: string;
  actual_krw: number | string | null;
  sort_order: number;
}

interface DbTargetRow {
  id: string;
  name: string;
  target_weight: number | string | null;
  target_price: number | string | null;
  sort_order: number;
}

interface DbQuoteRow {
  ticker: string;
  name: string;
  price: number | string;
  market_cap_eok: number | string | null;
}

interface DbMonthlyRow {
  record_month: string;
  total_asset: number | string | null;
  stock_eval: number | string | null;
  kospi: number | string | null;
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('pm_portfolios') && (msg.includes('does not exist') || msg.includes('schema cache'));
}

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

function mergeMonthlyRecords(base: MonthlyRecord[], dbRows: DbMonthlyRow[]): MonthlyRecord[] {
  const byMonth = new Map<string, MonthlyRecord>();
  for (const row of base) {
    byMonth.set(row.month, { ...row });
  }
  for (const r of dbRows) {
    const existing = byMonth.get(r.record_month);
    byMonth.set(r.record_month, {
      month: r.record_month,
      totalAsset: r.total_asset != null ? Number(r.total_asset) : existing?.totalAsset ?? null,
      stockEval: r.stock_eval != null ? Number(r.stock_eval) : existing?.stockEval ?? null,
      kospi: r.kospi != null ? Number(r.kospi) : existing?.kospi ?? null,
    });
  }
  return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
}

function readStoredState(storage: Storage | null, key: string): LabState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as LabState;
  } catch {
    return null;
  }
}

function writeStoredState(storage: Storage | null, key: string, state: LabState) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(state));
  } catch {
    // 용량 초과 등 무시
  }
}

export function usePortfolioLabData(householdId: string, isDemo = false, fallbackFx = 1400) {
  const supabase = useMemo(() => createClient(), []);
  const [state, setState] = useState<LabState>(() => createEmptyState(fallbackFx));
  const [portfolioId, setPortfolioId] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<PortfolioDbStatus>('loading');
  const [syncState, setSyncState] = useState<PortfolioSyncState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stateRef = useRef<LabState>(state);
  stateRef.current = state;

  const portfolioIdRef = useRef<string | null>(portfolioId);
  portfolioIdRef.current = portfolioId;

  const dbStatusRef = useRef<PortfolioDbStatus>(dbStatus);
  dbStatusRef.current = dbStatus;

  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const savedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markSaved = useCallback(() => {
    setSyncState('saved');
    setErrorMsg(null);
    if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
    savedResetTimerRef.current = setTimeout(() => {
      setSyncState((prev) => (prev === 'saved' ? 'idle' : prev));
    }, 2000);
  }, []);

  const markError = useCallback((msg: string) => {
    setSyncState('error');
    setErrorMsg(msg);
  }, []);

  const scheduleDebounced = useCallback((key: string, fn: () => Promise<void>, delay = 450) => {
    if (timersRef.current[key]) clearTimeout(timersRef.current[key]);
    setSyncState('saving');
    timersRef.current[key] = setTimeout(async () => {
      delete timersRef.current[key];
      try {
        await fn();
        markSaved();
      } catch (e) {
        markError(e instanceof Error ? e.message : 'DB 저장 중 오류가 발생했습니다.');
      }
    }, delay);
  }, [markError, markSaved]);

  // 로컬/데모 영속화 헬퍼
  const persistFallbackIfNeeded = useCallback(
    (next: LabState) => {
      if (typeof window === 'undefined') return;
      if (isDemo) {
        writeStoredState(window.sessionStorage, DEMO_KEY, next);
      } else if (dbStatusRef.current === 'table_missing' && householdId) {
        writeStoredState(window.localStorage, localKey(householdId), next);
      }
    },
    [householdId, isDemo]
  );

  // 초기 로드 (가구 전환 시 자동 재조회)
  const loadFromDb = useCallback(async () => {
    setDbStatus('loading');
    setErrorMsg(null);

    if (isDemo) {
      const stored =
        typeof window !== 'undefined' ? readStoredState(window.sessionStorage, DEMO_KEY) : null;
      setState(stored ?? createSampleState(fallbackFx));
      setPortfolioId(null);
      setDbStatus('demo');
      return;
    }

    if (!householdId) {
      return;
    }

    try {
      const { data: existing, error: fetchErr } = await supabase
        .from('pm_portfolios')
        .select('id, household_id, name, settings, calendar_plan, fire_plan, bm2, bm3, benchmarks')
        .eq('household_id', householdId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingTableError(fetchErr)) {
          const local =
            typeof window !== 'undefined'
              ? readStoredState(window.localStorage, localKey(householdId))
              : null;
          setState(local ?? createSampleState(fallbackFx));
          setPortfolioId(null);
          setDbStatus('table_missing');
          return;
        }
        throw fetchErr;
      }

      const emptyTemplate = createEmptyState(fallbackFx);
      let portfolio = existing as DbPortfolioRow | null;

      // 최초 접속 가구: 독립 포트폴리오 행 자동 생성 (빈 시트 기준)
      if (!portfolio) {
        const { data: created, error: createErr } = await supabase
          .from('pm_portfolios')
          .insert({
            household_id: householdId,
            name: '우리집 포트폴리오',
            settings: emptyTemplate.settings,
            calendar_plan: emptyTemplate.calendar,
            fire_plan: emptyTemplate.fire,
            bm2: emptyTemplate.bm2,
            bm3: emptyTemplate.bm3,
            benchmarks: emptyTemplate.benchmarks,
          })
          .select('id, household_id, name, settings, calendar_plan, fire_plan, bm2, bm3, benchmarks')
          .single();

        if (createErr) throw createErr;
        portfolio = created as DbPortfolioRow;
      }

      const pid = portfolio.id;
      setPortfolioId(pid);

      const [txRes, targetRes, quoteRes, monthlyRes] = await Promise.all([
        supabase
          .from('pm_transactions')
          .select('id, tx_date, tx_type, name, ticker, qty, price, thesis, memo, actual_krw, sort_order')
          .eq('portfolio_id', pid)
          .order('tx_date', { ascending: true })
          .order('sort_order', { ascending: true }),
        supabase
          .from('pm_targets')
          .select('id, name, target_weight, target_price, sort_order')
          .eq('portfolio_id', pid)
          .order('sort_order', { ascending: true }),
        supabase
          .from('pm_quotes')
          .select('ticker, name, price, market_cap_eok')
          .eq('portfolio_id', pid),
        supabase
          .from('pm_monthly_records')
          .select('record_month, total_asset, stock_eval, kospi')
          .eq('portfolio_id', pid)
          .order('record_month', { ascending: true }),
      ]);

      if (txRes.error) throw txRes.error;
      if (targetRes.error) throw targetRes.error;
      if (quoteRes.error) throw quoteRes.error;
      if (monthlyRes.error) throw monthlyRes.error;

      const txs: LabTx[] = ((txRes.data ?? []) as DbTxRow[]).map((r) => ({
        id: r.id,
        date: r.tx_date,
        type: r.tx_type as TxType,
        name: r.name,
        ticker: r.ticker,
        qty: Number(r.qty),
        price: Number(r.price),
        thesis: r.thesis,
        memo: r.memo,
        actualKrw: r.actual_krw != null ? Number(r.actual_krw) : null,
      }));

      const targets: TargetConfigRow[] = ((targetRes.data ?? []) as DbTargetRow[]).map((r) => ({
        id: r.id,
        name: r.name,
        targetWeight: r.target_weight != null ? Number(r.target_weight) : null,
        targetPrice: r.target_price != null ? Number(r.target_price) : null,
      }));

      const quotes: Record<string, QuoteRow> = {};
      for (const q of (quoteRes.data ?? []) as DbQuoteRow[]) {
        quotes[q.ticker] = {
          ticker: q.ticker,
          name: q.name,
          price: Number(q.price),
          marketCapEok: q.market_cap_eok != null ? Number(q.market_cap_eok) : null,
        };
      }

      const monthly = mergeMonthlyRecords(
        emptyTemplate.monthly,
        (monthlyRes.data ?? []) as DbMonthlyRow[]
      );

      const loaded: LabState = {
        txs,
        targets,
        quotes,
        benchmarks:
          Array.isArray(portfolio.benchmarks) && portfolio.benchmarks.length > 0
            ? portfolio.benchmarks
            : emptyTemplate.benchmarks,
        bm2: (portfolio.bm2 as BenchmarkKey) || emptyTemplate.bm2,
        bm3: (portfolio.bm3 as BenchmarkKey) || emptyTemplate.bm3,
        monthly,
        calendar: { ...emptyTemplate.calendar, ...(portfolio.calendar_plan ?? {}) },
        fire: {
          ...emptyTemplate.fire,
          ...(portfolio.fire_plan ?? {}),
          goals:
            Array.isArray(portfolio.fire_plan?.goals)
              ? portfolio.fire_plan.goals
              : emptyTemplate.fire.goals,
        },
        settings: { ...emptyTemplate.settings, ...(portfolio.settings ?? {}) },
      };

      setState(loaded);
      setDbStatus('connected');
    } catch (e) {
      setDbStatus('error');
      setErrorMsg(e instanceof Error ? e.message : '포트폴리오 DB를 불러오지 못했습니다.');
    }
  }, [fallbackFx, householdId, isDemo, supabase]);

  useEffect(() => {
    void loadFromDb();
  }, [loadFromDb]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
    };
  }, []);

  // pm_portfolios 메타 JSON 동기화 (settings / calendar / fire / benchmarks / bm2 / bm3)
  const syncPortfolioMeta = useCallback(
    (next: LabState) => {
      persistFallbackIfNeeded(next);
      if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current) return;
      const pid = portfolioIdRef.current;
      scheduleDebounced('portfolio_meta', async () => {
        const { error } = await supabase
          .from('pm_portfolios')
          .update({
            settings: next.settings,
            calendar_plan: next.calendar,
            fire_plan: next.fire,
            bm2: next.bm2,
            bm3: next.bm3,
            benchmarks: next.benchmarks,
            updated_at: new Date().toISOString(),
          })
          .eq('id', pid);
        if (error) throw error;
      });
    },
    [persistFallbackIfNeeded, scheduleDebounced, supabase]
  );

  // 거래 추가
  const addTx = useCallback(
    async (tx: Omit<LabTx, 'id'>) => {
      const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isNewQuote = Boolean(tx.ticker && !stateRef.current.quotes[tx.ticker]);
      const newQuote: QuoteRow | null = isNewQuote
        ? {
            ticker: tx.ticker,
            name: tx.name,
            price: tx.price,
            marketCapEok: null,
          }
        : null;

      const sortOrder = stateRef.current.txs.length;
      const next: LabState = {
        ...stateRef.current,
        txs: [...stateRef.current.txs, { ...tx, id: tempId }],
        quotes: newQuote
          ? { ...stateRef.current.quotes, [newQuote.ticker]: newQuote }
          : stateRef.current.quotes,
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current) return;
      setSyncState('saving');
      try {
        const { data, error } = await supabase
          .from('pm_transactions')
          .insert({
            portfolio_id: portfolioIdRef.current,
            household_id: householdId,
            tx_date: tx.date,
            tx_type: tx.type,
            name: tx.name,
            ticker: tx.ticker,
            qty: tx.qty,
            price: tx.price,
            thesis: tx.thesis,
            memo: tx.memo,
            actual_krw: tx.actualKrw ?? null,
            sort_order: sortOrder,
          })
          .select('id')
          .single();
        if (error) throw error;

        if (data?.id) {
          setState((prev) => ({
            ...prev,
            txs: prev.txs.map((item) => (item.id === tempId ? { ...item, id: data.id } : item)),
          }));
        }

        if (newQuote) {
          const { error: qErr } = await supabase.from('pm_quotes').upsert(
            {
              portfolio_id: portfolioIdRef.current,
              household_id: householdId,
              ticker: newQuote.ticker,
              name: newQuote.name,
              price: newQuote.price,
              market_cap_eok: newQuote.marketCapEok,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'portfolio_id,ticker' }
          );
          if (qErr) throw qErr;
        }
        markSaved();
      } catch (e) {
        markError(e instanceof Error ? e.message : '거래 저장에 실패했습니다.');
      }
    },
    [householdId, markError, markSaved, persistFallbackIfNeeded, supabase]
  );

  // 거래 삭제
  const deleteTx = useCallback(
    async (id: string) => {
      const next: LabState = {
        ...stateRef.current,
        txs: stateRef.current.txs.filter((t) => t.id !== id),
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !isUuid(id)) return;
      setSyncState('saving');
      try {
        const { error } = await supabase.from('pm_transactions').delete().eq('id', id);
        if (error) throw error;
        markSaved();
      } catch (e) {
        markError(e instanceof Error ? e.message : '거래 삭제에 실패했습니다.');
      }
    },
    [markError, markSaved, persistFallbackIfNeeded, supabase]
  );

  // 날짜순 정렬
  const sortTxsByDate = useCallback(async () => {
    const sorted = [...stateRef.current.txs].sort((a, b) => a.date.localeCompare(b.date));
    const next: LabState = { ...stateRef.current, txs: sorted };
    setState(next);
    persistFallbackIfNeeded(next);

    if (dbStatusRef.current !== 'connected') return;
    const uuidRows = sorted.filter((t) => isUuid(t.id));
    if (uuidRows.length === 0) return;
    setSyncState('saving');
    try {
      await Promise.all(
        uuidRows.map((t, idx) =>
          supabase.from('pm_transactions').update({ sort_order: idx }).eq('id', t.id)
        )
      );
      markSaved();
    } catch (e) {
      markError(e instanceof Error ? e.message : '정렬 순서 저장에 실패했습니다.');
    }
  }, [markError, markSaved, persistFallbackIfNeeded, supabase]);

  // 설정 / 전략 / 리밸런싱일 / 정률 기준 업데이트
  const updateSettings = useCallback(
    (patch: Partial<LabSettings>) => {
      const next: LabState = {
        ...stateRef.current,
        settings: { ...stateRef.current.settings, ...patch },
      };
      setState(next);
      syncPortfolioMeta(next);
    },
    [syncPortfolioMeta]
  );

  const updateCalendar = useCallback(
    (patch: Partial<CalendarPlan>) => {
      const next: LabState = {
        ...stateRef.current,
        calendar: { ...stateRef.current.calendar, ...patch },
      };
      setState(next);
      syncPortfolioMeta(next);
    },
    [syncPortfolioMeta]
  );

  const updateFire = useCallback(
    (patch: Partial<FirePlan>) => {
      const next: LabState = {
        ...stateRef.current,
        fire: { ...stateRef.current.fire, ...patch },
      };
      setState(next);
      syncPortfolioMeta(next);
    },
    [syncPortfolioMeta]
  );

  const changeBm = useCallback(
    (slot: 'bm1' | 'bm2' | 'bm3', key: BenchmarkKey) => {
      const next: LabState =
        slot === 'bm1'
          ? { ...stateRef.current, settings: { ...stateRef.current.settings, benchmark: key } }
          : slot === 'bm2'
            ? { ...stateRef.current, bm2: key }
            : { ...stateRef.current, bm3: key };
      setState(next);
      syncPortfolioMeta(next);
    },
    [syncPortfolioMeta]
  );

  const updateBenchmark = useCallback(
    (key: string, patch: Partial<BenchmarkQuote>) => {
      const next: LabState = {
        ...stateRef.current,
        benchmarks: stateRef.current.benchmarks.map((b) =>
          b.key === key ? { ...b, ...patch } : b
        ),
      };
      setState(next);
      syncPortfolioMeta(next);
    },
    [syncPortfolioMeta]
  );

  // 정률 목표 행 추가/수정/삭제
  const addTarget = useCallback(async () => {
    const tempId = `tg_${Date.now()}`;
    const sortOrder = stateRef.current.targets.length;
    const next: LabState = {
      ...stateRef.current,
      targets: [
        ...stateRef.current.targets,
        { id: tempId, name: '', targetWeight: null, targetPrice: null },
      ],
    };
    setState(next);
    persistFallbackIfNeeded(next);

    if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current) return;
    setSyncState('saving');
    try {
      const { data, error } = await supabase
        .from('pm_targets')
        .insert({
          portfolio_id: portfolioIdRef.current,
          household_id: householdId,
          name: '',
          target_weight: null,
          target_price: null,
          sort_order: sortOrder,
        })
        .select('id')
        .single();
      if (error) throw error;
      if (data?.id) {
        setState((prev) => ({
          ...prev,
          targets: prev.targets.map((t) => (t.id === tempId ? { ...t, id: data.id } : t)),
        }));
      }
      markSaved();
    } catch (e) {
      markError(e instanceof Error ? e.message : '목표 행 추가에 실패했습니다.');
    }
  }, [householdId, markError, markSaved, persistFallbackIfNeeded, supabase]);

  const updateTarget = useCallback(
    (id: string, patch: Partial<TargetConfigRow>) => {
      let updatedRow: TargetConfigRow | null = null;
      const next: LabState = {
        ...stateRef.current,
        targets: stateRef.current.targets.map((t) => {
          if (t.id !== id) return t;
          updatedRow = { ...t, ...patch };
          return updatedRow;
        }),
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !isUuid(id) || !updatedRow) return;
      const rowSnapshot: TargetConfigRow = updatedRow;
      scheduleDebounced(`target_${id}`, async () => {
        const { error } = await supabase
          .from('pm_targets')
          .update({
            name: rowSnapshot.name,
            target_weight: rowSnapshot.targetWeight,
            target_price: rowSnapshot.targetPrice,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);
        if (error) throw error;
      });
    },
    [persistFallbackIfNeeded, scheduleDebounced, supabase]
  );

  const deleteTarget = useCallback(
    async (id: string) => {
      const next: LabState = {
        ...stateRef.current,
        targets: stateRef.current.targets.filter((t) => t.id !== id),
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !isUuid(id)) return;
      setSyncState('saving');
      try {
        const { error } = await supabase.from('pm_targets').delete().eq('id', id);
        if (error) throw error;
        markSaved();
      } catch (e) {
        markError(e instanceof Error ? e.message : '목표 행 삭제에 실패했습니다.');
      }
    },
    [markError, markSaved, persistFallbackIfNeeded, supabase]
  );

  // 시세보강 수정
  const updateQuote = useCallback(
    (ticker: string, patch: Partial<QuoteRow>) => {
      const prevRow = stateRef.current.quotes[ticker];
      const merged: QuoteRow = {
        ticker,
        name: patch.name ?? prevRow?.name ?? ticker,
        price: patch.price ?? prevRow?.price ?? 0,
        marketCapEok:
          'marketCapEok' in patch ? patch.marketCapEok ?? null : prevRow?.marketCapEok ?? null,
      };
      const next: LabState = {
        ...stateRef.current,
        quotes: { ...stateRef.current.quotes, [ticker]: merged },
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current) return;
      const pid = portfolioIdRef.current;
      scheduleDebounced(`quote_${ticker}`, async () => {
        const { error } = await supabase.from('pm_quotes').upsert(
          {
            portfolio_id: pid,
            household_id: householdId,
            ticker: merged.ticker,
            name: merged.name,
            price: merged.price,
            market_cap_eok: merged.marketCapEok,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'portfolio_id,ticker' }
        );
        if (error) throw error;
      });
    },
    [householdId, persistFallbackIfNeeded, scheduleDebounced, supabase]
  );

  // 월별평가 수정
  const updateMonthly = useCallback(
    (month: string, patch: Partial<MonthlyRecord>) => {
      let updatedRow: MonthlyRecord | null = null;
      const next: LabState = {
        ...stateRef.current,
        monthly: stateRef.current.monthly.map((m) => {
          if (m.month !== month) return m;
          updatedRow = { ...m, ...patch };
          return updatedRow;
        }),
      };
      setState(next);
      persistFallbackIfNeeded(next);

      if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current || !updatedRow) return;
      const pid = portfolioIdRef.current;
      const rowSnapshot: MonthlyRecord = updatedRow;
      scheduleDebounced(`monthly_${month}`, async () => {
        const { error } = await supabase.from('pm_monthly_records').upsert(
          {
            portfolio_id: pid,
            household_id: householdId,
            record_month: rowSnapshot.month,
            total_asset: rowSnapshot.totalAsset,
            stock_eval: rowSnapshot.stockEval,
            kospi: rowSnapshot.kospi,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'portfolio_id,record_month' }
        );
        if (error) throw error;
      });
    },
    [householdId, persistFallbackIfNeeded, scheduleDebounced, supabase]
  );

  const touchRefresh = useCallback(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    updateSettings({ lastAutoUpdate: `${getTodayStr()} ${hh}:${mm}` });
  }, [updateSettings]);

  // 전체 교체 (샘플 데이터 DB 적재 / 빈 시트 초기화)
  const replaceWholeWorkspace = useCallback(
    async (nextState: LabState) => {
      setState(nextState);
      persistFallbackIfNeeded(nextState);

      if (dbStatusRef.current !== 'connected' || !portfolioIdRef.current) return;
      const pid = portfolioIdRef.current;
      setSyncState('saving');
      try {
        // 기존 자식 레코드 삭제 후 새 데이터 일괄 반영
        await Promise.all([
          supabase.from('pm_transactions').delete().eq('portfolio_id', pid),
          supabase.from('pm_targets').delete().eq('portfolio_id', pid),
          supabase.from('pm_quotes').delete().eq('portfolio_id', pid),
          supabase.from('pm_monthly_records').delete().eq('portfolio_id', pid),
        ]);

        const { error: metaErr } = await supabase
          .from('pm_portfolios')
          .update({
            settings: nextState.settings,
            calendar_plan: nextState.calendar,
            fire_plan: nextState.fire,
            bm2: nextState.bm2,
            bm3: nextState.bm3,
            benchmarks: nextState.benchmarks,
            updated_at: new Date().toISOString(),
          })
          .eq('id', pid);
        if (metaErr) throw metaErr;

        if (nextState.txs.length > 0) {
          const { data: insertedTxs, error: txErr } = await supabase
            .from('pm_transactions')
            .insert(
              nextState.txs.map((t, idx) => ({
                portfolio_id: pid,
                household_id: householdId,
                tx_date: t.date,
                tx_type: t.type,
                name: t.name,
                ticker: t.ticker,
                qty: t.qty,
                price: t.price,
                thesis: t.thesis,
                memo: t.memo,
                actual_krw: t.actualKrw ?? null,
                sort_order: idx,
              }))
            )
            .select('id, tx_date, tx_type, name, ticker, qty, price, thesis, memo, actual_krw, sort_order')
            .order('sort_order', { ascending: true });
          if (txErr) throw txErr;
          if (insertedTxs) {
            setState((prev) => ({
              ...prev,
              txs: (insertedTxs as DbTxRow[]).map((r) => ({
                id: r.id,
                date: r.tx_date,
                type: r.tx_type as TxType,
                name: r.name,
                ticker: r.ticker,
                qty: Number(r.qty),
                price: Number(r.price),
                thesis: r.thesis,
                memo: r.memo,
                actualKrw: r.actual_krw != null ? Number(r.actual_krw) : null,
              })),
            }));
          }
        }

        if (nextState.targets.length > 0) {
          const { data: insertedTargets, error: tgErr } = await supabase
            .from('pm_targets')
            .insert(
              nextState.targets.map((t, idx) => ({
                portfolio_id: pid,
                household_id: householdId,
                name: t.name,
                target_weight: t.targetWeight,
                target_price: t.targetPrice,
                sort_order: idx,
              }))
            )
            .select('id, name, target_weight, target_price, sort_order')
            .order('sort_order', { ascending: true });
          if (tgErr) throw tgErr;
          if (insertedTargets) {
            setState((prev) => ({
              ...prev,
              targets: (insertedTargets as DbTargetRow[]).map((r) => ({
                id: r.id,
                name: r.name,
                targetWeight: r.target_weight != null ? Number(r.target_weight) : null,
                targetPrice: r.target_price != null ? Number(r.target_price) : null,
              })),
            }));
          }
        }

        const quoteRows = Object.values(nextState.quotes);
        if (quoteRows.length > 0) {
          const { error: qErr } = await supabase.from('pm_quotes').insert(
            quoteRows.map((q) => ({
              portfolio_id: pid,
              household_id: householdId,
              ticker: q.ticker,
              name: q.name,
              price: q.price,
              market_cap_eok: q.marketCapEok,
            }))
          );
          if (qErr) throw qErr;
        }

        const filledMonthly = nextState.monthly.filter(
          (m) => m.totalAsset != null || m.stockEval != null || m.kospi != null
        );
        if (filledMonthly.length > 0) {
          const { error: mErr } = await supabase.from('pm_monthly_records').insert(
            filledMonthly.map((m) => ({
              portfolio_id: pid,
              household_id: householdId,
              record_month: m.month,
              total_asset: m.totalAsset,
              stock_eval: m.stockEval,
              kospi: m.kospi,
            }))
          );
          if (mErr) throw mErr;
        }

        markSaved();
      } catch (e) {
        markError(e instanceof Error ? e.message : '워크스페이스 DB 반영에 실패했습니다.');
      }
    },
    [householdId, markError, markSaved, persistFallbackIfNeeded, supabase]
  );

  const loadSampleData = useCallback(async () => {
    await replaceWholeWorkspace(createSampleState(fallbackFx));
  }, [fallbackFx, replaceWholeWorkspace]);

  const clearAllData = useCallback(async () => {
    await replaceWholeWorkspace(createEmptyState(fallbackFx));
  }, [fallbackFx, replaceWholeWorkspace]);

  return {
    state,
    dbStatus,
    syncState,
    errorMsg,
    reload: loadFromDb,
    addTx,
    deleteTx,
    sortTxsByDate,
    updateSettings,
    updateCalendar,
    updateFire,
    changeBm,
    updateBenchmark,
    addTarget,
    updateTarget,
    deleteTarget,
    updateQuote,
    updateMonthly,
    touchRefresh,
    loadSampleData,
    clearAllData,
  };
}
