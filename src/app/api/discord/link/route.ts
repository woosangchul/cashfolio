import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeBot } from '@/lib/discordBot';

/** 디스코드 `연동 <코드>` 처리: 웹에서 발급한 코드로 디스코드 계정을 가계부에 연결 */
export async function POST(request: Request) {
  const denied = authorizeBot(request);
  if (denied) return denied;

  try {
    const body = (await request.json()) as {
      discord_user_id?: string;
      discord_name?: string;
      code?: string;
    };
    const discordUserId = body.discord_user_id;
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';

    if (typeof discordUserId !== 'string' || !/^\d{5,25}$/.test(discordUserId) || !code) {
      return NextResponse.json({ error: '요청 형식이 올바르지 않습니다.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: row } = await admin
      .from('discord_link_codes')
      .select('code, household_id, created_by, expires_at, used_at')
      .eq('code', code)
      .maybeSingle();

    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: '유효하지 않거나 만료된 연동 코드입니다. 웹에서 새 코드를 발급해 주세요.' },
        { status: 400 }
      );
    }

    // 코드 선점(동시 사용 방지)
    const { data: claimed } = await admin
      .from('discord_link_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('code', code)
      .is('used_at', null)
      .select('code');
    if (!claimed || claimed.length === 0) {
      return NextResponse.json({ error: '이미 사용된 코드입니다.' }, { status: 400 });
    }

    const { error } = await admin.from('discord_links').upsert(
      {
        discord_user_id: discordUserId,
        household_id: row.household_id,
        linked_by: row.created_by,
        discord_name: (body.discord_name ?? '').toString().slice(0, 80),
      },
      { onConflict: 'discord_user_id' }
    );
    if (error) throw error;

    const { data: household } = await admin
      .from('households')
      .select('name')
      .eq('id', row.household_id)
      .maybeSingle();

    return NextResponse.json({ ok: true, household_name: household?.name ?? '가계부' });
  } catch (err) {
    console.error('discord link failed:', err);
    return NextResponse.json({ error: '연동 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
