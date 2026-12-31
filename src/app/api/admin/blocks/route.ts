import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { BlockType } from '@/types/database';

async function requireAdmin() {
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') return null;
  return auth;
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    lectureId?: string;
    type?: BlockType;
    title?: string;
    content_json?: Record<string, unknown>;
    points?: number;
  };

  if (!body.lectureId || !body.type || !body.title?.trim()) {
    return NextResponse.json(
      { error: 'lectureId, type, and title are required' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existing } = await db
    .from('lecture_blocks')
    .select('id, order_index')
    .eq('lecture_id', body.lectureId)
    .order('order_index', { ascending: false });

  const nextOrder =
    existing && existing.length > 0 ? (existing[0].order_index ?? 0) + 1 : 0;

  const { data: block, error } = await db
    .from('lecture_blocks')
    .insert({
      lecture_id: body.lectureId,
      type: body.type,
      title: body.title.trim(),
      content_json: body.content_json ?? {},
      points: typeof body.points === 'number' ? body.points : 10,
      order_index: nextOrder,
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
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
    title?: string;
    type?: BlockType;
    content_json?: Record<string, unknown>;
    points?: number;
    orderedIds?: string[];
  };

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  // Batch reorder
  if (Array.isArray(body.orderedIds)) {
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
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Block id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { error } = await db.from('lecture_blocks').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
