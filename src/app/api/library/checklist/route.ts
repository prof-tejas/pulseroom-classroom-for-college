import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function PUT(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json()) as {
      libraryItemId?: string;
      checkedIndices?: number[];
    };

    if (!body.libraryItemId || !Array.isArray(body.checkedIndices)) {
      return NextResponse.json(
        { error: 'libraryItemId and checkedIndices are required.' },
        { status: 400 }
      );
    }

    const cleanIndices = Array.from(
      new Set(
        body.checkedIndices.filter(
          (i) => typeof i === 'number' && Number.isInteger(i) && i >= 0
        )
      )
    );

    const { data, error } = await supabase
      .from('student_checklist_progress')
      .upsert(
        {
          library_item_id: body.libraryItemId,
          user_id: user.id,
          checked_indices: cleanIndices,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'library_item_id,user_id' }
      )
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json({ progress: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
