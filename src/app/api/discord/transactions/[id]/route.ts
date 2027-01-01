import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeBot, findLink } from '@/lib/discordBot';

/** 취소 버튼: 같은 가계부에서 디스코드로 등록된 거래만 삭제 (잔액은 트리거가 원복) */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = authorizeBot(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const link = await findLink(admin, new URL(request.url).searchParams.get('discord_user_id'));
    if (!link) {
      return NextResponse.json(
        { error: '연동되지 않은 디스코드 계정입니다.', code: 'NOT_LINKED' },
        { status: 403 }
      );
    }

    const { data, error } = await admin
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('household_id', link.household_id)
      .eq('source', 'discord')
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) {
      return NextResponse.json({ error: '취소할 거래를 찾을 수 없습니다.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('discord cancel failed:', err);
    return NextResponse.json({ error: '취소 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
