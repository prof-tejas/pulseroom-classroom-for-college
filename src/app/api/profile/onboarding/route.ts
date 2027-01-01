import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';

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
      full_name?: string;
      roll_number?: string;
      background_stream?: string;
    };

    const fullName = (body.full_name ?? '').trim();
    const rollNumber = (body.roll_number ?? '').trim() || 'NEP-OPEN';
    const backgroundStream = (body.background_stream ?? '').trim() || 'General';

    if (!fullName) {
      return NextResponse.json(
        { error: 'Full Name is required.' },
        { status: 400 }
      );
    }

    const db = isServiceRoleConfigured() ? createAdminSupabaseClient() : supabase;

    let { error } = await db
      .from('profiles')
      .update({
        full_name: fullName,
        roll_number: rollNumber,
        background_stream: backgroundStream,
      })
      .eq('id', user.id);

    if (error && /background_stream/i.test(error.message)) {
      ({ error } = await db
        .from('profiles')
        .update({
          full_name: fullName,
          roll_number: rollNumber,
        })
        .eq('id', user.id));
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
