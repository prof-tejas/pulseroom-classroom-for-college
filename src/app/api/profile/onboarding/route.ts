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
    };

    const fullName = (body.full_name ?? '').trim();
    const rollNumber = (body.roll_number ?? '').trim();

    if (!fullName || !rollNumber) {
      return NextResponse.json(
        { error: 'Full Name and Roll Number are both required.' },
        { status: 400 }
      );
    }

    if (isServiceRoleConfigured()) {
      const adminDb = createAdminSupabaseClient();
      const { error } = await adminDb
        .from('profiles')
        .update({ full_name: fullName, roll_number: rollNumber })
        .eq('id', user.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName, roll_number: rollNumber })
        .eq('id', user.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
