import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateJoinCode(length = 6): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return result;
}

async function requireAdmin() {
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') {
    return null;
  }
  return auth;
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    title?: string;
    description?: string;
  };
  const title = (body.title ?? '').trim();
  if (!title) {
    return NextResponse.json(
      { error: 'Classroom title is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  let joinCode = generateJoinCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data: clash } = await db
      .from('classrooms')
      .select('id')
      .eq('join_code', joinCode)
      .maybeSingle();
    if (!clash) break;
    joinCode = generateJoinCode();
  }

  const { data, error } = await db
    .from('classrooms')
    .insert({
      title,
      description: (body.description ?? '').trim(),
      join_code: joinCode,
      admin_id: auth.user.id,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ classroom: data });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
    title?: string;
    description?: string;
    regenerateJoinCode?: boolean;
    activeLectureId?: string | null;
  };

  if (!body.id) {
    return NextResponse.json(
      { error: 'Classroom id is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (typeof body.description === 'string') {
    patch.description = body.description.trim();
  }
  if (body.regenerateJoinCode) {
    patch.join_code = generateJoinCode();
  }
  if (body.activeLectureId !== undefined) {
    patch.active_lecture_id = body.activeLectureId;
  }

  const { data, error } = await db
    .from('classrooms')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ classroom: data });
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
      { error: 'Classroom id is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { error } = await db.from('classrooms').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
