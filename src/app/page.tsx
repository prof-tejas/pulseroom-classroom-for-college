import { redirect } from 'next/navigation';
import {
  getCurrentUserWithProfile,
  needsOnboarding,
} from '@/lib/auth';
import { isSupabaseServerConfigured, createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { AuthLoginCard } from '@/components/AuthLoginCard';
import {
  DashboardClient,
  type EnrolledClassroomCard,
  type OpenNepClassroomCard,
} from '@/components/DashboardClient';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getPublicAppSettings, normalizeClassroomSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const params = await searchParams;
  const siteSettings = await getPublicAppSettings();

  if (!isSupabaseServerConfigured()) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
        <header className="h-14 bg-[var(--topbar)] text-[var(--topbar-text)] px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] font-extrabold text-sm">
              P
            </span>
            <span className="font-semibold">PulseRoom · Setup Required</span>
          </div>
          <ThemeToggle />
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-xl w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-8 space-y-4 shadow-sm">
            <h1 className="text-2xl font-bold">Connect Supabase to Start</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Add your Supabase credentials to <code className="font-mono">.env.local</code> (based on <code className="font-mono">.env.example</code>) and execute <code className="font-mono">supabase/schema.sql</code> in the Supabase SQL Editor.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const auth = await getCurrentUserWithProfile();
  if (!auth || !auth.profile) {
    return (
      <AuthLoginCard
        authError={params.auth_error === '1'}
        appName={siteSettings.appName}
        tagline={siteSettings.tagline}
      />
    );
  }

  if (needsOnboarding(auth.profile)) {
    redirect('/onboarding');
  }

  const supabase = await createServerSupabaseClient();
  const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

  const { data: memberships } = await db
    .from('classroom_members')
    .select('classroom_id, is_blocked')
    .eq('user_id', auth.user.id);

  const blockedSet = new Set(
    (memberships ?? []).filter((m) => m.is_blocked).map((m) => m.classroom_id)
  );
  const enrolledIds = new Set(
    (memberships ?? []).filter((m) => !m.is_blocked).map((m) => m.classroom_id)
  );

  const classroomIds = Array.from(enrolledIds);
  let cards: EnrolledClassroomCard[] = [];
  let openNepCards: OpenNepClassroomCard[] = [];

  const [{ data: allOpenCandidates }, coursesAllRes] = await Promise.all([
    db.from('classrooms').select('*').order('created_at', { ascending: false }),
    db.from('courses').select('id, classroom_id, title'),
  ]);

  const allClassrooms = allOpenCandidates ?? [];
  const allRelevantIds = Array.from(
    new Set([
      ...classroomIds,
      ...allClassrooms
        .filter((c) => normalizeClassroomSettings(c.settings_json).isOpenNep)
        .map((c) => c.id),
    ])
  );

  const [{ data: lectures }, { data: responses }] =
    allRelevantIds.length > 0
      ? await Promise.all([
          db
            .from('lectures')
            .select('id, classroom_id, title, is_live, course_id')
            .in('classroom_id', allRelevantIds),
          db
            .from('student_responses')
            .select('classroom_id, points_awarded')
            .eq('user_id', auth.user.id)
            .in('classroom_id', allRelevantIds),
        ])
      : [{ data: [] }, { data: [] }];

  const pointsMap = new Map<string, number>();
  for (const r of responses ?? []) {
    pointsMap.set(
      r.classroom_id,
      (pointsMap.get(r.classroom_id) ?? 0) + (r.points_awarded ?? 0)
    );
  }

  const courseNameMap = new Map<string, string>();
  const courseCountMap = new Map<string, number>();
  if (!coursesAllRes.error && coursesAllRes.data) {
    for (const crs of coursesAllRes.data) {
      courseNameMap.set(crs.id, crs.title);
      courseCountMap.set(
        crs.classroom_id,
        (courseCountMap.get(crs.classroom_id) ?? 0) + 1
      );
    }
  }

  const liveTitlesMap = new Map<string, string[]>();
  for (const l of lectures ?? []) {
    if (l.is_live) {
      const courseLabel =
        (l as { course_id?: string | null }).course_id
          ? courseNameMap.get((l as { course_id: string }).course_id)
          : null;
      const label = courseLabel ? `${courseLabel} · ${l.title}` : l.title;
      const prev = liveTitlesMap.get(l.classroom_id) ?? [];
      prev.push(label);
      liveTitlesMap.set(l.classroom_id, prev);
    }
  }

  cards = allClassrooms
    .filter((c) => enrolledIds.has(c.id))
    .map((c) => {
      const liveList = liveTitlesMap.get(c.id) ?? [];
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        join_code: c.join_code,
        is_live: liveList.length > 0,
        live_lecture_title: liveList[0] ?? null,
        live_count: liveList.length,
        course_count: courseCountMap.get(c.id) ?? 0,
        total_points: pointsMap.get(c.id) ?? 0,
        is_open_nep: normalizeClassroomSettings(c.settings_json).isOpenNep,
      };
    });

  openNepCards = allClassrooms
    .filter(
      (c) =>
        normalizeClassroomSettings(c.settings_json).isOpenNep &&
        !enrolledIds.has(c.id) &&
        !blockedSet.has(c.id)
    )
    .map((c) => {
      const liveList = liveTitlesMap.get(c.id) ?? [];
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        is_live: liveList.length > 0,
        live_lecture_title: liveList[0] ?? null,
        course_count: courseCountMap.get(c.id) ?? 0,
      };
    });

  return (
    <DashboardClient
      profile={auth.profile}
      classrooms={cards}
      openNepClassrooms={openNepCards}
      appName={siteSettings.appName}
      tagline={siteSettings.tagline}
    />
  );
}
