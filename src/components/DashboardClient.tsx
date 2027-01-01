'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { isStaffRole } from '@/lib/roles';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LegalFooter } from '@/components/LegalFooter';
import type { Profile } from '@/types/database';
import {
  ArrowRight,
  Compass,
  KeyRound,
  LogOut,
  Radio,
  Shield,
  Sparkles,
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
  live_count?: number;
  course_count?: number;
  total_points: number;
  is_open_nep?: boolean;
}

export interface OpenNepClassroomCard {
  id: string;
  title: string;
  description: string;
  is_live: boolean;
  live_lecture_title: string | null;
  course_count: number;
}

interface DashboardClientProps {
  profile: Profile;
  classrooms: EnrolledClassroomCard[];
  openNepClassrooms?: OpenNepClassroomCard[];
  appName?: string;
  tagline?: string;
}

export function DashboardClient({
  profile,
  classrooms,
  openNepClassrooms = [],
  appName = 'PulseRoom',
  tagline = 'Live Interactive Classroom',
}: DashboardClientProps) {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joiningOpenId, setJoiningOpenId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [showFacultyInvite, setShowFacultyInvite] = useState(false);
  const [facultyCode, setFacultyCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const staff = isStaffRole(profile.role);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`student-home:${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lectures' },
        () => {
          router.refresh();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'classrooms' },
        () => {
          router.refresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'classroom_members',
          filter: `user_id=eq.${profile.id}`,
        },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile.id, router]);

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

  const handleJoinOpenNep = async (classroomId: string) => {
    setJoiningOpenId(classroomId);
    setJoinError(null);
    try {
      const res = await fetch('/api/classrooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openClassroomId: classroomId }),
      });
      const data = (await res.json()) as {
        classroomId?: string;
        error?: string;
      };
      if (!res.ok || !data.classroomId) {
        setJoinError(data.error ?? 'Could not join open classroom.');
        setJoiningOpenId(null);
        return;
      }
      router.push(`/classroom/${data.classroomId}`);
    } catch {
      setJoinError('Network error joining open classroom.');
      setJoiningOpenId(null);
    }
  };

  const handleRedeemFacultyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facultyCode.trim()) return;
    setRedeeming(true);
    setInviteMsg(null);
    try {
      const res = await fetch('/api/faculty/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: facultyCode.trim().toUpperCase() }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setInviteMsg(data.error ?? 'Could not redeem invite code.');
        setRedeeming(false);
        return;
      }
      router.push('/admin');
      router.refresh();
    } catch {
      setInviteMsg('Network error redeeming invite code.');
      setRedeeming(false);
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
          {staff && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-[#0F172A] transition hover:opacity-90"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {profile.role === 'admin' ? 'Admin Studio' : 'Faculty Studio'}
              </span>
              <span className="sm:hidden">Studio</span>
            </Link>
          )}
          <ThemeToggle />
          <div className="hidden md:flex flex-col text-right leading-tight">
            <span className="text-xs font-semibold text-white">
              {profile.full_name || profile.email}
            </span>
            {(profile.roll_number || profile.background_stream) && (
              <span className="text-[11px] text-slate-300">
                {[profile.roll_number, profile.background_stream]
                  .filter(Boolean)
                  .join(' · ')}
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
          <div className="md:col-span-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-[#FACC15]">
                {staff ? 'Faculty & Student Portal' : 'Student Portal'}
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
                Welcome, {profile.full_name || 'Learner'}
              </h1>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                {[
                  profile.roll_number ? `ID: ${profile.roll_number}` : '',
                  profile.background_stream
                    ? `Stream: ${profile.background_stream}`
                    : '',
                  profile.email,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            {staff ? (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    {profile.role === 'admin'
                      ? 'Super Admin Studio Access'
                      : 'Faculty Studio Access Enabled'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Create your courses inside cohort classrooms, animate slides, go live, and view peer lectures read-only.
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90"
                >
                  Open Studio
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                {!showFacultyInvite ? (
                  <button
                    type="button"
                    onClick={() => setShowFacultyInvite(true)}
                    className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
                  >
                    Teaching a course? Redeem a Faculty Invite Code
                  </button>
                ) : (
                  <form
                    onSubmit={handleRedeemFacultyCode}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={facultyCode}
                      onChange={(e) => setFacultyCode(e.target.value.toUpperCase())}
                      placeholder="FAC-XXXXXX"
                      className="flex-1 min-w-[150px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 font-mono text-xs uppercase focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                    <button
                      type="submit"
                      disabled={redeeming || !facultyCode.trim()}
                      className="rounded-xl bg-[var(--primary-btn)] px-3 py-1.5 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer disabled:opacity-50"
                    >
                      {redeeming ? 'Verifying...' : 'Unlock Studio'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFacultyInvite(false);
                        setInviteMsg(null);
                      }}
                      className="text-xs text-[var(--text-secondary)] px-2 cursor-pointer"
                    >
                      Cancel
                    </button>
                    {inviteMsg && (
                      <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                        {inviteMsg}
                      </p>
                    )}
                  </form>
                )}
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
                Join Cohort Classroom
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Enter a cohort Join Code (e.g., Second Year, Major) or join an Open NEP lecture below.
              </p>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="e.g. SY2027"
                className="mt-4 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.22em] uppercase text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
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
              {joining ? 'Joining...' : 'Join with Code'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* Enrolled Cohort Classrooms */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-[#F59E0B] dark:text-[#FACC15]" />
              My Cohort Classrooms
            </h2>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {classrooms.length} classroom{classrooms.length === 1 ? '' : 's'}
            </span>
          </div>

          {classrooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center">
              <p className="text-base font-semibold">No enrolled classrooms yet</p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Enter your cohort Join Code above or join an Open NEP classroom below in one tap.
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
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                          {c.join_code}
                        </span>
                        {c.is_open_nep && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            Open NEP
                          </span>
                        )}
                      </div>
                      {c.is_live ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <Radio className="h-3 w-3 animate-pulse" />
                          ONLINE · LIVE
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
                    {c.live_lecture_title && (
                      <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 truncate">
                        Active: {c.live_lecture_title}
                        {(c.live_count ?? 1) > 1
                          ? ` (+${(c.live_count ?? 1) - 1} more)`
                          : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-[#FACC15]">
                      <Trophy className="h-3.5 w-3.5" />
                      {c.total_points} pts
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                      Enter
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Open NEP Catalog (Open for Everyone) */}
        {openNepClassrooms.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
                <Compass className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                Open NEP Classrooms (All Backgrounds Welcome)
              </h2>
              <span className="text-xs text-[var(--text-secondary)]">
                1-tap open enrollment · No join code required
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {openNepClassrooms.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <Sparkles className="h-3 w-3" />
                        Open NEP
                      </span>
                      {c.is_live && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                          <Radio className="h-3 w-3 animate-pulse" />
                          LIVE NOW
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-base font-bold">{c.title}</h3>
                    {c.description && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                        {c.description}
                      </p>
                    )}
                    {c.live_lecture_title && (
                      <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 truncate">
                        Live: {c.live_lecture_title}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={joiningOpenId === c.id}
                    onClick={() => void handleJoinOpenNep(c.id)}
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer disabled:opacity-50"
                  >
                    {joiningOpenId === c.id ? 'Enrolling...' : '1-Tap Join Lecture'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <LegalFooter appName={appName} tagline={tagline} />
    </div>
  );
}
