import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function escapeCsv(val: string | number | boolean | null | undefined): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroomId');
  const courseId = searchParams.get('courseId') || null;
  if (!classroomId) {
    return NextResponse.json(
      { error: 'classroomId is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [
    { data: classroom },
    { data: members },
    { data: lectures },
    { data: responses },
    attendanceResult,
  ] = await Promise.all([
    db.from('classrooms').select('*').eq('id', classroomId).maybeSingle(),
    db
      .from('classroom_members')
      .select(
        'user_id, is_blocked, joined_at, profile:profiles(full_name, roll_number, background_stream, email)'
      )
      .eq('classroom_id', classroomId)
      .order('joined_at', { ascending: true }),
    db
      .from('lectures')
      .select('id, title, course_id, order_index')
      .eq('classroom_id', classroomId)
      .order('order_index', { ascending: true }),
    db
      .from('student_responses')
      .select('user_id, lecture_id, points_awarded')
      .eq('classroom_id', classroomId),
    db
      .from('lecture_attendance')
      .select('user_id, lecture_id')
      .eq('classroom_id', classroomId),
  ]);

  const lectureList = (lectures ?? []).filter(
    (l) => !courseId || l.course_id === courseId
  );
  const allowedLectureIds = new Set(lectureList.map((l) => l.id));

  const scoreMap = new Map<string, Map<string, number>>();
  const totalMap = new Map<string, number>();
  const attendedMap = new Map<string, Set<string>>();

  const markAttended = (userId: string, lectureId: string) => {
    if (courseId && !allowedLectureIds.has(lectureId)) return;
    let set = attendedMap.get(userId);
    if (!set) {
      set = new Set();
      attendedMap.set(userId, set);
    }
    set.add(lectureId);
  };

  if (!attendanceResult.error && attendanceResult.data) {
    for (const a of attendanceResult.data) {
      markAttended(a.user_id, a.lecture_id);
    }
  }

  for (const r of responses ?? []) {
    if (courseId && !allowedLectureIds.has(r.lecture_id)) continue;
    markAttended(r.user_id, r.lecture_id);
    totalMap.set(
      r.user_id,
      (totalMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
    );
    let perLec = scoreMap.get(r.user_id);
    if (!perLec) {
      perLec = new Map();
      scoreMap.set(r.user_id, perLec);
    }
    perLec.set(
      r.lecture_id,
      (perLec.get(r.lecture_id) ?? 0) + (r.points_awarded ?? 0)
    );
  }

  const headers = [
    'Roll Number',
    'Full Name',
    'NEP Background Stream',
    'Email',
    'Status',
    'Joined At',
    'Lectures Attended',
    courseId ? 'Course Points' : 'Total Points',
    ...lectureList.map((l) => `${l.title} (pts)`),
  ];

  const rows = (members ?? []).map((m) => {
    const prof = (Array.isArray(m.profile) ? m.profile[0] : m.profile) as {
      full_name?: string;
      roll_number?: string;
      background_stream?: string;
      email?: string;
    } | null;
    const perLec = scoreMap.get(m.user_id);
    return [
      prof?.roll_number ?? '',
      prof?.full_name ?? '',
      prof?.background_stream ?? '',
      prof?.email ?? '',
      m.is_blocked ? 'Blocked' : 'Active',
      m.joined_at,
      attendedMap.get(m.user_id)?.size ?? 0,
      totalMap.get(m.user_id) ?? 0,
      ...lectureList.map((l) => perLec?.get(l.id) ?? 0),
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csv = [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const slug = (classroom?.title ?? 'classroom')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}-attendance-scores.csv"`,
    },
  });
}
