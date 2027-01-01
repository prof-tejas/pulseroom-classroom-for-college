'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_NEP_STREAMS } from '@/lib/settings';
import { AlertCircle, ArrowRight, Compass, LogOut, UserCheck } from 'lucide-react';

interface OnboardingFormProps {
  email: string;
  initialName: string;
  initialRollNumber: string;
  initialStream?: string;
  streamOptions?: string[];
}

export function OnboardingForm({
  email,
  initialName,
  initialRollNumber,
  initialStream = '',
  streamOptions = DEFAULT_NEP_STREAMS,
}: OnboardingFormProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialName);
  const [rollNumber, setRollNumber] = useState(initialRollNumber);
  const [backgroundStream, setBackgroundStream] = useState(
    initialStream || streamOptions[0] || 'Engineering / Tech'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Please enter your Full Name.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/profile/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          roll_number: rollNumber.trim() || 'NEP-OPEN',
          background_stream: backgroundStream.trim() || 'General',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Failed to save profile.');
        setSaving(false);
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Network error saving profile.');
      setSaving(false);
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
      <header className="h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] font-extrabold text-sm">
            P
          </span>
          <span className="font-semibold tracking-tight">PulseRoom</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-8 shadow-sm space-y-5"
        >
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FACC15]">
              <UserCheck className="h-3.5 w-3.5" />
              Open NEP Student Onboarding
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">
              Welcome to Multidisciplinary Classrooms
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Signed in as <span className="font-medium text-[var(--text-primary)]">{email}</span>. Pick your background stream so live examples and study guides adapt cleanly for everyone.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="fullName"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5"
              >
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
                <Compass className="h-3.5 w-3.5 text-[#F59E0B] dark:text-[#FACC15]" />
                Your Background Stream (NEP)
              </label>
              <div className="flex flex-wrap gap-2">
                {streamOptions.map((stream) => {
                  const active = backgroundStream === stream;
                  return (
                    <button
                      key={stream}
                      type="button"
                      onClick={() => setBackgroundStream(stream)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)] shadow-xs'
                          : 'border border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[#F59E0B]'
                      }`}
                    >
                      {stream}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="rollNumber"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5"
              >
                Roll Number / College ID <span className="lowercase font-normal">(optional for Open NEP visitors)</span>
              </label>
              <input
                id="rollNumber"
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 24EE042 or leave blank for NEP-OPEN"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-3 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Enter Classrooms'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </main>
    </div>
  );
}
