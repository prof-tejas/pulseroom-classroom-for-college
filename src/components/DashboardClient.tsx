'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LegalFooter } from '@/components/LegalFooter';
import type { Profile } from '@/types/database';
import {
  ArrowRight,
  KeyRound,
  LogOut,
  Radio,
  Shield,
  Trophy,
  AlertCircle,
  BookOpen,
} from 'lucide-react';

export interface EnrolledClassroomCard {
  id: string;
  title: string;
  description: string;
  join_code: string;
  is_live: boolean;
  live_lecture_title: string | null;
  total_points: number;
}

interface DashboardClientProps {
  profile: Profile;
  classrooms: EnrolledClassroomCard[];
  appName?: string;
  tagline?: string;
}

export function DashboardClient({
  profile,
  classrooms,
  appName = 'PulseRoom',
  tagline = 'Live Interactive Classroom',
}: DashboardClientProps) {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;

    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch('/api/classrooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: code }),
      });
      const data = (await res.json()) as {
        classroomId?: string;
        error?: string;
      };
      if (!res.ok || !data.classroomId) {
        setJoinError(data.error ?? 'Could not join classroom.');
        setJoining(false);
        return;
      }
      router.push(`/classroom/${data.classroomId}`);
    } catch {
      setJoinError('Network error while joining classroom.');
      setJoining(false);
    }
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] font-extrabold text-sm">
            {appName.charAt(0).toUpperCase() || 'P'}
          </span>
          <span className="font-semibold tracking-tight truncate">
            {appName}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {profile.role === 'admin' && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-[#0F172A] transition hover:opacity-90"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin Studio</span>
              <span className="sm:hidden">Admin</span>
            </Link>
          )}
          <ThemeToggle />
          <div className="hidden md:flex flex-col text-right leading-tight">
            <span className="text-xs font-semibold text-white">
              {profile.full_name || profile.email}
            </span>
            {profile.roll_number && (
              <span className="text-[11px] text-slate-300">
                {profile.roll_number}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-xs font-medium text-white transition hover:bg-white/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8 space-y-8">
        {/* Welcome + Join Code */}
        <section className="grid gap-6 md:grid-cols-5 items-stretch">
          <div className="md:col-span-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-[#FACC15]">
                Student Portal
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
                Welcome, {profile.full_name || 'Student'}
              </h1>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                {profile.roll_number
                  ? `Roll No: ${profile.roll_number} · `
                  : ''}
                {profile.email}
              </p>
            </div>
            {profile.role === 'admin' && (
              <div className="mt-5 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Instructor Access Enabled</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Create classrooms, launch live lectures, edit blocks, or load the EFW demo.
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90"
                >
                  Open /admin
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          <form
            onSubmit={handleJoin}
            className="md:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <KeyRound className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                Join a Classroom
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Enter the 6-character code shared by your instructor.
              </p>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={10}
                placeholder="e.g. EFW204"
                className="mt-4 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.25em] uppercase text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              {joinError && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{joinError}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={joining || !joinCode.trim()}
              className="mt-4 min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {joining ? 'Joining...' : 'Join Classroom'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* Enrolled Classrooms */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-[#F59E0B] dark:text-[#FACC15]" />
              My Enrolled Classrooms
            </h2>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {classrooms.length} classroom{classrooms.length === 1 ? '' : 's'}
            </span>
          </div>

          {classrooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center">
              <p className="text-base font-semibold">No classrooms yet</p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Ask your instructor for a 6-character Join Code and enter it above to start.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {classrooms.map((c) => (
                <Link
                  key={c.id}
                  href={`/classroom/${c.id}`}
                  className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-sm transition hover:border-[#F59E0B] hover:shadow-md flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                        {c.join_code}
                      </span>
                      {c.is_live ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <Radio className="h-3 w-3 animate-pulse" />
                          LIVE NOW
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                          Offline
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-lg font-bold tracking-tight group-hover:text-amber-700 dark:group-hover:text-[#FACC15] transition">
                      {c.title}
                    </h3>
                    {c.description && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                        {c.description}
                      </p>
                    )}
                    {c.is_live && c.live_lecture_title && (
                      <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 truncate">
                        Session: {c.live_lecture_title}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B] px-2.5 py-0.5 text-xs font-bold text-[#0F172A] dark:bg-[#FACC15]">
                      <Trophy className="h-3 w-3" />
                      {c.total_points} pts
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)]">
                      Enter
                      <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <LegalFooter maxWidthClass="max-w-5xl" appName={appName} tagline={tagline} />
    </div>
  );
}
