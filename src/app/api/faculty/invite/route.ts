import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile, isStaffRole } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  const auth = await getCurrentUserWithProfile();
  if (!auth?.profile) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = (await request.json()) as { code?: string };
  const code = (body.code ?? '').trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: 'Invite code is required' }, { status: 400 });
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: 'Service role key is required to redeem faculty invite codes.' },
      { status: 500 }
    );
  }

  const adminDb = createAdminSupabaseClient();
  const { data: invite, error } = await adminDb
    .from('faculty_invites')
    .select('*')
    .eq('code', code)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      {
        error: /schema cache|does not exist|Could not find the table/i.test(error.message)
          ? `${error.message} — Ask your Super Admin to run supabase/RUN_THIS_ALL_IN_ONE.sql in Supabase SQL Editor.`
          : error.message,
      },
      { status: 500 }
    );
  }

  if (!invite) {
    return NextResponse.json({ error: 'Invalid faculty invite code.' }, { status: 404 });
  }

  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'This invite code has expired.' }, { status: 410 });
  }

  if (invite.uses_count >= invite.max_uses) {
    return NextResponse.json(
      { error: 'This invite code has reached its usage limit.' },
      { status: 410 }
    );
  }

  if (isStaffRole(auth.profile.role) && auth.profile.role === 'admin') {
    return NextResponse.json({ profile: auth.profile, alreadyStaff: true });
  }

  const nextRole = invite.target_role === 'admin' ? 'admin' : 'faculty';
  const [{ data: updatedProfile, error: updateErr }] = await Promise.all([
    adminDb
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', auth.user.id)
      .select('*')
      .single(),
    adminDb
      .from('faculty_invites')
      .update({ uses_count: (invite.uses_count ?? 0) + 1 })
      .eq('id', invite.id),
  ]);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ profile: updatedProfile });
}
