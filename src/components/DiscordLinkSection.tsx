'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Copy, Check, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Account } from '@/types/database';

interface Props {
  householdId: string;
  accounts: Account[];
}

interface LinkRow {
  discord_user_id: string;
  discord_name: string;
  created_at: string;
}

export default function DiscordLinkSection({ householdId, accounts }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [defaultAccountId, setDefaultAccountId] = useState('');

  const depositAccounts = accounts.filter(
    (a) => a.type === 'BANK' || a.type === 'CASH' || a.type === 'BROKERAGE'
  );

  const load = useCallback(async () => {
    if (!householdId) return;
    const [linksRes, settingsRes] = await Promise.all([
      supabase
        .from('discord_links')
        .select('discord_user_id, discord_name, created_at')
        .eq('household_id', householdId)
        .order('created_at', { ascending: true }),
      supabase
        .from('household_settings')
        .select('discord_default_account_id')
        .eq('household_id', householdId)
        .maybeSingle(),
    ]);
    setLinks((linksRes.data as LinkRow[]) ?? []);
    setDefaultAccountId(settingsRes.data?.discord_default_account_id ?? '');
  }, [householdId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleIssue = async () => {
    const { data, error } = await supabase.rpc('create_discord_link_code', {
      p_household_id: householdId,
    });
    if (error) {
      alert(error.message);
      return;
    }
    setCode(data as string);
    setCopied(false);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(`연동 ${code}`);
    setCopied(true);
  };

  const handleUnlink = async (discordUserId: string) => {
    if (!confirm('이 디스코드 계정의 연동을 해제할까요?')) return;
    const { error } = await supabase
      .from('discord_links')
      .delete()
      .eq('discord_user_id', discordUserId)
      .eq('household_id', householdId);
    if (error) {
      alert(error.message);
      return;
    }
    await load();
  };

  const handleDefaultAccount = async (accountId: string) => {
    setDefaultAccountId(accountId);
    const { error } = await supabase.from('household_settings').upsert(
      {
        household_id: householdId,
        discord_default_account_id: accountId || null,
      },
      { onConflict: 'household_id' }
    );
    if (error) alert(error.message);
  };

  return (
    <section className="bg-white border border-[#ECEEF2] rounded-2xl p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Bot className="w-4 h-4 text-[#3182F6]" />
        <h2 className="text-sm font-bold text-[#191F28]">디스코드 연동 (입출금 자동 등록)</h2>
      </div>
      <p className="text-xs text-[#8B95A1] leading-relaxed">
        코드를 발급한 뒤 디스코드 봇에게 <b>연동 코드</b>를 보내면 해당 디스코드 계정이 이 공유
        가계부에 연결됩니다. 부부 각자의 디스코드를 모두 연동할 수 있습니다.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={handleIssue}
          className="px-4 py-2 rounded-xl bg-[#3182F6] text-white text-xs font-semibold cursor-pointer"
        >
          연동 코드 발급 (10분)
        </button>
        {code && (
          <button
            onClick={handleCopy}
            className="px-3.5 py-2 rounded-xl bg-[#F2F4F6] text-xs font-bold tracking-widest flex items-center gap-1.5 cursor-pointer"
          >
            연동 {code}
            {copied ? <Check className="w-3.5 h-3.5 text-[#3182F6]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      <div className="divide-y divide-[#F2F4F6]">
        {links.length === 0 && (
          <p className="py-2 text-xs text-[#8B95A1]">연동된 디스코드 계정이 없습니다.</p>
        )}
        {links.map((l) => (
          <div key={l.discord_user_id} className="py-2.5 flex items-center justify-between text-sm">
            <div>
              <span className="font-semibold">{l.discord_name || '디스코드 사용자'}</span>
              <span className="text-xs text-[#8B95A1] ml-2">{l.discord_user_id}</span>
            </div>
            <button
              onClick={() => handleUnlink(l.discord_user_id)}
              className="text-[#F04452] cursor-pointer"
              aria-label="연동 해제"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="pt-3 border-t border-[#F2F4F6] flex items-center gap-2">
        <label className="text-xs font-semibold text-[#333D4B] shrink-0">기본 계좌</label>
        <select
          value={defaultAccountId}
          onChange={(e) => handleDefaultAccount(e.target.value)}
          className="flex-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-xs bg-white"
        >
          <option value="">자동 (첫 입출금통장)</option>
          {depositAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
