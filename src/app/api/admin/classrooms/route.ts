import { NextResponse } from 'next/server';
import { isSuperAdminRole } from '@/lib/auth';
import { requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getPublicAppSettings, normalizeClassroomSettings } from '@/lib/settings';
import type { ClassroomSettings } from '@/types/database';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateJoinCode(length = 6): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return result;
}

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    title?: string;
    description?: string;
    isOpenNep?: boolean;
    liveConcurrencyMode?: 'single' | 'parallel';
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

  const appSettings = await getPublicAppSettings();
  const defaultSettings = normalizeClassroomSettings(
    {
      isOpenNep: Boolean(body.isOpenNep),
      liveConcurrencyMode:
        body.liveConcurrencyMode === 'parallel' ? 'parallel' : 'single',
    },
    appSettings
  );

  let { data, error } = await db
    .from('classrooms')
    .insert({
      title,
      description: (body.description ?? '').trim(),
      join_code: joinCode,
      admin_id: auth.user.id,
      settings_json: defaultSettings,
    })
    .select('*')
    .single();

  if (error && /settings_json/i.test(error.message)) {
    ({ data, error } = await db
      .from('classrooms')
      .insert({
        title,
        description: (body.description ?? '').trim(),
        join_code: joinCode,
        admin_id: auth.user.id,
      })
      .select('*')
      .single());
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ classroom: data });
}

export async function PATCH(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
    title?: string;
    description?: string;
    joinCode?: string;
    regenerateJoinCode?: boolean;
    activeLectureId?: string | null;
    settings_json?: ClassroomSettings;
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

  const { data: existingCls } = await db
    .from('classrooms')
    .select('id, admin_id')
    .eq('id', body.id)
    .maybeSingle();

  if (!existingCls) {
    return NextResponse.json({ error: 'Classroom not found' }, { status: 404 });
  }

  // Any faculty working inside the shared classroom may update activeLectureId for their session,
  // while structural classroom details/settings require classroom owner or Super Admin.
  const isStructuralChange =
    typeof body.title === 'string' ||
    typeof body.description === 'string' ||
    Boolean(body.regenerateJoinCode) ||
    typeof body.joinCode === 'string' ||
    body.settings_json !== undefined;

  if (
    isStructuralChange &&
    !isSuperAdminRole(auth.profile.role) &&
    existingCls.admin_id &&
    existingCls.admin_id !== auth.user.id
  ) {
    return NextResponse.json(
      { error: 'Only the classroom creator or Super Admin can change cohort settings.' },
      { status: 403 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (typeof body.description === 'string') {
    patch.description = body.description.trim();
  }
  if (body.regenerateJoinCode) {
    patch.join_code = generateJoinCode();
  } else if (typeof body.joinCode === 'string' && body.joinCode.trim()) {
    const cleanedCode = body.joinCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (cleanedCode.length < 4 || cleanedCode.length > 12) {
      return NextResponse.json(
        { error: 'Join code must be 4–12 uppercase letters or digits.' },
        { status: 400 }
      );
    }
    const { data: clash } = await db
      .from('classrooms')
      .select('id')
      .eq('join_code', cleanedCode)
      .neq('id', body.id)
      .maybeSingle();
    if (clash) {
      return NextResponse.json(
        { error: `Join code "${cleanedCode}" is already used by another classroom.` },
        { status: 409 }
      );
    }
    patch.join_code = cleanedCode;
  }
  if (body.activeLectureId !== undefined) {
    patch.active_lecture_id = body.activeLectureId;
  }
  if (body.settings_json !== undefined) {
    patch.settings_json = normalizeClassroomSettings(body.settings_json);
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
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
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

  const { data: existingCls } = await db
    .from('classrooms')
    .select('admin_id')
    .eq('id', id)
    .maybeSingle();

  if (
    !isSuperAdminRole(auth.profile.role) &&
    existingCls?.admin_id !== auth.user.id
  ) {
    return NextResponse.json(
      { error: 'Only the classroom owner or Super Admin can delete this classroom.' },
      { status: 403 }
    );
  }

  const { error } = await db.from('classrooms').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
