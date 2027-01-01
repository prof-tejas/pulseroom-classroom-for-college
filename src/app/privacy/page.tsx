import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPageShell } from '@/components/LegalPageShell';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { getPublicAppSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicAppSettings();
  return {
    title: `Privacy Policy · ${settings.appName}`,
    description: `Public Privacy Policy for ${settings.appName} interactive classroom web application.`,
  };
}

export default async function PrivacyPolicyPage() {
  const settings = await getPublicAppSettings();
  const contactEmail = settings.contactEmail || null;

  return (
    <LegalPageShell
      title="Privacy Policy"
      subtitle={`How ${settings.appName} collects, uses, and protects your classroom account and participation data.`}
      lastUpdated="January 1, 2027"
      activePage="privacy"
      appName={settings.appName}
      tagline={settings.tagline}
    >
      {settings.privacyPolicyMarkdown.trim() ? (
        <MarkdownRenderer content={settings.privacyPolicyMarkdown} />
      ) : (
        <>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">1. Overview</h2>
        <p className="text-[var(--text-secondary)]">
          PulseRoom (&ldquo;the Application&rdquo;) is a live interactive
          classroom presentation and student-response web application operated at{' '}
          <Link
            href="/"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4"
          >
            pulseroom-classroom.vercel.app
          </Link>
          . This Privacy Policy explains what information is collected when you
          sign in and participate in a classroom, and how it is stored and
          shared.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">2. Information We Collect</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[var(--text-secondary)]">
          <li>
            <strong className="text-[var(--text-primary)]">
              Google Sign-In Account Information:
            </strong>{' '}
            When you authenticate via Google OAuth through Supabase Auth, we
            receive your email address and basic Google profile identifier so
            you can access PulseRoom without creating a separate password.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              Student Onboarding Profile:
            </strong>{' '}
            On first login, you provide your Full Name and Roll Number, which
            are stored in your user profile so instructors can identify class
            participants and record scores accurately.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              Classroom Participation &amp; Study Data:
            </strong>{' '}
            When you enroll in a classroom with a join code, we store your
            classroom membership status, quiz/poll/word-cloud submissions,
            earned points, library checklist tick progress, and private
            auto-saving personal notes.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              Essential Cookies &amp; Local Preferences:
            </strong>{' '}
            We use Supabase authentication cookies strictly to keep you signed
            in, and browser <code className="font-mono">localStorage</code>{' '}
            (<code className="font-mono">classroom-theme</code>) to remember your
            Light/Dark theme preference. We do not use third-party advertising
            trackers.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          3. How Your Information Is Used
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[var(--text-secondary)]">
          <li>
            Authenticating your session and matching you with instructor or
            student permissions.
          </li>
          <li>
            Delivering real-time slides, interactive questions, live countdowns,
            score updates, and aggregated poll/word-cloud charts during class.
          </li>
          <li>
            Allowing classroom instructors to view enrolled rosters, grade or
            moderate participation (including kicking or blocking disruptive
            accounts), and export classroom attendance and scores.
          </li>
          <li>
            Preserving your personal notes, checked study checklists, and past
            answer history across sessions and devices.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          4. Data Isolation, Storage &amp; Third-Party Services
        </h2>
        <p className="text-[var(--text-secondary)]">
          PulseRoom stores application data in{' '}
          <strong className="text-[var(--text-primary)]">Supabase</strong>{' '}
          (PostgreSQL with Row-Level Security policies that isolate classrooms,
          private personal notes, and checklist states) and serves the web
          interface via{' '}
          <strong className="text-[var(--text-primary)]">Vercel</strong>. Your
          private personal notes are accessible only to your authenticated
          account. Classroom quiz responses and points are visible to your
          classroom&apos;s instructor, while aggregated live results (such as
          option counts and anonymized word-cloud frequency weights) may be
          displayed during a lecture.
        </p>
        <p className="text-[var(--text-secondary)]">
          PulseRoom does not sell, rent, or trade your personal information or
          Google user data to third parties, and uses Google authentication data
          solely to provide access to PulseRoom&apos;s classroom features.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">5. Data Retention &amp; Rights</h2>
        <p className="text-[var(--text-secondary)]">
          Classroom records remain stored while the course classroom is active.
          If you wish to have your student profile, notes, or classroom records
          updated or removed, please contact your classroom instructor or
          administrator. You can also review our{' '}
          <Link
            href="/terms"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4"
          >
            Terms of Service
          </Link>
          .
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">6. Contact</h2>
        <p className="text-[var(--text-secondary)]">
          For privacy questions or data removal requests regarding {settings.appName},
          please contact the site administrator
          {contactEmail ? (
            <>
              {' '}
              at{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-medium text-[var(--text-primary)] underline underline-offset-4"
              >
                {contactEmail}
              </a>
            </>
          ) : null}
          .
        </p>
      </section>
        </>
      )}
    </LegalPageShell>
  );
}
