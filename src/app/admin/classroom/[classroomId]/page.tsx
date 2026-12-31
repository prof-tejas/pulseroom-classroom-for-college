import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminClassroomStudio } from '@/components/AdminClassroomStudio';
import type {
  Classroom,
  ClassroomMember,
  Lecture,
  LectureBlock,
  LibraryItem,
  StudentResponse,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminClassroomPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const { classroomId } = await params;

  const auth = await getCurrentUserWithProfile();
  if (!auth || !auth.profile) {
    redirect(`/?next=/admin/classroom/${classroomId}`);
  }
  if (auth.profile.role !== 'admin') {
    redirect('/');
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: classroom } = await db
    .from('classrooms')
    .select('*')
    .eq('id', classroomId)
    .maybeSingle();

  if (!classroom) {
    redirect('/admin');
  }

  const [
    { data: lectures },
    { data: members },
    { data: responses },
    { data: libraryItems },
  ] = await Promise.all([
    db
      .from('lectures')
      .select('*')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
    db
      .from('classroom_members')
      .select('*, profile:profiles(*)')
      .eq('classroom_id', classroomId)
      .order('joined_at', { ascending: true }),
    db
      .from('student_responses')
      .select('*')
      .eq('classroom_id', classroomId)
      .order('submitted_at', { ascending: false }),
    db
      .from('library_items')
      .select('*')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
  ]);

  const typedLectures = (lectures ?? []) as Lecture[];
  const lectureIds = typedLectures.map((l) => l.id);
  let blocks: LectureBlock[] = [];
  if (lectureIds.length > 0) {
    const { data: rawBlocks } = await db
      .from('lecture_blocks')
      .select('*')
      .in('lecture_id', lectureIds)
      .order('order_index', { ascending: true });
    blocks = (rawBlocks ?? []) as LectureBlock[];
  }

  return (
    <AdminClassroomStudio
      profile={auth.profile}
      initialClassroom={classroom as Classroom}
      initialLectures={typedLectures}
      initialBlocks={blocks}
      initialMembers={(members ?? []) as ClassroomMember[]}
      initialResponses={(responses ?? []) as StudentResponse[]}
      initialLibraryItems={(libraryItems ?? []) as LibraryItem[]}
    />
  );
}
