import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile, isStaffRole, needsOnboarding } from '@/lib/auth';
import { getPublicAppSettings } from '@/lib/settings';
import { OnboardingForm } from '@/components/OnboardingForm';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const auth = await getCurrentUserWithProfile();
  if (!auth) {
    redirect('/');
  }

  if (!needsOnboarding(auth.profile)) {
    redirect(isStaffRole(auth.profile?.role) ? '/admin' : '/');
  }

  const settings = await getPublicAppSettings();

  return (
    <OnboardingForm
      email={auth.user.email ?? ''}
      initialName={auth.profile?.full_name ?? ''}
      initialRollNumber={auth.profile?.roll_number ?? ''}
      initialStream={auth.profile?.background_stream ?? ''}
      streamOptions={settings.defaultNepStreams}
    />
  );
}
