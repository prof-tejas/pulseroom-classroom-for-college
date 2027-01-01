import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile, needsOnboarding } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { sanitizeBlockForStudent } from '@/lib/quiz';
import { StudentClassroomShell } from '@/components/StudentClassroomShell';
import { RemovedScreen } from '@/components/RemovedScreen';
import type {
  Classroom,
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

  const { data: membership } = await db
    .from('classroom_members')
    .select('id, is_blocked')
    .eq('classroom_id', classroomId)
    .eq('user_id', auth.user.id)
    .maybeSingle();

  const isAdmin = auth.profile.role === 'admin';

  if (membership?.is_blocked && !isAdmin) {
    return <RemovedScreen mode="blocked" />;
  }

  if (!membership && !isAdmin) {
    redirect('/');
  }

  const { data: classroom } = await db
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    redirect('/');
  }

  const [
    { data: lectures },
    { data: libraryItems },
    { data: responses },
    { data: notes },
    { data: checklistProgress },
  ] = await Promise.all([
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

  const typedLectures = (lectures ?? []) as Lecture[];
  const activeLecture =
    typedLectures.find((l) => l.is_live) ??
    typedLectures.find((l) => l.id === classroom.active_lecture_id) ??
    typedLectures[0] ??
    null;

  if (!isAdmin && activeLecture?.is_live && membership && !membership.is_blocked) {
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

  const answeredBlockIds = new Set(
    (responses ?? []).map((r: { block_id: string }) => r.block_id)
  );

  const lectureIds = typedLectures.map((l) => l.id);
  let blocks: LectureBlock[] = [];
  if (lectureIds.length > 0) {
    const { data: rawBlocks } = await db
      .from('lecture_blocks')
      .select('*')
      .in('lecture_id', lectureIds)
      .order('order_index', { ascending: true });

    blocks = ((rawBlocks ?? []) as LectureBlock[]).map((b) => {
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

  return (
    <StudentClassroomShell
      profile={auth.profile}
      initialClassroom={classroom as Classroom}
      initialLectures={typedLectures}
      initialActiveLecture={activeLecture}
      initialBlocks={blocks}
      initialLibraryItems={(libraryItems ?? []) as LibraryItem[]}
      initialResponses={(responses ?? []) as StudentResponse[]}
      initialNotes={(notes ?? []) as StudentNote[]}
      initialChecklistProgress={
        (checklistProgress ?? []) as StudentChecklistProgress[]
      }
      initiallyBlocked={false}
    />
  );
}
