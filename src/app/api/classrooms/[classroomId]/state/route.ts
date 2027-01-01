import { NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/auth';
import { computeStudentStreak, sanitizeBlockForStudent } from '@/lib/quiz';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Course, Lecture, LectureBlock, StudentResponse } from '@/types/database';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ classroomId: string }> }
) {
  const { classroomId } = await params;
  const { searchParams } = new URL(request.url);
  const preferredLectureId = searchParams.get('lectureId') || null;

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

  const staff = isStaffRole(profile?.role);

  const { data: membership } = await db
    .from('classroom_members')
    .select('*')
    .eq('classroom_id', classroomId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (membership?.is_blocked && !staff) {
    return NextResponse.json({ blocked: true }, { status: 403 });
  }

  if (!membership && !staff) {
    return NextResponse.json({ error: 'Not enrolled' }, { status: 403 });
  }

  const [
    { data: classroom },
    coursesRes,
    { data: lectures },
    { data: libraryItems },
    { data: responses },
    { data: notes },
    { data: checklistProgress },
  ] = await Promise.all([
    db.from('classrooms').select('*').eq('id', classroomId).maybeSingle(),
    db
      .from('courses')
      .select('*, faculty_profile:profiles(id, full_name, email)')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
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
  const typedCourses = coursesRes.error ? [] : ((coursesRes.data ?? []) as Course[]);
  const liveLectures = typedLectures.filter((l) => l.is_live);

  const activeLecture =
    (preferredLectureId
      ? typedLectures.find((l) => l.id === preferredLectureId)
      : null) ??
    liveLectures[0] ??
    typedLectures.find((l) => l.id === classroom.active_lecture_id) ??
    typedLectures[0] ??
    null;

  if (!staff && activeLecture?.is_live && membership && !membership.is_blocked) {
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
      // Ignore if unmigrated
    }
  }

  const typedResponses = (responses ?? []) as StudentResponse[];
  const answeredKeys = new Set(
    typedResponses.map((r) => `${r.block_id}:${r.round_number ?? 1}`)
  );
  const answeredAnyRound = new Set(typedResponses.map((r) => r.block_id));

  const lectureIds = typedLectures.map((l) => l.id);
  let sanitizedBlocks: LectureBlock[] = [];
  if (lectureIds.length > 0) {
    const { data: rawBlocks } = await db
      .from('lecture_blocks')
      .select('*')
      .in('lecture_id', lectureIds)
      .order('order_index', { ascending: true });

    sanitizedBlocks = ((rawBlocks ?? []) as LectureBlock[]).map((b) => {
      if (staff) return b;
      const lec = typedLectures.find((l) => l.id === b.lecture_id);
      const activeRound = lec?.active_round ?? 1;
      const isCurrentLiveBlock =
        activeLecture?.id === b.lecture_id &&
        activeLecture?.current_block_id === b.id;
      const canReveal = isCurrentLiveBlock
        ? Boolean(activeLecture?.reveal_answer)
        : answeredKeys.has(`${b.id}:${activeRound}`) || answeredAnyRound.has(b.id);
      return sanitizeBlockForStudent(b, canReveal);
    });
  }

  return NextResponse.json({
    classroom,
    courses: typedCourses,
    lectures: typedLectures,
    liveLectures,
    activeLecture,
    blocks: sanitizedBlocks,
    libraryItems: libraryItems ?? [],
    responses: typedResponses,
    notes: notes ?? [],
    checklistProgress: checklistProgress ?? [],
    streakCount: computeStudentStreak(typedResponses),
  });
}
