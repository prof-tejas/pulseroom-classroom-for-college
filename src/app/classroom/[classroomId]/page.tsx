import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile, isStaffRole, needsOnboarding } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { computeStudentStreak, sanitizeBlockForStudent } from '@/lib/quiz';
import { normalizeClassroomSettings } from '@/lib/settings';
import { StudentClassroomShell } from '@/components/StudentClassroomShell';
import { RemovedScreen } from '@/components/RemovedScreen';
import type {
  Classroom,
  Course,
  Lecture,
  LectureBlock,
  LibraryItem,
  StudentChecklistProgress,
  StudentNote,
  StudentResponse,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ClassroomPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const { classroomId } = await params;

  const auth = await getCurrentUserWithProfile();
  if (!auth || !auth.profile) {
    redirect(`/?next=/classroom/${classroomId}`);
  }

  if (needsOnboarding(auth.profile)) {
    redirect('/onboarding');
  }

  const supabase = await createServerSupabaseClient();
  const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

  const { data: classroom } = await db
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    redirect('/');
  }

  let { data: membership } = await db
    .from('classroom_members')
    .select('id, is_blocked')
    .eq('classroom_id', classroomId)
    .eq('user_id', auth.user.id)
    .maybeSingle();

  const staff = isStaffRole(auth.profile.role);

  if (membership?.is_blocked && !staff) {
    return <RemovedScreen mode="blocked" />;
  }

  const settings = normalizeClassroomSettings(classroom.settings_json);

  // 1-tap seamless Open NEP link support if student opens shared QR/URL directly
  if (!membership && !staff) {
    if (settings.isOpenNep) {
      if (isServiceRoleConfigured()) {
        await db.from('classroom_members').insert({
          classroom_id: classroomId,
          user_id: auth.user.id,
          is_blocked: false,
        });
      } else {
        await supabase.rpc('join_open_nep_classroom', {
          p_classroom_id: classroomId,
        });
      }
      const { data: createdMem } = await db
        .from('classroom_members')
        .select('id, is_blocked')
        .eq('classroom_id', classroomId)
        .eq('user_id', auth.user.id)
        .maybeSingle();
      membership = createdMem;
    } else {
      redirect('/');
    }
  }

  const [
    coursesRes,
    { data: lectures },
    { data: libraryItems },
    { data: responses },
    { data: notes },
    { data: checklistProgress },
  ] = await Promise.all([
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
      .eq('user_id', auth.user.id)
      .order('submitted_at', { ascending: false }),
    db
      .from('student_notes')
      .select('*')
      .eq('classroom_id', classroomId)
      .eq('user_id', auth.user.id),
    db
      .from('student_checklist_progress')
      .select('*')
      .eq('user_id', auth.user.id),
  ]);

  const typedCourses = coursesRes.error
    ? []
    : ((coursesRes.data ?? []) as Course[]);
  const typedLectures = (lectures ?? []) as Lecture[];
  const activeLecture =
    typedLectures.find((l) => l.is_live) ??
    typedLectures.find((l) => l.id === classroom.active_lecture_id) ??
    typedLectures[0] ??
    null;

  if (!staff && activeLecture?.is_live && membership && !membership.is_blocked) {
    try {
      await db.from('lecture_attendance').upsert(
        {
          classroom_id: classroomId,
          lecture_id: activeLecture.id,
          user_id: auth.user.id,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'lecture_id,user_id' }
      );
    } catch {
      // Ignore if lecture_attendance table is not migrated yet
    }
  }

  const typedResponses = (responses ?? []) as StudentResponse[];
  const answeredKeys = new Set(
    typedResponses.map((r) => `${r.block_id}:${r.round_number ?? 1}`)
  );
  const answeredAny = new Set(typedResponses.map((r) => r.block_id));

  const lectureIds = typedLectures.map((l) => l.id);
  let blocks: LectureBlock[] = [];
  if (lectureIds.length > 0) {
    const { data: rawBlocks } = await db
      .from('lecture_blocks')
      .select('*')
      .in('lecture_id', lectureIds)
      .order('order_index', { ascending: true });

    blocks = ((rawBlocks ?? []) as LectureBlock[]).map((b) => {
      if (staff) return b;
      const lec = typedLectures.find((l) => l.id === b.lecture_id);
      const round = lec?.active_round ?? 1;
      const isCurrentLiveBlock =
        activeLecture?.id === b.lecture_id &&
        activeLecture?.current_block_id === b.id;
      const canReveal = isCurrentLiveBlock
        ? Boolean(activeLecture?.reveal_answer)
        : answeredKeys.has(`${b.id}:${round}`) || answeredAny.has(b.id);
      return sanitizeBlockForStudent(b, canReveal);
    });
  }

  return (
    <StudentClassroomShell
      profile={auth.profile}
      initialClassroom={classroom as Classroom}
      initialCourses={typedCourses}
      initialLectures={typedLectures}
      initialActiveLecture={activeLecture}
      initialBlocks={blocks}
      initialLibraryItems={(libraryItems ?? []) as LibraryItem[]}
      initialResponses={typedResponses}
      initialNotes={(notes ?? []) as StudentNote[]}
      initialChecklistProgress={
        (checklistProgress ?? []) as StudentChecklistProgress[]
      }
      initialStreakCount={computeStudentStreak(typedResponses)}
      initiallyBlocked={false}
    />
  );
}
