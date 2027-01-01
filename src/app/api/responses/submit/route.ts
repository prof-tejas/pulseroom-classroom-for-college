import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { gradeBlockResponse } from '@/lib/quiz';
import type { AnswerJson, Lecture, LectureBlock } from '@/types/database';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json()) as {
      classroomId?: string;
      lectureId?: string;
      blockId?: string;
      answer?: AnswerJson;
    };

    const { classroomId, lectureId, blockId, answer } = body;
    if (!classroomId || !lectureId || !blockId || !answer) {
      return NextResponse.json(
        { error: 'Missing required submission fields.' },
        { status: 400 }
      );
    }

    const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

    // Verify membership or admin
    const [{ data: profile }, { data: membership }] = await Promise.all([
      db.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      db
        .from('classroom_members')
        .select('is_blocked')
        .eq('classroom_id', classroomId)
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    const isAdmin = profile?.role === 'admin';
    if (!isAdmin && (!membership || membership.is_blocked)) {
      return NextResponse.json(
        { error: 'You do not have active access to this classroom.' },
        { status: 403 }
      );
    }

    const [{ data: lecture }, { data: block }] = await Promise.all([
      db
        .from('lectures')
        .select('*')
        .eq('id', lectureId)
        .eq('classroom_id', classroomId)
        .maybeSingle(),
      db
        .from('lecture_blocks')
        .select('*')
        .eq('id', blockId)
        .eq('lecture_id', lectureId)
        .maybeSingle(),
    ]);

    const typedLecture = lecture as Lecture | null;
    const typedBlock = block as LectureBlock | null;

    if (!typedLecture || !typedBlock) {
      return NextResponse.json(
        { error: 'Lecture or question block not found.' },
        { status: 404 }
      );
    }

    if (!typedLecture.is_live && !isAdmin) {
      return NextResponse.json(
        { error: 'This session is currently offline.' },
        { status: 400 }
      );
    }

    // Enforce timer expiry lock (1.5s grace window for network delay)
    if (typedLecture.timer_ends_at) {
      const expiresAtMs = new Date(typedLecture.timer_ends_at).getTime();
      if (Date.now() > expiresAtMs + 1500) {
        return NextResponse.json(
          { error: 'Time is up! New submissions are locked.' },
          { status: 400 }
        );
      }
    }

    // Check if student already submitted for this block
    const { data: existing } = await db
      .from('student_responses')
      .select('id')
      .eq('block_id', blockId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing && typedBlock.type !== 'poll') {
      return NextResponse.json(
        { error: 'You have already submitted an answer for this question.' },
        { status: 409 }
      );
    }

    const grade = gradeBlockResponse(typedBlock, answer);

    const { data: saved, error: saveErr } = await db
      .from('student_responses')
      .upsert(
        {
          classroom_id: classroomId,
          lecture_id: lectureId,
          block_id: blockId,
          user_id: user.id,
          answer_json: answer,
          normalized_text: grade.normalizedText,
          is_correct: grade.isCorrect,
          points_awarded: grade.pointsAwarded,
          submitted_at: new Date().toISOString(),
        },
        { onConflict: 'block_id,user_id' }
      )
      .select('*')
      .single();

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    if (!isAdmin) {
      try {
        await db.from('lecture_attendance').upsert(
          {
            classroom_id: classroomId,
            lecture_id: lectureId,
            user_id: user.id,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: 'lecture_id,user_id' }
        );
      } catch {
        // Ignore if lecture_attendance table is not migrated yet
      }
    }

    const { data: allScores } = await db
      .from('student_responses')
      .select('points_awarded')
      .eq('classroom_id', classroomId)
      .eq('user_id', user.id);

    const totalPoints = (allScores ?? []).reduce(
      (sum, row) => sum + (row.points_awarded ?? 0),
      0
    );

    return NextResponse.json({
      response: saved,
      totalPoints,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
