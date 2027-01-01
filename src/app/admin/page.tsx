import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { getPublicAppSettings } from '@/lib/settings';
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

  if (auth.profile.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-7 text-center space-y-4">
          <h1 className="text-xl font-bold">Instructor Access Only</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Your account ({auth.user.email}) is not listed in <code className="font-mono">ADMIN_EMAILS</code>.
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

  const [{ data: classrooms }, { data: members }, { data: lectures }, siteSettings] =
    await Promise.all([
      db
        .from('classrooms')
        .select('*')
        .order('created_at', { ascending: false }),
      db.from('classroom_members').select('classroom_id, is_blocked'),
      db.from('lectures').select('classroom_id, is_live'),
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

  const lectureCountMap = new Map<string, number>();
  const liveMap = new Map<string, boolean>();
  for (const l of lectures ?? []) {
    lectureCountMap.set(
      l.classroom_id,
      (lectureCountMap.get(l.classroom_id) ?? 0) + 1
    );
    if (l.is_live) liveMap.set(l.classroom_id, true);
  }

  const summaries: AdminClassroomSummary[] = (classrooms ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description,
    join_code: c.join_code,
    member_count: memberCountMap.get(c.id) ?? 0,
    lecture_count: lectureCountMap.get(c.id) ?? 0,
    is_live: liveMap.get(c.id) ?? false,
  }));

  return (
    <AdminDashboardClient
      profile={auth.profile}
      initialClassrooms={summaries}
      initialSiteSettings={siteSettings}
    />
  );
}
