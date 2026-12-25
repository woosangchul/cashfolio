'use client';

import { useEffect, useMemo, useState } from 'react';
import { CreditCard, Landmark, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import type {
  Account,
  AccountType,
  MarketPrice,
  PortfolioHolding,
  SavingsGoal,
  Transaction,
} from '@/types/database';
import { formatCompactKRW, formatKRW } from '@/lib/format';
import SavingsGoalsPanel from './SavingsGoalsPanel';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;
type AddAccountInput = Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'> &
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
  >;

export type AccountsSubTab = 'accounts' | 'goals';

interface Props {
  accounts: Account[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  monthKey: string;
  usdKrw: number;
  hideAmounts?: boolean;
  subTab: AccountsSubTab;
  onSubTabChange: (tab: AccountsSubTab) => void;
  focusedGoalId?: string | null;
  onClearFocusedGoal?: () => void;
  onAddAccount: (p: AddAccountInput) => Promise<Account | undefined>;
  onUpdateAccount: (id: string, patch: Partial<AddAccountInput>) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onAddTransaction: (payload: TransactionInput) => Promise<void>;
  onAddSavingsGoal: (
    p: Omit<SavingsGoal, 'id' | 'household_id' | 'sort_order' | 'created_at'>
  ) => Promise<void>;
  onUpdateSavingsGoal: (
    id: string,
    patch: Partial<Omit<SavingsGoal, 'id' | 'household_id' | 'created_at'>>
  ) => Promise<void>;
  onDeleteSavingsGoal: (id: string) => Promise<void>;
}

const TYPE_META: Record<AccountType, { badge: string; label: string; bg: string; text: string }> = {
  BANK: { badge: '입출', label: '입출금 · 예금', bg: 'bg-[#E8F3FF]', text: 'text-[#0059B9]' },
  BROKERAGE: { badge: '증권', label: '증권 · 투자', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' },
  CASH: { badge: '현금', label: '현금 · 기타', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' },
  CARD: { badge: '카드', label: '신용카드', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' },
  LOAN: { badge: '대출', label: '대출 · 마이너스', bg: 'bg-[#FFF0F1]', text: 'text-[#C93945]' },
};

export function getAccountBadgeMeta(account: Account) {
  const lower = account.name.toLowerCase();
  if (account.type === 'LOAN' || (account.balance < 0 && account.type !== 'CARD')) {
    return TYPE_META.LOAN;
  }
  if (account.sub_type === 'SAVINGS') {
    return { badge: '저축', label: '목적별 저축', bg: 'bg-[#E8F3FF]', text: 'text-[#0059B9]' };
  }
  if (account.sub_type === 'CMA' || lower.includes('cma')) {
    return { badge: 'CMA', label: 'CMA · 비상금', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  }
  if (
    account.sub_type === 'PENSION' ||
    account.sub_type === 'ISA' ||
    lower.includes('연금') ||
    lower.includes('isa') ||
    lower.includes('irp')
  ) {
    return { badge: '연금', label: '절세 · 연금', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  }
  if (lower.includes('금') || lower.includes('채권')) {
    return { badge: '금', label: '현물 · 채권', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' };
  }
  return TYPE_META[account.type];
}

export default function AccountsView({
  accounts,
  holdings,
  prices,
  transactions,
  savingsGoals,
  monthKey,
  usdKrw,
  hideAmounts = false,
  subTab,
  onSubTabChange,
  focusedGoalId = null,
  onClearFocusedGoal,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddTransaction,
  onAddSavingsGoal,
  onUpdateSavingsGoal,
  onDeleteSavingsGoal,
}: Props) {
  const [desktopFilter, setDesktopFilter] = useState<'all' | 'cash' | 'invest' | 'debt'>('all');
  const [mobileFilter, setMobileFilter] = useState<'all' | 'asset' | 'debt'>('all');
  const [localGoalFocus, setLocalGoalFocus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Modals: Account Add/Edit, Loan Add/Edit, Loan Repay
  const [activeDialog, setActiveDialog] = useState<'account' | 'loanAdd' | 'loanRepay' | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  // Account Add/Edit Form
  const [accName, setAccName] = useState('');
  const [accCategory, setAccCategory] = useState<'BANK' | 'BROKERAGE' | 'CARD' | 'CASH'>('BANK');
  const [accOwner, setAccOwner] = useState('공동');
  const [accBalance, setAccBalance] = useState('0');

  // Loan Add Form
  const [loanName, setLoanName] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('50000000');
  const [loanBalance, setLoanBalance] = useState('38500000');
  const [loanRate, setLoanRate] = useState('3.85');
  const [loanMethod, setLoanMethod] = useState('원리금균등');
  const [loanPayDay, setLoanPayDay] = useState('25');

  // Loan Repay Form
  const [repayTargetId, setRepayTargetId] = useState('');
  const [repayPrincipal, setRepayPrincipal] = useState('500000');
  const [repayInterest, setRepayInterest] = useState('40930');
  const [repayFromId, setRepayFromId] = useState('');
  const [repayDate, setRepayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repaidDoneThisSession, setRepaidDoneThisSession] = useState(false);

  useEffect(() => {
    const bankAccounts = accounts.filter((a) => a.type === 'BANK' && a.balance >= 0);
    if (!repayFromId || !accounts.some((a) => a.id === repayFromId)) {
      setRepayFromId(bankAccounts[0]?.id ?? '');
    }
  }, [accounts, repayFromId]);

  useEffect(() => {
    if (!activeDialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDialog(null);
        setEditingAccount(null);
        setConfirmDelete(false);
        setDialogError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDialog]);

  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  const goalByAccountId = useMemo(() => {
    const map = new Map<string, SavingsGoal>();
    savingsGoals.forEach((g) => {
      if (g.status !== 'DONE' && !map.has(g.account_id)) {
        map.set(g.account_id, g);
      }
    });
    return map;
  }, [savingsGoals]);

  const activeGoalsCount = useMemo(
    () => savingsGoals.filter((g) => g.status !== 'DONE').length,
    [savingsGoals]
  );

  const stockEvalByAccount = useMemo(() => {
    const map = new Map<string, number>();
    holdings.forEach((h) => {
      const price = prices[h.ticker]?.close_price ?? h.avg_price;
      const fx = h.currency === 'USD' ? usdKrw : 1;
      map.set(h.account_id, (map.get(h.account_id) ?? 0) + h.quantity * price * fx);
    });
    return map;
  }, [holdings, prices, usdKrw]);

  const summary = useMemo(() => {
    let cashTotal = 0;
    let investTotal = 0;
    let debtTotal = 0;

    const enriched = accounts.map((a) => {
      const stockEval = stockEvalByAccount.get(a.id) ?? 0;
      const displayTotal = a.balance + stockEval;
      const isDebt = a.type === 'CARD' || displayTotal < 0;
      const isInvest =
        !isDebt &&
        (a.type === 'BROKERAGE' || /연금|isa|irp|금|채권/i.test(a.name));

      const category: 'cash' | 'invest' | 'debt' = isDebt
        ? 'debt'
        : isInvest
        ? 'invest'
        : 'cash';

      if (category === 'debt') {
        debtTotal += Math.abs(Math.min(0, displayTotal));
      } else if (category === 'invest') {
        investTotal += displayTotal;
      } else {
        cashTotal += displayTotal;
      }

      return { ...a, stockEval, displayTotal, isDebt, category };
    });

    const totalAssets = cashTotal + investTotal;
    const netWorth = totalAssets - debtTotal;
    const debtRatio = totalAssets > 0 ? ((debtTotal / totalAssets) * 100).toFixed(1) : '0.0';
    const cashShare = totalAssets > 0 ? Math.round((cashTotal / totalAssets) * 100) : 0;
    const investShare = totalAssets > 0 ? Math.round((investTotal / totalAssets) * 100) : 0;

    return {
      enriched,
      cashTotal,
      investTotal,
      debtTotal,
      totalAssets,
      netWorth,
      debtRatio,
      cashShare,
      investShare,
    };
  }, [accounts, stockEvalByAccount]);

  const desktopAccounts = useMemo(() => {
    if (desktopFilter === 'all') return summary.enriched;
    return summary.enriched.filter((a) => a.category === desktopFilter);
  }, [summary.enriched, desktopFilter]);

  const mobileAccounts = useMemo(() => {
    if (mobileFilter === 'all') return summary.enriched;
    if (mobileFilter === 'asset') return summary.enriched.filter((a) => !a.isDebt);
    return summary.enriched.filter((a) => a.isDebt);
  }, [summary.enriched, mobileFilter]);

  // 대출 / 카드 상환 추적 대상 계좌
  const debtAccounts = useMemo(
    () => summary.enriched.filter((a) => a.isDebt),
    [summary.enriched]
  );

  const primaryLoan = useMemo(() => {
    const nonCardLoan = debtAccounts.find((a) => a.type !== 'CARD');
    return nonCardLoan ?? debtAccounts[0] ?? null;
  }, [debtAccounts]);

  useEffect(() => {
    if (!repayTargetId || !debtAccounts.some((d) => d.id === repayTargetId)) {
      setRepayTargetId(primaryLoan?.id ?? '');
    }
  }, [debtAccounts, primaryLoan, repayTargetId]);

  const primaryLoanMeta = useMemo(() => {
    if (!primaryLoan) return null;
    const currentAbs = Math.abs(primaryLoan.displayTotal);
    const initialPrincipal =
      primaryLoan.initial_balance && primaryLoan.initial_balance > 0
        ? primaryLoan.initial_balance
        : Math.round(currentAbs * 1.25);
    const annualRate =
      primaryLoan.interest_rate != null
        ? primaryLoan.interest_rate
        : primaryLoan.type === 'CARD'
        ? 0
        : 3.85;
    const repaidAmount = Math.max(0, initialPrincipal - currentAbs);
    const repaidPct =
      initialPrincipal > 0 ? Math.min(100, Math.round((repaidAmount / initialPrincipal) * 100)) : 0;
    const monthlyInterest = Math.round((currentAbs * (annualRate / 100)) / 12);
    const payDay = primaryLoan.billing_day ?? 25;
    return { initialPrincipal, annualRate, repaidAmount, repaidPct, monthlyInterest, payDay, currentAbs };
  }, [primaryLoan]);

  const recentRepayTxs = useMemo(() => {
    const debtIds = new Set(debtAccounts.map((d) => d.id));
    return transactions
      .filter(
        (t) =>
          (t.flow_type === 'TRANSFER' && t.to_account_id && debtIds.has(t.to_account_id)) ||
          /상환|대출|이자|카드/.test(t.memo)
      )
      .slice(0, 3);
  }, [transactions, debtAccounts]);

  const closeDialog = () => {
    setActiveDialog(null);
    setEditingAccount(null);
    setConfirmDelete(false);
    setDialogError(null);
  };

  const openAddAccountModal = () => {
    setEditingAccount(null);
    setConfirmDelete(false);
    setDialogError(null);
    setAccName('');
    setAccCategory('BANK');
    setAccOwner('공동');
    setAccBalance('0');
    setActiveDialog('account');
  };

  const openAddLoanModal = () => {
    setEditingAccount(null);
    setConfirmDelete(false);
    setDialogError(null);
    setLoanName('');
    setLoanPrincipal('50000000');
    setLoanBalance('38500000');
    setLoanRate('3.85');
    setLoanMethod('원리금균등');
    setLoanPayDay('25');
    setActiveDialog('loanAdd');
  };

  const openEditAccountModal = (acc: Account) => {
    setEditingAccount(acc);
    setConfirmDelete(false);
    setDialogError(null);
    if (acc.type === 'LOAN') {
      const absBal = Math.abs(acc.balance);
      setLoanName(acc.name);
      setLoanPrincipal(String(acc.initial_balance != null && acc.initial_balance > 0 ? acc.initial_balance : absBal));
      setLoanBalance(String(absBal));
      setLoanRate(String(acc.interest_rate ?? 0));
      setLoanMethod(acc.repay_method || '원리금균등');
      setLoanPayDay(String(acc.billing_day ?? 25));
      setActiveDialog('loanAdd');
    } else {
      setAccName(acc.name);
      setAccCategory(acc.type);
      setAccOwner(acc.owner_name || '공동');
      setAccBalance(String(acc.balance));
      setActiveDialog('account');
    }
  };

  const deleteImpact = useMemo(() => {
    if (!editingAccount) {
      return { goalCount: 0, holdingCount: 0, txCount: 0 };
    }
    const id = editingAccount.id;
    return {
      goalCount: savingsGoals.filter((g) => g.account_id === id).length,
      holdingCount: holdings.filter((h) => h.account_id === id).length,
      txCount: transactions.filter((t) => t.account_id === id || t.to_account_id === id).length,
    };
  }, [editingAccount, savingsGoals, holdings, transactions]);

  const handleConfirmDeleteAccount = async () => {
    if (!editingAccount) return;
    setSaving(true);
    setDialogError(null);
    try {
      await onDeleteAccount(editingAccount.id);
      closeDialog();
    } catch (err) {
      setDialogError((err as Error).message || '계좌 삭제 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setSaving(true);
    setDialogError(null);
    try {
      const rawNum = Number(accBalance.replace(/[^0-9-]/g, '')) || 0;
      const signedBalance = accCategory === 'CARD' && rawNum > 0 ? -rawNum : rawNum;
      const payload: AddAccountInput = {
        name: accName.trim(),
        type: accCategory,
        owner_name: accOwner,
        balance: signedBalance,
      };
      if (editingAccount) {
        await onUpdateAccount(editingAccount.id, payload);
      } else {
        await onAddAccount(payload);
      }
      closeDialog();
    } catch (err) {
      setDialogError((err as Error).message || '계좌 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanName.trim()) return;
    setSaving(true);
    setDialogError(null);
    try {
      const balNum = Math.abs(Number(loanBalance.replace(/[^0-9]/g, '')) || 0);
      const prinNum = Math.abs(Number(loanPrincipal.replace(/[^0-9]/g, '')) || balNum);
      const rateNum = Number(loanRate.replace(/[^0-9.]/g, '')) || 0;
      const dayNum = Number(loanPayDay) || 25;

      const payload: AddAccountInput = {
        name: loanName.trim(),
        type: 'LOAN',
        owner_name: editingAccount?.owner_name || '공동',
        balance: -balNum,
        sub_type: 'LOAN',
        initial_balance: prinNum,
        interest_rate: rateNum,
        repay_method: loanMethod,
        billing_day: dayNum,
      };

      if (editingAccount) {
        await onUpdateAccount(editingAccount.id, payload);
      } else {
        await onAddAccount(payload);
      }
      closeDialog();
    } catch (err) {
      setDialogError((err as Error).message || '대출 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoanRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const principalNum = Math.abs(Number(repayPrincipal.replace(/[^0-9]/g, '')) || 0);
    const interestNum = Math.abs(Number(repayInterest.replace(/[^0-9]/g, '')) || 0);
    if (!repayFromId || !repayTargetId || (principalNum <= 0 && interestNum <= 0)) return;

    const targetAcc = accounts.find((a) => a.id === repayTargetId);
    setSaving(true);
    try {
      if (principalNum > 0) {
        await onAddTransaction({
          account_id: repayFromId,
          to_account_id: repayTargetId,
          category_id: null,
          trans_date: repayDate,
          amount: principalNum,
          flow_type: 'TRANSFER',
          expense_type: null,
          is_recurring: false,
          memo: `${targetAcc?.name ?? '대출'} 원금 상환`,
        });
      }
      if (interestNum > 0) {
        await onAddTransaction({
          account_id: repayFromId,
          to_account_id: null,
          category_id: null,
          trans_date: repayDate,
          amount: interestNum,
          flow_type: 'EXPENSE',
          expense_type: 'FIXED',
          is_recurring: false,
          memo: `${targetAcc?.name ?? '대출'} 월 이자 납입`,
        });
      }
      setRepaidDoneThisSession(true);
      setActiveDialog(null);
    } finally {
      setSaving(false);
    }
  };

  const monthNum = Number(monthKey.split('-')[1]);
  const totalRepayPreview =
    (Number(repayPrincipal.replace(/[^0-9]/g, '')) || 0) +
    (Number(repayInterest.replace(/[^0-9]/g, '')) || 0);

  const renderAccountRow = (acc: (typeof summary.enriched)[number]) => {
    const meta = getAccountBadgeMeta(acc);
    const linkedGoal = goalByAccountId.get(acc.id);

    return (
      <li
        key={acc.id}
        onClick={() => openEditAccountModal(acc)}
        className="flex flex-wrap items-center justify-between gap-3 py-3 md:px-2 rounded-[12px] hover:bg-[#F7F8FA] transition-colors group cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center shrink-0 text-[12px] font-semibold ${meta.bg} ${meta.text}`}
          >
            {meta.badge}
          </span>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[14px] font-medium text-[#181C23] truncate">{acc.name}</span>
              {linkedGoal && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLocalGoalFocus(linkedGoal.id);
                    onSubTabChange('goals');
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    linkedGoal.status === 'SPENDING'
                      ? 'bg-[#FEF6E6] text-[#B45309] hover:bg-[#FDE6BD]'
                      : 'bg-[#E8F3FF] text-[#0059B9] hover:bg-[#D5E8FF]'
                  }`}
                >
                  <span>{linkedGoal.emoji}</span>
                  <span className="truncate max-w-[140px]">{linkedGoal.name}</span>
                </button>
              )}
            </div>
            <span className="text-[12px] text-[#4E5968] truncate">
              {acc.owner_name || '공동'} ·{' '}
              {acc.stockEval > 0
                ? `예수금 ${mask(formatCompactKRW(acc.balance))} 포함`
                : linkedGoal
                ? `목표 ${mask(formatCompactKRW(linkedGoal.target_amount, { omitWon: true }))} 연결 계좌`
                : meta.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[15px] font-bold tabular-nums ${
              acc.type === 'CARD'
                ? 'text-[#B45309]'
                : acc.isDebt
                ? 'text-[#C93945]'
                : 'text-[#181C23]'
            }`}
          >
            {mask(formatKRW(acc.displayTotal))}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEditAccountModal(acc);
            }}
            className="p-1.5 rounded-full text-[#858E9A] hover:text-[#181C23] hover:bg-white md:opacity-0 md:group-hover:opacity-100 transition cursor-pointer"
            title="계좌 수정 · 삭제"
            aria-label={`${acc.name} 수정 · 삭제`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* 2-A 안: 계좌 · 대출 | 목적별 저축 세그먼트 전환 */}
      <div
        role="tablist"
        aria-label="계좌 및 목적별 저축 전환"
        className="bg-white p-1.5 rounded-[18px] grid grid-cols-2 gap-1.5 border border-[#ECEEF2]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'accounts'}
          onClick={() => onSubTabChange('accounts')}
          className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[14px] text-[13px] font-bold transition-colors cursor-pointer ${
            subTab === 'accounts'
              ? 'bg-[#E8F3FF] text-[#0059B9]'
              : 'text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23]'
          }`}
        >
          <Landmark className="w-4 h-4 shrink-0" />
          <span>계좌 · 대출</span>
          <span className="text-[11px] font-semibold opacity-80 tabular-nums">
            ({accounts.length})
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'goals'}
          onClick={() => onSubTabChange('goals')}
          className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[14px] text-[13px] font-bold transition-colors cursor-pointer ${
            subTab === 'goals'
              ? 'bg-[#E8F3FF] text-[#0059B9]'
              : 'text-[#4E5968] hover:bg-[#F7F8FA] hover:text-[#181C23]'
          }`}
        >
          <Target className="w-4 h-4 shrink-0" />
          <span>목적별 저축</span>
          <span className="text-[11px] font-semibold opacity-80 tabular-nums">
            ({activeGoalsCount})
          </span>
        </button>
      </div>

      {subTab === 'goals' ? (
        <SavingsGoalsPanel
          accounts={accounts}
          savingsGoals={savingsGoals}
          transactions={transactions}
          hideAmounts={hideAmounts}
          initialGoalId={localGoalFocus ?? focusedGoalId}
          onClearInitialGoal={() => {
            setLocalGoalFocus(null);
            onClearFocusedGoal?.();
          }}
          onAddAccount={onAddAccount}
          onAddSavingsGoal={onAddSavingsGoal}
          onUpdateSavingsGoal={onUpdateSavingsGoal}
          onDeleteSavingsGoal={onDeleteSavingsGoal}
          onAddTransaction={onAddTransaction}
          onSwitchToAccountsTab={() => onSubTabChange('accounts')}
        />
      ) : (
        <>
      {/* =====================================================================
          TIER 1: Hero Total Assets & Liabilities Summary + 3 KPIs
      ====================================================================== */}
      <section aria-label="계좌 및 부채 총괄" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Hero Net Balance Card (4 cols) */}
        <article className="col-span-12 lg:col-span-4 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#4E5968]">보유 총자산</span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[12px] font-medium tabular-nums whitespace-nowrap">
              <span className="md:hidden">부채율 {summary.debtRatio}%</span>
              <span className="hidden md:inline">{accounts.length}개 계좌 연동</span>
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] tracking-[-0.5px] md:tracking-[-0.75px] font-extrabold text-[#181C23] tabular-nums">
              {mask(formatCompactKRW(summary.totalAssets))}
            </p>
            <p className="text-[13px] text-[#4E5968]">
              <span className="md:hidden">
                총 부채{' '}
                <span className="text-[#C93945] font-semibold tabular-nums">
                  {mask(formatCompactKRW(summary.debtTotal))}
                </span>
              </span>
              <span className="hidden md:inline">
                부채 차감 후 순자산{' '}
                <span className="text-[#0059B9] font-semibold tabular-nums">
                  {mask(formatCompactKRW(summary.netWorth))}
                </span>
              </span>
            </p>
          </div>

          {/* Desktop Footer */}
          <div className="hidden md:flex pt-3 border-t border-[#E5E8EB] items-center justify-between gap-3 text-[12px] font-medium tabular-nums">
            <span className="text-[#4E5968]">
              부채율 <strong className="text-[#181C23] font-semibold">{summary.debtRatio}%</strong>
            </span>
            <span className="text-[#027E4D]">
              {primaryLoanMeta && primaryLoanMeta.repaidAmount > 0
                ? `대출 ${mask(formatCompactKRW(primaryLoanMeta.repaidAmount))} 상환`
                : `${debtAccounts.length}개 부채 · 카드 관리`}
            </span>
          </div>

          {/* Mobile Compact 3-Metric Strip */}
          <div className="md:hidden grid grid-cols-3 gap-2 bg-[#F7F8FA] rounded-[16px] p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">현금·CMA</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(summary.cashTotal, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] text-[#4E5968]">투자·절세</span>
              <span className="text-[13px] font-semibold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(summary.investTotal, { omitWon: true }))}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 text-right">
              <span className="text-[12px] text-[#4E5968]">대출·카드</span>
              <span className="text-[13px] font-semibold text-[#C93945] tabular-nums">
                {mask(formatCompactKRW(-summary.debtTotal, { omitWon: true }))}
              </span>
            </div>
          </div>
        </article>

        {/* Supporting 3 KPIs (Desktop) */}
        <div className="hidden md:grid col-span-12 lg:col-span-8 grid-cols-1 sm:grid-cols-3 gap-5 items-stretch">
          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">현금 · CMA</span>
              <span className="text-[12px] font-medium text-[#027E4D] bg-[#E8FAF2] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                비중 {summary.cashShare}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(summary.cashTotal))}
              </p>
              <p className="text-[13px] text-[#4E5968]">입출금 · 예금 · 비상금 CMA</p>
            </div>
          </div>

          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">투자 · 절세</span>
              <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                비중 {summary.investShare}%
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#181C23] tabular-nums">
                {mask(formatCompactKRW(summary.investTotal))}
              </p>
              <p className="text-[13px] text-[#4E5968]">위탁 · 주식 · 연금 · 현물</p>
            </div>
          </div>

          <div className="h-full bg-white rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#4E5968] whitespace-nowrap">대출 · 카드</span>
              <span className="text-[12px] font-medium text-[#B45309] bg-[#FEF6E6] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                {primaryLoanMeta && primaryLoanMeta.annualRate > 0
                  ? `연 ${primaryLoanMeta.annualRate}%`
                  : `${debtAccounts.length}건`}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              <p className="font-display text-[24px] leading-[32px] tracking-[-0.4px] font-bold text-[#C93945] tabular-nums">
                {mask(formatCompactKRW(summary.debtTotal))}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                월 예상 이자{' '}
                <span className="tabular-nums">
                  {mask(formatCompactKRW(primaryLoanMeta?.monthlyInterest ?? 0))}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TIER 2: Account Directory (7 cols) + Loan Repayment Tracker (5 cols)
      ====================================================================== */}
      <section aria-label="계좌 목록 및 대출 상환 현황" className="grid grid-cols-12 gap-4 md:gap-5 items-stretch">
        {/* Connected Accounts List */}
        <article className="col-span-12 lg:col-span-7 bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
          <header className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-3">
            <div className="flex items-center justify-between md:justify-start gap-2.5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                  <span className="md:hidden">내 계좌 · 부채</span>
                  <span className="hidden md:inline">내 계좌 · 카드 · 대출</span>
                </h2>
                <p className="hidden md:block text-[13px] text-[#4E5968]">
                  계좌별 잔액 및 공동 관리 여부 · 클릭 시 수정 · 삭제
                </p>
              </div>
              <button
                type="button"
                onClick={openAddAccountModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F3FF] text-[#0059B9] hover:bg-[#0059B9] hover:text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>계좌 추가</span>
              </button>
            </div>

            {/* Desktop 4-tab Filter */}
            <div role="tablist" aria-label="계좌 분류" className="hidden md:inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              {([
                ['all', '전체'],
                ['cash', '현금·예금'],
                ['invest', '투자·절세'],
                ['debt', '대출·카드'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={desktopFilter === key}
                  onClick={() => setDesktopFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    desktopFilter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Mobile 3-tab Filter */}
            <div role="tablist" aria-label="계좌 필터" className="md:hidden inline-flex self-start items-center p-1 rounded-full bg-[#F7F8FA] gap-1">
              {([
                ['all', '전체'],
                ['asset', '자산'],
                ['debt', '부채'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mobileFilter === key}
                  onClick={() => setMobileFilter(key)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    mobileFilter === key
                      ? 'bg-white text-[#181C23] font-semibold'
                      : 'text-[#4E5968]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {/* Desktop List */}
          <ul className="hidden md:flex flex-col divide-y divide-[#E5E8EB]">
            {desktopAccounts.length === 0 ? (
              <li className="py-10 text-center text-sm text-[#858E9A]">해당 계좌가 없습니다.</li>
            ) : (
              desktopAccounts.map(renderAccountRow)
            )}
          </ul>

          {/* Mobile List */}
          <ul className="md:hidden flex flex-col divide-y divide-[#E5E8EB]">
            {mobileAccounts.length === 0 ? (
              <li className="py-10 text-center text-sm text-[#858E9A]">해당 계좌가 없습니다.</li>
            ) : (
              mobileAccounts.map(renderAccountRow)
            )}
          </ul>
        </article>

        {/* Loan Repayment & Card Billing Tracker (5 cols) */}
        <div className="col-span-12 lg:col-span-5 flex flex-col">
          <article className="flex-1 bg-white rounded-[24px] p-5 md:p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <header className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-[15px] md:text-[17px] font-bold text-[#181C23]">
                    <span className="md:hidden">대출 상환 · 결제 예정</span>
                    <span className="hidden md:inline">대출 상환 현황</span>
                  </h2>
                  {primaryLoanMeta && (
                    <p className="hidden md:block text-[13px] text-[#4E5968] tabular-nums">
                      초기 한도 {mask(formatCompactKRW(primaryLoanMeta.initialPrincipal))} 대비
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {primaryLoanMeta && (
                    <span className="text-[12px] font-medium text-[#0059B9] bg-[#E8F3FF] px-2.5 py-1 rounded-full tabular-nums whitespace-nowrap">
                      {primaryLoanMeta.repaidPct}% 상환
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={openAddLoanModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F7F8FA] text-[#181C23] hover:bg-[#ECEDF7] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>대출 등록</span>
                  </button>
                </div>
              </header>

              {primaryLoan && primaryLoanMeta ? (
                <>
                  <div className="flex flex-col gap-2 bg-[#F7F8FA] rounded-[16px] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[14px] font-medium text-[#181C23]">{primaryLoan.name}</span>
                      <span className="text-[15px] font-bold text-[#C93945] tabular-nums">
                        {mask(formatCompactKRW(primaryLoan.displayTotal))}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#ECEDF7] overflow-hidden">
                      <div
                        className="h-full bg-[#3182F6] rounded-full transition-all"
                        style={{ width: `${primaryLoanMeta.repaidPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[#4E5968] text-[12px] tabular-nums">
                      <span>
                        상환 누계{' '}
                        <strong className="text-[#0059B9]">
                          {mask(formatCompactKRW(primaryLoanMeta.repaidAmount))}
                        </strong>
                      </span>
                      <span>
                        {primaryLoanMeta.annualRate > 0
                          ? `금리 연 ${primaryLoanMeta.annualRate}%`
                          : `매월 ${primaryLoanMeta.payDay}일 결제`}
                      </span>
                    </div>
                  </div>

                  <div className="hidden md:grid grid-cols-2 gap-3">
                    <div className="bg-[#F7F8FA] rounded-[16px] p-3 flex flex-col gap-1">
                      <span className="text-[12px] text-[#4E5968]">예상 월 이자</span>
                      <span className="text-[15px] font-bold text-[#181C23] tabular-nums">
                        {mask(formatKRW(primaryLoanMeta.monthlyInterest))}
                      </span>
                    </div>
                    <div className="bg-[#F7F8FA] rounded-[16px] p-3 flex flex-col gap-1">
                      <span className="text-[12px] text-[#4E5968]">다음 납입일</span>
                      <span className="text-[15px] font-bold text-[#181C23] tabular-nums">
                        {monthNum}월 {primaryLoanMeta.payDay}일
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="hidden md:inline text-[12px] text-[#4E5968]">
                      매월 {primaryLoanMeta.payDay}일 납입 · 이체 자동 차감
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveDialog('loanRepay')}
                      className={`w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 md:py-2 rounded-[12px] text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        repaidDoneThisSession
                          ? 'bg-[#E8FAF2] text-[#027E4D]'
                          : 'bg-[#0059B9] hover:bg-[#1071E5] text-white'
                      }`}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {repaidDoneThisSession ? `${monthNum}월 납부 완료` : '월 납부 · 상환하기'}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-sm text-[#858E9A] bg-[#F7F8FA] rounded-[16px]">
                  등록된 대출이나 카드 미결제 잔액이 없습니다.
                </div>
              )}
            </div>

            {recentRepayTxs.length > 0 && (
              <div className="hidden md:flex flex-col gap-2 pt-3 border-t border-[#E5E8EB]">
                <span className="text-[12px] font-medium text-[#4E5968]">최근 납부 · 상환 기록</span>
                <ul className="flex flex-col gap-1.5">
                  {recentRepayTxs.map((tx) => (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between p-2.5 rounded-[12px] bg-[#F7F8FA]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num text-[12px] text-[#4E5968] tabular-nums">
                          {tx.trans_date.slice(5).replace('-', '.')}
                        </span>
                        <span className="text-[13px] text-[#181C23] truncate">
                          {tx.memo || '상환 / 카드 결제'}
                        </span>
                      </div>
                      <span className="text-[13px] font-semibold text-[#0059B9] tabular-nums shrink-0">
                        {mask(formatKRW(-tx.amount))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        </div>
      </section>

      {/* =====================================================================
          MODALS: 계좌 추가·수정·삭제 / 대출 등록·수정·삭제 / 대출 월 납부
      ====================================================================== */}
      {activeDialog === 'account' && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && closeDialog()}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleAccountSubmit}
            className="bg-white rounded-t-[24px] md:rounded-[24px] p-6 w-full max-w-[430px] md:max-w-[480px] shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
            <header className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#181C23]">
                  {editingAccount ? '계좌 · 카드 수정' : '새 계좌 · 카드 추가'}
                </h2>
                <p className="text-[13px] text-[#4E5968] mt-0.5">
                  {editingAccount
                    ? '별칭, 분류, 잔액을 수정하거나 계좌를 삭제할 수 있어요'
                    : '입출금 통장, 증권계좌, 신용카드를 등록할 수 있어요'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                aria-label="닫기"
                className="w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">계좌 · 카드 별칭</span>
              <input
                type="text"
                required
                placeholder="예: 우리집 청약저축"
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">분류</span>
                <select
                  value={accCategory}
                  onChange={(e) =>
                    setAccCategory(e.target.value as 'BANK' | 'BROKERAGE' | 'CARD' | 'CASH')
                  }
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  <option value="BANK">현금 · 예금 · CMA</option>
                  <option value="BROKERAGE">투자 · 증권계좌</option>
                  <option value="CARD">신용카드</option>
                  <option value="CASH">현금 · 기타</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">관리 구분</span>
                <select
                  value={accOwner}
                  onChange={(e) => setAccOwner(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  <option value="공동">공동 관리</option>
                  <option value="나">개인 (나)</option>
                  {accOwner !== '공동' && accOwner !== '나' && (
                    <option value={accOwner}>{accOwner}</option>
                  )}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">
                현재 잔액{' '}
                {accCategory === 'CARD'
                  ? '(미결제액은 자동 음수 처리)'
                  : accCategory === 'BROKERAGE'
                  ? '(주식 평가액 제외한 예수금)'
                  : ''}
              </span>
              <input
                type="number"
                value={accBalance}
                onChange={(e) => setAccBalance(e.target.value)}
                className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </label>

            {dialogError && (
              <p className="text-[12px] text-[#C93945] bg-[#FFF0F1] rounded-[12px] px-3 py-2">
                {dialogError}
              </p>
            )}

            {editingAccount && confirmDelete && (
              <div className="bg-[#FFF0F1] border border-[#FFD6DA] rounded-[16px] p-3.5 flex flex-col gap-2.5">
                <p className="text-[13px] font-bold text-[#C93945]">
                  &ldquo;{editingAccount.name}&rdquo; 계좌를 삭제할까요?
                </p>
                <ul className="text-[12px] text-[#4E5968] flex flex-col gap-1">
                  {deleteImpact.goalCount > 0 && (
                    <li>· 연결된 목적별 저축 {deleteImpact.goalCount}건도 함께 삭제됩니다.</li>
                  )}
                  {deleteImpact.holdingCount > 0 && (
                    <li>· 연결된 보유 종목 {deleteImpact.holdingCount}건도 함께 삭제됩니다.</li>
                  )}
                  {deleteImpact.txCount > 0 ? (
                    <li>· 기존 거래 내역 {deleteImpact.txCount}건은 보존되며, 계좌만 목록에서 삭제됩니다.</li>
                  ) : (
                    <li>· 삭제 후 계좌 목록에서 즉시 제거됩니다.</li>
                  )}
                </ul>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded-[10px] bg-white text-[#4E5968] text-[12px] font-semibold cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleConfirmDeleteAccount()}
                    className="px-3.5 py-1.5 rounded-[10px] bg-[#C93945] hover:bg-[#B02E39] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? '삭제 중...' : '삭제 확정'}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-between gap-2">
              {editingAccount ? (
                <button
                  type="button"
                  disabled={saving || confirmDelete}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[12px] bg-[#FFF0F1] hover:bg-[#FFE0E3] text-[#C93945] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>삭제</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="px-4 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#4E5968] text-[13px] font-semibold cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? '저장 중...' : editingAccount ? '수정 저장하기' : '계좌 추가하기'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {activeDialog === 'loanAdd' && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && closeDialog()}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleLoanSubmit}
            className="bg-white rounded-t-[24px] md:rounded-[24px] p-6 w-full max-w-[430px] md:max-w-[520px] shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
            <header className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#181C23]">
                  {editingAccount ? '대출 정보 수정' : '새 대출 등록'}
                </h2>
                <p className="text-[13px] text-[#4E5968] mt-0.5">
                  {editingAccount
                    ? '원금 · 잔액 · 금리 · 납입일을 수정하거나 대출을 삭제할 수 있어요'
                    : '원금 · 금리 · 납입일을 입력하면 상환 현황에 바로 반영돼요'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                aria-label="닫기"
                className="w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">대출명</span>
              <input
                type="text"
                required
                placeholder="예: 전세자금대출 (버팀목)"
                value={loanName}
                onChange={(e) => setLoanName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">대출 원금 · 한도</span>
                <input
                  type="number"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">현재 대출 잔액</span>
                <input
                  type="number"
                  value={loanBalance}
                  onChange={(e) => setLoanBalance(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">연 이자율 (%)</span>
                <input
                  type="number"
                  step="0.01"
                  value={loanRate}
                  onChange={(e) => setLoanRate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">상환 방식</span>
                <select
                  value={loanMethod}
                  onChange={(e) => setLoanMethod(e.target.value)}
                  className="w-full px-2.5 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  <option value="원리금균등">원리금균등</option>
                  <option value="원금균등">원금균등</option>
                  <option value="만기일시">만기일시</option>
                  {!['원리금균등', '원금균등', '만기일시'].includes(loanMethod) && (
                    <option value={loanMethod}>{loanMethod}</option>
                  )}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">매월 납부일</span>
                <select
                  value={loanPayDay}
                  onChange={(e) => setLoanPayDay(e.target.value)}
                  className="w-full px-2.5 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  {['1', '5', '10', '15', '20', '25', '28'].map((d) => (
                    <option key={d} value={d}>
                      매월 {d}일
                    </option>
                  ))}
                  {!['1', '5', '10', '15', '20', '25', '28'].includes(loanPayDay) && (
                    <option value={loanPayDay}>매월 {loanPayDay}일</option>
                  )}
                </select>
              </label>
            </div>

            {dialogError && (
              <p className="text-[12px] text-[#C93945] bg-[#FFF0F1] rounded-[12px] px-3 py-2">
                {dialogError}
              </p>
            )}

            {editingAccount && confirmDelete && (
              <div className="bg-[#FFF0F1] border border-[#FFD6DA] rounded-[16px] p-3.5 flex flex-col gap-2.5">
                <p className="text-[13px] font-bold text-[#C93945]">
                  &ldquo;{editingAccount.name}&rdquo; 대출을 삭제할까요?
                </p>
                <p className="text-[12px] text-[#4E5968]">
                  {deleteImpact.txCount > 0
                    ? `기존 상환·거래 내역 ${deleteImpact.txCount}건은 보존되며, 대출 계좌만 목록에서 삭제됩니다.`
                    : '삭제 후 계좌 목록에서 즉시 제거됩니다.'}
                </p>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded-[10px] bg-white text-[#4E5968] text-[12px] font-semibold cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleConfirmDeleteAccount()}
                    className="px-3.5 py-1.5 rounded-[10px] bg-[#C93945] hover:bg-[#B02E39] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? '삭제 중...' : '삭제 확정'}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-between gap-2">
              {editingAccount ? (
                <button
                  type="button"
                  disabled={saving || confirmDelete}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[12px] bg-[#FFF0F1] hover:bg-[#FFE0E3] text-[#C93945] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>삭제</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="px-4 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#4E5968] text-[13px] font-semibold cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? '저장 중...' : editingAccount ? '수정 저장하기' : '대출 등록하기'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {activeDialog === 'loanRepay' && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && setActiveDialog(null)}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleLoanRepaySubmit}
            className="bg-white rounded-t-[24px] md:rounded-[24px] p-6 w-full max-w-[430px] md:max-w-[480px] shadow-2xl flex flex-col gap-4"
          >
            <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
            <header className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#181C23]">대출 월 납부 · 상환 처리</h2>
                <p className="text-[13px] text-[#4E5968] mt-0.5">
                  납부 완료 시 출금 계좌 잔액과 부채 잔액이 함께 갱신돼요
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="w-9 h-9 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[#4E5968]">대상 대출 · 카드</span>
              <select
                value={repayTargetId}
                onChange={(e) => setRepayTargetId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              >
                {debtAccounts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (잔액 {formatCompactKRW(Math.abs(d.displayTotal))})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">상환 원금</span>
                <input
                  type="number"
                  value={repayPrincipal}
                  onChange={(e) => setRepayPrincipal(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">납부 이자 ({monthNum}월)</span>
                <input
                  type="number"
                  value={repayInterest}
                  onChange={(e) => setRepayInterest(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">출금 계좌</span>
                <select
                  value={repayFromId}
                  onChange={(e) => setRepayFromId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  {accounts
                    .filter((a) => a.type !== 'CARD')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-[#4E5968]">납부일</span>
                <input
                  type="date"
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#181C23] text-[14px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </label>
            </div>

            <div className="bg-[#F7F8FA] rounded-[16px] p-3.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#4E5968]">총 납부 금액</span>
              <span className="text-[15px] font-bold text-[#0059B9] tabular-nums">
                {formatKRW(totalRepayPreview)}
              </span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="px-4 py-2.5 rounded-[12px] bg-[#F7F8FA] text-[#4E5968] text-[13px] font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                납부 처리 완료
              </button>
            </div>
          </form>
        </div>
      )}
        </>
      )}
    </div>
  );
}
