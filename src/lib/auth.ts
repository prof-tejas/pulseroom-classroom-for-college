import type { User } from '@supabase/supabase-js';
import {
  createServerSupabaseClient,
  isSupabaseServerConfigured,
} from '@/lib/supabase/server';
import {
  createAdminSupabaseClient,
  isServiceRoleConfigured,
} from '@/lib/supabase/admin';
import type { Profile, UserRole } from '@/types/database';

export function parseAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? '';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAdmin(email: string | undefined | null): boolean {
  if (!email) return false;
  const admins = parseAdminEmails();
  if (admins.length === 0) return false;
  return admins.includes(email.trim().toLowerCase());
}

/**
 * Ensures the user has a profile row and keeps `profiles.role` synchronized
 * with the `ADMIN_EMAILS` environment variable whenever configured.
 */
export async function syncUserProfileAndRole(user: User): Promise<Profile | null> {
  const adminEmails = parseAdminEmails();
  const hasAdminList = adminEmails.length > 0;
  const targetRole: UserRole = isEmailAdmin(user.email) ? 'admin' : 'student';

  if (isServiceRoleConfigured()) {
    const adminDb = createAdminSupabaseClient();
    const { data: existing } = await adminDb
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    const defaultName =
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      '';

    if (!existing) {
      const { data: inserted } = await adminDb
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email ?? '',
            full_name: defaultName,
            roll_number: '',
            role: hasAdminList ? targetRole : 'student',
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      return (inserted as Profile | null) ?? null;
    }

    const nextRole: UserRole = hasAdminList
      ? targetRole
      : (existing.role as UserRole);

    if (
      existing.role !== nextRole ||
      (user.email && existing.email !== user.email)
    ) {
      const { data: updated } = await adminDb
        .from('profiles')
        .update({
          role: nextRole,
          email: user.email ?? existing.email,
        })
        .eq('id', user.id)
        .select('*')
        .single();
      return (updated as Profile | null) ?? (existing as Profile);
    }

    return existing as Profile;
  }

  // Fallback without service role key (cannot change role, reads/creates student row)
  const supabase = await createServerSupabaseClient();
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  return (profile as Profile | null) ?? null;
}

export async function getCurrentUserWithProfile(): Promise<{
  user: User;
  profile: Profile | null;
} | null> {
  if (!isSupabaseServerConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const profile = await syncUserProfileAndRole(user);
  return { user, profile };
}

export function needsOnboarding(profile: Profile | null): boolean {
  if (!profile) return true;
  if (profile.role === 'admin') {
    return false;
  }
  return !profile.full_name.trim() || !profile.roll_number.trim();
}
