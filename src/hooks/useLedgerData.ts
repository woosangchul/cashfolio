'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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

export function useLedgerData(userId: string) {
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

  // 1. 소속 가구 목록 조회
  const loadHouseholds = useCallback(async () => {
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
  }, [supabase]);

  // 2. 선택된 가구의 전체 데이터 병렬 조회
  const refresh = useCallback(async (targetId?: string) => {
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
        .limit(1000),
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
  }, [activeHouseholdId, supabase]);

  useEffect(() => {
    loadHouseholds();
  }, [loadHouseholds]);

  useEffect(() => {
    if (activeHouseholdId) {
      localStorage.setItem('active_household_id', activeHouseholdId);
      refresh(activeHouseholdId);
    }
  }, [activeHouseholdId, refresh]);

  // --- CRUD 액션 ---
  const addTransaction = async (payload: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>) => {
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
    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const upsertHolding = async (
    payload: Omit<PortfolioHolding, 'id' | 'household_id'> & { id?: string }
  ) => {
    const { error } = await supabase.from('portfolio_holdings').upsert(
      { ...payload, household_id: activeHouseholdId, updated_at: new Date().toISOString() },
      { onConflict: 'account_id,ticker' }
    );
    if (error) throw error;
    await refresh();
  };

  const deleteHolding = async (id: string) => {
    const { error } = await supabase.from('portfolio_holdings').delete().eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const addAccount = async (payload: Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'>) => {
    const { error } = await supabase.from('accounts').insert({
      ...payload,
      household_id: activeHouseholdId,
      currency: 'KRW',
    });
    if (error) throw error;
    await refresh();
  };

  const updateAccountBalance = async (id: string, balance: number) => {
    const { error } = await supabase.from('accounts').update({ balance }).eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const addCategory = async (
    payload: Pick<Category, 'name' | 'flow_type' | 'default_expense_type' | 'monthly_budget'>
  ) => {
    const { error } = await supabase.from('categories').insert({
      ...payload,
      household_id: activeHouseholdId,
      sort_order: categories.length + 1,
    });
    if (error) throw error;
    await refresh();
  };

  const createInviteCode = async (): Promise<string> => {
    const { data, error } = await supabase.rpc('create_household_invite', {
      p_household_id: activeHouseholdId,
    });
    if (error) throw error;
    return data as string;
  };

  const acceptInviteCode = async (code: string) => {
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
