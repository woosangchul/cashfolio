import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeBot, findLink, todayKST } from '@/lib/discordBot';

const MAX_AMOUNT = 10_000_000_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface Body {
  discord_user_id?: string;
  message_id?: string;
  flow_type?: string;
  amount?: number;
  memo?: string;
  trans_date?: string;
  account_id?: string | null;
  category_id?: string | null;
}

/** 봇이 Gemini로 추출한 입금/출금을 공유 가계부에 즉시 등록 */
export async function POST(request: Request) {
  const denied = authorizeBot(request);
  if (denied) return denied;

  try {
    const body = (await request.json()) as Body;
    const flowType = body.flow_type;
    const amount = Math.round(Number(body.amount));
    const messageId = typeof body.message_id === 'string' ? body.message_id.trim() : '';

    if (flowType !== 'INCOME' && flowType !== 'EXPENSE') {
      return NextResponse.json({ error: 'flow_type은 INCOME 또는 EXPENSE여야 합니다.' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
      return NextResponse.json({ error: '금액이 올바르지 않습니다.' }, { status: 400 });
    }
    if (!/^\d{5,25}$/.test(messageId)) {
      return NextResponse.json({ error: 'message_id가 올바르지 않습니다.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const link = await findLink(admin, body.discord_user_id);
    if (!link) {
      return NextResponse.json(
        { error: '연동되지 않은 디스코드 계정입니다.', code: 'NOT_LINKED' },
        { status: 403 }
      );
    }

    const externalId = `discord:${messageId}`;

    // 이미 등록된 메시지면 기존 결과 반환 (멱등)
    const existing = await admin
      .from('transactions')
      .select('id, amount, flow_type, memo, trans_date, account_id, category_id')
      .eq('external_id', externalId)
      .maybeSingle();
    if (existing.data) {
      return NextResponse.json({ ok: true, duplicate: true, transaction: existing.data });
    }

    // 계좌 결정: 요청 account_id(가계부 소속·입출금 계열) → 기본 계좌 → 첫 입출금통장
    const { data: accounts } = await admin
      .from('accounts')
      .select('id, name, type')
      .eq('household_id', link.household_id)
      .eq('is_active', true)
      .in('type', ['BANK', 'CASH', 'BROKERAGE'])
      .order('created_at', { ascending: true });

    const accountList = accounts ?? [];
    const { data: settings } = await admin
      .from('household_settings')
      .select('discord_default_account_id')
      .eq('household_id', link.household_id)
      .maybeSingle();

    const account =
      accountList.find((a) => a.id === body.account_id) ??
      accountList.find((a) => a.id === settings?.discord_default_account_id) ??
      accountList.find((a) => a.type === 'BANK') ??
      accountList[0];

    if (!account) {
      return NextResponse.json(
        { error: '등록할 계좌가 없습니다. 웹 설정에서 계좌를 추가해 주세요.', code: 'NO_ACCOUNT' },
        { status: 422 }
      );
    }

    // 카테고리 결정: 요청 category_id(흐름 일치) → 해당 흐름의 첫 카테고리
    const { data: categories } = await admin
      .from('categories')
      .select('id, name, flow_type, default_expense_type')
      .eq('household_id', link.household_id)
      .eq('flow_type', flowType)
      .order('sort_order', { ascending: true });

    const categoryList = categories ?? [];
    const category = categoryList.find((c) => c.id === body.category_id) ?? categoryList[0] ?? null;

    const transDate = body.trans_date && DATE_RE.test(body.trans_date) ? body.trans_date : todayKST();
    const memo = typeof body.memo === 'string' ? body.memo.trim().slice(0, 120) : '';

    const { data: inserted, error } = await admin
      .from('transactions')
      .insert({
        household_id: link.household_id,
        account_id: account.id,
        category_id: category?.id ?? null,
        trans_date: transDate,
        amount,
        flow_type: flowType,
        expense_type: flowType === 'EXPENSE' ? category?.default_expense_type ?? 'VARIABLE' : null,
        is_recurring: false,
        memo,
        created_by: link.linked_by,
        source: 'discord',
        external_id: externalId,
      })
      .select('id, amount, flow_type, memo, trans_date')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ ok: true, duplicate: true });
      }
      throw error;
    }

    return NextResponse.json({
      ok: true,
      duplicate: false,
      transaction: {
        ...inserted,
        account_name: account.name,
        category_name: category?.name ?? null,
      },
    });
  } catch (err) {
    console.error('discord transaction failed:', err);
    return NextResponse.json({ error: '거래 등록 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
