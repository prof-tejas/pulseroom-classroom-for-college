'use client';

import Link from 'next/link';
import { ShieldAlert, ArrowLeft, WifiOff } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export function RemovedScreen({
  mode,
  classroomTitle,
  onReconnect,
}: {
  mode: 'blocked' | 'kicked';
  classroomTitle?: string;
  onReconnect?: () => void;
}) {
  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="h-14 bg-[var(--topbar)] text-[var(--topbar-text)] px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F59E0B] text-[#0F172A] font-extrabold text-sm">
            P
          </span>
          <span className="font-semibold tracking-tight">
            {classroomTitle || 'PulseRoom'}
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-7 text-center shadow-sm space-y-4">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
            {mode === 'blocked' ? (
              <ShieldAlert className="h-7 w-7" />
            ) : (
              <WifiOff className="h-7 w-7" />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight">
            {mode === 'blocked'
              ? 'You have been removed from this classroom'
              : 'Disconnected from live session'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {mode === 'blocked'
              ? 'Your instructor has blocked access to this classroom. You can return to this classroom automatically if your instructor unblocks you.'
              : 'The instructor disconnected your active live session. You may return to your dashboard or reconnect.'}
          </p>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:border-[#F59E0B]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
            {mode === 'kicked' && onReconnect && (
              <button
                type="button"
                onClick={onReconnect}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-sm font-semibold text-[var(--primary-btn-text)] cursor-pointer"
              >
                Reconnect
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
