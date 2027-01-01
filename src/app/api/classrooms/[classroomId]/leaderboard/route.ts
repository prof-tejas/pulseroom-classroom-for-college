import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { normalizeClassroomSettings } from '@/lib/settings';
import type { LeaderboardRow } from '@/types/database';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ classroomId: string }> }
) {
  const { classroomId } = await params;
  const { searchParams } = new URL(request.url);
  const lectureId = searchParams.get('lectureId') || null;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

  const [{ data: profile }, { data: membership }, { data: classroom }] =
    await Promise.all([
      db.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      db
        .from('classroom_members')
        .select('is_blocked')
        .eq('classroom_id', classroomId)
        .eq('user_id', user.id)
        .maybeSingle(),
      db.from('classrooms').select('*').eq('id', classroomId).maybeSingle(),
    ]);

  if (!classroom) {
    return NextResponse.json({ error: 'Classroom not found' }, { status: 404 });
  }

  const isAdmin = profile?.role === 'admin';
  if (!isAdmin && (!membership || membership.is_blocked)) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 });
  }

  const settings = normalizeClassroomSettings(
    (classroom as { settings_json?: unknown }).settings_json
  );

  if (!isAdmin && !settings.showLeaderboardToStudents) {
    return NextResponse.json(
      { error: 'Leaderboard is hidden by the instructor.' },
      { status: 403 }
    );
  }

  const [{ data: lectures }, { data: members }, { data: responses }, attResult] =
    await Promise.all([
      db
        .from('lectures')
        .select('id, title')
        .eq('classroom_id', classroomId),
      db
        .from('classroom_members')
        .select('user_id, is_blocked, profile:profiles(id, full_name, roll_number, email)')
        .eq('classroom_id', classroomId),
      db
        .from('student_responses')
        .select('user_id, lecture_id, points_awarded')
        .eq('classroom_id', classroomId),
      db
        .from('lecture_attendance')
        .select('user_id, lecture_id')
        .eq('classroom_id', classroomId),
    ]);

  const totalPointsMap = new Map<string, number>();
  const lecturePointsMap = new Map<string, number>();
  const lectureAnsweredMap = new Map<string, number>();
  const attendedLecturesMap = new Map<string, Set<string>>();

  const markAttended = (userId: string, lecId: string) => {
    let set = attendedLecturesMap.get(userId);
    if (!set) {
      set = new Set();
      attendedLecturesMap.set(userId, set);
    }
    set.add(lecId);
  };

  if (!attResult.error && attResult.data) {
    for (const a of attResult.data) {
      markAttended(a.user_id, a.lecture_id);
    }
  }

  for (const r of responses ?? []) {
    markAttended(r.user_id, r.lecture_id);
    totalPointsMap.set(
      r.user_id,
      (totalPointsMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
    );
    if (lectureId && r.lecture_id === lectureId) {
      lecturePointsMap.set(
        r.user_id,
        (lecturePointsMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
      );
      lectureAnsweredMap.set(
        r.user_id,
        (lectureAnsweredMap.get(r.user_id) ?? 0) + 1
      );
    }
  }

  const visibleMembers = (members ?? []).filter((m) => isAdmin || !m.is_blocked);

  const rows: LeaderboardRow[] = visibleMembers.map((m, idx) => {
    const prof = (Array.isArray(m.profile) ? m.profile[0] : m.profile) as {
      full_name?: string;
      roll_number?: string;
      email?: string;
    } | null;
    const isSelf = m.user_id === user.id;
    const shouldMask = !isAdmin && settings.allowAnonymousLeaderboard && !isSelf;
    const attSet = attendedLecturesMap.get(m.user_id);

    return {
      userId: m.user_id,
      fullName: shouldMask
        ? `Student ${idx + 1}`
        : prof?.full_name || prof?.email || 'Student',
      rollNumber: shouldMask ? '—' : prof?.roll_number || '—',
      email: isAdmin ? prof?.email || '' : undefined,
      isBlocked: isAdmin ? Boolean(m.is_blocked) : undefined,
      totalPoints: totalPointsMap.get(m.user_id) ?? 0,
      lecturePoints: lecturePointsMap.get(m.user_id) ?? 0,
      lecturesAttended: attSet?.size ?? 0,
      attendedCurrentLecture: lectureId ? Boolean(attSet?.has(lectureId)) : false,
      currentLectureAnswered: lectureAnsweredMap.get(m.user_id) ?? 0,
      isCurrentUser: isSelf,
    };
  });

  const lectureTitle = lectureId
    ? (lectures ?? []).find((l) => l.id === lectureId)?.title ?? null
    : null;

  return NextResponse.json({
    rows,
    totalLectures: (lectures ?? []).length,
    lectureTitle,
    scopeLectureId: lectureId,
    settings: {
      showLeaderboardToStudents: settings.showLeaderboardToStudents,
      allowAnonymousLeaderboard: settings.allowAnonymousLeaderboard,
    },
  });
}
