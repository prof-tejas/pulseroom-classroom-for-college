'use client';

import React from 'react';
import {
  Ban,
  CheckCircle2,
  Trophy,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { Profile } from '@/types/database';

export interface RosterStudentRow {
  userId: string;
  profile: Profile | null;
  isBlocked: boolean;
  isOnline: boolean;
  totalPoints: number;
}

interface AdminRosterDrawerProps {
  open: boolean;
  onClose: () => void;
  students: RosterStudentRow[];
  onKick: (userId: string) => Promise<void>;
  onBlock: (userId: string) => Promise<void>;
  onUnblock: (userId: string) => Promise<void>;
}

export function AdminRosterDrawer({
  open,
  onClose,
  students,
  onKick,
  onBlock,
  onUnblock,
}: AdminRosterDrawerProps) {
  if (!open) return null;

  const onlineCount = students.filter((s) => s.isOnline && !s.isBlocked).length;
  const blockedList = students.filter((s) => s.isBlocked);
  const activeList = students.filter((s) => !s.isBlocked);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md bg-[var(--surface)] text-[var(--text-primary)] border-l border-[var(--border-subtle)] flex flex-col h-full shadow-2xl">
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
              Live Classroom Roster
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {onlineCount} online · {activeList.length} enrolled · {blockedList.length} blocked
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--surface-muted)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Active Students */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Active Students ({activeList.length})
            </h3>
            {activeList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                No students enrolled yet. Share the Join Code to invite students.
              </p>
            ) : (
              activeList.map((s) => (
                <div
                  key={s.userId}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                          s.isOnline
                            ? 'bg-emerald-500 ring-2 ring-emerald-500/30'
                            : 'bg-slate-400'
                        }`}
                        title={s.isOnline ? 'Online' : 'Offline'}
                      />
                      <span className="text-sm font-bold truncate">
                        {s.profile?.full_name || s.profile?.email || 'Student'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pl-4">
                      <span className="font-mono">
                        {s.profile?.roll_number || 'No Roll No.'}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-[#FACC15]">
                        <Trophy className="h-3 w-3" />
                        {s.totalPoints} pts
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onKick(s.userId)}
                      title="Kick from live session"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-semibold hover:border-amber-500 cursor-pointer"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      Kick
                    </button>
                    <button
                      type="button"
                      onClick={() => void onBlock(s.userId)}
                      title="Kick & permanently block until unblocked"
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Block
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Blocked Students */}
          {blockedList.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Blocked Students ({blockedList.length})
              </h3>
              {blockedList.map((s) => (
                <div
                  key={s.userId}
                  className="rounded-xl border border-rose-300/60 bg-rose-50/60 dark:border-rose-800/50 dark:bg-rose-950/20 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">
                      {s.profile?.full_name || s.profile?.email}
                    </p>
                    <p className="text-xs font-mono text-[var(--text-secondary)]">
                      {s.profile?.roll_number || '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onUnblock(s.userId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
