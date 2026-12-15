'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createInitialDemoState,
  DEMO_STORAGE_KEY,
  type DemoLedgerState,
} from '@/lib/demoData';
import { createClient } from '@/lib/supabase/client';
import type {
  Account,
  Category,
  Household,
  HouseholdMember,
  MarketPrice,
  PortfolioHolding,
  Transaction,
} from '@/types/database';

function applyTransactionBalance(
  accounts: Account[],
  tx: Pick<Transaction, 'flow_type' | 'account_id' | 'to_account_id' | 'amount'>,
  direction: 1 | -1
): Account[] {
  return accounts.map((acc) => {
    let delta = 0;
    if (tx.flow_type === 'INCOME' && acc.id === tx.account_id) {
      delta = tx.amount * direction;
    } else if (tx.flow_type === 'EXPENSE' && acc.id === tx.account_id) {
      delta = -tx.amount * direction;
    } else if (tx.flow_type === 'TRANSFER' && tx.to_account_id) {
      if (acc.id === tx.account_id) delta -= tx.amount * direction;
      if (acc.id === tx.to_account_id) delta += tx.amount * direction;
    }
    return delta === 0 ? acc : { ...acc, balance: acc.balance + delta };
  });
}

function loadDemoStateFromStorage(): DemoLedgerState {
  if (typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as DemoLedgerState;
      }
    } catch {
      // 손상된 세션 스토리지는 초기 샘플 데이터로 복구
    }
  }
  return createInitialDemoState();
}

