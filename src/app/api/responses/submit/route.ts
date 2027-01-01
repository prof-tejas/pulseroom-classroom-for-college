import { NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/auth';
import { computeStudentStreak, gradeBlockResponse } from '@/lib/quiz';
import { normalizeClassroomSettings } from '@/lib/settings';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { AnswerJson, Lecture, LectureBlock, StudentResponse } from '@/types/database';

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

    const [{ data: profile }, { data: membership }, { data: classroom }] =
      await Promise.all([
        db.from('profiles').select('role').eq('id', user.id).maybeSingle(),
        db
          .from('classroom_members')
          .select('is_blocked')
          .eq('classroom_id', classroomId)
          .eq('user_id', user.id)
          .maybeSingle(),
        db
          .from('classrooms')
          .select('settings_json')
          .eq('id', classroomId)
          .maybeSingle(),
      ]);

    const staff = isStaffRole(profile?.role);
    if (!staff && (!membership || membership.is_blocked)) {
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

    if (!typedLecture.is_live && !staff) {
      return NextResponse.json(
        { error: 'This session is currently offline.' },
        { status: 400 }
      );
    }

    if (typedLecture.timer_ends_at) {
      const expiresAtMs = new Date(typedLecture.timer_ends_at).getTime();
      if (Date.now() > expiresAtMs + 1500) {
        return NextResponse.json(
          { error: 'Time is up! New submissions are locked.' },
          { status: 400 }
        );
      }
    }

    const roundNumber = Math.max(1, typedLecture.active_round ?? 1);

    // Check existing response for the current round
    let existing: { id: string } | null = null;
    const { data: existingWithRound, error: roundCheckErr } = await db
      .from('student_responses')
      .select('id')
      .eq('block_id', blockId)
      .eq('user_id', user.id)
      .eq('round_number', roundNumber)
      .maybeSingle();

    if (roundCheckErr && /round_number/i.test(roundCheckErr.message)) {
      const { data: legacyExisting } = await db
        .from('student_responses')
        .select('id')
        .eq('block_id', blockId)
        .eq('user_id', user.id)
        .maybeSingle();
      existing = legacyExisting;
    } else {
      existing = existingWithRound;
    }

    if (existing && typedBlock.type !== 'poll') {
      return NextResponse.json(
        { error: 'You have already submitted an answer for this question round.' },
        { status: 409 }
      );
    }

    const grade = gradeBlockResponse(typedBlock, answer);
    const settings = normalizeClassroomSettings(classroom?.settings_json);

    // Compute streak bonus if enabled and student answered correctly
    const { data: priorResponses } = await db
      .from('student_responses')
      .select('*')
      .eq('classroom_id', classroomId)
      .eq('user_id', user.id)
      .neq('block_id', blockId);

    const priorStreak = computeStudentStreak(
      (priorResponses ?? []) as StudentResponse[]
    );
    const nextStreak =
      grade.isCorrect === true
        ? priorStreak + 1
        : grade.isCorrect === false
          ? 0
          : priorStreak;

    const streakBonus =
      settings.enableStreaks &&
      grade.isCorrect === true &&
      nextStreak >= 2 &&
      roundNumber === 1
        ? settings.streakBonusPoints
        : 0;

    const finalPoints = grade.pointsAwarded + streakBonus;

    // If Think-Pair-Share Round 2+, zero previous round points so student doesn't double-score
    if (roundNumber > 1) {
      await db
        .from('student_responses')
        .update({ points_awarded: 0 })
        .eq('block_id', blockId)
        .eq('user_id', user.id)
        .lt('round_number', roundNumber);
    }

    let { data: saved, error: saveErr } = await db
      .from('student_responses')
      .upsert(
        {
          classroom_id: classroomId,
          lecture_id: lectureId,
          block_id: blockId,
          user_id: user.id,
          round_number: roundNumber,
          answer_json: answer,
          normalized_text: grade.normalizedText,
          is_correct: grade.isCorrect,
          points_awarded: finalPoints,
          submitted_at: new Date().toISOString(),
        },
        { onConflict: 'block_id,user_id,round_number' }
      )
      .select('*')
      .single();

    if (saveErr && /round_number/i.test(saveErr.message)) {
      ({ data: saved, error: saveErr } = await db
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
            points_awarded: finalPoints,
            submitted_at: new Date().toISOString(),
          },
          { onConflict: 'block_id,user_id' }
        )
        .select('*')
        .single());
    }

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    if (!staff) {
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
        // Ignore if unmigrated
      }
    }

    const { data: allScores } = await db
      .from('student_responses')
      .select('*')
      .eq('classroom_id', classroomId)
      .eq('user_id', user.id);

    const typedScores = (allScores ?? []) as StudentResponse[];
    const totalPoints = typedScores.reduce(
      (sum, row) => sum + (row.points_awarded ?? 0),
      0
    );

    return NextResponse.json({
      response: saved,
      totalPoints,
      streakCount: computeStudentStreak(typedScores),
      roundNumber,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
