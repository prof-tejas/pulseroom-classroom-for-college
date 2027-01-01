import { redirect } from 'next/navigation';
import {
  getCurrentUserWithProfile,
  needsOnboarding,
} from '@/lib/auth';
import { isSupabaseServerConfigured, createServerSupabaseClient } from '@/lib/supabase/server';
import { AuthLoginCard } from '@/components/AuthLoginCard';
import {
  DashboardClient,
  type EnrolledClassroomCard,
} from '@/components/DashboardClient';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getPublicAppSettings } from '@/lib/settings';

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
            <ol className="list-decimal pl-5 space-y-2 text-sm text-[var(--text-secondary)]">
              <li>Create a free Supabase project and enable the Google Auth provider.</li>
              <li>Copy <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>, <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> into <code className="font-mono">.env.local</code>.</li>
              <li>Set <code className="font-mono">ADMIN_EMAILS</code> to your Google email(s).</li>
              <li>Run <code className="font-mono">supabase/schema.sql</code> in Supabase SQL Editor.</li>
            </ol>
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

  // Fetch non-blocked memberships
  const { data: memberships } = await supabase
    .from('classroom_members')
    .select('classroom_id, is_blocked')
    .eq('user_id', auth.user.id)
    .eq('is_blocked', false);

  const classroomIds = (memberships ?? []).map((m) => m.classroom_id);
  let cards: EnrolledClassroomCard[] = [];

  if (classroomIds.length > 0) {
    const [{ data: classrooms }, { data: lectures }, { data: responses }] =
      await Promise.all([
        supabase
          .from('classrooms')
          .select('*')
          .in('id', classroomIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('lectures')
          .select('id, classroom_id, title, is_live')
          .in('classroom_id', classroomIds),
        supabase
          .from('student_responses')
          .select('classroom_id, points_awarded')
          .eq('user_id', auth.user.id)
          .in('classroom_id', classroomIds),
      ]);

    const pointsMap = new Map<string, number>();
    for (const r of responses ?? []) {
      pointsMap.set(
        r.classroom_id,
        (pointsMap.get(r.classroom_id) ?? 0) + (r.points_awarded ?? 0)
      );
    }

    const liveLectureByClassroom = new Map<string, string>();
    for (const l of lectures ?? []) {
      if (l.is_live) {
        liveLectureByClassroom.set(l.classroom_id, l.title);
      }
    }

    cards = (classrooms ?? []).map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      join_code: c.join_code,
      is_live: liveLectureByClassroom.has(c.id),
      live_lecture_title: liveLectureByClassroom.get(c.id) ?? null,
      total_points: pointsMap.get(c.id) ?? 0,
    }));
  }

  return (
    <DashboardClient
      profile={auth.profile}
      classrooms={cards}
      appName={siteSettings.appName}
      tagline={siteSettings.tagline}
    />
  );
}
