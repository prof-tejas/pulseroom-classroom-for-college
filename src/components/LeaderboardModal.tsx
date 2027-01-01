'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  CheckCircle2,
  Flame,
  Loader2,
  RefreshCw,
  Search,
  Trophy,
  UserX,
  X,
} from 'lucide-react';
import type { Course, LeaderboardRow } from '@/types/database';

export type LeaderboardScope = 'overall' | 'course' | 'lecture';
export type LeaderboardSortKey = 'roll' | 'name' | 'score' | 'lectures';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  classroomId: string;
  classroomTitle: string;
  scope: LeaderboardScope;
  onScopeChange: (scope: LeaderboardScope) => void;
  lectureId: string | null;
  lectureTitle?: string | null;
  courseId?: string | null;
  courseTitle?: string | null;
  courses?: Course[];
  onCourseChange?: (courseId: string | null) => void;
  isAdmin?: boolean;
  onlineUserIds?: Set<string>;
  refreshKey?: number;
  onKick?: (userId: string) => Promise<void>;
  onBlock?: (userId: string) => Promise<void>;
  onUnblock?: (userId: string) => Promise<void>;
}

export function LeaderboardModal({
  open,
  onClose,
  classroomId,
  classroomTitle,
  scope,
  onScopeChange,
  lectureId,
  lectureTitle,
  courseId,
  courseTitle,
  courses = [],
  onCourseChange,
  isAdmin = false,
  onlineUserIds,
  refreshKey = 0,
  onKick,
  onBlock,
  onUnblock,
}: LeaderboardModalProps) {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [totalLectures, setTotalLectures] = useState(0);
  const [totalCourseLectures, setTotalCourseLectures] = useState(0);
  const [resolvedLectureTitle, setResolvedLectureTitle] = useState<string | null>(
    lectureTitle ?? null
  );
  const [resolvedCourseTitle, setResolvedCourseTitle] = useState<string | null>(
    courseTitle ?? null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<LeaderboardSortKey>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (lectureId) params.set('lectureId', lectureId);
    if (courseId) params.set('courseId', courseId);
    const str = params.toString();
    return str ? `?${str}` : '';
  }, [lectureId, courseId]);

  const fetchLeaderboard = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/classrooms/${classroomId}/leaderboard${buildQueryString()}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        rows?: LeaderboardRow[];
        totalLectures?: number;
        totalCourseLectures?: number;
        lectureTitle?: string | null;
        courseTitle?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Could not load leaderboard.');
        return;
      }
      setRows(data.rows ?? []);
      setTotalLectures(data.totalLectures ?? 0);
      setTotalCourseLectures(data.totalCourseLectures ?? 0);
      setResolvedLectureTitle(data.lectureTitle ?? lectureTitle ?? null);
      setResolvedCourseTitle(data.courseTitle ?? courseTitle ?? null);
    } catch {
      setError('Network error while loading leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [open, classroomId, buildQueryString, lectureTitle, courseTitle]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(
      `/api/classrooms/${classroomId}/leaderboard${buildQueryString()}`,
      { cache: 'no-store' }
    )
      .then(async (res) => {
        const data = (await res.json()) as {
          rows?: LeaderboardRow[];
          totalLectures?: number;
          totalCourseLectures?: number;
          lectureTitle?: string | null;
          courseTitle?: string | null;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? 'Could not load leaderboard.');
          return;
        }
        setError(null);
        setRows(data.rows ?? []);
        setTotalLectures(data.totalLectures ?? 0);
        setTotalCourseLectures(data.totalCourseLectures ?? 0);
        setResolvedLectureTitle(data.lectureTitle ?? lectureTitle ?? null);
        setResolvedCourseTitle(data.courseTitle ?? courseTitle ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading leaderboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, classroomId, scope, lectureId, courseId, lectureTitle, courseTitle, refreshKey, buildQueryString]);

  const handleSortClick = (key: LeaderboardSortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir(key === 'score' || key === 'lectures' ? 'desc' : 'asc');
    }
  };

  const getScopePoints = useCallback(
    (row: LeaderboardRow) => {
      if (scope === 'lecture') return row.lecturePoints;
      if (scope === 'course') return row.coursePoints ?? row.totalPoints;
      return row.totalPoints;
    },
    [scope]
  );

  const rankMap = useMemo(() => {
    const scored = [...rows].sort((a, b) => {
      const sa = getScopePoints(a);
      const sb = getScopePoints(b);
      if (sb !== sa) return sb - sa;
      return b.lecturesAttended - a.lecturesAttended;
    });
    const map = new Map<string, number>();
    let currentRank = 1;
    scored.forEach((row, idx) => {
      if (idx > 0) {
        const prevScore = getScopePoints(scored[idx - 1]);
        const currScore = getScopePoints(row);
        if (currScore < prevScore) currentRank = idx + 1;
      }
      map.set(row.userId, currentRank);
    });
    return map;
  }, [rows, getScopePoints]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            r.fullName.toLowerCase().includes(q) ||
            r.rollNumber.toLowerCase().includes(q) ||
            (r.backgroundStream ?? '').toLowerCase().includes(q) ||
            (r.email ?? '').toLowerCase().includes(q)
        )
      : rows;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'roll') {
        return (
          a.rollNumber.localeCompare(b.rollNumber, undefined, {
            numeric: true,
            sensitivity: 'base',
          }) * dir
        );
      }
      if (sortBy === 'name') {
        return (
          a.fullName.localeCompare(b.fullName, undefined, {
            sensitivity: 'base',
          }) * dir
        );
      }
      if (sortBy === 'lectures') {
        const la =
          scope === 'course'
            ? (a.courseLecturesAttended ?? a.lecturesAttended)
            : a.lecturesAttended;
        const lb =
          scope === 'course'
            ? (b.courseLecturesAttended ?? b.lecturesAttended)
            : b.lecturesAttended;
        if (la !== lb) return (la - lb) * dir;
        return (getScopePoints(a) - getScopePoints(b)) * dir;
      }
      const sa = getScopePoints(a);
      const sb = getScopePoints(b);
      if (sa !== sb) return (sa - sb) * dir;
      return (a.lecturesAttended - b.lecturesAttended) * dir;
    });
  }, [rows, searchQuery, sortBy, sortDir, scope, getScopePoints]);

  const runModeration = async (
    userId: string,
    fn?: (id: string) => Promise<void>,
    refreshAfter = true
  ) => {
    if (!fn) return;
    setBusyUserId(userId);
    try {
      await fn(userId);
      if (refreshAfter) {
        await fetchLeaderboard();
      }
    } finally {
      setBusyUserId(null);
    }
  };

  if (!open) return null;

  const sortOptions: Array<{ key: LeaderboardSortKey; label: string }> = [
    { key: 'score', label: 'Score' },
    { key: 'lectures', label: 'Lectures Attended' },
    { key: 'roll', label: 'Roll No.' },
    { key: 'name', label: 'Student Name' },
  ];

  const SortIcon = sortDir === 'asc' ? ArrowUp : ArrowDown;
  const activeDenom = scope === 'course' ? totalCourseLectures : totalLectures;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] text-[#0F172A] dark:text-black">
              <Trophy className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold tracking-tight truncate">
                {scope === 'lecture'
                  ? `Lecture Leaderboard${resolvedLectureTitle ? ` · ${resolvedLectureTitle}` : ''}`
                  : scope === 'course'
                    ? `Course Leaderboard${resolvedCourseTitle ? ` · ${resolvedCourseTitle}` : ''}`
                    : `Overall Cohort · ${classroomTitle}`}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {rows.length} student{rows.length === 1 ? '' : 's'} · {activeDenom} lecture
                {activeDenom === 1 ? '' : 's'}
                {scope === 'course' && ' · Course-isolated score'}
                {scope === 'lecture' && ' · Score earned in this lecture'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLeaderboard()}
              disabled={loading}
              title="Refresh leaderboard"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls: 3-Scope Switcher + Course Switch + Search + Sort */}
        <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]/40 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1">
                <button
                  type="button"
                  onClick={() => onScopeChange('overall')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    scope === 'overall'
                      ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Overall Cohort
                </button>
                {(courseId || courses.length > 0) && (
                  <button
                    type="button"
                    onClick={() => onScopeChange('course')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      scope === 'course'
                        ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Course Score
                  </button>
                )}
                <button
                  type="button"
                  disabled={!lectureId}
                  onClick={() => onScopeChange('lecture')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 cursor-pointer ${
                    scope === 'lecture'
                      ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  This Lecture
                </button>
              </div>

              {scope === 'course' && courses.length > 1 && onCourseChange && (
                <select
                  value={courseId ?? ''}
                  onChange={(e) => onCourseChange(e.target.value || null)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-bold"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search roll no., name, stream..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mr-1">
              Sort by:
            </span>
            {sortOptions.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleSortClick(opt.key)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black'
                      : 'border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <SortIcon className="h-3 w-3" />}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[#F59E0B] cursor-pointer"
            >
              <SortIcon className="h-3 w-3" />
              {sortDir === 'asc' ? 'Ascending' : 'Descending'}
            </button>
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {error ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-6 text-center text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
              {error}
            </div>
          ) : loading && rows.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-secondary)]">
              <Loader2 className="h-5 w-5 animate-spin text-[#F59E0B]" />
              Loading leaderboard...
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-10 text-center text-sm text-[var(--text-secondary)]">
              {rows.length === 0
                ? 'No students enrolled in this classroom yet.'
                : 'No students match your search.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-[var(--surface-muted)] text-left text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-3 py-2.5 border-b border-[var(--border-subtle)] w-14">
                      Rank
                    </th>
                    <th className="px-3 py-2.5 border-b border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => handleSortClick('roll')}
                        className="inline-flex items-center gap-1 font-bold hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Roll No.
                        {sortBy === 'roll' && <SortIcon className="h-3 w-3" />}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 border-b border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => handleSortClick('name')}
                        className="inline-flex items-center gap-1 font-bold hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Student Name
                        {sortBy === 'name' && <SortIcon className="h-3 w-3" />}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 border-b border-[var(--border-subtle)] text-center">
                      <button
                        type="button"
                        onClick={() => handleSortClick('lectures')}
                        className="inline-flex items-center gap-1 font-bold hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Lectures
                        {sortBy === 'lectures' && <SortIcon className="h-3 w-3" />}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 border-b border-[var(--border-subtle)] text-right">
                      <button
                        type="button"
                        onClick={() => handleSortClick('score')}
                        className="inline-flex items-center gap-1 font-bold hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {scope === 'lecture'
                          ? 'Lecture Pts'
                          : scope === 'course'
                            ? 'Course Pts'
                            : 'Cohort Pts'}
                        {sortBy === 'score' && <SortIcon className="h-3 w-3" />}
                      </button>
                    </th>
                    {isAdmin && (
                      <th className="px-3 py-2.5 border-b border-[var(--border-subtle)] text-right">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {visibleRows.map((row) => {
                    const rank = rankMap.get(row.userId) ?? 0;
                    const displayScore = getScopePoints(row);
                    const displayAttended =
                      scope === 'course'
                        ? (row.courseLecturesAttended ?? row.lecturesAttended)
                        : row.lecturesAttended;
                    const isOnline = Boolean(onlineUserIds?.has(row.userId));
                    const isBusy = busyUserId === row.userId;

                    const rankBadgeClass =
                      rank === 1
                        ? 'bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black'
                        : rank === 2
                          ? 'bg-slate-300 text-slate-900 dark:bg-zinc-300 dark:text-black'
                          : rank === 3
                            ? 'bg-amber-700/20 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200'
                            : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]';

                    return (
                      <tr
                        key={row.userId}
                        className={`transition ${
                          row.isCurrentUser
                            ? 'bg-[#F59E0B]/10 dark:bg-[#FACC15]/10'
                            : row.isBlocked
                              ? 'bg-rose-50/40 dark:bg-rose-950/15 opacity-75'
                              : 'bg-[var(--surface)] hover:bg-[var(--surface-muted)]/40'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums ${rankBadgeClass}`}
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs font-semibold">
                          {row.rollNumber}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2 min-w-0">
                            {isAdmin && (
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  row.isBlocked
                                    ? 'bg-rose-500'
                                    : isOnline
                                      ? 'bg-emerald-500 ring-2 ring-emerald-500/25'
                                      : 'bg-slate-400'
                                }`}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold truncate">
                                  {row.fullName}
                                </span>
                                {(row.currentStreak ?? 0) >= 2 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                                    <Flame className="h-3 w-3" />
                                    {row.currentStreak}x
                                  </span>
                                )}
                                {row.isCurrentUser && (
                                  <span className="rounded bg-[#F59E0B]/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-[#FACC15]">
                                    You
                                  </span>
                                )}
                                {row.isBlocked && (
                                  <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                    Blocked
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                                {[
                                  row.backgroundStream || null,
                                  isAdmin && row.email ? row.email : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums">
                          <div className="inline-flex flex-col items-center">
                            <span className="font-bold">
                              {displayAttended}
                              {activeDenom > 0 && (
                                <span className="text-[var(--text-secondary)] font-normal text-xs">
                                  {' '}
                                  / {activeDenom}
                                </span>
                              )}
                            </span>
                            {scope === 'lecture' && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  row.attendedCurrentLecture
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-[var(--text-secondary)]'
                                }`}
                              >
                                {row.attendedCurrentLecture
                                  ? `${row.currentLectureAnswered} answered`
                                  : 'Absent'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          <div className="inline-flex flex-col items-end">
                            <span className="font-extrabold text-amber-700 dark:text-[#FACC15]">
                              {displayScore} pts
                            </span>
                            {scope !== 'overall' && (
                              <span className="text-[10px] text-[var(--text-secondary)]">
                                Cohort: {row.totalPoints} pts
                              </span>
                            )}
                          </div>
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {row.isBlocked ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runModeration(row.userId, onUnblock)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Unblock
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void runModeration(row.userId, onKick, false)
                                    }
                                    title="Kick from live session"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] font-semibold hover:border-amber-500 disabled:opacity-50 cursor-pointer"
                                  >
                                    <UserX className="h-3.5 w-3.5" />
                                    Kick
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void runModeration(row.userId, onBlock)
                                    }
                                    title="Kick & block until unblocked"
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    Block
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
