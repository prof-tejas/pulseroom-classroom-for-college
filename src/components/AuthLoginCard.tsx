'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LegalFooter } from '@/components/LegalFooter';
import {
  BookOpen,
  Radio,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';

export function AuthLoginCard({
  authError,
  appName = 'PulseRoom',
  tagline = 'Live Interactive Classroom',
}: {
  authError?: boolean;
  appName?: string;
  tagline?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    authError ? 'Google sign-in could not be completed. Please try again.' : null
  );

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setLoading(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 dark:border-[#2A2A2A] px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black font-extrabold text-sm">
            {appName.charAt(0).toUpperCase() || 'P'}
          </span>
          <span className="font-semibold tracking-tight text-base">
            {appName}
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-4xl grid gap-6 lg:grid-cols-5 items-stretch">
          {/* Left Hero */}
          <div className="lg:col-span-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FACC15]">
                <Radio className="h-3.5 w-3.5" />
                {tagline}
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
                Present, quiz, and learn together in real time.
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Join isolated classrooms with a 6-character code, follow synchronized slides and 3D diagrams, submit live responses for instant points, and keep study cheat-sheets and personal notes in one place.
              </p>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                  Live Quizzes & Word Clouds
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  SCQ, MCQ, True/False, Drag-and-Drop, Fill-in-the-Blank & NAT word clouds.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <BookOpen className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                  Library & Personal Notes
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Cheat sheets, tickable checklists, LaTeX math, and private auto-saving notes.
                </p>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                Zero-Password Access
              </div>
              <h2 className="mt-2 text-2xl font-bold tracking-tight">
                Sign in to continue
              </h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Use your Google account to enter your classrooms or launch the instructor presentation studio.
              </p>

              {error && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="mt-6 w-full min-h-[48px] inline-flex items-center justify-center gap-3 rounded-xl bg-[var(--primary-btn)] px-5 py-3 text-sm font-semibold text-[var(--primary-btn-text)] shadow-sm transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.47 0-.72-.06-1.41-.19-2.03H12z"
                  />
                  <path
                    fill="#4285F4"
                    d="M3.88 14.37A8.99 8.99 0 0 0 12 21c2.43 0 4.47-.8 5.96-2.18l-3.3-2.56c-.91.61-2.08.97-3.41.97-2.62 0-4.84-1.77-5.63-4.15l-3.34 2.59z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.62 13.08A5.42 5.42 0 0 1 5.34 12c0-.38.07-.74.18-1.08L2.18 8.33A8.98 8.98 0 0 0 1 12c0 1.45.35 2.82.97 4.04l3.65-2.96z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 6.77c1.32 0 2.51.45 3.44 1.34l2.58-2.58C16.46 4.09 14.43 3 12 3 8.48 3 5.44 5.02 3.88 7.96l3.34 2.59C7.99 8.17 9.82 6.77 12 6.77z"
                  />
                </svg>
                {loading ? 'Redirecting to Google...' : 'Continue with Google'}
              </button>

              <p className="mt-3 text-center text-[11px] leading-relaxed text-[var(--text-secondary)]">
                By signing in, you agree to our{' '}
                <Link
                  href="/terms"
                  className="font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
                >
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link
                  href="/privacy"
                  className="font-medium text-[var(--text-primary)] underline underline-offset-4 hover:opacity-80"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </div>

            <ul className="mt-6 space-y-2 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                First-time students enter Name & Roll No. once
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Scores, notes & checklists sync across devices
              </li>
            </ul>
          </div>
        </div>
      </main>

      <LegalFooter maxWidthClass="max-w-4xl" appName={appName} tagline={tagline} />
    </div>
  );
}
