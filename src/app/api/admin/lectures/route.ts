import { NextResponse } from 'next/server';
import {
  canUserEditCourse,
  canUserEditLecture,
  requireStaff,
} from '@/lib/permissions';
import { normalizeClassroomSettings } from '@/lib/settings';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { LectureVisibility } from '@/types/database';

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
    courseId?: string | null;
    title?: string;
    visibility?: LectureVisibility;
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

  let courseId = body.courseId ?? null;
  if (courseId) {
    const owns = await canUserEditCourse(db, auth.profile, courseId);
    if (!owns) {
      return NextResponse.json(
        { error: 'You can only create lectures inside a course you own.' },
        { status: 403 }
      );
    }
  } else {
    // Auto-pick or create the faculty member's course inside this classroom
    const { data: ownCourse } = await db
      .from('courses')
      .select('id')
      .eq('classroom_id', body.classroomId)
      .eq('faculty_id', auth.user.id)
      .order('order_index', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (ownCourse) {
      courseId = ownCourse.id;
    }
  }

  const { data: existingLectures } = await db
    .from('lectures')
    .select('id, order_index')
    .eq('classroom_id', body.classroomId)
    .order('order_index', { ascending: false });

  const nextOrder =
    existingLectures && existingLectures.length > 0
      ? (existingLectures[0].order_index ?? 0) + 1
      : 0;

  let { data: lecture, error } = await db
    .from('lectures')
    .insert({
      classroom_id: body.classroomId,
      course_id: courseId,
      owner_id: auth.user.id,
      visibility:
        body.visibility === 'private' ? 'private' : 'faculty_readonly',
      title: body.title.trim(),
      order_index: nextOrder,
    })
    .select('*')
    .single();

  if (error && /course_id|owner_id|visibility/i.test(error.message)) {
    ({ data: lecture, error } = await db
      .from('lectures')
      .insert({
        classroom_id: body.classroomId,
        title: body.title.trim(),
        order_index: nextOrder,
      })
      .select('*')
      .single());
  }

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
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    id?: string;
    classroomId?: string;
    courseId?: string | null;
    title?: string;
    visibility?: LectureVisibility;
    is_live?: boolean;
    is_exam_mode?: boolean;
    active_round?: number;
    current_block_id?: string | null;
    reveal_step?: number;
    reveal_answer?: boolean;
    timer_ends_at?: string | null;
    timer_paused_remaining_ms?: number | null;
    forceEndOtherClassroomLive?: boolean;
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

  const { data: existingLecture } = await db
    .from('lectures')
    .select('*')
    .eq('id', body.id)
    .maybeSingle();

  if (!existingLecture) {
    return NextResponse.json({ error: 'Lecture not found' }, { status: 404 });
  }

  const allowed = await canUserEditLecture(db, auth.profile, existingLecture);
  if (!allowed) {
    return NextResponse.json(
      { error: 'View-only peer lecture: only the lecture owner can edit or present it.' },
      { status: 403 }
    );
  }

  const targetClassroomId = body.classroomId || existingLecture.classroom_id;

  // Enforce: one faculty visits only one classroom at a time + single/parallel classroom concurrency
  if (body.is_live === true) {
    const { data: otherLive } =
      'owner_id' in existingLecture
        ? await db
            .from('lectures')
            .select('id, title, classroom_id')
            .eq('is_live', true)
            .eq('owner_id', auth.user.id)
            .neq('classroom_id', targetClassroomId)
        : { data: null };

    if (otherLive && otherLive.length > 0) {
      if (!body.forceEndOtherClassroomLive) {
        const other = otherLive[0];
        const { data: otherCls } = await db
          .from('classrooms')
          .select('title')
          .eq('id', other.classroom_id)
          .maybeSingle();

        return NextResponse.json(
          {
            error: `You already have "${other.title}" live in ${otherCls?.title ?? 'another classroom'}.`,
            conflictOtherClassroom: true,
            conflictClassroomId: other.classroom_id,
            conflictClassroomTitle: otherCls?.title ?? 'Another classroom',
            conflictLectureId: other.id,
            conflictLectureTitle: other.title,
          },
          { status: 409 }
        );
      }

      await db
        .from('lectures')
        .update({ is_live: false })
        .in(
          'id',
          otherLive.map((l) => l.id)
        );
    }

    const { data: cls } = await db
      .from('classrooms')
      .select('settings_json')
      .eq('id', targetClassroomId)
      .maybeSingle();
    const settings = normalizeClassroomSettings(cls?.settings_json);

    if (settings.liveConcurrencyMode === 'single') {
      await db
        .from('lectures')
        .update({ is_live: false })
        .eq('classroom_id', targetClassroomId)
        .neq('id', body.id);
    } else if (existingLecture.course_id) {
      // In parallel mode, end other live lectures only within the SAME course
      await db
        .from('lectures')
        .update({ is_live: false })
        .eq('course_id', existingLecture.course_id)
        .neq('id', body.id);
    }

    await db
      .from('classrooms')
      .update({ active_lecture_id: body.id })
      .eq('id', targetClassroomId);
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (body.courseId !== undefined) patch.course_id = body.courseId;
  if (body.visibility === 'private' || body.visibility === 'faculty_readonly') {
    patch.visibility = body.visibility;
  }
  if (typeof body.is_live === 'boolean') patch.is_live = body.is_live;
  if (typeof body.is_exam_mode === 'boolean') {
    patch.is_exam_mode = body.is_exam_mode;
  }
  if (typeof body.active_round === 'number') {
    patch.active_round = Math.max(1, Math.min(5, body.active_round));
  }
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

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ lecture: existingLecture });
  }

  let { data: lecture, error } = await db
    .from('lectures')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  const OPTIONAL_LECTURE_COLS = [
    'is_exam_mode',
    'active_round',
    'course_id',
    'owner_id',
    'visibility',
    'timer_paused_remaining_ms',
  ] as const;

  let schemaWarning: string | undefined;

  if (
    error &&
    /schema cache|does not exist|active_round|is_exam_mode|course_id|owner_id|visibility|timer_paused_remaining_ms/i.test(
      error.message
    )
  ) {
    schemaWarning =
      'Some advanced lecture columns are missing in Supabase. Run supabase/RUN_THIS_ALL_IN_ONE.sql in Supabase SQL Editor.';
    const fallbackPatch = { ...patch };
    for (const col of OPTIONAL_LECTURE_COLS) {
      delete fallbackPatch[col];
    }

    if (Object.keys(fallbackPatch).length > 0) {
      ({ data: lecture, error } = await db
        .from('lectures')
        .update(fallbackPatch)
        .eq('id', body.id)
        .select('*')
        .single());
    } else {
      lecture = {
        ...existingLecture,
        ...(typeof body.is_exam_mode === 'boolean'
          ? { is_exam_mode: body.is_exam_mode }
          : {}),
        ...(typeof body.active_round === 'number'
          ? { active_round: Math.max(1, Math.min(5, body.active_round)) }
          : {}),
      };
      error = null;
    }
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ lecture, schemaWarning });
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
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

  const { data: existingLecture } = await db
    .from('lectures')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existingLecture) {
    return NextResponse.json({ error: 'Lecture not found' }, { status: 404 });
  }

  const allowed = await canUserEditLecture(db, auth.profile, existingLecture);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Only the lecture owner can delete this lecture.' },
      { status: 403 }
    );
  }

  const { error } = await db.from('lectures').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
