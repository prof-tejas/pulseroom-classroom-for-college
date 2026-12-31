import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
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
    // Immediate session disconnect is broadcast over Realtime by the admin studio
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
