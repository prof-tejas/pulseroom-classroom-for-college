import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LegalFooter } from '@/components/LegalFooter';
import { ArrowLeft } from 'lucide-react';

interface LegalPageShellProps {
  title: string;
  subtitle: string;
  lastUpdated: string;
  activePage: 'privacy' | 'terms';
  appName?: string;
  tagline?: string;
  children: React.ReactNode;
}

/**
 * Shared layout shell for public legal pages (/privacy and /terms) matching
 * PulseRoom's Warm-Cream Light Mode and Black/White/Yellow Dark Mode.
 */
export function LegalPageShell({
  title,
  subtitle,
  lastUpdated,
  activePage,
  appName = 'PulseRoom',
  tagline = 'Live Interactive Classroom',
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 dark:border-[#2A2A2A] px-4 sm:px-6 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-90">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black font-extrabold text-sm">
            {appName.charAt(0).toUpperCase() || 'P'}
          </span>
          <span className="font-semibold tracking-tight text-base">
            {appName}
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to App
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 sm:px-6 py-8 sm:py-12">
        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-10 shadow-sm space-y-6">
          <header className="border-b border-[var(--border-subtle)] pb-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-0.5 text-xs font-semibold text-amber-800 dark:border-[#FACC15]/50 dark:bg-[#FACC15]/15 dark:text-[#FACC15]">
                PulseRoom Legal
              </span>
              <span className="text-xs text-[var(--text-secondary)]">
                Last updated: {lastUpdated}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {title}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {subtitle}
            </p>
          </header>

          <div className="space-y-6 text-sm leading-relaxed text-[var(--text-primary)]">
            {children}
          </div>
        </article>
      </main>

      <LegalFooter
        activePage={activePage}
        showHomeLink
        maxWidthClass="max-w-3xl"
        appName={appName}
        tagline={tagline}
      />
    </div>
  );
}
