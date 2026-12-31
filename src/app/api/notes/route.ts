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
      classroomId?: string;
      lectureId?: string;
      contentMd?: string;
    };

    if (!body.classroomId || !body.lectureId) {
      return NextResponse.json(
        { error: 'classroomId and lectureId are required.' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('student_notes')
      .upsert(
        {
          classroom_id: body.classroomId,
          lecture_id: body.lectureId,
          user_id: user.id,
          content_md: body.contentMd ?? '',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'classroom_id,lecture_id,user_id' }
      )
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json({ note: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
