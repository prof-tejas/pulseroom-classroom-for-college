import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getCurrentUserWithProfile, isStaffRole, isSuperAdminRole } from '@/lib/auth';
import type { Profile } from '@/types/database';

export async function requireStaff(): Promise<{
  user: User;
  profile: Profile;
} | null> {
  const auth = await getCurrentUserWithProfile();
  if (!auth?.profile || !isStaffRole(auth.profile.role)) {
    return null;
  }
  return { user: auth.user, profile: auth.profile };
}

export async function requireSuperAdmin(): Promise<{
  user: User;
  profile: Profile;
} | null> {
  const auth = await getCurrentUserWithProfile();
  if (!auth?.profile || !isSuperAdminRole(auth.profile.role)) {
    return null;
  }
  return { user: auth.user, profile: auth.profile };
}

export async function canUserEditCourse(
  db: SupabaseClient,
  profile: Profile,
  courseId: string | null | undefined
): Promise<boolean> {
  if (isSuperAdminRole(profile.role)) return true;
  if (!isStaffRole(profile.role) || !courseId) return false;

  const { data } = await db
    .from('courses')
    .select('faculty_id')
    .eq('id', courseId)
    .maybeSingle();

  return Boolean(data && data.faculty_id === profile.id);
}

export async function canUserEditLecture(
  db: SupabaseClient,
  profile: Profile,
  lecture: {
    id: string;
    classroom_id: string;
    course_id?: string | null;
    owner_id?: string | null;
  }
): Promise<boolean> {
  if (isSuperAdminRole(profile.role)) return true;
  if (!isStaffRole(profile.role)) return false;

  if (lecture.owner_id === profile.id) return true;

  if (lecture.course_id) {
    const ownsCourse = await canUserEditCourse(db, profile, lecture.course_id);
    if (ownsCourse) return true;
  }

  if (!lecture.owner_id && !lecture.course_id) {
    const { data: cls } = await db
      .from('classrooms')
      .select('admin_id')
      .eq('id', lecture.classroom_id)
      .maybeSingle();
    return Boolean(cls && cls.admin_id === profile.id);
  }

  return false;
}

export async function canUserEditLibraryItem(
  db: SupabaseClient,
  profile: Profile,
  item: {
    classroom_id: string;
    course_id?: string | null;
    owner_id?: string | null;
  }
): Promise<boolean> {
  if (isSuperAdminRole(profile.role)) return true;
  if (!isStaffRole(profile.role)) return false;

  if (item.owner_id === profile.id) return true;
  if (item.course_id) {
    const ownsCourse = await canUserEditCourse(db, profile, item.course_id);
    if (ownsCourse) return true;
  }

  if (!item.owner_id && !item.course_id) {
    const { data: cls } = await db
      .from('classrooms')
      .select('admin_id')
      .eq('id', item.classroom_id)
      .maybeSingle();
    return Boolean(cls && cls.admin_id === profile.id);
  }

  return false;
}
