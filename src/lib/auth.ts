import type { User } from '@supabase/supabase-js';
import {
  createServerSupabaseClient,
  isSupabaseServerConfigured,
} from '@/lib/supabase/server';
import {
  createAdminSupabaseClient,
  isServiceRoleConfigured,
} from '@/lib/supabase/admin';
import { getPublicAppSettings } from '@/lib/settings';
import { isStaffRole, isSuperAdminRole } from '@/lib/roles';
import type { Profile, UserRole } from '@/types/database';

export { isStaffRole, isSuperAdminRole };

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

function matchesFacultyDomain(
  email: string | undefined | null,
  allowedDomains: string[] | undefined
): boolean {
  if (!email || !allowedDomains || allowedDomains.length === 0) return false;
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (!domain) return false;
  return allowedDomains.some((d) => d.trim().toLowerCase() === domain);
}

/**
 * Ensures the user has a profile row and synchronizes `profiles.role`
 * with `ADMIN_EMAILS`, DB-granted `'faculty'` roles, and institute domains.
 */
export async function syncUserProfileAndRole(user: User): Promise<Profile | null> {
  const adminEmails = parseAdminEmails();
  const hasAdminList = adminEmails.length > 0;
  const envIsAdmin = isEmailAdmin(user.email);
  const appSettings = await getPublicAppSettings();
  const domainIsFaculty = matchesFacultyDomain(
    user.email,
    appSettings.allowedFacultyDomains
  );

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
      const initialRole: UserRole = envIsAdmin
        ? 'admin'
        : domainIsFaculty
          ? 'faculty'
          : 'student';

      const { data: inserted } = await adminDb
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email ?? '',
            full_name: defaultName,
            roll_number: '',
            role: initialRole,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      return (inserted as Profile | null) ?? null;
    }

    const existingRole = existing.role as UserRole;
    let nextRole: UserRole = existingRole;

    if (envIsAdmin) {
      nextRole = 'admin';
    } else if (existingRole === 'faculty' || existingRole === 'admin') {
      // Preserve faculty/admin roles granted dynamically via Super Admin UI / invite codes
      if (hasAdminList && existingRole === 'admin') {
        nextRole = 'admin';
      } else {
        nextRole = existingRole;
      }
    } else if (domainIsFaculty) {
      nextRole = 'faculty';
    } else {
      nextRole = 'student';
    }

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

  // Fallback without service role key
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
  if (isStaffRole(profile.role)) {
    return false;
  }
  const hasName = Boolean(profile.full_name?.trim());
  const hasIdentity = Boolean(
    profile.roll_number?.trim() || profile.background_stream?.trim()
  );
  return !hasName || !hasIdentity;
}
