import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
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
    classroomId?: string;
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

  const { data: existing } = await db
    .from('library_items')
    .select('order_index')
    .eq('classroom_id', body.classroomId)
    .order('order_index', { ascending: false })
    .limit(1);

  const nextOrder =
    existing && existing.length > 0 ? (existing[0].order_index ?? 0) + 1 : 0;

  const { data: item, error } = await db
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
    .single();

  if (error) {
    const hint =
      body.item_type === 'embed' && /check|constraint/i.test(error.message)
        ? ' Run supabase/migrations/20270101000000_library_embed_and_dynamic_settings.sql on your database first.'
        : '';
    return NextResponse.json({ error: `${error.message}${hint}` }, { status: 500 });
  }

  return NextResponse.json({ item });
}

export async function PUT(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    id?: string;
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

  const patch: Record<string, unknown> = {};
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
    const hint =
      body.item_type === 'embed' && /check|constraint/i.test(error.message)
        ? ' Run supabase/migrations/20270101000000_library_embed_and_dynamic_settings.sql on your database first.'
        : '';
    return NextResponse.json({ error: `${error.message}${hint}` }, { status: 500 });
  }

  return NextResponse.json({ item });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Item id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { error } = await db.from('library_items').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
