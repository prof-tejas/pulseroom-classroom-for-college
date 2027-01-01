import { NextResponse } from 'next/server';
import {
  canUserEditCourse,
  canUserEditLibraryItem,
  requireStaff,
} from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { LibraryItemType } from '@/types/database';

const ALLOWED_TYPES: LibraryItemType[] = [
  'accordion',
  'checklist',
  'table',
  'glossary',
  'embed',
];

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth) {
    return NextResponse.json(
      { error: 'Faculty or admin access required' },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    classroomId?: string;
    courseId?: string | null;
    tab_name?: string;
    category_tag?: string;
    title?: string;
    item_type?: LibraryItemType;
    content_json?: Record<string, unknown>;
  };

  if (!body.classroomId || !body.title?.trim() || !body.item_type) {
    return NextResponse.json(
      { error: 'classroomId, title, and item_type are required' },
      { status: 400 }
    );
  }
  if (!ALLOWED_TYPES.includes(body.item_type)) {
    return NextResponse.json(
      { error: `Invalid item_type. Allowed: ${ALLOWED_TYPES.join(', ')}` },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  if (body.courseId) {
    const owns = await canUserEditCourse(db, auth.profile, body.courseId);
    if (!owns) {
      return NextResponse.json(
        { error: 'You can only add library items to your own courses.' },
        { status: 403 }
      );
    }
  }

  const { data: existing } = await db
    .from('library_items')
    .select('order_index')
    .eq('classroom_id', body.classroomId)
    .order('order_index', { ascending: false })
    .limit(1);

  const nextOrder =
    existing && existing.length > 0 ? (existing[0].order_index ?? 0) + 1 : 0;

  let { data: item, error } = await db
    .from('library_items')
    .insert({
      classroom_id: body.classroomId,
      course_id: body.courseId ?? null,
      owner_id: auth.user.id,
      tab_name: (body.tab_name ?? 'Cheat sheet').trim(),
      category_tag: (body.category_tag ?? 'General').trim(),
      title: body.title.trim(),
      item_type: body.item_type,
      content_json: body.content_json ?? {},
      order_index: nextOrder,
    })
    .select('*')
    .single();

  if (error && /course_id|owner_id/i.test(error.message)) {
    ({ data: item, error } = await db
      .from('library_items')
      .insert({
        classroom_id: body.classroomId,
        tab_name: (body.tab_name ?? 'Cheat sheet').trim(),
        category_tag: (body.category_tag ?? 'General').trim(),
        title: body.title.trim(),
        item_type: body.item_type,
        content_json: body.content_json ?? {},
        order_index: nextOrder,
      })
      .select('*')
      .single());
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ item });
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
    courseId?: string | null;
    tab_name?: string;
    category_tag?: string;
    title?: string;
    item_type?: LibraryItemType;
    content_json?: Record<string, unknown>;
  };

  if (!body.id) {
    return NextResponse.json({ error: 'Item id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existingItem } = await db
    .from('library_items')
    .select('classroom_id, course_id, owner_id')
    .eq('id', body.id)
    .maybeSingle();

  if (!existingItem) {
    return NextResponse.json({ error: 'Library item not found' }, { status: 404 });
  }

  const allowed = await canUserEditLibraryItem(db, auth.profile, existingItem);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Only the owning faculty can edit this library item.' },
      { status: 403 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (body.courseId !== undefined) patch.course_id = body.courseId;
  if (typeof body.tab_name === 'string' && body.tab_name.trim()) {
    patch.tab_name = body.tab_name.trim();
  }
  if (typeof body.category_tag === 'string' && body.category_tag.trim()) {
    patch.category_tag = body.category_tag.trim();
  }
  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (body.item_type !== undefined) {
    if (!ALLOWED_TYPES.includes(body.item_type)) {
      return NextResponse.json(
        { error: `Invalid item_type. Allowed: ${ALLOWED_TYPES.join(', ')}` },
        { status: 400 }
      );
    }
    patch.item_type = body.item_type;
  }
  if (body.content_json !== undefined) {
    patch.content_json = body.content_json;
  }

  const { data: item, error } = await db
    .from('library_items')
    .update(patch)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ item });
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
    return NextResponse.json({ error: 'Item id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: existingItem } = await db
    .from('library_items')
    .select('classroom_id, course_id, owner_id')
    .eq('id', id)
    .maybeSingle();

  if (existingItem) {
    const allowed = await canUserEditLibraryItem(db, auth.profile, existingItem);
    if (!allowed) {
      return NextResponse.json(
        { error: 'Only the owning faculty can delete this library item.' },
        { status: 403 }
      );
    }
  }

  const { error } = await db.from('library_items').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
