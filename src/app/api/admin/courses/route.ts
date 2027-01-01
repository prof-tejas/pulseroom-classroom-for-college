import { NextResponse } from 'next/server';
import { canUserEditCourse, requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    classroomId?: string;
    title?: string;
    courseCode?: string;
    description?: string;
  };

  if (!body.classroomId || !body.title?.trim()) {
    return NextResponse.json(
      { error: 'classroomId and course title are required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existing } = await db
    .from('courses')
    .select('order_index')
    .eq('classroom_id', body.classroomId)
    .order('order_index', { ascending: false })
    .limit(1);

  const nextOrder =
    existing && existing.length > 0 ? (existing[0].order_index ?? 0) + 1 : 0;

  const { data: course, error } = await db
    .from('courses')
    .insert({
      classroom_id: body.classroomId,
      faculty_id: auth.user.id,
      title: body.title.trim(),
      course_code: (body.courseCode ?? '').trim().toUpperCase(),
      description: (body.description ?? '').trim(),
      order_index: nextOrder,
    })
    .select('*, faculty_profile:profiles(id, full_name, email)')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ course });
}

export async function PATCH(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
    title?: string;
    courseCode?: string;
    description?: string;
  };

  if (!body.id) {
    return NextResponse.json({ error: 'Course id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const allowed = await canUserEditCourse(db, auth.profile, body.id);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Only the course owner can modify this course.' },
      { status: 403 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (typeof body.courseCode === 'string') {
    patch.course_code = body.courseCode.trim().toUpperCase();
  }
  if (typeof body.description === 'string') {
    patch.description = body.description.trim();
  }

  const { data: course, error } = await db
    .from('courses')
    .update(patch)
    .eq('id', body.id)
    .select('*, faculty_profile:profiles(id, full_name, email)')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ course });
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Course id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const allowed = await canUserEditCourse(db, auth.profile, id);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Only the course owner can delete this course.' },
      { status: 403 }
    );
  }

  const { error } = await db.from('courses').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
