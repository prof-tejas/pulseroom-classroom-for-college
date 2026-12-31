import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

async function requireAdmin() {
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') return null;
  return auth;
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    classroomId?: string;
    title?: string;
  };
  if (!body.classroomId || !body.title?.trim()) {
    return NextResponse.json(
      { error: 'classroomId and title are required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existingLectures } = await db
    .from('lectures')
    .select('id, order_index')
    .eq('classroom_id', body.classroomId)
    .order('order_index', { ascending: false });

  const nextOrder =
    existingLectures && existingLectures.length > 0
      ? (existingLectures[0].order_index ?? 0) + 1
      : 0;

  const { data: lecture, error } = await db
    .from('lectures')
    .insert({
      classroom_id: body.classroomId,
      title: body.title.trim(),
      order_index: nextOrder,
    })
    .select('*')
    .single();

  if (error || !lecture) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create lecture' },
      { status: 500 }
    );
  }

  if (!existingLectures || existingLectures.length === 0) {
    await db
      .from('classrooms')
      .update({ active_lecture_id: lecture.id })
      .eq('id', body.classroomId);
  }

  return NextResponse.json({ lecture });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
    classroomId?: string;
    title?: string;
    is_live?: boolean;
    current_block_id?: string | null;
    reveal_step?: number;
    reveal_answer?: boolean;
    timer_ends_at?: string | null;
    timer_paused_remaining_ms?: number | null;
  };

  if (!body.id) {
    return NextResponse.json(
      { error: 'Lecture id is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  // Enforce single live lecture per classroom
  if (body.is_live === true && body.classroomId) {
    await db
      .from('lectures')
      .update({ is_live: false })
      .eq('classroom_id', body.classroomId)
      .neq('id', body.id);

    await db
      .from('classrooms')
      .update({ active_lecture_id: body.id })
      .eq('id', body.classroomId);
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (typeof body.is_live === 'boolean') patch.is_live = body.is_live;
  if (body.current_block_id !== undefined) {
    patch.current_block_id = body.current_block_id;
  }
  if (typeof body.reveal_step === 'number') patch.reveal_step = body.reveal_step;
  if (typeof body.reveal_answer === 'boolean') {
    patch.reveal_answer = body.reveal_answer;
  }
  if (body.timer_ends_at !== undefined) patch.timer_ends_at = body.timer_ends_at;
  if (body.timer_paused_remaining_ms !== undefined) {
    patch.timer_paused_remaining_ms = body.timer_paused_remaining_ms;
  }

  const { data: lecture, error } = await db
    .from('lectures')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ lecture });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json(
      { error: 'Lecture id is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { error } = await db.from('lectures').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
