import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  DEMO_EFW_BLOCKS,
  DEMO_EFW_CLASSROOM,
  DEMO_EFW_LIBRARY,
} from '@/lib/demo-efw';
import { normalizeClassroomSettings } from '@/lib/settings';
import { normalizeAnswerText } from '@/lib/word-cloud';

function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'EFW';
  for (let i = 0; i < 3; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const DEMO_WORD_CLOUD_RESPONSES = [
  ...Array(10).fill("Coulomb's Law"),
  ...Array(5).fill('coulombs law'),
  ...Array(3).fill('Coulomb Law'),
  ...Array(4).fill("Gauss's Law"),
  ...Array(2).fill("Ampere's Law"),
  "Faraday's Law",
];

export async function POST() {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const hasServiceRole = isServiceRoleConfigured();
  const db = hasServiceRole
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  let joinCode = randomCode();
  const { data: codeExists } = await db
    .from('classrooms')
    .select('id')
    .eq('join_code', joinCode)
    .maybeSingle();
  if (codeExists) joinCode = randomCode();

  // 1. Create Classroom
  const { data: classroom, error: cErr } = await db
    .from('classrooms')
    .insert({
      title: DEMO_EFW_CLASSROOM.title,
      description: DEMO_EFW_CLASSROOM.description,
      join_code: joinCode,
      admin_id: auth.user.id,
      settings_json: normalizeClassroomSettings({ isOpenNep: true }),
    })
    .select('*')
    .single();

  if (cErr || !classroom) {
    return NextResponse.json(
      { error: cErr?.message ?? 'Failed to create demo classroom' },
      { status: 500 }
    );
  }

  // 1b. Create default Course owned by this faculty
  const { data: course } = await db
    .from('courses')
    .insert({
      classroom_id: classroom.id,
      faculty_id: auth.user.id,
      title: 'EFW (Core Track)',
      course_code: 'EFW-201',
      description: 'Electromagnetic Field & Waves interactive course',
      order_index: 0,
    })
    .select('id')
    .single();

  // 2. Create Lecture
  let { data: lecture, error: lErr } = await db
    .from('lectures')
    .insert({
      classroom_id: classroom.id,
      course_id: course?.id ?? null,
      owner_id: auth.user.id,
      title: DEMO_EFW_CLASSROOM.lectureTitle,
      is_live: true,
      reveal_step: 1,
      reveal_answer: false,
      order_index: 0,
    })
    .select('*')
    .single();

  if (lErr && /course_id|owner_id/i.test(lErr.message)) {
    ({ data: lecture, error: lErr } = await db
      .from('lectures')
      .insert({
        classroom_id: classroom.id,
        title: DEMO_EFW_CLASSROOM.lectureTitle,
        is_live: true,
        reveal_step: 1,
        reveal_answer: false,
        order_index: 0,
      })
      .select('*')
      .single());
  }

  if (lErr || !lecture) {
    return NextResponse.json(
      { error: lErr?.message ?? 'Failed to create demo lecture' },
      { status: 500 }
    );
  }

  // 3. Create Blocks
  const { data: insertedBlocks, error: bErr } = await db
    .from('lecture_blocks')
    .insert(
      DEMO_EFW_BLOCKS.map((b, idx) => ({
        lecture_id: lecture.id,
        type: b.type,
        title: b.title,
        content_json: b.content_json,
        points: b.points,
        order_index: idx,
      }))
    )
    .select('*')
    .order('order_index', { ascending: true });

  if (bErr) {
    return NextResponse.json({ error: bErr.message }, { status: 500 });
  }

  const firstBlockId = insertedBlocks?.[0]?.id ?? null;
  await Promise.all([
    db
      .from('lectures')
      .update({ current_block_id: firstBlockId })
      .eq('id', lecture.id),
    db
      .from('classrooms')
      .update({ active_lecture_id: lecture.id })
      .eq('id', classroom.id),
  ]);

  // 4. Create Library Items
  await db.from('library_items').insert(
    DEMO_EFW_LIBRARY.map((item, idx) => ({
      classroom_id: classroom.id,
      course_id: course?.id ?? null,
      owner_id: auth.user.id,
      tab_name: item.tab_name,
      category_tag: item.category_tag,
      title: item.title,
      item_type: item.item_type,
      content_json: item.content_json,
      order_index: idx,
    }))
  );

  // 5. Optional demo students
  if (hasServiceRole) {
    try {
      const adminDb = createAdminSupabaseClient();
      const natBlock = (insertedBlocks ?? []).find((b) => b.type === 'nat');
      const scqBlock = (insertedBlocks ?? []).find((b) => b.type === 'scq');

      const streams = ['Engineering / Tech', 'Science', 'Commerce / Mgmt', 'Arts / Humanities'];
      const demoIds: string[] = [];
      for (let i = 1; i <= DEMO_WORD_CLOUD_RESPONSES.length; i += 1) {
        const email = `efw.demo.${String(i).padStart(2, '0')}@pulseroom.example`;
        const { data: existingProfile } = await adminDb
          .from('profiles')
          .select('id')
          .eq('email', email)
          .maybeSingle();

        let uid = existingProfile?.id;
        if (!uid) {
          const { data: createdUser } = await adminDb.auth.admin.createUser({
            email,
            email_confirm: true,
            user_metadata: { full_name: `Demo Student ${i}` },
          });
          uid = createdUser.user?.id;
          if (uid) {
            await adminDb.from('profiles').upsert({
              id: uid,
              email,
              full_name: `Demo Student ${i}`,
              roll_number: `24EE${String(100 + i)}`,
              background_stream: streams[i % streams.length],
              role: 'student',
            });
          }
        }
        if (uid) demoIds.push(uid);
      }

      if (demoIds.length > 0) {
        await adminDb.from('classroom_members').upsert(
          demoIds.map((uid) => ({
            classroom_id: classroom.id,
            user_id: uid,
            is_blocked: false,
          })),
          { onConflict: 'classroom_id,user_id' }
        );

        if (natBlock) {
          await adminDb.from('student_responses').upsert(
            demoIds.map((uid, idx) => {
              const rawText = DEMO_WORD_CLOUD_RESPONSES[idx];
              const norm = normalizeAnswerText(rawText);
              const isCorrect = norm === 'coulomb law';
              return {
                classroom_id: classroom.id,
                lecture_id: lecture.id,
                block_id: natBlock.id,
                user_id: uid,
                answer_json: { text: rawText },
                normalized_text: norm,
                is_correct: isCorrect,
                points_awarded: isCorrect ? natBlock.points : 0,
              };
            }),
            { onConflict: 'block_id,user_id,round_number' }
          );
        }

        if (scqBlock) {
          await adminDb.from('student_responses').upsert(
            demoIds.slice(0, 20).map((uid, idx) => {
              const chosen = idx < 14 ? 1 : idx < 17 ? 0 : 2;
              const isCorrect = chosen === 1;
              return {
                classroom_id: classroom.id,
                lecture_id: lecture.id,
                block_id: scqBlock.id,
                user_id: uid,
                answer_json: { selectedIndex: chosen },
                normalized_text: null,
                is_correct: isCorrect,
                points_awarded: isCorrect ? scqBlock.points : 0,
              };
            }),
            { onConflict: 'block_id,user_id,round_number' }
          );
        }
      }
    } catch {
      // Gracefully continue
    }
  }

  return NextResponse.json({ classroom });
}
