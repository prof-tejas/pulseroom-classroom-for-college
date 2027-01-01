import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { needsOnboarding, syncUserProfileAndRole } from '@/lib/auth';
import { normalizeClassroomSettings } from '@/lib/settings';

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const profile = await syncUserProfileAndRole(user);
    if (needsOnboarding(profile)) {
      return NextResponse.json(
        { error: 'Please complete your profile before joining a classroom.' },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      joinCode?: string;
      openClassroomId?: string;
    };

    // Open NEP 1-tap enrollment
    if (body.openClassroomId) {
      if (isServiceRoleConfigured()) {
        const adminDb = createAdminSupabaseClient();
        const { data: classroom } = await adminDb
          .from('classrooms')
          .select('id, title, settings_json')
          .eq('id', body.openClassroomId)
          .maybeSingle();

        if (!classroom) {
          return NextResponse.json({ error: 'Classroom not found.' }, { status: 404 });
        }

        const settings = normalizeClassroomSettings(classroom.settings_json);
        if (!settings.isOpenNep) {
          return NextResponse.json(
            { error: 'This classroom requires a join code.' },
            { status: 403 }
          );
        }

        const { data: existing } = await adminDb
          .from('classroom_members')
          .select('id, is_blocked')
          .eq('classroom_id', classroom.id)
          .eq('user_id', user.id)
          .maybeSingle();

        if (existing?.is_blocked) {
          return NextResponse.json(
            {
              error: 'You have been removed from this classroom.',
              blocked: true,
              classroomId: classroom.id,
            },
            { status: 403 }
          );
        }

        if (!existing) {
          await adminDb.from('classroom_members').insert({
            classroom_id: classroom.id,
            user_id: user.id,
            is_blocked: false,
          });
        }

        return NextResponse.json({
          classroomId: classroom.id,
          title: classroom.title,
        });
      }

      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        'join_open_nep_classroom',
        { p_classroom_id: body.openClassroomId }
      );

      if (rpcErr) {
        return NextResponse.json({ error: rpcErr.message }, { status: 403 });
      }
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      return NextResponse.json({
        classroomId: row?.classroom_id,
        title: row?.title,
      });
    }

    // Traditional Join Code enrollment
    const code = (body.joinCode ?? '').trim().toUpperCase();
    if (!code || code.length < 4) {
      return NextResponse.json(
        { error: 'Enter a valid 6-character classroom join code.' },
        { status: 400 }
      );
    }

    if (isServiceRoleConfigured()) {
      const adminDb = createAdminSupabaseClient();

      const { data: classroom, error: classroomErr } = await adminDb
        .from('classrooms')
        .select('id, title')
        .eq('join_code', code)
        .maybeSingle();

      if (classroomErr) {
        return NextResponse.json({ error: classroomErr.message }, { status: 500 });
      }

      if (!classroom) {
        return NextResponse.json(
          { error: 'No classroom found with that join code.' },
          { status: 404 }
        );
      }

      const { data: existing } = await adminDb
        .from('classroom_members')
        .select('id, is_blocked')
        .eq('classroom_id', classroom.id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existing?.is_blocked) {
        return NextResponse.json(
          {
            error: 'You have been removed from this classroom.',
            blocked: true,
            classroomId: classroom.id,
          },
          { status: 403 }
        );
      }

      if (!existing) {
        const { error: insertErr } = await adminDb
          .from('classroom_members')
          .insert({
            classroom_id: classroom.id,
            user_id: user.id,
            is_blocked: false,
          });

        if (insertErr) {
          return NextResponse.json({ error: insertErr.message }, { status: 500 });
        }
      }

      return NextResponse.json({
        classroomId: classroom.id,
        title: classroom.title,
      });
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'join_classroom_by_code',
      { p_join_code: code }
    );

    if (rpcErr) {
      const msg = rpcErr.message || 'Unable to join classroom';
      const status = msg.toLowerCase().includes('removed') ? 403 : 400;
      return NextResponse.json({ error: msg }, { status });
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    return NextResponse.json({
      classroomId: row?.classroom_id,
      title: row?.title,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
