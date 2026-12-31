import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile, needsOnboarding } from '@/lib/auth';
import { OnboardingForm } from '@/components/OnboardingForm';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const auth = await getCurrentUserWithProfile();
  if (!auth) {
    redirect('/');
  }

  if (!needsOnboarding(auth.profile)) {
    redirect(auth.profile?.role === 'admin' ? '/admin' : '/');
  }

  return (
    <OnboardingForm
      email={auth.user.email ?? ''}
      initialName={auth.profile?.full_name ?? ''}
      initialRollNumber={auth.profile?.roll_number ?? ''}
    />
  );
}