export function useLedgerData(userId: string, isDemo = false) {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [activeHouseholdId, setActiveHouseholdId] = useState<string>('');
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [prices, setPrices] = useState<Record<string, MarketPrice>>({});

  const applyDemoState = useCallback((state: DemoLedgerState) => {
    setHouseholds(state.households);
    setActiveHouseholdId(state.activeHouseholdId);
    setMembers(state.members);
    setAccounts(state.accounts);
    setCategories(state.categories);
    setTransactions(state.transactions);
    setHoldings(state.holdings);
    setPrices(state.prices);
    setLoading(false);
  }, []);

  const persistDemoState = useCallback((next: DemoLedgerState) => {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 스토리지 용량 초과 등은 무시
      }
    }
  }, []);

  // 1. 소속 가구 목록 조회
  const loadHouseholds = useCallback(async () => {
    if (isDemo) {
      applyDemoState(loadDemoStateFromStorage());
      return;
    }

    const { data } = await supabase
      .from('households')
      .select('id, name')
      .order('created_at', { ascending: false });

    const list = (data ?? []) as Household[];
    setHouseholds(list);

    const saved = typeof window !== 'undefined'
      ? localStorage.getItem('active_household_id')
      : null;

    if (saved && list.some((h) => h.id === saved)) {
      setActiveHouseholdId(saved);
    } else if (list.length > 0) {
      setActiveHouseholdId(list[0].id);
    } else {
      setLoading(false);
    }
  }, [applyDemoState, isDemo, supabase]);

  // 2. 선택된 가구의 전체 데이터 병렬 조회
  const refresh = useCallback(async (targetId?: string) => {
    if (isDemo) {
      applyDemoState(loadDemoStateFromStorage());
      return;
    }

    const hId = targetId || activeHouseholdId;
    if (!hId) return;

    setLoading(true);
    const [memRes, accRes, catRes, txRes, holdRes, priceRes] = await Promise.all([
      supabase
        .from('household_members')
        .select('household_id, user_id, role, profile:profiles(id, email, display_name, avatar_url)')
        .eq('household_id', hId),
      supabase
        .from('accounts')
        .select('*')
        .eq('household_id', hId)
        .eq('is_active', true)
        .order('created_at'),
      supabase
        .from('categories')
        .select('*')
        .eq('household_id', hId)
        .order('sort_order'),
      supabase
        .from('transactions')
        .select('*, creator:profiles(display_name)')
        .eq('household_id', hId)
        .order('trans_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(2000),
      supabase
        .from('portfolio_holdings')
        .select('*')
        .eq('household_id', hId)
        .order('ticker'),
      supabase.from('market_prices').select('*'),
    ]);

    setMembers((memRes.data ?? []) as unknown as HouseholdMember[]);
    setAccounts((accRes.data ?? []).map((a) => ({ ...a, balance: Number(a.balance) })));
    setCategories((catRes.data ?? []).map((c) => ({ ...c, monthly_budget: Number(c.monthly_budget) })));
    setTransactions((txRes.data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })) as unknown as Transaction[]);
    setHoldings(
      (holdRes.data ?? []).map((h) => ({
        ...h,
        quantity: Number(h.quantity),
        avg_price: Number(h.avg_price),
      }))
    );

    const priceMap: Record<string, MarketPrice> = {};
    (priceRes.data ?? []).forEach((p) => {
      priceMap[p.ticker] = { ...p, close_price: Number(p.close_price) };
    });
    setPrices(priceMap);
    setLoading(false);
  }, [activeHouseholdId, applyDemoState, isDemo, supabase]);

  useEffect(() => {
    loadHouseholds();
  }, [loadHouseholds]);

  useEffect(() => {
    if (!isDemo && activeHouseholdId) {
      localStorage.setItem('active_household_id', activeHouseholdId);
      refresh(activeHouseholdId);
    }
  }, [activeHouseholdId, isDemo, refresh]);

  const updateDemoSnapshot = (updater: (prev: DemoLedgerState) => DemoLedgerState) => {
    const prev: DemoLedgerState = {
      households,
      activeHouseholdId,
      members,
      accounts,
      categories,
      transactions,
      holdings,
      prices,
    };
    const next = updater(prev);
    applyDemoState(next);
    persistDemoState(next);
  };

  // --- CRUD 액션 ---
  const addTransaction = async (payload: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>) => {
    if (isDemo) {
      const newTx: Transaction = {
        ...payload,
        id: `demo-tx-${crypto.randomUUID()}`,
        household_id: activeHouseholdId,
        created_by: userId,
        creator: { display_name: '체험 사용자' },
      };
      updateDemoSnapshot((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions].sort((a, b) =>
          b.trans_date.localeCompare(a.trans_date)
        ),
        accounts: applyTransactionBalance(prev.accounts, newTx, 1),
      }));
      return;
    }

    const { error } = await supabase.from('transactions').insert({
      ...payload,
      household_id: activeHouseholdId,
      created_by: userId,
    });
    if (error) throw error;
    await refresh();
  };

  const addTransactionsBatch = async (
    items: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>[]
  ) => {
    if (items.length === 0) return;

    if (isDemo) {
      const newTxs: Transaction[] = items.map((item) => ({
        ...item,
        id: `demo-tx-${crypto.randomUUID()}`,
        household_id: activeHouseholdId,
        created_by: userId,
        creator: { display_name: '체험 사용자' },
      }));
      updateDemoSnapshot((prev) => {
        const nextAccounts = newTxs.reduce(
          (accs, tx) => applyTransactionBalance(accs, tx, 1),
          prev.accounts
        );
        return {
          ...prev,
          transactions: [...newTxs, ...prev.transactions].sort((a, b) =>
            b.trans_date.localeCompare(a.trans_date)
          ),
          accounts: nextAccounts,
        };
      });
      return;
    }

    const { error } = await supabase.from('transactions').insert(
      items.map((item) => ({
        ...item,
        household_id: activeHouseholdId,
        created_by: userId,
      }))
    );
    if (error) throw error;
    await refresh();
  };

  const deleteTransaction = async (id: string) => {
    if (isDemo) {
      const target = transactions.find((t) => t.id === id);
      if (!target) return;
      updateDemoSnapshot((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
        accounts: applyTransactionBalance(prev.accounts, target, -1),
      }));
      return;
    }

    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const updateTransaction = async (
    id: string,
    payload: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>
  ) => {
    if (isDemo) {
      const existing = transactions.find((t) => t.id === id);
      if (!existing) return;
      const updatedTx: Transaction = {
        ...existing,
        ...payload,
      };
      updateDemoSnapshot((prev) => {
        const revertedAccounts = applyTransactionBalance(prev.accounts, existing, -1);
        const nextAccounts = applyTransactionBalance(revertedAccounts, updatedTx, 1);
        return {
          ...prev,
          transactions: prev.transactions
            .map((t) => (t.id === id ? updatedTx : t))
            .sort((a, b) => b.trans_date.localeCompare(a.trans_date)),
          accounts: nextAccounts,
        };
      });
      return;
    }

    const { error } = await supabase
      .from('transactions')
      .update(payload)
      .eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const upsertHolding = async (
    payload: Omit<PortfolioHolding, 'id' | 'household_id'> & { id?: string }
  ) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => {
        const idx = prev.holdings.findIndex(
          (h) => h.account_id === payload.account_id && h.ticker === payload.ticker
        );
        const nextHolding: PortfolioHolding = {
          ...payload,
          id: idx >= 0 ? prev.holdings[idx].id : payload.id ?? `demo-hold-${crypto.randomUUID()}`,
          household_id: prev.activeHouseholdId,
        };
        const nextHoldings =
          idx >= 0
            ? prev.holdings.map((h, i) => (i === idx ? nextHolding : h))
            : [...prev.holdings, nextHolding].sort((a, b) => a.ticker.localeCompare(b.ticker));
        return { ...prev, holdings: nextHoldings };
      });
      return;
    }

    const { error } = await supabase.from('portfolio_holdings').upsert(
      { ...payload, household_id: activeHouseholdId, updated_at: new Date().toISOString() },
      { onConflict: 'account_id,ticker' }
    );
    if (error) throw error;
    await refresh();
  };

  const deleteHolding = async (id: string) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        holdings: prev.holdings.filter((h) => h.id !== id),
      }));
      return;
    }

    const { error } = await supabase.from('portfolio_holdings').delete().eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const addAccount = async (payload: Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'>) => {
    if (isDemo) {
      const nextAccount: Account = {
        ...payload,
        id: `demo-acc-${crypto.randomUUID()}`,
        household_id: activeHouseholdId,
        currency: 'KRW',
        is_active: true,
      };
      updateDemoSnapshot((prev) => ({
        ...prev,
        accounts: [...prev.accounts, nextAccount],
      }));
      return;
    }

    const { error } = await supabase.from('accounts').insert({
      ...payload,
      household_id: activeHouseholdId,
      currency: 'KRW',
    });
    if (error) throw error;
    await refresh();
  };

  const updateAccountBalance = async (id: string, balance: number) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === id ? { ...a, balance } : a)),
      }));
      return;
    }

    const { error } = await supabase.from('accounts').update({ balance }).eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const addCategory = async (
    payload: Pick<Category, 'name' | 'flow_type' | 'default_expense_type' | 'monthly_budget'>
  ) => {
    if (isDemo) {
      const nextCategory: Category = {
        ...payload,
        id: `demo-cat-${crypto.randomUUID()}`,
        household_id: activeHouseholdId,
        sort_order: categories.length + 1,
      };
      updateDemoSnapshot((prev) => ({
        ...prev,
        categories: [...prev.categories, nextCategory],
      }));
      return;
    }

    const { error } = await supabase.from('categories').insert({
      ...payload,
      household_id: activeHouseholdId,
      sort_order: categories.length + 1,
    });
    if (error) throw error;
    await refresh();
  };

  const createInviteCode = async (): Promise<string> => {
    if (isDemo) {
      return 'DEMO2026';
    }

    const { data, error } = await supabase.rpc('create_household_invite', {
      p_household_id: activeHouseholdId,
    });
    if (error) throw error;
    return data as string;
  };

  const acceptInviteCode = async (code: string) => {
    if (isDemo) {
      throw new Error('체험 모드에서는 가족 가계부 합류를 사용할 수 없습니다. 로그인 후 이용해 주세요.');
    }

    const { data, error } = await supabase.rpc('accept_household_invite', { p_code: code });
    if (error) throw error;
    await loadHouseholds();
    setActiveHouseholdId(data as string);
  };

  const usdKrw = prices['USDKRW=X']?.close_price ?? 1400;

  return {
    loading,
    households,
    activeHouseholdId,
    setActiveHouseholdId,
    members,
    accounts,
    categories,
    transactions,
    holdings,
    prices,
    usdKrw,
    refresh,
    addTransaction,
    addTransactionsBatch,
    updateTransaction,
    deleteTransaction,
    upsertHolding,
    deleteHolding,
    addAccount,
    updateAccountBalance,
    addCategory,
    createInviteCode,
    acceptInviteCode,
  };
}
