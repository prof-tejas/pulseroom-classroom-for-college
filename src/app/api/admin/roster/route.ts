import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    classroomId?: string;
    userId?: string;
    action?: 'kick' | 'block' | 'unblock';
  };

  if (!body.classroomId || !body.userId || !body.action) {
    return NextResponse.json(
      { error: 'classroomId, userId, and action are required' },
      { status: 400 }
    );
  }

  if (body.action === 'kick') {
    return NextResponse.json({ ok: true });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const isBlocked = body.action === 'block';
  const { data: member, error } = await db
    .from('classroom_members')
    .update({ is_blocked: isBlocked })
    .eq('classroom_id', body.classroomId)
    .eq('user_id', body.userId)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ member });
}
