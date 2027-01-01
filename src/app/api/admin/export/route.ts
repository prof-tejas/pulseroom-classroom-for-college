import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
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
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroomId');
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
      .select('user_id, is_blocked, joined_at, profile:profiles(full_name, roll_number, email)')
      .eq('classroom_id', classroomId)
      .order('joined_at', { ascending: true }),
    db
      .from('lectures')
      .select('id, title, order_index')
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

  const lectureList = lectures ?? [];
  const scoreMap = new Map<string, Map<string, number>>();
  const totalMap = new Map<string, number>();
  const attendedMap = new Map<string, Set<string>>();

  const markAttended = (userId: string, lectureId: string) => {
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
    markAttended(r.user_id, r.lecture_id);
    totalMap.set(r.user_id, (totalMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0));
    let perLec = scoreMap.get(r.user_id);
    if (!perLec) {
      perLec = new Map();
      scoreMap.set(r.user_id, perLec);
    }
    perLec.set(r.lecture_id, (perLec.get(r.lecture_id) ?? 0) + (r.points_awarded ?? 0));
  }

  const headers = [
    'Roll Number',
    'Full Name',
    'Email',
    'Status',
    'Joined At',
    'Lectures Attended',
    'Total Points',
    ...lectureList.map((l) => `${l.title} (pts)`),
  ];

  const rows = (members ?? []).map((m) => {
    const prof = (Array.isArray(m.profile) ? m.profile[0] : m.profile) as {
      full_name?: string;
      roll_number?: string;
      email?: string;
    } | null;
    const perLec = scoreMap.get(m.user_id);
    return [
      prof?.roll_number ?? '',
      prof?.full_name ?? '',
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

  const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const safeName = (classroom?.title ?? 'classroom')
    .replace(/[^a-z0-9_-]+/gi, '_')
    .toLowerCase();

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeName}_roster_scores.csv"`,
    },
  });
}
