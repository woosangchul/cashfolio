'use client';

import { useState } from 'react';
import { Copy, Check, Users, LogOut } from 'lucide-react';
import type { Account, AccountType, Category, HouseholdMember } from '@/types/database';
import { formatKRW } from '@/lib/format';

interface Props {
  isDemo?: boolean;
  members: HouseholdMember[];
  accounts: Account[];
  categories: Category[];
  onAddAccount: (p: Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'>) => Promise<void>;
  onUpdateBalance: (id: string, balance: number) => Promise<void>;
  onAddCategory: (
    p: Pick<Category, 'name' | 'flow_type' | 'default_expense_type' | 'monthly_budget'>
  ) => Promise<void>;
  onCreateInvite: () => Promise<string>;
  onAcceptInvite: (code: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export default function SettingsView({
  isDemo = false,
  members,
  accounts,
  categories,
  onAddAccount,
  onUpdateBalance,
  onAddCategory,
  onCreateInvite,
  onAcceptInvite,
  onLogout,
}: Props) {
  const [inviteCode, setInviteCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('BANK');
  const [accBalance, setAccBalance] = useState('0');

  const [catName, setCatName] = useState('');
  const [catExpenseType, setCatExpenseType] = useState<'FIXED' | 'VARIABLE'>('VARIABLE');
  const [catBudget, setCatBudget] = useState('0');

  const handleGenerateInvite = async () => {
    const code = await onCreateInvite();
    setInviteCode(code);
    setCopied(false);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(inviteCode);
    setCopied(true);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onAcceptInvite(joinCode);
      setJoinCode('');
      alert('공동 가계부에 합류했습니다.');
    } catch (err) {
      alert((err as Error).message);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      {/* 가족 공유 및 초대 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#3182F6]" />
          <h2 className="text-sm font-bold text-[#191F28]">가족 공유 관리</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span
              key={m.user_id}
              className="px-3 py-1.5 rounded-xl bg-[#F7F8FA] text-xs font-medium text-[#333D4B]"
            >
              {m.profile?.display_name ?? '구성원'} ({m.role})
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            onClick={handleGenerateInvite}
            className="px-4 py-2 rounded-xl bg-[#3182F6] text-white text-xs font-semibold cursor-pointer"
          >
            초대 코드 발급 (24시간)
          </button>
          {inviteCode && (
            <button
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-xl bg-[#F2F4F6] text-xs font-bold tracking-widest flex items-center gap-1.5 cursor-pointer"
            >
              {inviteCode}
              {copied ? <Check className="w-3.5 h-3.5 text-[#3182F6]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <form onSubmit={handleJoin} className="flex gap-2 pt-3 border-t border-[#F2F4F6]">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="전달받은 8자리 초대 코드 입력"
            className="flex-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
          />
          <button
            type="submit"
            className="px-4 h-10 rounded-xl bg-[#191F28] text-white text-xs font-semibold cursor-pointer"
          >
            합류하기
          </button>
        </form>
      </section>

      {/* 계좌 및 카드 관리 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6 space-y-4">
        <h2 className="text-sm font-bold text-[#191F28]">계좌 / 결제수단 관리</h2>
        <div className="divide-y divide-[#F2F4F6]">
          {accounts.map((a) => (
            <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
              <div>
                <span className="font-semibold">{a.name}</span>
                <span className="text-xs text-[#8B95A1] ml-2">{a.type}</span>
              </div>
              <button
                onClick={() => {
                  const next = prompt(`${a.name} 현재 잔액(카드는 음수)을 입력하세요:`, String(a.balance));
                  if (next !== null && !Number.isNaN(Number(next))) {
                    onUpdateBalance(a.id, Number(next));
                  }
                }}
                className="text-xs font-semibold tabular-nums text-[#3182F6] hover:underline cursor-pointer"
              >
                {formatKRW(a.balance)} (보정)
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!accName.trim()) return;
            await onAddAccount({
              name: accName.trim(),
              type: accType,
              owner_name: '공동',
              balance: Number(accBalance) || 0,
            });
            setAccName('');
            setAccBalance('0');
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2"
        >
          <input
            placeholder="계좌/카드명"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs"
          />
          <select
            value={accType}
            onChange={(e) => setAccType(e.target.value as AccountType)}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs bg-white"
          >
            <option value="BANK">입출금통장</option>
            <option value="CARD">신용카드</option>
            <option value="BROKERAGE">증권계좌</option>
            <option value="CASH">현금</option>
            <option value="LOAN">대출</option>
          </select>
          <input
            type="number"
            placeholder="초기 잔액"
            value={accBalance}
            onChange={(e) => setAccBalance(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs"
          />
          <button
            type="submit"
            className="h-10 rounded-xl bg-[#191F28] text-white text-xs font-semibold cursor-pointer"
          >
            추가
          </button>
        </form>
      </section>

      {/* 지출 카테고리 추가 */}
      <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6 space-y-4">
        <h2 className="text-sm font-bold text-[#191F28]">지출 카테고리 및 월 예산</h2>
        <div className="flex flex-wrap gap-2">
          {categories
            .filter((c) => c.flow_type === 'EXPENSE')
            .map((c) => (
              <span
                key={c.id}
                className="px-3 py-1.5 rounded-xl bg-[#F7F8FA] text-xs text-[#333D4B]"
              >
                {c.name} ({c.default_expense_type === 'FIXED' ? '고정' : '변동'})
              </span>
            ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!catName.trim()) return;
            await onAddCategory({
              name: catName.trim(),
              flow_type: 'EXPENSE',
              default_expense_type: catExpenseType,
              monthly_budget: Number(catBudget) || 0,
            });
            setCatName('');
            setCatBudget('0');
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2"
        >
          <input
            placeholder="카테고리명"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs"
          />
          <select
            value={catExpenseType}
            onChange={(e) => setCatExpenseType(e.target.value as 'FIXED' | 'VARIABLE')}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs bg-white"
          >
            <option value="FIXED">기본 고정비</option>
            <option value="VARIABLE">기본 변동비</option>
          </select>
          <input
            type="number"
            placeholder="월 예산 (원)"
            value={catBudget}
            onChange={(e) => setCatBudget(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs"
          />
          <button
            type="submit"
            className="h-10 rounded-xl bg-[#191F28] text-white text-xs font-semibold cursor-pointer"
          >
            추가
          </button>
        </form>
      </section>

      <button
        onClick={onLogout}
        className="lg:hidden w-full h-11 rounded-xl bg-white border border-[#ECEEF2] text-xs font-semibold text-[#F04452] flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        {isDemo ? '체험 종료 · 로그인' : '로그아웃'}
      </button>
    </div>
  );
}
