import { NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/auth';
import { computeStudentStreak } from '@/lib/quiz';
import { normalizeClassroomSettings } from '@/lib/settings';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { LeaderboardRow, StudentResponse } from '@/types/database';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ classroomId: string }> }
) {
  const { classroomId } = await params;
  const { searchParams } = new URL(request.url);
  const lectureId = searchParams.get('lectureId') || null;
  const courseId = searchParams.get('courseId') || null;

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

  const staff = isStaffRole(profile?.role);
  if (!staff && (!membership || membership.is_blocked)) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 });
  }

  const settings = normalizeClassroomSettings(
    (classroom as { settings_json?: unknown }).settings_json
  );

  if (!staff && !settings.showLeaderboardToStudents) {
    return NextResponse.json(
      { error: 'Leaderboard is hidden by the instructor.' },
      { status: 403 }
    );
  }

  const [coursesRes, { data: lectures }, { data: members }, { data: responses }, attResult] =
    await Promise.all([
      db
        .from('courses')
        .select('id, title, course_code, faculty_id')
        .eq('classroom_id', classroomId)
        .order('order_index', { ascending: true }),
      db
        .from('lectures')
        .select('id, title, course_id')
        .eq('classroom_id', classroomId),
      db
        .from('classroom_members')
        .select(
          'user_id, is_blocked, profile:profiles(id, full_name, roll_number, background_stream, email)'
        )
        .eq('classroom_id', classroomId),
      db
        .from('student_responses')
        .select('*')
        .eq('classroom_id', classroomId),
      db
        .from('lecture_attendance')
        .select('user_id, lecture_id')
        .eq('classroom_id', classroomId),
    ]);

  const lectureCourseMap = new Map<string, string | null>();
  for (const l of lectures ?? []) {
    lectureCourseMap.set(l.id, (l as { course_id?: string | null }).course_id ?? null);
  }

  const courseLectureIds = new Set(
    (lectures ?? [])
      .filter((l) => !courseId || (l as { course_id?: string | null }).course_id === courseId)
      .map((l) => l.id)
  );

  const totalPointsMap = new Map<string, number>();
  const coursePointsMap = new Map<string, number>();
  const lecturePointsMap = new Map<string, number>();
  const lectureAnsweredBlocks = new Map<string, Set<string>>();
  const attendedLecturesMap = new Map<string, Set<string>>();
  const attendedCourseLecturesMap = new Map<string, Set<string>>();
  const responsesByUser = new Map<string, StudentResponse[]>();

  const markAttended = (userId: string, lecId: string) => {
    let set = attendedLecturesMap.get(userId);
    if (!set) {
      set = new Set();
      attendedLecturesMap.set(userId, set);
    }
    set.add(lecId);

    if (courseLectureIds.has(lecId)) {
      let cset = attendedCourseLecturesMap.get(userId);
      if (!cset) {
        cset = new Set();
        attendedCourseLecturesMap.set(userId, cset);
      }
      cset.add(lecId);
    }
  };

  if (!attResult.error && attResult.data) {
    for (const a of attResult.data) {
      markAttended(a.user_id, a.lecture_id);
    }
  }

  for (const raw of responses ?? []) {
    const r = raw as StudentResponse;
    markAttended(r.user_id, r.lecture_id);

    const list = responsesByUser.get(r.user_id) ?? [];
    list.push(r);
    responsesByUser.set(r.user_id, list);

    totalPointsMap.set(
      r.user_id,
      (totalPointsMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
    );

    const rCourseId = lectureCourseMap.get(r.lecture_id) ?? null;
    if (!courseId || rCourseId === courseId) {
      coursePointsMap.set(
        r.user_id,
        (coursePointsMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
      );
    }

    if (lectureId && r.lecture_id === lectureId) {
      lecturePointsMap.set(
        r.user_id,
        (lecturePointsMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
      );
      const bset = lectureAnsweredBlocks.get(r.user_id) ?? new Set<string>();
      bset.add(r.block_id);
      lectureAnsweredBlocks.set(r.user_id, bset);
    }
  }

  const visibleMembers = (members ?? []).filter((m) => staff || !m.is_blocked);

  const rows: LeaderboardRow[] = visibleMembers.map((m, idx) => {
    const prof = (Array.isArray(m.profile) ? m.profile[0] : m.profile) as {
      full_name?: string;
      roll_number?: string;
      background_stream?: string;
      email?: string;
    } | null;
    const isSelf = m.user_id === user.id;
    const shouldMask = !staff && settings.allowAnonymousLeaderboard && !isSelf;
    const attSet = attendedLecturesMap.get(m.user_id);
    const attCourseSet = attendedCourseLecturesMap.get(m.user_id);
    const userResponses = responsesByUser.get(m.user_id) ?? [];

    return {
      userId: m.user_id,
      fullName: shouldMask
        ? `Student ${idx + 1}`
        : prof?.full_name || prof?.email || 'Student',
      rollNumber: shouldMask ? '—' : prof?.roll_number || '—',
      backgroundStream: shouldMask ? '' : prof?.background_stream || '',
      email: staff ? prof?.email || '' : undefined,
      isBlocked: staff ? Boolean(m.is_blocked) : undefined,
      totalPoints: totalPointsMap.get(m.user_id) ?? 0,
      coursePoints: coursePointsMap.get(m.user_id) ?? 0,
      lecturePoints: lecturePointsMap.get(m.user_id) ?? 0,
      lecturesAttended: attSet?.size ?? 0,
      courseLecturesAttended: attCourseSet?.size ?? 0,
      attendedCurrentLecture: lectureId ? Boolean(attSet?.has(lectureId)) : false,
      currentLectureAnswered: lectureAnsweredBlocks.get(m.user_id)?.size ?? 0,
      currentStreak: computeStudentStreak(userResponses),
      isCurrentUser: isSelf,
    };
  });

  const lectureTitle = lectureId
    ? (lectures ?? []).find((l) => l.id === lectureId)?.title ?? null
    : null;
  const courseList = coursesRes.error ? [] : (coursesRes.data ?? []);
  const courseTitle = courseId
    ? courseList.find((c) => c.id === courseId)?.title ?? null
    : null;

  return NextResponse.json({
    rows,
    courses: courseList,
    totalLectures: (lectures ?? []).length,
    totalCourseLectures: courseLectureIds.size,
    lectureTitle,
    courseTitle,
    scopeLectureId: lectureId,
    scopeCourseId: courseId,
    settings: {
      showLeaderboardToStudents: settings.showLeaderboardToStudents,
      allowAnonymousLeaderboard: settings.allowAnonymousLeaderboard,
      enableStreaks: settings.enableStreaks,
      showCourseAndOverallLeaderboard: settings.showCourseAndOverallLeaderboard,
    },
  });
}
