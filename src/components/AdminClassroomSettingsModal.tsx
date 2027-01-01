'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { normalizeClassroomSettings } from '@/lib/settings';
import type {
  Classroom,
  ClassroomSettings,
  Lecture,
  LiveConcurrencyMode,
} from '@/types/database';

interface AdminClassroomSettingsModalProps {
  open: boolean;
  onClose: () => void;
  classroom: Classroom;
  lectures: Lecture[];
  canEditCohort?: boolean;
  currentUserId?: string;
  isSuperAdmin?: boolean;
  onClassroomUpdated: (classroom: Classroom) => void;
  onLecturesUpdated: (lectures: Lecture[]) => void;
}

export function AdminClassroomSettingsModal({
  open,
  onClose,
  classroom,
  lectures,
  canEditCohort = true,
  currentUserId,
  isSuperAdmin = false,
  onClassroomUpdated,
  onLecturesUpdated,
}: AdminClassroomSettingsModalProps) {
  const initial = normalizeClassroomSettings(classroom.settings_json);

  const [title, setTitle] = useState(classroom.title);
  const [description, setDescription] = useState(classroom.description);
  const [joinCode, setJoinCode] = useState(classroom.join_code);
  const [libraryTabs, setLibraryTabs] = useState<string[]>(initial.libraryTabs);
  const [newTab, setNewTab] = useState('');
  const [timerPresetsText, setTimerPresetsText] = useState(
    initial.timerPresets.join(', ')
  );
  const [defaultBlockPoints, setDefaultBlockPoints] = useState(
    initial.defaultBlockPoints
  );
  const [showLeaderboardToStudents, setShowLeaderboardToStudents] = useState(
    initial.showLeaderboardToStudents
  );
  const [allowAnonymousLeaderboard, setAllowAnonymousLeaderboard] = useState(
    initial.allowAnonymousLeaderboard
  );
  const [announcementBanner, setAnnouncementBanner] = useState(
    initial.announcementBanner
  );
  const [isOpenNep, setIsOpenNep] = useState(initial.isOpenNep);
  const [liveConcurrencyMode, setLiveConcurrencyMode] =
    useState<LiveConcurrencyMode>(initial.liveConcurrencyMode);
  const [enableStreaks, setEnableStreaks] = useState(initial.enableStreaks);
  const [streakBonusPoints, setStreakBonusPoints] = useState(
    initial.streakBonusPoints
  );
  const [showCourseAndOverallLeaderboard, setShowCourseAndOverallLeaderboard] =
    useState(initial.showCourseAndOverallLeaderboard);

  const [editingLectureId, setEditingLectureId] = useState<string | null>(null);
  const [editingLectureTitle, setEditingLectureTitle] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const inputCls =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCohort) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    const parsedTimers = timerPresetsText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 180);

    const settingsPayload: ClassroomSettings = {
      libraryTabs: libraryTabs.map((t) => t.trim()).filter(Boolean),
      timerPresets: parsedTimers.length > 0 ? parsedTimers : [1, 2, 3, 5],
      defaultBlockPoints: Math.min(1000, Math.max(0, Number(defaultBlockPoints) || 0)),
      showLeaderboardToStudents,
      allowAnonymousLeaderboard,
      announcementBanner: announcementBanner.trim(),
      isOpenNep,
      liveConcurrencyMode,
      enableStreaks,
      streakBonusPoints: Math.min(50, Math.max(0, Number(streakBonusPoints) || 0)),
      showCourseAndOverallLeaderboard,
    };

    try {
      const res = await fetch('/api/admin/classrooms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: classroom.id,
          title: title.trim() || classroom.title,
          description: description.trim(),
          joinCode:
            joinCode.trim().toUpperCase() !== classroom.join_code
              ? joinCode.trim().toUpperCase()
              : undefined,
          settings_json: settingsPayload,
        }),
      });
      const data = (await res.json()) as { classroom?: Classroom; error?: string };
      if (!res.ok || !data.classroom) {
        setError(data.error ?? 'Failed to save classroom settings.');
        return;
      }
      onClassroomUpdated(data.classroom);
      setJoinCode(data.classroom.join_code);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch {
      setError('Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateJoinCode = async () => {
    setError(null);
    const res = await fetch('/api/admin/classrooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: classroom.id, regenerateJoinCode: true }),
    });
    const data = (await res.json()) as { classroom?: Classroom; error?: string };
    if (res.ok && data.classroom) {
      onClassroomUpdated(data.classroom);
      setJoinCode(data.classroom.join_code);
    } else {
      setError(data.error ?? 'Failed to regenerate join code.');
    }
  };

  const handleAddTab = () => {
    const t = newTab.trim();
    if (!t || libraryTabs.includes(t)) return;
    setLibraryTabs((prev) => [...prev, t]);
    setNewTab('');
  };

  const handleRenameLecture = async (id: string) => {
    const trimmed = editingLectureTitle.trim();
    if (!trimmed) return;
    const res = await fetch('/api/admin/lectures', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title: trimmed }),
    });
    const data = (await res.json()) as { lecture?: Lecture; error?: string };
    if (res.ok && data.lecture) {
      onLecturesUpdated(lectures.map((l) => (l.id === id ? data.lecture! : l)));
      setEditingLectureId(null);
    } else if (data.error) {
      setError(data.error);
    }
  };

  const handleDeleteLecture = async (id: string, lecTitle: string) => {
    if (!window.confirm(`Delete lecture "${lecTitle}" and all its blocks/responses?`)) {
      return;
    }
    const res = await fetch(`/api/admin/lectures?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onLecturesUpdated(lectures.filter((l) => l.id !== id));
    } else {
      const d = (await res.json()) as { error?: string };
      setError(d.error ?? 'Failed to delete lecture.');
    }
  };

  const ownedLectures = lectures.filter(
    (l) => isSuperAdmin || !l.owner_id || l.owner_id === currentUserId
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] text-[#0F172A] dark:text-black">
              <Settings className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Dynamic Cohort &amp; NEP Settings
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Configure NEP open access, faculty live concurrency, streaks, tabs &amp; lectures.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* General Info */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Cohort Details {canEditCohort ? '' : '(Managed by Cohort Owner / Super Admin)'}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Title</label>
                <input
                  type="text"
                  required
                  disabled={!canEditCohort}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Join Code (4–12 chars)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    disabled={!canEditCohort}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    maxLength={12}
                    className={`${inputCls} font-mono font-bold tracking-wider uppercase`}
                  />
                  {canEditCohort && (
                    <button
                      type="button"
                      onClick={() => void handleRegenerateJoinCode()}
                      title="Generate random join code"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B] cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea
                rows={2}
                disabled={!canEditCohort}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Live Announcement Banner
              </label>
              <input
                type="text"
                disabled={!canEditCohort}
                value={announcementBanner}
                onChange={(e) => setAnnouncementBanner(e.target.value)}
                placeholder="e.g. NEP Bridge Primer is open for all streams!"
                className={inputCls}
              />
            </div>
          </section>

          {/* NEP Open Access & Multi-Faculty Concurrency */}
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              NEP Open Enrollment &amp; Multi-Faculty Live Rules
            </h3>

            <label className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditCohort}
                checked={isOpenNep}
                onChange={(e) => setIsOpenNep(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#F59E0B]"
              />
              <span>
                <strong>Open NEP Classroom (Open for Everyone)</strong>
                <span className="block text-xs text-[var(--text-secondary)]">
                  Lists this cohort in the Open NEP Catalog on the home page so students from any department can join in 1 tap.
                </span>
              </span>
            </label>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Course Live Concurrency Mode
              </label>
              <select
                disabled={!canEditCohort}
                value={liveConcurrencyMode}
                onChange={(e) =>
                  setLiveConcurrencyMode(e.target.value as LiveConcurrencyMode)
                }
                className={inputCls}
              >
                <option value="single">
                  Single Live Lecture Slot (Going live pauses other faculty sessions in this cohort)
                </option>
                <option value="parallel">
                  Parallel NEP Courses Allowed (Multiple faculty can go live simultaneously; students pick their course)
                </option>
              </select>
            </div>
          </section>

          {/* Timer, Streaks & Leaderboard Controls */}
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Timers, Streaks &amp; Dual Leaderboards
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Timer Presets (min)
                </label>
                <input
                  type="text"
                  disabled={!canEditCohort}
                  value={timerPresetsText}
                  onChange={(e) => setTimerPresetsText(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Default Quiz Points
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  disabled={!canEditCohort}
                  value={defaultBlockPoints}
                  onChange={(e) => setDefaultBlockPoints(Number(e.target.value) || 0)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Streak Bonus (2+ correct)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  disabled={!canEditCohort || !enableStreaks}
                  value={streakBonusPoints}
                  onChange={(e) => setStreakBonusPoints(Number(e.target.value) || 0)}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditCohort}
                  checked={enableStreaks}
                  onChange={(e) => setEnableStreaks(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#F59E0B]"
                />
                <span>
                  <strong>Enable Hot Streaks (🔥) &amp; Bonus Points</strong>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditCohort}
                  checked={showLeaderboardToStudents}
                  onChange={(e) => setShowLeaderboardToStudents(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#F59E0B]"
                />
                <span>
                  <strong>Show Leaderboards to Students</strong>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditCohort}
                  checked={showCourseAndOverallLeaderboard}
                  onChange={(e) => setShowCourseAndOverallLeaderboard(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#F59E0B]"
                />
                <span>
                  <strong>Include Course + Overall Cohort Leaderboard Tabs</strong>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditCohort}
                  checked={allowAnonymousLeaderboard}
                  onChange={(e) => setAllowAnonymousLeaderboard(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#F59E0B]"
                />
                <span>
                  <strong>Anonymous Peer Names on Student Leaderboard</strong>
                </span>
              </label>
            </div>
          </section>

          {/* Dynamic Library Tabs */}
          {canEditCohort && (
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Library Sub-Tabs
              </h3>
              <div className="flex flex-wrap gap-2">
                {libraryTabs.map((tab, idx) => (
                  <span
                    key={`${tab}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold"
                  >
                    <span>{tab}</span>
                    {libraryTabs.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLibraryTabs((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-rose-600 hover:opacity-80 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTab}
                  onChange={(e) => setNewTab(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTab();
                    }
                  }}
                  placeholder="Add new library tab (e.g. Lab Sims)"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={handleAddTab}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </section>
          )}

          {/* Owned Lectures Rename / Delete */}
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Manage Your Lectures ({ownedLectures.length})
            </h3>
            {ownedLectures.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No lectures owned by you in this classroom yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
                {ownedLectures.map((lec) => (
                  <div
                    key={lec.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[var(--surface)]"
                  >
                    {editingLectureId === lec.id ? (
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={editingLectureTitle}
                          onChange={(e) => setEditingLectureTitle(e.target.value)}
                          className={`${inputCls} py-1.5 text-xs`}
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameLecture(lec.id)}
                          className="rounded-lg bg-[var(--primary-btn)] px-3 py-1.5 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLectureId(null)}
                          className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="text-sm font-semibold truncate">
                            {lec.title}
                          </span>
                          {lec.is_live && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              LIVE
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLectureId(lec.id);
                              setEditingLectureTitle(lec.title);
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLecture(lec.id, lec.title)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {savedNotice && (
                <span className="inline-flex items-center gap-1">
                  <Check className="h-4 w-4" />
                  Saved &amp; synced live!
                </span>
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              {canEditCohort && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
