'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Users,
  LogOut,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AdminSiteSettingsModal } from '@/components/AdminSiteSettingsModal';
import type { AppSettings, Profile } from '@/types/database';

export interface AdminClassroomSummary {
  id: string;
  title: string;
  description: string;
  join_code: string;
  member_count: number;
  lecture_count: number;
  is_live: boolean;
}

interface AdminDashboardClientProps {
  profile: Profile;
  initialClassrooms: AdminClassroomSummary[];
  initialSiteSettings: AppSettings;
}

export function AdminDashboardClient({
  profile,
  initialClassrooms,
  initialSiteSettings,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [classrooms, setClassrooms] =
    useState<AdminClassroomSummary[]>(initialClassrooms);
  const [siteSettings, setSiteSettings] =
    useState<AppSettings>(initialSiteSettings);
  const [siteSettingsOpen, setSiteSettingsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/classrooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description }),
      });
      const data = (await res.json()) as {
        classroom?: { id: string; title: string; description: string; join_code: string };
        error?: string;
      };
      if (!res.ok || !data.classroom) {
        setError(data.error ?? 'Failed to create classroom');
        return;
      }
      setClassrooms((prev) => [
        {
          id: data.classroom!.id,
          title: data.classroom!.title,
          description: data.classroom!.description,
          join_code: data.classroom!.join_code,
          member_count: 0,
          lecture_count: 0,
          is_live: false,
        },
        ...prev,
      ]);
      setTitle('');
      setDescription('');
    } finally {
      setCreating(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seed-demo', { method: 'POST' });
      const data = (await res.json()) as {
        classroom?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.classroom) {
        setError(data.error ?? 'Failed to load EFW demo classroom.');
        setSeeding(false);
        return;
      }
      router.push(`/admin/classroom/${data.classroom.id}`);
    } catch {
      setError('Network error while seeding demo.');
      setSeeding(false);
    }
  };

  const handleRegenerateCode = async (id: string) => {
    const res = await fetch('/api/admin/classrooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, regenerateJoinCode: true }),
    });
    const data = (await res.json()) as {
      classroom?: { join_code: string };
    };
    if (res.ok && data.classroom) {
      setClassrooms((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, join_code: data.classroom!.join_code } : c
        )
      );
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete classroom "${name}" and all its lectures?`)) {
      return;
    }
    const res = await fetch(`/api/admin/classrooms?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setClassrooms((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard failures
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
            {siteSettings.appName.charAt(0).toUpperCase() || 'P'}
          </span>
          <span className="font-semibold tracking-tight truncate">
            {siteSettings.appName} · Instructor Studio
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setSiteSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-[#F59E0B]/25 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Site Settings</span>
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Student Home</span>
          </Link>
          <ThemeToggle />
          <span className="hidden md:inline text-xs text-slate-200">
            {profile.full_name || profile.email}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 py-8 space-y-8">
        {/* Hero + Quick Demo Seed */}
        <section className="grid gap-6 lg:grid-cols-5 items-stretch">
          <form
            onSubmit={handleCreate}
            className="lg:col-span-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FACC15]">
              <Shield className="h-4 w-4" />
              Admin Classroom Manager
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Create a New Classroom
            </h1>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Classroom title (e.g. Database Management)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description (optional)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {error && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creating || !title.trim()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-sm font-semibold text-[var(--primary-btn-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create Classroom'}
            </button>
          </form>

          {/* Demo Seed Card */}
          <div className="lg:col-span-2 rounded-2xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 dark:border-[#FACC15]/40 dark:bg-[#FACC15]/10 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-3 py-0.5 text-[11px] font-bold text-[#0F172A]">
                <Sparkles className="h-3.5 w-3.5" />
                Instant Test Environment
              </span>
              <h2 className="text-xl font-bold tracking-tight">
                Load Demo Classroom (EFW)
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Seeds <strong>EFW (Electromagnetic Field &amp; Waves)</strong> with Content/KaTeX slides, SCQ, MCQ, T/F, NAT Word Cloud (Coulomb&apos;s Law vs Ampere&apos;s Law), Drag-and-Drop matching, Fill-in-Blank, a 3D Dipole embed, and Library resources.
              </p>
            </div>

            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-4 py-2.5 text-sm font-bold text-[var(--primary-btn-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              {seeding ? 'Loading EFW Demo...' : 'Load Demo Classroom'}
            </button>
          </div>
        </section>

        {/* Classroom Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight">
              Your Classrooms ({classrooms.length})
            </h2>
          </div>

          {classrooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              Create your first classroom above or click <strong>Load Demo Classroom</strong> to test everything right away.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {classrooms.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-xs font-bold tracking-wider">
                          {c.join_code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(c.id, c.join_code)}
                          title="Copy join code"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-[11px] font-medium hover:border-[#F59E0B] cursor-pointer"
                        >
                          {copiedId === c.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRegenerateCode(c.id)}
                          title="Regenerate join code"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:border-[#F59E0B] cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                      </div>

                      {c.is_live ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <Radio className="h-3 w-3 animate-pulse" />
                          LIVE
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                          Offline
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold tracking-tight">{c.title}</h3>
                    {c.description && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {c.description}
                      </p>
                    )}

                    <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)] pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {c.member_count} student{c.member_count === 1 ? '' : 's'}
                      </span>
                      <span>
                        {c.lecture_count} lecture{c.lecture_count === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/admin/export?classroomId=${c.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-semibold hover:border-[#F59E0B]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </a>
                      <Link
                        href={`/classroom/${c.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-semibold hover:border-[#F59E0B]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Student View
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleDelete(c.id, c.title)}
                        title="Delete classroom"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <Link
                      href={`/admin/classroom/${c.id}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-4 text-xs font-bold text-[var(--primary-btn-text)] hover:opacity-90"
                    >
                      Open Studio
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <AdminSiteSettingsModal
        open={siteSettingsOpen}
        onClose={() => setSiteSettingsOpen(false)}
        initialSettings={siteSettings}
        onSettingsUpdated={(updated) => setSiteSettings(updated)}
      />
    </div>
  );
}
