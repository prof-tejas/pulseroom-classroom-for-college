import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPageShell } from '@/components/LegalPageShell';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { getPublicAppSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicAppSettings();
  return {
    title: `Terms of Service · ${settings.appName}`,
    description: `Public Terms of Service for ${settings.appName} interactive classroom web application.`,
  };
}

export default async function TermsOfServicePage() {
  const settings = await getPublicAppSettings();
  const contactEmail = settings.contactEmail || null;

  return (
    <LegalPageShell
      title="Terms of Service"
      subtitle={`Guidelines and conditions for using ${settings.appName} as a student or instructor.`}
      lastUpdated="January 1, 2027"
      activePage="terms"
      appName={settings.appName}
      tagline={settings.tagline}
    >
      {settings.termsMarkdown.trim() ? (
        <MarkdownRenderer content={settings.termsMarkdown} />
      ) : (
        <>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">1. Acceptance of Terms</h2>
        <p className="text-[var(--text-secondary)]">
          By accessing or signing in to PulseRoom at{' '}
          <Link
            href="/"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4"
          >
            pulseroom-classroom.vercel.app
          </Link>
          , you agree to comply with these Terms of Service and our{' '}
          <Link
            href="/privacy"
            className="font-medium text-[var(--text-primary)] underline underline-offset-4"
          >
            Privacy Policy
          </Link>
          . If you do not agree, do not use the Application.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">2. Accounts &amp; Onboarding</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[var(--text-secondary)]">
          <li>
            Access requires signing in with a valid Google account. You are
            responsible for activity performed under your signed-in account.
          </li>
          <li>
            Students must enter accurate onboarding details (Full Name and Roll
            Number) and must not impersonate another student or submit duplicate
            responses on someone else&apos;s behalf.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          3. Acceptable Classroom Conduct &amp; Moderation
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[var(--text-secondary)]">
          <li>
            PulseRoom is intended strictly for educational classroom lectures,
            quizzes, study libraries, and note-taking.
          </li>
          <li>
            Do not submit abusive, offensive, spam, or disruptive content in
            word-cloud prompts, short-answer fields, or other interactive
            blocks, and do not attempt to bypass classroom join-code access
            controls or countdown locks.
          </li>
          <li>
            Classroom instructors reserve the right to{' '}
            <strong className="text-[var(--text-primary)]">Kick</strong> or{' '}
            <strong className="text-[var(--text-primary)]">
              Kick &amp; Block
            </strong>{' '}
            any participant from a classroom at their discretion.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          4. Educational Content &amp; Embedded Materials
        </h2>
        <p className="text-[var(--text-secondary)]">
          Instructors remain responsible for the lecture slides, questions,
          library resources, and third-party 3D/simulation embeds published inside
          their classrooms. Personal notes written by students remain private to
          their own accounts, and PulseRoom claims no ownership over student
          notes or instructor materials.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          5. Service Availability &amp; Disclaimers
        </h2>
        <p className="text-[var(--text-secondary)]">
          PulseRoom is provided on an &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo; basis using cloud hosting and database
          infrastructure. Temporary downtime, free-tier database pausing during
          inactive breaks, or network interruptions may occasionally occur. To
          the maximum extent permitted by law, the operators are not liable for
          any indirect loss of notes, scores, or service interruptions.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">6. Changes &amp; Contact</h2>
        <p className="text-[var(--text-secondary)]">
          These terms may be updated as features evolve, with the latest date
          reflected at the top of this page. Questions may be directed to the
          administrator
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
