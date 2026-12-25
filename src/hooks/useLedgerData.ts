'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createInitialDemoState,
  DEFAULT_HOUSEHOLD_SETTINGS,
  DEMO_STORAGE_KEY,
  type DemoLedgerState,
} from '@/lib/demoData';
import { createClient } from '@/lib/supabase/client';
import type {
  Account,
  Category,
  Household,
  HouseholdMember,
  HouseholdSettings,
  MarketPrice,
  MonthlySnapshot,
  PortfolioHolding,
  SavingsGoal,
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
  const [settings, setSettings] = useState<HouseholdSettings>(() => ({
    household_id: '',
    ...DEFAULT_HOUSEHOLD_SETTINGS,
  }));
  const [snapshots, setSnapshots] = useState<MonthlySnapshot[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);

  const applyDemoState = useCallback((state: DemoLedgerState) => {
    setHouseholds(state.households);
    setActiveHouseholdId(state.activeHouseholdId);
    setMembers(state.members);
    setAccounts(state.accounts);
    setCategories(state.categories);
    setTransactions(state.transactions);
    setHoldings(state.holdings);
    setPrices(state.prices);
    setSettings(
      state.settings ?? {
        household_id: state.activeHouseholdId,
        ...DEFAULT_HOUSEHOLD_SETTINGS,
      }
    );
    setSnapshots(state.snapshots ?? []);
    setSavingsGoals(state.savingsGoals ?? []);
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

    const saved =
      typeof window !== 'undefined' ? localStorage.getItem('active_household_id') : null;

    if (saved && list.some((h) => h.id === saved)) {
      setActiveHouseholdId(saved);
    } else if (list.length > 0) {
      setActiveHouseholdId(list[0].id);
    } else {
      setLoading(false);
    }
  }, [applyDemoState, isDemo, supabase]);

  // 2. 선택된 가구의 전체 데이터 병렬 조회
  const refresh = useCallback(
    async (targetId?: string) => {
      if (isDemo) {
        applyDemoState(loadDemoStateFromStorage());
        return;
      }

      const hId = targetId || activeHouseholdId;
      if (!hId) return;

      setLoading(true);
      const [memRes, accRes, catRes, txRes, holdRes, priceRes, settingsRes, snapRes, goalsRes] =
        await Promise.all([
          supabase
            .from('household_members')
            .select(
              'household_id, user_id, role, profile:profiles(id, email, display_name, avatar_url)'
            )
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
          supabase
            .from('household_settings')
            .select('*')
            .eq('household_id', hId)
            .maybeSingle(),
          supabase
            .from('monthly_snapshots')
            .select('*')
            .eq('household_id', hId)
            .order('snapshot_month', { ascending: true }),
          supabase
            .from('savings_goals')
            .select('*')
            .eq('household_id', hId)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: false }),
        ]);

      setMembers((memRes.data ?? []) as unknown as HouseholdMember[]);
      setAccounts(
        (accRes.data ?? []).map((a) => ({
          ...a,
          balance: Number(a.balance),
          initial_balance: a.initial_balance != null ? Number(a.initial_balance) : null,
          interest_rate: a.interest_rate != null ? Number(a.interest_rate) : null,
          billing_day: a.billing_day != null ? Number(a.billing_day) : null,
        }))
      );
      setCategories(
        (catRes.data ?? []).map((c) => ({ ...c, monthly_budget: Number(c.monthly_budget) }))
      );
      setTransactions(
        (txRes.data ?? []).map((t) => ({
          ...t,
          amount: Number(t.amount),
        })) as unknown as Transaction[]
      );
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

      if (settingsRes.data && !settingsRes.error) {
        const sData = settingsRes.data as Partial<HouseholdSettings>;
        setSettings({
          household_id: hId,
          target_alloc: {
            ...DEFAULT_HOUSEHOLD_SETTINGS.target_alloc,
            ...(sData.target_alloc ?? {}),
          },
          goals: {
            ...DEFAULT_HOUSEHOLD_SETTINGS.goals,
            ...(sData.goals ?? {}),
          },
          tax_limit: {
            ...DEFAULT_HOUSEHOLD_SETTINGS.tax_limit,
            ...(sData.tax_limit ?? {}),
          },
        });
      } else {
        setSettings({ household_id: hId, ...DEFAULT_HOUSEHOLD_SETTINGS });
      }

      if (snapRes.data && !snapRes.error) {
        setSnapshots(
          snapRes.data.map((s) => ({
            ...s,
            cash_and_bank_krw: Number(s.cash_and_bank_krw),
            card_debt_krw: Number(s.card_debt_krw),
            stock_eval_krw: Number(s.stock_eval_krw),
            net_worth_krw: Number(s.net_worth_krw),
          }))
        );
      } else {
        setSnapshots([]);
      }

      if (goalsRes.data && !goalsRes.error) {
        setSavingsGoals(
          goalsRes.data.map((g) => ({
            ...g,
            target_amount: Number(g.target_amount),
            monthly_plan: g.monthly_plan != null ? Number(g.monthly_plan) : null,
            sort_order: Number(g.sort_order ?? 0),
          })) as SavingsGoal[]
        );
      } else {
        setSavingsGoals([]);
      }

      setLoading(false);
    },
    [activeHouseholdId, applyDemoState, isDemo, supabase]
  );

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
      settings,
      snapshots,
      savingsGoals,
    };
    const next = updater(prev);
    applyDemoState(next);
    persistDemoState(next);
  };

  // --- CRUD 액션 ---
  const addTransaction = async (
    payload: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>
  ) => {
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

    const { error } = await supabase.from('transactions').update(payload).eq('id', id);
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

  const addAccount = async (
    payload: Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'> &
      Partial<
        Pick<
          Account,
          | 'institution_name'
          | 'sub_type'
          | 'initial_balance'
          | 'interest_rate'
          | 'repay_method'
          | 'billing_day'
        >
      >
  ) => {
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
      return nextAccount;
    }

    const baseRow = {
      name: payload.name,
      type: payload.type,
      owner_name: payload.owner_name,
      balance: payload.balance,
      household_id: activeHouseholdId,
      currency: 'KRW',
    };

    const extendedRow = {
      ...baseRow,
      ...(payload.institution_name !== undefined && { institution_name: payload.institution_name }),
      ...(payload.sub_type !== undefined && { sub_type: payload.sub_type }),
      ...(payload.initial_balance !== undefined && { initial_balance: payload.initial_balance }),
      ...(payload.interest_rate !== undefined && { interest_rate: payload.interest_rate }),
      ...(payload.repay_method !== undefined && { repay_method: payload.repay_method }),
      ...(payload.billing_day !== undefined && { billing_day: payload.billing_day }),
    };

    const { data, error } = await supabase
      .from('accounts')
      .insert(extendedRow)
      .select('*')
      .single();
    if (error) throw error;
    await refresh();
    return data
      ? ({
          ...data,
          balance: Number(data.balance),
        } as Account)
      : undefined;
  };

  const addSavingsGoal = async (
    payload: Omit<SavingsGoal, 'id' | 'household_id' | 'sort_order' | 'created_at'>
  ) => {
    if (isDemo) {
      const nextGoal: SavingsGoal = {
        ...payload,
        id: `demo-goal-${crypto.randomUUID()}`,
        household_id: activeHouseholdId,
        sort_order: savingsGoals.length + 1,
        created_at: new Date().toISOString(),
      };
      updateDemoSnapshot((prev) => ({
        ...prev,
        savingsGoals: [...(prev.savingsGoals ?? []), nextGoal],
      }));
      return;
    }

    const { error } = await supabase.from('savings_goals').insert({
      ...payload,
      household_id: activeHouseholdId,
      sort_order: savingsGoals.length + 1,
    });
    if (error) throw error;
    await refresh();
  };

  const updateSavingsGoal = async (
    id: string,
    patch: Partial<Omit<SavingsGoal, 'id' | 'household_id' | 'created_at'>>
  ) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        savingsGoals: (prev.savingsGoals ?? []).map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
      return;
    }

    const { error } = await supabase.from('savings_goals').update(patch).eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const deleteSavingsGoal = async (id: string) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        savingsGoals: (prev.savingsGoals ?? []).filter((g) => g.id !== id),
      }));
      return;
    }

    const { error } = await supabase.from('savings_goals').delete().eq('id', id);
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

  const updateAccount = async (
    id: string,
    patch: Partial<
      Pick<
        Account,
        | 'name'
        | 'type'
        | 'owner_name'
        | 'balance'
        | 'institution_name'
        | 'sub_type'
        | 'initial_balance'
        | 'interest_rate'
        | 'repay_method'
        | 'billing_day'
      >
    >
  ) => {
    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
      return;
    }

    const { error } = await supabase.from('accounts').update(patch).eq('id', id);
    if (error) throw error;
    await refresh();
  };

  const deleteAccount = async (id: string) => {
    const hasLinkedGoals = savingsGoals.some((g) => g.account_id === id);
    const hasLinkedHoldings = holdings.some((h) => h.account_id === id);

    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
        savingsGoals: (prev.savingsGoals ?? []).filter((g) => g.account_id !== id),
        holdings: prev.holdings.filter((h) => h.account_id !== id),
      }));
      return;
    }

    if (hasLinkedGoals) {
      const { error: goalErr } = await supabase
        .from('savings_goals')
        .delete()
        .eq('account_id', id);
      if (goalErr) throw goalErr;
    }

    if (hasLinkedHoldings) {
      const { error: holdErr } = await supabase
        .from('portfolio_holdings')
        .delete()
        .eq('account_id', id);
      if (holdErr) throw holdErr;
    }

    // transactions.account_id / to_account_id는 ON DELETE RESTRICT이므로 소프트 삭제(비활성화)로 처리
    const { error } = await supabase.from('accounts').update({ is_active: false }).eq('id', id);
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

  const updateCategoryBudgets = async (updates: Record<string, number>) => {
    const entries = Object.entries(updates);
    if (entries.length === 0) return;

    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          updates[c.id] !== undefined ? { ...c, monthly_budget: updates[c.id] } : c
        ),
      }));
      return;
    }

    await Promise.all(
      entries.map(([id, monthly_budget]) =>
        supabase.from('categories').update({ monthly_budget }).eq('id', id).then(({ error }) => {
          if (error) throw error;
        })
      )
    );
    await refresh();
  };

  const updateHouseholdSettings = async (
    patch: Partial<Pick<HouseholdSettings, 'target_alloc' | 'goals' | 'tax_limit'>>
  ) => {
    const nextSettings: HouseholdSettings = {
      household_id: activeHouseholdId,
      target_alloc: patch.target_alloc ?? settings.target_alloc,
      goals: patch.goals ?? settings.goals,
      tax_limit: patch.tax_limit ?? settings.tax_limit,
    };

    if (isDemo) {
      updateDemoSnapshot((prev) => ({
        ...prev,
        settings: nextSettings,
      }));
      return;
    }

    setSettings(nextSettings);
    const { error } = await supabase.from('household_settings').upsert(
      {
        ...nextSettings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'household_id' }
    );
    if (error) throw error;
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
      throw new Error(
        '체험 모드에서는 가족 가계부 합류를 사용할 수 없습니다. 로그인 후 이용해 주세요.'
      );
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
    settings,
    snapshots,
    savingsGoals,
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
    updateAccount,
    deleteAccount,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    addCategory,
    updateCategoryBudgets,
    updateHouseholdSettings,
    createInviteCode,
    acceptInviteCode,
  };
}
