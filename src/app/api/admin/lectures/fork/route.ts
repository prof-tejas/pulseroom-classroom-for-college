import { NextResponse } from 'next/server';
import { canUserEditCourse, canUserEditLecture, requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json({ error: 'Faculty or admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    sourceLectureId?: string;
    targetClassroomId?: string;
    targetCourseId?: string | null;
    title?: string;
  };

  if (!body.sourceLectureId) {
    return NextResponse.json(
      { error: 'sourceLectureId is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: sourceLecture, error: srcErr } = await db
    .from('lectures')
    .select('*')
    .eq('id', body.sourceLectureId)
    .maybeSingle();

  if (srcErr || !sourceLecture) {
    return NextResponse.json(
      { error: srcErr?.message ?? 'Source lecture not found' },
      { status: 404 }
    );
  }

  const isOwner = await canUserEditLecture(db, auth.profile, sourceLecture);
  if (!isOwner && sourceLecture.visibility === 'private') {
    return NextResponse.json(
      { error: 'This lecture is marked private by its author.' },
      { status: 403 }
    );
  }

  const targetClassroomId = body.targetClassroomId || sourceLecture.classroom_id;
  let targetCourseId = body.targetCourseId ?? null;

  if (targetCourseId) {
    const ownsTargetCourse = await canUserEditCourse(db, auth.profile, targetCourseId);
    if (!ownsTargetCourse) {
      return NextResponse.json(
        { error: 'You can only clone into a course you own.' },
        { status: 403 }
      );
    }
  } else {
    const { data: ownCourses } = await db
      .from('courses')
      .select('id')
      .eq('classroom_id', targetClassroomId)
      .eq('faculty_id', auth.user.id)
      .order('order_index', { ascending: true })
      .limit(1);

    if (ownCourses && ownCourses.length > 0) {
      targetCourseId = ownCourses[0].id;
    } else {
      const { data: newCourse } = await db
        .from('courses')
        .insert({
          classroom_id: targetClassroomId,
          faculty_id: auth.user.id,
          title: `${auth.profile.full_name || 'My'} Course`,
          course_code: '',
          description: 'Faculty course track',
          order_index: 0,
        })
        .select('id')
        .single();
      targetCourseId = newCourse?.id ?? null;
    }
  }

  const { data: existingTargetLectures } = await db
    .from('lectures')
    .select('order_index')
    .eq('classroom_id', targetClassroomId)
    .order('order_index', { ascending: false })
    .limit(1);

  const nextOrder =
    existingTargetLectures && existingTargetLectures.length > 0
      ? (existingTargetLectures[0].order_index ?? 0) + 1
      : 0;

  const clonedTitle =
    body.title?.trim() ||
    (isOwner && targetClassroomId !== sourceLecture.classroom_id
      ? sourceLecture.title
      : `${sourceLecture.title} (My Copy)`);

  const { data: clonedLecture, error: insErr } = await db
    .from('lectures')
    .insert({
      classroom_id: targetClassroomId,
      course_id: targetCourseId,
      owner_id: auth.user.id,
      title: clonedTitle,
      visibility: 'faculty_readonly',
      is_live: false,
      active_round: 1,
      forked_from_id: sourceLecture.id,
      order_index: nextOrder,
    })
    .select('*')
    .single();

  if (insErr || !clonedLecture) {
    return NextResponse.json(
      { error: insErr?.message ?? 'Failed to clone lecture' },
      { status: 500 }
    );
  }

  const { data: sourceBlocks } = await db
    .from('lecture_blocks')
    .select('*')
    .eq('lecture_id', sourceLecture.id)
    .order('order_index', { ascending: true });

  let clonedBlocks: unknown[] = [];
  if (sourceBlocks && sourceBlocks.length > 0) {
    const { data: insertedBlocks } = await db
      .from('lecture_blocks')
      .insert(
        sourceBlocks.map((b, idx) => ({
          lecture_id: clonedLecture.id,
          type: b.type,
          title: b.title,
          content_json: b.content_json,
          points: b.points,
          order_index: idx,
        }))
      )
      .select('*')
      .order('order_index', { ascending: true });

    clonedBlocks = insertedBlocks ?? [];
    const firstId = (insertedBlocks?.[0] as { id?: string } | undefined)?.id ?? null;
    if (firstId) {
      await db
        .from('lectures')
        .update({ current_block_id: firstId })
        .eq('id', clonedLecture.id);
      clonedLecture.current_block_id = firstId;
    }
  }

  return NextResponse.json({
    lecture: clonedLecture,
    blocks: clonedBlocks,
  });
}
