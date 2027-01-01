import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isStaffRole, needsOnboarding, syncUserProfileAndRole } from '@/lib/auth';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
      ? rawNext
      : null;

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      const profile = await syncUserProfileAndRole(data.user);
      if (needsOnboarding(profile)) {
        return NextResponse.redirect(`${origin}/onboarding`);
      }
      if (safeNext) {
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
      if (isStaffRole(profile?.role)) {
        return NextResponse.redirect(`${origin}/admin`);
      }
      return NextResponse.redirect(`${origin}/`);
    }
  }

  return NextResponse.redirect(`${origin}/?auth_error=1`);
}
