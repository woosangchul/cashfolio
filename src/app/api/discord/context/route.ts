import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeBot, findLink, todayKST } from '@/lib/discordBot';

/** 봇이 Gemini 프롬프트에 넣을 계좌/카테고리 목록 조회 */
export async function GET(request: Request) {
  const denied = authorizeBot(request);
  if (denied) return denied;

  try {
    const admin = createAdminClient();
    const url = new URL(request.url);
    const link = await findLink(admin, url.searchParams.get('discord_user_id'));
    if (!link) {
      return NextResponse.json(
        { error: '연동되지 않은 디스코드 계정입니다.', code: 'NOT_LINKED' },
        { status: 403 }
      );
    }

    const [accounts, categories, settings] = await Promise.all([
      admin
        .from('accounts')
        .select('id, name, type, institution_name')
        .eq('household_id', link.household_id)
        .eq('is_active', true)
        .in('type', ['BANK', 'CASH', 'BROKERAGE'])
        .order('created_at', { ascending: true }),
      admin
        .from('categories')
        .select('id, name, flow_type')
        .eq('household_id', link.household_id)
        .order('sort_order', { ascending: true }),
      admin
        .from('household_settings')
        .select('discord_default_account_id')
        .eq('household_id', link.household_id)
        .maybeSingle(),
    ]);

    return NextResponse.json({
      today: todayKST(),
      default_account_id: settings.data?.discord_default_account_id ?? null,
      accounts: accounts.data ?? [],
      categories: categories.data ?? [],
    });
  } catch (err) {
    console.error('discord context failed:', err);
    return NextResponse.json({ error: '조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
