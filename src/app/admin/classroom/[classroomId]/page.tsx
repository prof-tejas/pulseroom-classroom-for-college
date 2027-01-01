import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile, isStaffRole, isSuperAdminRole } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminClassroomStudio } from '@/components/AdminClassroomStudio';
import type {
  Classroom,
  ClassroomMember,
  Course,
  Lecture,
  LectureBlock,
  LibraryItem,
  StudentResponse,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminClassroomPage({
  params,
  searchParams,
}: {
  params: Promise<{ classroomId: string }>;
  searchParams: Promise<{ remote?: string }>;
}) {
  const { classroomId } = await params;
  const query = await searchParams;

  const auth = await getCurrentUserWithProfile();
  if (!auth || !auth.profile) {
    redirect(`/?next=/admin/classroom/${classroomId}`);
  }
  if (!isStaffRole(auth.profile.role)) {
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
    coursesRes,
    { data: allCohorts },
    { data: lectures },
    { data: members },
    { data: responses },
    { data: libraryItems },
  ] = await Promise.all([
    db
      .from('courses')
      .select('*, faculty_profile:profiles(id, full_name, email)')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
    db
      .from('classrooms')
      .select('id, title')
      .order('title', { ascending: true }),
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

  const superAdmin = isSuperAdminRole(auth.profile.role);
  const courses = coursesRes.error ? [] : ((coursesRes.data ?? []) as Course[]);
  const ownedCourseIds = new Set(
    courses.filter((c) => c.faculty_id === auth.profile!.id).map((c) => c.id)
  );

  // Filter out peers' private lectures at the server layer too
  const visibleLectures = ((lectures ?? []) as Lecture[]).filter(
    (l) =>
      superAdmin ||
      l.visibility !== 'private' ||
      l.owner_id === auth.profile!.id ||
      (l.course_id ? ownedCourseIds.has(l.course_id) : false)
  );

  const lectureIds = visibleLectures.map((l) => l.id);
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
      initialCourses={courses}
      allCohorts={(allCohorts ?? []) as Array<{ id: string; title: string }>}
      initialLectures={visibleLectures}
      initialBlocks={blocks}
      initialMembers={(members ?? []) as ClassroomMember[]}
      initialResponses={(responses ?? []) as StudentResponse[]}
      initialLibraryItems={(libraryItems ?? []) as LibraryItem[]}
      initialRemoteMode={query.remote === '1'}
    />
  );
}
