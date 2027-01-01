import { NextResponse } from 'next/server';
import { canUserEditLecture, requireStaff } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { BlockType } from '@/types/database';

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    lectureId?: string;
    type?: BlockType;
    title?: string;
    content_json?: Record<string, unknown>;
    points?: number;
    items?: Array<{
      type: BlockType;
      title: string;
      content_json: Record<string, unknown>;
      points?: number;
    }>;
  };

  if (!body.lectureId) {
    return NextResponse.json(
      { error: 'lectureId is required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: lecture } = await db
    .from('lectures')
    .select('*')
    .eq('id', body.lectureId)
    .maybeSingle();

  if (!lecture) {
    return NextResponse.json({ error: 'Lecture not found' }, { status: 404 });
  }

  const allowed = await canUserEditLecture(db, auth.profile, lecture);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Read-only peer lecture: you can only edit blocks in your own lectures.' },
      { status: 403 }
    );
  }

  const { data: existing } = await db
    .from('lecture_blocks')
    .select('id, order_index')
    .eq('lecture_id', body.lectureId)
    .order('order_index', { ascending: false });

  const startOrder =
    existing && existing.length > 0 ? (existing[0].order_index ?? 0) + 1 : 0;

  // Bulk insert (used by Slide Deck Importer)
  if (Array.isArray(body.items) && body.items.length > 0) {
    const rows = body.items.map((item, idx) => ({
      lecture_id: body.lectureId!,
      type: item.type,
      title: item.title.trim() || `Slide ${startOrder + idx + 1}`,
      content_json: item.content_json ?? {},
      points: typeof item.points === 'number' ? item.points : 0,
      order_index: startOrder + idx,
    }));

    const { data: blocks, error } = await db
      .from('lecture_blocks')
      .insert(rows)
      .select('*')
      .order('order_index', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if ((!existing || existing.length === 0) && blocks?.[0]?.id) {
      await db
        .from('lectures')
        .update({ current_block_id: blocks[0].id })
        .eq('id', body.lectureId);
    }

    return NextResponse.json({ blocks });
  }

  if (!body.type || !body.title?.trim()) {
    return NextResponse.json(
      { error: 'type and title are required' },
      { status: 400 }
    );
  }

  const { data: block, error } = await db
    .from('lecture_blocks')
    .insert({
      lecture_id: body.lectureId,
      type: body.type,
      title: body.title.trim(),
      content_json: body.content_json ?? {},
      points: typeof body.points === 'number' ? body.points : 10,
      order_index: startOrder,
    })
    .select('*')
    .single();

  if (error || !block) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create block' },
      { status: 500 }
    );
  }

  if (!existing || existing.length === 0) {
    await db
      .from('lectures')
      .update({ current_block_id: block.id })
      .eq('id', body.lectureId);
  }

  return NextResponse.json({ block });
}

export async function PUT(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    id?: string;
    lectureId?: string;
    title?: string;
    type?: BlockType;
    content_json?: Record<string, unknown>;
    points?: number;
    orderedIds?: string[];
  };

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  if (Array.isArray(body.orderedIds) && body.orderedIds.length > 0) {
    const { data: firstBlock } = await db
      .from('lecture_blocks')
      .select('lecture_id')
      .eq('id', body.orderedIds[0])
      .maybeSingle();

    const targetLectureId = body.lectureId || firstBlock?.lecture_id;
    if (targetLectureId) {
      const { data: lec } = await db
        .from('lectures')
        .select('*')
        .eq('id', targetLectureId)
        .maybeSingle();
      if (lec && !(await canUserEditLecture(db, auth.profile, lec))) {
        return NextResponse.json(
          { error: 'Only the lecture owner can reorder blocks.' },
          { status: 403 }
        );
      }
    }

    await Promise.all(
      body.orderedIds.map((blockId, idx) =>
        db
          .from('lecture_blocks')
          .update({ order_index: idx })
          .eq('id', blockId)
      )
    );
    return NextResponse.json({ ok: true });
  }

  if (!body.id) {
    return NextResponse.json(
      { error: 'Block id is required' },
      { status: 400 }
    );
  }

  const { data: existingBlock } = await db
    .from('lecture_blocks')
    .select('lecture_id')
    .eq('id', body.id)
    .maybeSingle();

  if (!existingBlock) {
    return NextResponse.json({ error: 'Block not found' }, { status: 404 });
  }

  const { data: lec } = await db
    .from('lectures')
    .select('*')
    .eq('id', existingBlock.lecture_id)
    .maybeSingle();

  if (lec && !(await canUserEditLecture(db, auth.profile, lec))) {
    return NextResponse.json(
      { error: 'Read-only peer lecture: cannot modify blocks.' },
      { status: 403 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (body.type) patch.type = body.type;
  if (body.content_json) patch.content_json = body.content_json;
  if (typeof body.points === 'number') patch.points = body.points;

  const { data: block, error } = await db
    .from('lecture_blocks')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ block });
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Block id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existingBlock } = await db
    .from('lecture_blocks')
    .select('lecture_id')
    .eq('id', id)
    .maybeSingle();

  if (existingBlock) {
    const { data: lec } = await db
      .from('lectures')
      .select('*')
      .eq('id', existingBlock.lecture_id)
      .maybeSingle();
    if (lec && !(await canUserEditLecture(db, auth.profile, lec))) {
      return NextResponse.json(
        { error: 'Only the lecture owner can delete blocks.' },
        { status: 403 }
      );
    }
  }

  const { error } = await db.from('lecture_blocks').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
