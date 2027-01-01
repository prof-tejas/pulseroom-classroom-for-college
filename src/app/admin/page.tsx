import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUserWithProfile, isStaffRole } from '@/lib/auth';
import { getPublicAppSettings, normalizeClassroomSettings } from '@/lib/settings';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  AdminDashboardClient,
  type AdminClassroomSummary,
} from '@/components/AdminDashboardClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const auth = await getCurrentUserWithProfile();
  if (!auth || !auth.profile) {
    redirect('/?next=/admin');
  }

  if (!isStaffRole(auth.profile.role)) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-7 text-center space-y-4">
          <h1 className="text-xl font-bold">Faculty &amp; Instructor Access Only</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Your account ({auth.user.email}) currently has student access. Ask your Super Admin for a Faculty Invite Code (redeemable on Student Home) or role upgrade.
          </p>
          <Link
            href="/"
            className="inline-flex rounded-xl bg-[var(--primary-btn)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)]"
          >
            Back to Student Home
          </Link>
        </div>
      </div>
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [
    { data: classrooms },
    { data: members },
    { data: lectures },
    coursesRes,
    siteSettings,
  ] = await Promise.all([
    db
      .from('classrooms')
      .select('*')
      .order('created_at', { ascending: false }),
    db.from('classroom_members').select('classroom_id, is_blocked'),
    db
      .from('lectures')
      .select('*')
      .order('order_index', { ascending: true }),
    db.from('courses').select('id, classroom_id, faculty_id, title'),
    getPublicAppSettings(),
  ]);

  const memberCountMap = new Map<string, number>();
  for (const m of members ?? []) {
    if (!m.is_blocked) {
      memberCountMap.set(
        m.classroom_id,
        (memberCountMap.get(m.classroom_id) ?? 0) + 1
      );
    }
  }

  const myCourseCountMap = new Map<string, number>();
  const totalCourseCountMap = new Map<string, number>();
  if (!coursesRes.error && coursesRes.data) {
    for (const c of coursesRes.data) {
      totalCourseCountMap.set(
        c.classroom_id,
        (totalCourseCountMap.get(c.classroom_id) ?? 0) + 1
      );
      if (c.faculty_id === auth.profile.id) {
        myCourseCountMap.set(
          c.classroom_id,
          (myCourseCountMap.get(c.classroom_id) ?? 0) + 1
        );
      }
    }
  }

  const lectureCountMap = new Map<string, number>();
  const myLectureCountMap = new Map<string, number>();
  const liveMap = new Map<string, boolean>();
  const liveLectureMap = new Map<string, { id: string; title: string }>();
  const firstOwnLectureMap = new Map<string, { id: string; title: string }>();
  const firstLectureMap = new Map<string, { id: string; title: string }>();
  const lectureTitleById = new Map<string, string>();

  for (const l of lectures ?? []) {
    lectureTitleById.set(l.id, l.title);
    lectureCountMap.set(
      l.classroom_id,
      (lectureCountMap.get(l.classroom_id) ?? 0) + 1
    );
    if (!firstLectureMap.has(l.classroom_id)) {
      firstLectureMap.set(l.classroom_id, { id: l.id, title: l.title });
    }
    if ((l as { owner_id?: string | null }).owner_id === auth.profile.id) {
      myLectureCountMap.set(
        l.classroom_id,
        (myLectureCountMap.get(l.classroom_id) ?? 0) + 1
      );
      if (!firstOwnLectureMap.has(l.classroom_id)) {
        firstOwnLectureMap.set(l.classroom_id, { id: l.id, title: l.title });
      }
    }
    if (l.is_live) {
      liveMap.set(l.classroom_id, true);
      if (!liveLectureMap.has(l.classroom_id)) {
        liveLectureMap.set(l.classroom_id, { id: l.id, title: l.title });
      }
    }
  }

  const summaries: AdminClassroomSummary[] = (classrooms ?? []).map((c) => {
    const clsSettings = normalizeClassroomSettings(c.settings_json);
    const liveLec = liveLectureMap.get(c.id);
    const activeFallback = c.active_lecture_id
      ? {
          id: c.active_lecture_id,
          title: lectureTitleById.get(c.active_lecture_id) ?? 'Selected Lecture',
        }
      : null;
    const targetLec =
      liveLec ??
      firstOwnLectureMap.get(c.id) ??
      activeFallback ??
      firstLectureMap.get(c.id) ??
      null;

    return {
      id: c.id,
      title: c.title,
      description: c.description,
      join_code: c.join_code,
      admin_id: c.admin_id,
      member_count: memberCountMap.get(c.id) ?? 0,
      lecture_count: lectureCountMap.get(c.id) ?? 0,
      my_lecture_count: myLectureCountMap.get(c.id) ?? 0,
      course_count: totalCourseCountMap.get(c.id) ?? 0,
      my_course_count: myCourseCountMap.get(c.id) ?? 0,
      is_live: liveMap.get(c.id) ?? false,
      target_lecture_id: targetLec?.id ?? null,
      target_lecture_title: targetLec?.title ?? null,
      is_open_nep: clsSettings.isOpenNep,
      live_concurrency_mode: clsSettings.liveConcurrencyMode,
    };
  });

  return (
    <AdminDashboardClient
      profile={auth.profile}
      initialClassrooms={summaries}
      initialSiteSettings={siteSettings}
    />
  );
}
