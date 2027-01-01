import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { UserRole } from '@/types/database';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const SCHEMA_HINT =
  'Run supabase/RUN_THIS_ALL_IN_ONE.sql in Supabase Dashboard -> SQL Editor and click Run.';

function withSchemaHint(message: string): string {
  if (/schema cache|does not exist|Could not find the table/i.test(message)) {
    return `${message} — Fix: ${SCHEMA_HINT}`;
  }
  return message;
}

function makeInviteCode(prefix = 'FAC'): string {
  let out = `${prefix}-`;
  for (let i = 0; i < 6; i += 1) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Super Admin access required' }, { status: 403 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [{ data: users, error: usersErr }, { data: invites, error: invErr }] =
    await Promise.all([
      db
        .from('profiles')
        .select('id, email, full_name, roll_number, background_stream, role, created_at')
        .order('created_at', { ascending: false })
        .limit(250),
      db
        .from('faculty_invites')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

  if (usersErr) {
    return NextResponse.json({ error: withSchemaHint(usersErr.message) }, { status: 500 });
  }

  return NextResponse.json({
    users: users ?? [],
    invites: invErr ? [] : (invites ?? []),
    schemaWarning: invErr ? withSchemaHint(invErr.message) : null,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireSuperAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Super Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    userId?: string;
    role?: UserRole;
  };

  if (!body.userId || !body.role || !['student', 'faculty', 'admin'].includes(body.role)) {
    return NextResponse.json({ error: 'Valid userId and role are required' }, { status: 400 });
  }

  if (body.userId === auth.user.id && body.role !== 'admin') {
    return NextResponse.json(
      { error: 'You cannot demote yourself while signed in as Super Admin.' },
      { status: 400 }
    );
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: updated, error } = await db
    .from('profiles')
    .update({ role: body.role })
    .eq('id', body.userId)
    .select('id, email, full_name, roll_number, background_stream, role, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ user: updated });
}

export async function POST(request: Request) {
  const auth = await requireSuperAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Super Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    targetRole?: 'faculty' | 'admin';
    maxUses?: number;
    expiresInDays?: number | null;
  };

  const targetRole = body.targetRole === 'admin' ? 'admin' : 'faculty';
  const maxUses = Math.max(1, Math.min(500, Number(body.maxUses) || 25));
  const expiresAt =
    typeof body.expiresInDays === 'number' && body.expiresInDays > 0
      ? new Date(Date.now() + body.expiresInDays * 86_400_000).toISOString()
      : null;

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const code = makeInviteCode(targetRole === 'admin' ? 'ADM' : 'FAC');

  const { data: invite, error } = await db
    .from('faculty_invites')
    .insert({
      code,
      target_role: targetRole,
      created_by: auth.user.id,
      max_uses: maxUses,
      expires_at: expiresAt,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json(
      {
        error: /schema cache|does not exist|Could not find the table/i.test(error.message)
          ? `${error.message} — Fix: Open Supabase Dashboard -> SQL Editor, paste supabase/RUN_THIS_ALL_IN_ONE.sql, and click Run.`
          : error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ invite });
}

export async function DELETE(request: Request) {
  const auth = await requireSuperAdmin();
  if (!auth) {
    return NextResponse.json({ error: 'Super Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Invite id is required' }, { status: 400 });
  }

  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { error } = await db.from('faculty_invites').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
