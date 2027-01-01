import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { sanitizeBlockForStudent } from '@/lib/quiz';
import type { Lecture, LectureBlock } from '@/types/database';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ classroomId: string }> }
) {
  const { classroomId } = await params;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

  const { data: profile } = await db
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const isAdmin = profile?.role === 'admin';

  const { data: membership } = await db
    .from('classroom_members')
    .select('*')
    .eq('classroom_id', classroomId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (membership?.is_blocked && !isAdmin) {
    return NextResponse.json({ blocked: true }, { status: 403 });
  }

  if (!membership && !isAdmin) {
    return NextResponse.json({ error: 'Not enrolled' }, { status: 403 });
  }

  const [
    { data: classroom },
    { data: lectures },
    { data: libraryItems },
    { data: responses },
    { data: notes },
    { data: checklistProgress },
  ] = await Promise.all([
    db.from('classrooms').select('*').eq('id', classroomId).maybeSingle(),
    db
      .from('lectures')
      .select('*')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
    db
      .from('library_items')
      .select('*')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
    db
      .from('student_responses')
      .select('*')
      .eq('classroom_id', classroomId)
      .eq('user_id', user.id)
      .order('submitted_at', { ascending: false }),
    db
      .from('student_notes')
      .select('*')
      .eq('classroom_id', classroomId)
      .eq('user_id', user.id),
    db
      .from('student_checklist_progress')
      .select('*')
      .eq('user_id', user.id),
  ]);

  if (!classroom) {
    return NextResponse.json({ error: 'Classroom not found' }, { status: 404 });
  }

  const typedLectures = (lectures ?? []) as Lecture[];
  const activeLecture =
    typedLectures.find((l) => l.is_live) ??
    typedLectures.find((l) => l.id === classroom.active_lecture_id) ??
    typedLectures[0] ??
    null;

  // Record live lecture attendance for active non-admin students (graceful if table unmigrated)
  if (!isAdmin && activeLecture?.is_live && membership && !membership.is_blocked) {
    try {
      await db.from('lecture_attendance').upsert(
        {
          classroom_id: classroomId,
          lecture_id: activeLecture.id,
          user_id: user.id,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'lecture_id,user_id' }
      );
    } catch {
      // Ignore if lecture_attendance table is not migrated yet
    }
  }

  const answeredBlockIds = new Set(
    (responses ?? []).map((r: { block_id: string }) => r.block_id)
  );

  const lectureIds = typedLectures.map((l) => l.id);
  let sanitizedBlocks: LectureBlock[] = [];
  if (lectureIds.length > 0) {
    const { data: rawBlocks } = await db
      .from('lecture_blocks')
      .select('*')
      .in('lecture_id', lectureIds)
      .order('order_index', { ascending: true });

    sanitizedBlocks = ((rawBlocks ?? []) as LectureBlock[]).map((b) => {
      if (isAdmin) return b;
      const isCurrentLiveBlock =
        activeLecture?.id === b.lecture_id &&
        activeLecture?.current_block_id === b.id;
      const canReveal = isCurrentLiveBlock
        ? Boolean(activeLecture?.reveal_answer)
        : answeredBlockIds.has(b.id);
      return sanitizeBlockForStudent(b, canReveal);
    });
  }

  return NextResponse.json({
    classroom,
    lectures: typedLectures,
    activeLecture,
    blocks: sanitizedBlocks,
    libraryItems: libraryItems ?? [],
    responses: responses ?? [],
    notes: notes ?? [],
    checklistProgress: checklistProgress ?? [],
  });
}
