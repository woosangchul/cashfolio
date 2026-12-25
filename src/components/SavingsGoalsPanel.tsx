'use client';

import { useMemo, useState } from 'react';
import { ArrowRightLeft, Calendar, Check, Landmark, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Account, SavingsGoal, SavingsGoalStatus, Transaction } from '@/types/database';
import { formatCompactKRW, formatKRW } from '@/lib/format';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;
type AddAccountInput = Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'> &
  Partial<Pick<Account, 'sub_type'>>;

interface Props {
  accounts: Account[];
  savingsGoals: SavingsGoal[];
  transactions: Transaction[];
  hideAmounts?: boolean;
  initialGoalId?: string | null;
  onClearInitialGoal?: () => void;
  onAddAccount: (p: AddAccountInput) => Promise<Account | undefined>;
  onAddSavingsGoal: (
    p: Omit<SavingsGoal, 'id' | 'household_id' | 'sort_order' | 'created_at'>
  ) => Promise<void>;
  onUpdateSavingsGoal: (
    id: string,
    patch: Partial<Omit<SavingsGoal, 'id' | 'household_id' | 'created_at'>>
  ) => Promise<void>;
  onDeleteSavingsGoal: (id: string) => Promise<void>;
  onAddTransaction: (payload: TransactionInput) => Promise<void>;
  onSwitchToAccountsTab?: () => void;
}

const EMOJI_OPTIONS = ['✈️', '🏝️', '🚗', '💻', '🏠', '💍', '🎁', '🎓', '👶', '💰'];

export function computeGoalStats(goal: SavingsGoal, account?: Account) {
  const currentBalance = Math.max(0, account?.balance ?? 0);
  const pct =
    goal.target_amount > 0
      ? Math.min(100, Math.round((currentBalance / goal.target_amount) * 100))
      : 0;
  const remaining = Math.max(0, goal.target_amount - currentBalance);

  let dDay: number | null = null;
  let monthlyNeeded: number | null = null;

  if (goal.target_date) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${goal.target_date}T00:00:00`);
    const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    dDay = diffDays;
    if (remaining > 0) {
      const monthsLeft = Math.max(1, Math.ceil(Math.max(1, diffDays) / 30));
      monthlyNeeded = Math.ceil(remaining / monthsLeft);
    } else {
      monthlyNeeded = 0;
    }
  }

  let statusBadge = { label: '순항 중', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  if (goal.status === 'DONE') {
    statusBadge = { label: '완료 보관', bg: 'bg-[#ECEDF7]', text: 'text-[#4E5968]' };
  } else if (goal.status === 'SPENDING') {
    statusBadge = { label: '사용 중', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' };
  } else if (remaining === 0) {
    statusBadge = { label: '목표 달성', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  } else if (
    monthlyNeeded != null &&
    goal.monthly_plan != null &&
    goal.monthly_plan > 0 &&
    monthlyNeeded > goal.monthly_plan * 1.1
  ) {
    statusBadge = { label: '속도 주의', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' };
  }

  return { currentBalance, pct, remaining, dDay, monthlyNeeded, statusBadge };
}

export default function SavingsGoalsPanel({
  accounts,
  savingsGoals,
  transactions,
  hideAmounts = false,
  initialGoalId = null,
  onClearInitialGoal,
  onAddAccount,
  onAddSavingsGoal,
  onUpdateSavingsGoal,
  onDeleteSavingsGoal,
  onAddTransaction,
  onSwitchToAccountsTab,
}: Props) {
  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  const [statusFilter, setStatusFilter] = useState<'active' | 'done'>('active');
  const [addOpen, setAddOpen] = useState(false);
  const [detailGoalId, setDetailGoalId] = useState<string | null>(initialGoalId);
  const [depositGoalId, setDepositGoalId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // 새 목표 추가 폼
  const [emoji, setEmoji] = useState('✈️');
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('3000000');
  const [targetDate, setTargetDate] = useState('');
  const [monthlyPlan, setMonthlyPlan] = useState('300000');
  const [accountMode, setAccountMode] = useState<'new' | 'existing'>('new');
  const [newAccName, setNewAccName] = useState('');
  const [newAccOwner, setNewAccOwner] = useState('공동');
  const [newAccBalance, setNewAccBalance] = useState('0');
  const [selectedAccountId, setSelectedAccountId] = useState('');

  // 빠른 저금(이체) 폼
  const [depositFromId, setDepositFromId] = useState('');
  const [depositAmount, setDepositAmount] = useState('300000');
  const [depositDate, setDepositDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [depositMemo, setDepositMemo] = useState('');

  // 목표 수정 상태 (상세 모달 내부)
  const [editingDetail, setEditingDetail] = useState(false);
  const [editTargetAmount, setEditTargetAmount] = useState('');
  const [editTargetDate, setEditTargetDate] = useState('');
  const [editMonthlyPlan, setEditMonthlyPlan] = useState('');

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const linkedAccountIds = useMemo(
    () => new Set(savingsGoals.filter((g) => g.status !== 'DONE').map((g) => g.account_id)),
    [savingsGoals]
  );

  // 연결 가능한 예금·현금 계좌 목록
  const eligibleBankAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'BANK' || a.type === 'CASH'),
    [accounts]
  );

  // 출금 가능한 계좌 목록
  const sourceAccounts = useMemo(
    () => accounts.filter((a) => (a.type === 'BANK' || a.type === 'CASH') && a.balance >= 0),
    [accounts]
  );

  const summary = useMemo(() => {
    const totalCash = eligibleBankAccounts
      .filter((a) => !/연금|isa|irp/i.test(a.name))
      .reduce((s, a) => s + Math.max(0, a.balance), 0);

    const activeGoals = savingsGoals.filter((g) => g.status !== 'DONE');
    const seenAccs = new Set<string>();
    let goalTotal = 0;
    activeGoals.forEach((g) => {
      if (seenAccs.has(g.account_id)) return;
      seenAccs.add(g.account_id);
      const acc = accountMap.get(g.account_id);
      if (acc && acc.balance > 0) goalTotal += acc.balance;
    });

    const freeCash = Math.max(0, totalCash - goalTotal);
    const allocPct = totalCash > 0 ? Math.min(100, Math.round((goalTotal / totalCash) * 100)) : 0;

    return {
      totalCash,
      goalTotal,
      freeCash,
      allocPct,
      activeCount: activeGoals.length,
      doneCount: savingsGoals.length - activeGoals.length,
    };
  }, [eligibleBankAccounts, savingsGoals, accountMap]);

  const visibleGoals = useMemo(
    () =>
      savingsGoals.filter((g) => (statusFilter === 'active' ? g.status !== 'DONE' : g.status === 'DONE')),
    [savingsGoals, statusFilter]
  );

  const activeDetailId = detailGoalId ?? initialGoalId;
  const detailGoal = useMemo(
    () => (activeDetailId ? savingsGoals.find((g) => g.id === activeDetailId) ?? null : null),
    [activeDetailId, savingsGoals]
  );

  const depositGoal = useMemo(
    () => (depositGoalId ? savingsGoals.find((g) => g.id === depositGoalId) ?? null : null),
    [depositGoalId, savingsGoals]
  );

  const detailTxs = useMemo(() => {
    if (!detailGoal) return [];
    return transactions
      .filter((t) => t.account_id === detailGoal.account_id || t.to_account_id === detailGoal.account_id)
      .slice(0, 12);
  }, [detailGoal, transactions]);

  const closeDetail = () => {
    setDetailGoalId(null);
    setEditingDetail(false);
    onClearInitialGoal?.();
  };

  const openAddDialog = () => {
    setEmoji('✈️');
    setName('');
    setTargetAmount('3000000');
    setTargetDate('');
    setMonthlyPlan('300000');
    setNewAccName('');
    setNewAccOwner('공동');
    setNewAccBalance('0');
    const unlinked = eligibleBankAccounts.find((a) => !linkedAccountIds.has(a.id));
    setSelectedAccountId(unlinked?.id ?? eligibleBankAccounts[0]?.id ?? '');
    setAccountMode('new');
    setAddOpen(true);
  };

  const openDepositDialog = (goal: SavingsGoal) => {
    const defaultFrom =
      sourceAccounts.find((a) => a.id !== goal.account_id && !linkedAccountIds.has(a.id)) ??
      sourceAccounts.find((a) => a.id !== goal.account_id) ??
      sourceAccounts[0];
    setDepositFromId(defaultFrom?.id ?? '');
    setDepositAmount(String(goal.monthly_plan && goal.monthly_plan > 0 ? goal.monthly_plan : 300000));
    setDepositDate(new Date().toISOString().slice(0, 10));
    setDepositMemo(`${goal.name} 저금`);
    setDepositGoalId(goal.id);
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Math.abs(Number(targetAmount.replace(/[^0-9]/g, '')) || 0);
    const planNum = Math.abs(Number(monthlyPlan.replace(/[^0-9]/g, '')) || 0);
    if (!name.trim() || targetNum <= 0) return;

    setSaving(true);
    try {
      let targetAccountId = selectedAccountId;
      if (accountMode === 'new') {
        const accTitle = newAccName.trim() || `${name.trim()} 통장`;
        const initBal = Math.max(0, Number(newAccBalance.replace(/[^0-9]/g, '')) || 0);
        const created = await onAddAccount({
          name: accTitle,
          type: 'BANK',
          sub_type: 'SAVINGS',
          owner_name: newAccOwner.trim() || '공동',
          balance: initBal,
        });
        if (!created?.id) {
          throw new Error('전용 계좌 생성에 실패했습니다.');
        }
        targetAccountId = created.id;
      }

      if (!targetAccountId) {
        alert('연결할 전용 계좌를 선택하거나 새로 만들어 주세요.');
        return;
      }

      await onAddSavingsGoal({
        account_id: targetAccountId,
        name: name.trim(),
        emoji,
        target_amount: targetNum,
        target_date: targetDate || null,
        monthly_plan: planNum > 0 ? planNum : null,
        status: 'SAVING',
      });
      setAddOpen(false);
    } catch (err) {
      alert((err as Error).message || '목표 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositGoal || !depositFromId) return;
    const amt = Math.abs(Number(depositAmount.replace(/[^0-9]/g, '')) || 0);
    if (amt <= 0) return;

    setSaving(true);
    try {
      await onAddTransaction({
        account_id: depositFromId,
        to_account_id: depositGoal.account_id,
        category_id: null,
        trans_date: depositDate,
        amount: amt,
        flow_type: 'TRANSFER',
        expense_type: null,
        is_recurring: false,
        memo: depositMemo.trim() || `${depositGoal.name} 저금`,
      });
      setDepositGoalId(null);
    } catch (err) {
      alert((err as Error).message || '저금 기록 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDetailEdit = async (goal: SavingsGoal) => {
    const tgt = Math.abs(Number(editTargetAmount.replace(/[^0-9]/g, '')) || 0);
    const plan = Math.abs(Number(editMonthlyPlan.replace(/[^0-9]/g, '')) || 0);
    if (tgt <= 0) return;
    setSaving(true);
    try {
      await onUpdateSavingsGoal(goal.id, {
        target_amount: tgt,
        target_date: editTargetDate || null,
        monthly_plan: plan > 0 ? plan : null,
      });
      setEditingDetail(false);
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (goal: SavingsGoal, status: SavingsGoalStatus) => {
    setSaving(true);
    try {
      await onUpdateSavingsGoal(goal.id, { status });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGoal = async (goal: SavingsGoal) => {
    if (
      !confirm(
        `"${goal.name}" 목표를 삭제할까요?\n연결된 전용 계좌와 기존 거래 내역은 계좌·대출 탭에 그대로 유지됩니다.`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await onDeleteSavingsGoal(goal.id);
      closeDetail();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* 상단 요약 카드 */}
      <section className="bg-white rounded-[24px] p-5 md:p-6 flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-bold text-[#181C23]">목적별 저축</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#E8F3FF] text-[#0059B9] text-[12px] font-medium tabular-nums">
                진행 {summary.activeCount}건
              </span>
            </div>
            <p className="text-[13px] text-[#4E5968]">
              전용 계좌 잔액과 자동 연동됩니다 · 연결 계좌는 계좌·대출 탭에서도 함께 관리돼요
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onSwitchToAccountsTab && (
              <button
                type="button"
                onClick={onSwitchToAccountsTab}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-[12px] bg-[#F7F8FA] hover:bg-[#ECEEF2] text-[#4E5968] text-[12px] font-semibold cursor-pointer transition-colors"
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>계좌 목록 보기</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddDialog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>새 목표 추가</span>
            </button>
          </div>
        </header>

        {/* 예금 중 목표 저축 vs 자유 현금 구분 바 */}
        <div className="bg-[#F7F8FA] rounded-[16px] p-4 flex flex-col gap-2.5">
          <div className="w-full h-2.5 rounded-full overflow-hidden flex gap-0.5 bg-[#E5E8EB]">
            <div
              className="bg-[#3182F6] h-full transition-all"
              style={{ width: `${summary.allocPct}%` }}
            />
            <div className="bg-[#94A3B8]/50 h-full flex-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px] text-[#4E5968] tabular-nums">
            <div>
              목적별 저축 합계{' '}
              <strong className="text-[#0059B9] font-semibold">
                {mask(formatCompactKRW(summary.goalTotal))}
              </strong>{' '}
              ({summary.allocPct}%)
            </div>
            <div>
              자유롭게 쓸 예금{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(summary.freeCash))}
              </strong>
            </div>
            <div className="sm:text-right">
              전체 현금·예금{' '}
              <strong className="text-[#181C23] font-semibold">
                {mask(formatCompactKRW(summary.totalCash))}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* 필터 & 목표 카드 그리드 */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <div role="tablist" className="inline-flex items-center p-1 rounded-full bg-white gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'active'}
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                statusFilter === 'active'
                  ? 'bg-[#E8F3FF] text-[#0059B9] font-semibold'
                  : 'text-[#4E5968] hover:text-[#181C23]'
              }`}
            >
              진행 중 ({summary.activeCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'done'}
              onClick={() => setStatusFilter('done')}
              className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                statusFilter === 'done'
                  ? 'bg-[#E8F3FF] text-[#0059B9] font-semibold'
                  : 'text-[#4E5968] hover:text-[#181C23]'
              }`}
            >
              완료 보관 ({summary.doneCount})
            </button>
          </div>
        </div>

        {visibleGoals.length === 0 ? (
          <div className="bg-white rounded-[24px] p-10 text-center flex flex-col items-center gap-3">
            <span className="text-3xl">✈️</span>
            <div className="flex flex-col gap-1">
              <p className="text-[15px] font-bold text-[#181C23]">
                {statusFilter === 'active'
                  ? '아직 등록된 목적별 저축이 없습니다'
                  : '완료 보관된 목표가 없습니다'}
              </p>
              <p className="text-[13px] text-[#4E5968]">
                여행, 가전 교체, 경조사 등 전용 계좌를 연결해 목표 진행률을 관리해 보세요.
              </p>
            </div>
            {statusFilter === 'active' && (
              <button
                type="button"
                onClick={openAddDialog}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>첫 목적별 저축 만들기</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleGoals.map((goal) => {
              const acc = accountMap.get(goal.account_id);
              const stats = computeGoalStats(goal, acc);

              return (
                <article
                  key={goal.id}
                  className="bg-white rounded-[24px] p-5 flex flex-col justify-between gap-4 border border-transparent hover:border-[#3182F6]/30 transition-colors"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailGoalId(goal.id)}
                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
                      >
                        <span className="w-10 h-10 rounded-full bg-[#F7F8FA] flex items-center justify-center text-lg shrink-0">
                          {goal.emoji}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[15px] font-bold text-[#181C23] group-hover:text-[#0059B9] truncate">
                            {goal.name}
                          </span>
                          <span className="text-[12px] text-[#4E5968] truncate">
                            {acc?.name ?? '연결 계좌 없음'}
                            {stats.dDay != null
                              ? ` · ${stats.dDay >= 0 ? `D-${stats.dDay}` : `D+${Math.abs(stats.dDay)}`}`
                              : ''}
                          </span>
                        </div>
                      </button>

                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${stats.statusBadge.bg} ${stats.statusBadge.text}`}
                      >
                        {stats.statusBadge.label}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-[16px] font-extrabold text-[#181C23]">
                          {mask(formatCompactKRW(stats.currentBalance))}{' '}
                          <span className="text-[12px] font-normal text-[#4E5968]">
                            / {mask(formatCompactKRW(goal.target_amount, { omitWon: true }))}
                          </span>
                        </span>
                        <span
                          className={`text-[13px] font-bold ${
                            goal.status === 'SPENDING' ? 'text-[#B45309]' : 'text-[#0059B9]'
                          }`}
                        >
                          {stats.pct}%
                        </span>
                      </div>

                      <div className="w-full h-2.5 rounded-full bg-[#ECEDF7] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            goal.status === 'SPENDING' ? 'bg-[#F59E0B]' : 'bg-[#3182F6]'
                          }`}
                          style={{ width: `${stats.pct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[12px] text-[#4E5968] tabular-nums">
                        <span>
                          {stats.remaining === 0
                            ? '목표 금액 달성!'
                            : `남은 금액 ${mask(formatCompactKRW(stats.remaining))}`}
                        </span>
                        {stats.monthlyNeeded != null && stats.monthlyNeeded > 0 && (
                          <span>월 {mask(formatCompactKRW(stats.monthlyNeeded))} 필요</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#F2F4F6] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailGoalId(goal.id)}
                      className="text-[12px] font-medium text-[#4E5968] hover:text-[#181C23] cursor-pointer"
                    >
                      상세 · 내역 보기 ›
                    </button>
                    {goal.status !== 'DONE' && (
                      <button
                        type="button"
                        onClick={() => openDepositDialog(goal)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[#E8F3FF] hover:bg-[#0059B9] text-[#0059B9] hover:text-white text-[12px] font-semibold transition-colors cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>저금 이체</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* =====================================================================
          모달 1: 새 목적별 저축 추가 (전용 계좌 연결 또는 바로 생성)
      ====================================================================== */}
      {addOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleCreateGoal}
            className="w-full max-w-[460px] bg-white rounded-t-[24px] md:rounded-[24px] p-5 md:p-6 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <header className="flex items-center justify-between">
              <div>
                <h3 className="text-[17px] font-bold text-[#181C23]">새 목적별 저축 추가</h3>
                <p className="text-[12px] text-[#4E5968]">
                  전용 계좌와 연결되며, 해당 계좌는 계좌·대출 탭에도 함께 표시됩니다
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="w-8 h-8 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            {/* 이모지 선택 */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[#4E5968]">아이콘</span>
              <div className="flex flex-wrap gap-1.5">
                {EMOJI_OPTIONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEmoji(em)}
                    className={`w-9 h-9 rounded-[10px] text-lg flex items-center justify-center cursor-pointer transition-colors ${
                      emoji === em
                        ? 'bg-[#E8F3FF] ring-2 ring-[#3182F6]'
                        : 'bg-[#F7F8FA] hover:bg-[#ECEEF2]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[12px] font-medium text-[#4E5968]">목표 이름</label>
              <input
                type="text"
                required
                placeholder="예: 2027 도쿄 가족여행, 맥북 프로 교체"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] text-[14px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[12px] font-medium text-[#4E5968]">목표 금액 (원)</label>
                <input
                  type="number"
                  required
                  min={1000}
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] text-[14px] text-[#181C23] py-2.5 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[12px] font-medium text-[#4E5968]">월 저축 계획 (선택)</label>
                <input
                  type="number"
                  min={0}
                  value={monthlyPlan}
                  onChange={(e) => setMonthlyPlan(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] text-[14px] text-[#181C23] py-2.5 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[12px] font-medium text-[#4E5968]">목표 날짜 (선택 · D-day 계산)</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] text-[14px] text-[#181C23] py-2.5 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </div>

            {/* 전용 계좌 연결 섹션 */}
            <div className="flex flex-col gap-2.5 p-3.5 rounded-[16px] bg-[#F7F8FA]">
              <span className="text-[12px] font-bold text-[#181C23]">전용 계좌 연결</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-white">
                <button
                  type="button"
                  onClick={() => setAccountMode('new')}
                  className={`py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${
                    accountMode === 'new' ? 'bg-[#E8F3FF] text-[#0059B9]' : 'text-[#4E5968]'
                  }`}
                >
                  새 전용 계좌 만들기
                </button>
                <button
                  type="button"
                  onClick={() => setAccountMode('existing')}
                  className={`py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${
                    accountMode === 'existing' ? 'bg-[#E8F3FF] text-[#0059B9]' : 'text-[#4E5968]'
                  }`}
                >
                  기존 계좌 연결
                </button>
              </div>

              {accountMode === 'new' ? (
                <div className="flex flex-col gap-2.5">
                  <input
                    type="text"
                    placeholder={name.trim() ? `${name.trim()} 통장 (자동 입력)` : '계좌명 (예: 토스 여행적금)'}
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="rounded-[10px] bg-white text-[13px] text-[#181C23] py-2 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="소유자 (예: 공동)"
                      value={newAccOwner}
                      onChange={(e) => setNewAccOwner(e.target.value)}
                      className="rounded-[10px] bg-white text-[13px] text-[#181C23] py-2 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                    />
                    <input
                      type="number"
                      placeholder="현재 잔액 (원)"
                      value={newAccBalance}
                      onChange={(e) => setNewAccBalance(e.target.value)}
                      className="rounded-[10px] bg-white text-[13px] text-[#181C23] py-2 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                    />
                  </div>
                </div>
              ) : (
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="rounded-[10px] bg-white text-[13px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  {eligibleBankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatKRW(a.balance)})
                      {linkedAccountIds.has(a.id) ? ' · 이미 목표 연결됨' : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2.5 rounded-[12px] bg-[#F2F4F6] text-[#4E5968] text-[13px] font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? '저장 중...' : '목표 저장하기'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          모달 2: 빠른 저금 이체 (출금 계좌 → 목표 전용 계좌 TRANSFER)
      ====================================================================== */}
      {depositGoal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDepositGoalId(null);
          }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleDepositSubmit}
            className="w-full max-w-[440px] bg-white rounded-t-[24px] md:rounded-[24px] p-5 md:p-6 shadow-2xl flex flex-col gap-4"
          >
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">{depositGoal.emoji}</span>
                <div>
                  <h3 className="text-[16px] font-bold text-[#181C23]">{depositGoal.name} 저금</h3>
                  <p className="text-[12px] text-[#4E5968]">
                    입금 계좌: {accountMap.get(depositGoal.account_id)?.name ?? '전용 계좌'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDepositGoalId(null)}
                className="w-8 h-8 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="flex flex-col gap-1">
              <label className="text-[12px] font-medium text-[#4E5968]">출금 계좌</label>
              <select
                value={depositFromId}
                onChange={(e) => setDepositFromId(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] text-[14px] text-[#181C23] py-2.5 px-3"
              >
                {sourceAccounts
                  .filter((a) => a.id !== depositGoal.account_id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (잔액 {formatKRW(a.balance)})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-medium text-[#4E5968]">저금 금액 (원)</label>
              <input
                type="number"
                required
                min={1000}
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] text-[16px] font-bold text-[#181C23] py-2.5 px-3 tabular-nums"
              />
              <div className="flex items-center gap-1.5">
                {[100000, 300000, 500000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setDepositAmount(String(v))}
                    className="px-2.5 py-1 rounded-full bg-[#F7F8FA] hover:bg-[#E8F3FF] text-[#4E5968] hover:text-[#0059B9] text-[12px] font-medium tabular-nums cursor-pointer"
                  >
                    {v / 10000}만원
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="text-[12px] font-medium text-[#4E5968]">날짜</label>
                <input
                  type="date"
                  value={depositDate}
                  onChange={(e) => setDepositDate(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] text-[13px] text-[#181C23] py-2.5 px-3 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[12px] font-medium text-[#4E5968]">메모</label>
                <input
                  type="text"
                  value={depositMemo}
                  onChange={(e) => setDepositMemo(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] text-[13px] text-[#181C23] py-2.5 px-3"
                />
              </div>
            </div>

            <p className="text-[12px] text-[#4E5968] bg-[#F7F8FA] rounded-[12px] p-3">
              이체(TRANSFER)로 기록되어 지출로 중복 집계되지 않으며, 연결된 전용 계좌 잔액과 목표 진행률이 함께 올라갑니다.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDepositGoalId(null)}
                className="px-4 py-2.5 rounded-[12px] bg-[#F2F4F6] text-[#4E5968] text-[13px] font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? '이체 기록 중...' : '저금 이체 저장'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          모달 3: 목표 상세 (상태 전환 · 수정 · 연결 계좌 입출금 타임라인)
      ====================================================================== */}
      {detailGoal && (() => {
        const acc = accountMap.get(detailGoal.account_id);
        const stats = computeGoalStats(detailGoal, acc);
        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeDetail();
            }}
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#181C23]/40 backdrop-blur-[2px]"
          >
            <div className="w-full max-w-[480px] bg-white rounded-t-[24px] md:rounded-[24px] p-5 md:p-6 shadow-2xl flex flex-col gap-4 max-h-[88vh] overflow-y-auto">
              <header className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-full bg-[#F7F8FA] flex items-center justify-center text-2xl shrink-0">
                    {detailGoal.emoji}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-bold text-[#181C23] truncate">{detailGoal.name}</h3>
                    <p className="text-[12px] text-[#4E5968] truncate">
                      연결 계좌: {acc?.name ?? '알 수 없음'}
                      {detailGoal.target_date ? ` · 목표일 ${detailGoal.target_date}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDetail}
                  className="w-8 h-8 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </header>

              {/* 상태 전환 */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[#F2F4F6] text-[12px] font-semibold">
                {([
                  ['SAVING', '모으는 중'],
                  ['SPENDING', '여행 · 사용 중'],
                  ['DONE', '완료 보관'],
                ] as const).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    disabled={saving}
                    onClick={() => void handleChangeStatus(detailGoal, st)}
                    className={`py-2 rounded-[8px] cursor-pointer transition-colors ${
                      detailGoal.status === st
                        ? 'bg-white text-[#0059B9] shadow-xs'
                        : 'text-[#4E5968] hover:text-[#181C23]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* 현재 진행 카드 */}
              <div className="rounded-[16px] bg-[#F7F8FA] p-4 flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                  <div>
                    <div className="text-[12px] text-[#4E5968]">
                      {detailGoal.status === 'SPENDING' ? '남은 예산 (전용 계좌 잔액)' : '현재 모은 금액 (전용 계좌 잔액)'}
                    </div>
                    <div className="text-[22px] font-extrabold text-[#181C23] mt-0.5">
                      {mask(formatKRW(stats.currentBalance))}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[12px] text-[#4E5968]">목표 금액</div>
                    <div className="text-[14px] font-bold text-[#0059B9] mt-0.5">
                      {mask(formatCompactKRW(detailGoal.target_amount))} ({stats.pct}%)
                    </div>
                  </div>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#ECEDF7] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      detailGoal.status === 'SPENDING' ? 'bg-[#F59E0B]' : 'bg-[#3182F6]'
                    }`}
                    style={{ width: `${stats.pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[12px] text-[#4E5968] pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {stats.dDay != null
                      ? stats.dDay >= 0
                        ? `목표일까지 D-${stats.dDay}`
                        : `목표일 ${Math.abs(stats.dDay)}일 경과`
                      : '목표일 미설정'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditTargetAmount(String(detailGoal.target_amount));
                        setEditTargetDate(detailGoal.target_date ?? '');
                        setEditMonthlyPlan(String(detailGoal.monthly_plan ?? ''));
                        setEditingDetail((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#4E5968] hover:text-[#181C23] text-[11px] font-semibold cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>수정</span>
                    </button>
                    {detailGoal.status !== 'DONE' && (
                      <button
                        type="button"
                        onClick={() => {
                          closeDetail();
                          openDepositDialog(detailGoal);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0059B9] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>저금 이체</span>
                      </button>
                    )}
                  </div>
                </div>

                {editingDetail && (
                  <div className="pt-2 border-t border-[#E5E8EB] flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={editTargetAmount}
                        onChange={(e) => setEditTargetAmount(e.target.value)}
                        placeholder="목표 금액"
                        className="h-8 px-2.5 rounded-[8px] border border-[#3182F6] bg-white text-xs tabular-nums"
                      />
                      <input
                        type="date"
                        value={editTargetDate}
                        onChange={(e) => setEditTargetDate(e.target.value)}
                        className="h-8 px-2.5 rounded-[8px] border border-[#E5E8EB] bg-white text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={editMonthlyPlan}
                        onChange={(e) => setEditMonthlyPlan(e.target.value)}
                        placeholder="월 저축 계획 (선택)"
                        className="flex-1 h-8 px-2.5 rounded-[8px] border border-[#E5E8EB] bg-white text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveDetailEdit(detailGoal)}
                        className="px-3 h-8 rounded-[8px] bg-[#0059B9] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        저장
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 연결 계좌 최근 거래 타임라인 */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-bold text-[#181C23]">전용 계좌 최근 입출금 내역</span>
                {detailTxs.length === 0 ? (
                  <div className="py-6 text-center text-[12px] text-[#858E9A] bg-[#F7F8FA] rounded-[14px]">
                    아직 이 계좌의 입출금 내역이 없습니다.
                  </div>
                ) : (
                  <ul className="divide-y divide-[#F2F4F6]">
                    {detailTxs.map((tx) => {
                      const isInflow =
                        tx.flow_type === 'INCOME' ||
                        (tx.flow_type === 'TRANSFER' && tx.to_account_id === detailGoal.account_id);
                      const signed = isInflow ? tx.amount : -tx.amount;
                      return (
                        <li key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-[13px]">
                          <div className="min-w-0">
                            <div className="font-medium text-[#181C23] truncate">
                              {tx.memo || (isInflow ? '저금 입금' : '출금 / 지출')}
                            </div>
                            <div className="text-[11px] text-[#858E9A] tabular-nums">
                              {tx.trans_date} · {isInflow ? '입금' : '출금'}
                            </div>
                          </div>
                          <span
                            className={`font-bold tabular-nums shrink-0 ${
                              isInflow ? 'text-[#0059B9]' : 'text-[#181C23]'
                            }`}
                          >
                            {mask(formatKRW(signed, isInflow))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <footer className="pt-2 border-t border-[#F2F4F6] flex items-center justify-between">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteGoal(detailGoal)}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#C93945] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>목표 삭제</span>
                </button>
                <button
                  type="button"
                  onClick={closeDetail}
                  className="px-4 py-2 rounded-[10px] bg-[#F2F4F6] text-[#181C23] text-[12px] font-semibold cursor-pointer"
                >
                  닫기
                </button>
              </footer>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
