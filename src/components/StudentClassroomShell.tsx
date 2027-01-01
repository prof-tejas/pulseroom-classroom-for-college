'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Flame,
  Lock,
  LogOut,
  PanelLeft,
  Radio,
  ShieldCheck,
  Sparkles,
  Trophy,
  Unlock,
  User,
  X,
  Zap,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { isStaffRole } from '@/lib/roles';
import { computeStudentStreak } from '@/lib/quiz';
import { normalizeClassroomSettings } from '@/lib/settings';
import { ThemeToggle } from '@/components/ThemeToggle';
import { CountdownPill } from '@/components/CountdownPill';
import { BlockPlayer } from '@/components/BlockPlayer';
import {
  LiveInkOverlay,
  type InkStroke,
  type LaserPoint,
} from '@/components/LiveInkOverlay';
import { LibraryView } from '@/components/LibraryView';
import { MeTabView } from '@/components/MeTabView';
import { RemovedScreen } from '@/components/RemovedScreen';
import {
  LeaderboardModal,
  type LeaderboardScope,
} from '@/components/LeaderboardModal';
import type {
  AnswerJson,
  Classroom,
  Course,
  GlossaryLibraryContent,
  Lecture,
  LectureBlock,
  LibraryItem,
  PresentationMetadata,
  Profile,
  StudentChecklistProgress,
  StudentNote,
  StudentResponse,
} from '@/types/database';

type BottomTab = 'live' | 'library' | 'me';

interface StudentClassroomShellProps {
  profile: Profile;
  initialClassroom: Classroom;
  initialCourses?: Course[];
  initialLectures: Lecture[];
  initialActiveLecture: Lecture | null;
  initialBlocks: LectureBlock[];
  initialLibraryItems: LibraryItem[];
  initialResponses: StudentResponse[];
  initialNotes: StudentNote[];
  initialChecklistProgress: StudentChecklistProgress[];
  initialStreakCount?: number;
  initiallyBlocked: boolean;
}

export function StudentClassroomShell({
  profile,
  initialClassroom,
  initialCourses = [],
  initialLectures,
  initialActiveLecture,
  initialBlocks,
  initialLibraryItems,
  initialResponses,
  initialNotes,
  initialChecklistProgress,
  initialStreakCount = 0,
  initiallyBlocked,
}: StudentClassroomShellProps) {
  const router = useRouter();
  const [classroom, setClassroom] = useState<Classroom>(initialClassroom);
  const [courses, setCourses] = useState<Course[]>(initialCourses);
  const [lectures, setLectures] = useState<Lecture[]>(initialLectures);
  const [blocks, setBlocks] = useState<LectureBlock[]>(initialBlocks);
  const [libraryItems, setLibraryItems] =
    useState<LibraryItem[]>(initialLibraryItems);
  const [responses, setResponses] =
    useState<StudentResponse[]>(initialResponses);
  const [notes, setNotes] = useState<StudentNote[]>(initialNotes);
  const [checklistProgress, setChecklistProgress] = useState<
    StudentChecklistProgress[]
  >(initialChecklistProgress);

  const [kickMode, setKickMode] = useState<'blocked' | 'kicked' | null>(
    initiallyBlocked ? 'blocked' : null
  );
  const [activeTab, setActiveTab] = useState<BottomTab>('live');
  const [desktopOutlineOpen, setDesktopOutlineOpen] = useState(true);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [isTimerExpired, setIsTimerExpired] = useState(false);
  const [sessionToken, setSessionToken] = useState(0);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardScope, setLeaderboardScope] =
    useState<LeaderboardScope>('overall');
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [primerIdx, setPrimerIdx] = useState(0);

  // Ephemeral instructor ink / laser / scratch whiteboard mirror
  const [inkStrokes, setInkStrokes] = useState<InkStroke[]>([]);
  const [laserPoint, setLaserPoint] = useState<LaserPoint>({
    x: 500,
    y: 300,
    active: false,
  });
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);

  const classroomSettings = useMemo(
    () => normalizeClassroomSettings(classroom.settings_json),
    [classroom.settings_json]
  );

  // Support parallel NEP electives: student can switch between concurrently live courses
  const [selectedLiveLectureId, setSelectedLiveLectureId] = useState<string | null>(
    () => initialActiveLecture?.id ?? null
  );
  const [manualBlockId, setManualBlockId] = useState<string | null>(null);

  // Track instructor's last pushed slide per lecture so jumps (forward OR backward) immediately sync students
  const prevInstructorBlockRef = useRef<Record<string, string | null>>({
    ...(initialActiveLecture
      ? { [initialActiveLecture.id]: initialActiveLecture.current_block_id ?? null }
      : {}),
  });

  const liveLectures = useMemo(
    () => lectures.filter((l) => l.is_live),
    [lectures]
  );

  const activeLecture = useMemo(() => {
    if (
      selectedLiveLectureId &&
      liveLectures.some((l) => l.id === selectedLiveLectureId)
    ) {
      return liveLectures.find((l) => l.id === selectedLiveLectureId)!;
    }
    return (
      liveLectures[0] ??
      lectures.find((l) => l.id === classroom.active_lecture_id) ??
      initialActiveLecture ??
      lectures[0] ??
      null
    );
  }, [
    selectedLiveLectureId,
    liveLectures,
    lectures,
    classroom.active_lecture_id,
    initialActiveLecture,
  ]);

  const activeCourse = useMemo(() => {
    if (!activeLecture?.course_id) return null;
    return courses.find((c) => c.id === activeLecture.course_id) ?? null;
  }, [courses, activeLecture]);

  const activeLectureBlocks = useMemo(() => {
    if (!activeLecture) return [];
    return blocks
      .filter((b) => b.lecture_id === activeLecture.id)
      .sort((a, b) => a.order_index - b.order_index);
  }, [blocks, activeLecture]);

  const liveBlockId =
    activeLecture?.current_block_id ?? activeLectureBlocks[0]?.id ?? null;

  const isExamMode = Boolean(activeLecture?.is_exam_mode);

  const unlockedBlockIds = useMemo(() => {
    const set = new Set<string>();
    if (isExamMode) {
      // Exam On mode: unlock all slides in the active lecture
      activeLectureBlocks.forEach((b) => set.add(b.id));
      return set;
    }
    // Lecture On mode: unlock slides up to and including the live pushed slide
    if (liveBlockId) set.add(liveBlockId);
    const liveIdx = activeLectureBlocks.findIndex((b) => b.id === liveBlockId);
    activeLectureBlocks.forEach((b, idx) => {
      if (liveIdx === -1 || idx <= liveIdx) set.add(b.id);
    });
    return set;
  }, [isExamMode, activeLectureBlocks, liveBlockId]);

  const effectiveViewingBlockId =
    manualBlockId && activeLectureBlocks.some((b) => b.id === manualBlockId)
      ? manualBlockId
      : liveBlockId;

  const isFollowingLive = effectiveViewingBlockId === liveBlockId;

  const viewingBlock = useMemo(() => {
    return (
      activeLectureBlocks.find((b) => b.id === effectiveViewingBlockId) ??
      activeLectureBlocks.find((b) => b.id === liveBlockId) ??
      activeLectureBlocks[0] ??
      null
    );
  }, [activeLectureBlocks, effectiveViewingBlockId, liveBlockId]);

  const totalPoints = useMemo(() => {
    return responses.reduce((sum, r) => sum + (r.points_awarded ?? 0), 0);
  }, [responses]);

  const streakCount = useMemo(() => {
    if (responses.length === 0) return initialStreakCount;
    return computeStudentStreak(responses);
  }, [responses, initialStreakCount]);

  // Pre-class NEP Bridge Primer cards built from glossary items in library
  const bridgePrimerCards = useMemo(() => {
    const out: Array<{ term: string; plain: string }> = [];
    for (const item of libraryItems) {
      if (item.item_type === 'glossary') {
        const g = item.content_json as GlossaryLibraryContent;
        for (const e of g.entries ?? []) {
          if (e.term && e.definition) {
            out.push({ term: e.term, plain: e.definition });
          }
        }
      }
    }
    return out.slice(0, 8);
  }, [libraryItems]);

  const refreshState = useCallback(async () => {
    try {
      const qs = selectedLiveLectureId
        ? `?lectureId=${encodeURIComponent(selectedLiveLectureId)}`
        : '';
      const res = await fetch(`/api/classrooms/${classroom.id}/state${qs}`, {
        cache: 'no-store',
      });
      if (res.status === 403) {
        const data = (await res.json()) as { blocked?: boolean };
        if (data.blocked) setKickMode('blocked');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        classroom: Classroom;
        courses?: Course[];
        lectures: Lecture[];
        blocks: LectureBlock[];
        libraryItems: LibraryItem[];
        responses: StudentResponse[];
        notes: StudentNote[];
        checklistProgress: StudentChecklistProgress[];
      };
      setClassroom(data.classroom);
      if (data.courses) setCourses(data.courses);
      setLectures(data.lectures);
      setBlocks(data.blocks);
      setLibraryItems(data.libraryItems);
      setResponses(data.responses);
      setNotes(data.notes);
      setChecklistProgress(data.checklistProgress);
      setKickMode((prev) => (prev === 'blocked' ? null : prev));

      const nextLive = data.lectures.find((l) => l.is_live) ?? data.lectures[0];
      if (nextLive) {
        const nextBlockId = nextLive.current_block_id ?? null;
        const prevBlockId = prevInstructorBlockRef.current[nextLive.id];
        if (prevBlockId !== undefined && prevBlockId !== nextBlockId) {
          setManualBlockId(null);
        }
        prevInstructorBlockRef.current[nextLive.id] = nextBlockId;
      }
    } catch {
      // Ignore transient network errors
    }
  }, [classroom.id, selectedLiveLectureId]);

  useEffect(() => {
    if (kickMode === 'kicked') return;
    const supabase = createClient();

    const roomChannel = supabase.channel(`classroom:${classroom.id}`, {
      config: {
        presence: { key: profile.id },
      },
    });

    roomChannel
      .on(
        'broadcast',
        { event: 'student_kicked' },
        ({ payload }: { payload?: { userId?: string } }) => {
          if (payload?.userId === profile.id) {
            setKickMode('kicked');
          }
        }
      )
      .on(
        'broadcast',
        { event: 'student_blocked' },
        ({ payload }: { payload?: { userId?: string } }) => {
          if (payload?.userId === profile.id) {
            setKickMode('blocked');
          }
        }
      )
      .on('broadcast', { event: 'sync_state' }, () => {
        void refreshState();
      })
      .on(
        'broadcast',
        { event: 'laser_move' },
        ({ payload }: { payload?: { lectureId?: string; laser?: LaserPoint } }) => {
          if (payload?.lectureId && activeLecture?.id && payload.lectureId !== activeLecture.id) {
            return;
          }
          if (payload?.laser) setLaserPoint(payload.laser);
        }
      )
      .on(
        'broadcast',
        { event: 'ink_stroke' },
        ({ payload }: { payload?: { lectureId?: string; stroke?: InkStroke } }) => {
          if (payload?.lectureId && activeLecture?.id && payload.lectureId !== activeLecture.id) {
            return;
          }
          if (payload?.stroke) {
            setInkStrokes((prev) => [...prev, payload.stroke!]);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'ink_replace' },
        ({ payload }: { payload?: { lectureId?: string; strokes?: InkStroke[] } }) => {
          if (payload?.lectureId && activeLecture?.id && payload.lectureId !== activeLecture.id) {
            return;
          }
          if (Array.isArray(payload?.strokes)) {
            setInkStrokes(payload.strokes);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'exam_mode_toggle' },
        ({ payload }: { payload?: { lectureId?: string; isExamMode?: boolean } }) => {
          if (typeof payload?.isExamMode === 'boolean' && payload?.lectureId) {
            setLectures((prev) =>
              prev.map((l) =>
                l.id === payload.lectureId
                  ? { ...l, is_exam_mode: payload.isExamMode }
                  : l
              )
            );
          }
        }
      )
      .on(
        'broadcast',
        { event: 'ink_clear' },
        ({ payload }: { payload?: { lectureId?: string } }) => {
          if (payload?.lectureId && activeLecture?.id && payload.lectureId !== activeLecture.id) {
            return;
          }
          setInkStrokes([]);
          setLaserPoint((p) => ({ ...p, active: false }));
        }
      )
      .on(
        'broadcast',
        { event: 'board_toggle' },
        ({ payload }: { payload?: { lectureId?: string; open?: boolean } }) => {
          if (payload?.lectureId && activeLecture?.id && payload.lectureId !== activeLecture.id) {
            return;
          }
          if (typeof payload?.open === 'boolean') {
            setWhiteboardOpen(payload.open);
          }
        }
      )
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED' && kickMode !== 'blocked') {
          await roomChannel.track({
            user_id: profile.id,
            full_name: profile.full_name || profile.email,
            roll_number: profile.roll_number || '—',
            online_at: new Date().toISOString(),
          });
        }
      });

    const dbChannel = supabase
      .channel(`student-db:${classroom.id}:${profile.id}:${sessionToken}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'lectures',
          filter: `classroom_id=eq.${classroom.id}`,
        },
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          const updated = payload.new as Lecture | undefined;
          if (payload.eventType === 'UPDATE' && updated?.id) {
            setLectures((prev) =>
              prev.map((l) => (l.id === updated.id ? updated : l))
            );
            const nextBlockId = updated.current_block_id ?? null;
            const prevBlockId = prevInstructorBlockRef.current[updated.id];
            if (prevBlockId !== nextBlockId) {
              setManualBlockId(null);
            }
            prevInstructorBlockRef.current[updated.id] = nextBlockId;
            if (updated.reveal_answer) {
              void refreshState();
            }
          } else {
            void refreshState();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'lecture_blocks',
        },
        () => {
          void refreshState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'classrooms',
          filter: `id=eq.${classroom.id}`,
        },
        () => {
          void refreshState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'library_items',
          filter: `classroom_id=eq.${classroom.id}`,
        },
        () => {
          void refreshState();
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
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          const row = payload.new as {
            classroom_id?: string;
            is_blocked?: boolean;
          } | null;
          if (row && row.classroom_id === classroom.id) {
            if (row.is_blocked) {
              setKickMode('blocked');
            } else {
              setKickMode(null);
              void refreshState();
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(roomChannel);
      void supabase.removeChannel(dbChannel);
    };
  }, [
    classroom.id,
    activeLecture?.id,
    profile.id,
    profile.full_name,
    profile.roll_number,
    profile.email,
    kickMode,
    sessionToken,
    refreshState,
  ]);

  const handleSubmitAnswer = async (answer: AnswerJson) => {
    if (!activeLecture || !viewingBlock) return;
    const res = await fetch('/api/responses/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        classroomId: classroom.id,
        lectureId: activeLecture.id,
        blockId: viewingBlock.id,
        answer,
      }),
    });
    const data = (await res.json()) as {
      response?: StudentResponse;
      error?: string;
    };
    if (!res.ok || !data.response) {
      throw new Error(data.error ?? 'Failed to submit answer');
    }
    setResponses((prev) => {
      const round = data.response!.round_number ?? 1;
      const idx = prev.findIndex(
        (r) =>
          r.block_id === data.response!.block_id &&
          (r.round_number ?? 1) === round
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = data.response!;
        return copy;
      }
      return [data.response!, ...prev];
    });
    setLeaderboardRefreshKey((k) => k + 1);
  };

  const handleToggleChecklistItem = async (
    libraryItemId: string,
    nextIndices: number[]
  ) => {
    setChecklistProgress((prev) => {
      const idx = prev.findIndex((p) => p.library_item_id === libraryItemId);
      const updated: StudentChecklistProgress = {
        id: prev[idx]?.id ?? libraryItemId,
        library_item_id: libraryItemId,
        user_id: profile.id,
        checked_indices: nextIndices,
        updated_at: new Date().toISOString(),
      };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      return [...prev, updated];
    });

    await fetch('/api/library/checklist', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ libraryItemId, checkedIndices: nextIndices }),
    });
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  if (kickMode) {
    return (
      <RemovedScreen
        mode={kickMode}
        classroomTitle={classroom.title}
        onReconnect={() => {
          setKickMode(null);
          setSessionToken((t) => t + 1);
          void refreshState();
        }}
      />
    );
  }

  const activeRound = activeLecture?.active_round ?? 1;
  const existingResponseForViewing = viewingBlock
    ? responses.find(
        (r) =>
          r.block_id === viewingBlock.id &&
          (r.round_number ?? 1) === activeRound
      ) ??
      (activeRound === 1
        ? responses.find((r) => r.block_id === viewingBlock.id)
        : undefined)
    : undefined;

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
      {/* FIXED TOP BAR */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth >= 1024) {
                setDesktopOutlineOpen((o) => !o);
              } else {
                setMobileOutlineOpen((o) => !o);
              }
            }}
            aria-label="Toggle lecture outline"
            title="Toggle Outline"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <Link
            href="/"
            title="Back to My Classrooms"
            className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
              {classroom.title}
              {activeCourse ? ` · ${activeCourse.title}` : ''}
            </h1>
          </div>
        </div>

        {/* Center: Live Countdown Timer & Mode Pill */}
        <div className="flex items-center justify-center gap-2">
          <CountdownPill
            timerEndsAt={activeLecture?.timer_ends_at ?? null}
            pausedRemainingMs={activeLecture?.timer_paused_remaining_ms ?? null}
            onExpiredChange={setIsTimerExpired}
          />
          {activeLecture && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                isExamMode
                  ? 'bg-rose-500 text-white'
                  : 'bg-white/10 border border-white/15 text-emerald-200'
              }`}
              title={
                isExamMode
                  ? 'Exam On: All slides unlocked'
                  : 'Lecture On: Future slides locked'
              }
            >
              {isExamMode ? (
                <>
                  <Unlock className="h-3 w-3" />
                  Exam On
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3 w-3" />
                  Lecture On
                </>
              )}
            </span>
          )}
        </div>

        {/* Right: Hot Streak + Points Pill / Leaderboard + Theme Toggle + Logout */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {classroomSettings.enableStreaks && streakCount >= 2 && (
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-400/50 px-2.5 py-1 text-xs font-extrabold text-orange-200"
              title="Consecutive correct answers streak"
            >
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              {streakCount}x
            </span>
          )}

          {classroomSettings.showLeaderboardToStudents ? (
            <button
              type="button"
              onClick={() => {
                setLeaderboardScope('overall');
                setLeaderboardOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-2.5 sm:px-3 py-1 text-xs font-extrabold text-[#0F172A] shadow-xs hover:opacity-90 cursor-pointer"
              title="View Cohort, Course & Lecture Leaderboards"
            >
              <Trophy className="h-3.5 w-3.5" />
              {totalPoints} pts
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-2.5 sm:px-3 py-1 text-xs font-extrabold text-[#0F172A] shadow-xs">
              <Trophy className="h-3.5 w-3.5" />
              {totalPoints} pts
            </span>
          )}

          <ThemeToggle />

          <span className="hidden md:inline-block max-w-[140px] truncate text-xs font-medium text-slate-200">
            {profile.full_name || profile.email}
          </span>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 sm:px-3 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>

      {/* BODY LAYOUT */}
      <div className="pt-14 pb-20 flex-1 flex relative">
        {mobileOutlineOpen && (
          <div
            className="fixed inset-0 top-14 bottom-16 z-20 bg-black/40 lg:hidden"
            onClick={() => setMobileOutlineOpen(false)}
          />
        )}

        {/* COLLAPSIBLE LEFT OUTLINE */}
        <aside
          className={`${mobileOutlineOpen ? 'fixed flex' : 'hidden'} ${
            desktopOutlineOpen ? 'lg:sticky lg:flex' : 'lg:hidden'
          } top-14 bottom-16 lg:bottom-0 lg:h-[calc(100vh-3.5rem-4rem)] left-0 z-30 w-72 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface)] flex-col overflow-hidden shadow-lg lg:shadow-none`}
        >
          <div className="p-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                {activeCourse ? activeCourse.title : 'Lecture Outline'}
              </p>
              <p className="text-sm font-bold truncate">
                {activeLecture?.title ?? 'No Active Lecture'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileOutlineOpen(false)}
              className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!isFollowingLive && liveBlockId && (
            <div className="p-2.5 border-b border-[var(--border-subtle)] bg-[#F59E0B]/10">
              <button
                type="button"
                onClick={() => {
                  setManualBlockId(null);
                  setActiveTab('live');
                  setMobileOutlineOpen(false);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] px-3 py-2 text-xs font-bold text-[#0F172A] shadow-xs cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                Follow Live Slide
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {activeLectureBlocks.length === 0 ? (
              <p className="p-3 text-xs text-[var(--text-secondary)]">
                Slides will appear here once the instructor adds blocks.
              </p>
            ) : (
              activeLectureBlocks.map((b, index) => {
                const isLive = b.id === liveBlockId && activeLecture?.is_live;
                const isSelected = b.id === viewingBlock?.id;
                const imp = (b.content_json as PresentationMetadata | undefined)
                  ?.importanceLevel;
                const isUnlocked =
                  isExamMode ||
                  unlockedBlockIds.has(b.id) ||
                  b.id === liveBlockId ||
                  isStaffRole(profile.role);

                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={!isUnlocked}
                    onClick={() => {
                      setManualBlockId(b.id === liveBlockId ? null : b.id);
                      setActiveTab('live');
                      setMobileOutlineOpen(false);
                    }}
                    className={`w-full text-left rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)] font-semibold'
                        : isUnlocked
                          ? 'hover:bg-[var(--surface-muted)] text-[var(--text-primary)] cursor-pointer'
                          : 'opacity-50 cursor-not-allowed text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-mono opacity-75 shrink-0">
                        {index + 1}.
                      </span>
                      <span className="text-xs sm:text-sm truncate">
                        {b.title}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center gap-1">
                      {(imp === 'important' || imp === 'most_important') && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                            imp === 'most_important'
                              ? 'bg-rose-500 text-white'
                              : 'bg-[#F59E0B] text-[#0F172A]'
                          }`}
                        >
                          IMP
                        </span>
                      )}
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          LIVE
                        </span>
                      ) : !isUnlocked ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* MAIN TAB CONTENT */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-4xl mx-auto w-full space-y-4">
          {classroomSettings.announcementBanner && (
            <div className="rounded-xl border border-[#F59E0B]/60 bg-[#F59E0B]/15 dark:border-[#FACC15]/50 dark:bg-[#FACC15]/10 px-4 py-2.5 text-xs sm:text-sm font-medium text-[var(--text-primary)]">
              {classroomSettings.announcementBanner}
            </div>
          )}

          {/* Parallel Live Course Switcher (when 2+ faculty courses are live in the cohort) */}
          {liveLectures.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5">
              <span className="text-xs font-bold text-[var(--text-secondary)] px-1">
                Live Courses Now:
              </span>
              {liveLectures.map((lec) => {
                const cTitle =
                  courses.find((c) => c.id === lec.course_id)?.title ??
                  lec.title;
                const active = lec.id === activeLecture?.id;
                return (
                  <button
                    key={lec.id}
                    type="button"
                    onClick={() => {
                      setSelectedLiveLectureId(lec.id);
                      setManualBlockId(null);
                      setInkStrokes([]);
                      setWhiteboardOpen(false);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                      active
                        ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    {cTitle}
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'live' && (
            <div className="space-y-4">
              {!activeLecture || !activeLecture.is_live ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-8 sm:p-10 text-center space-y-3 shadow-xs">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F59E0B]/15 text-[#F59E0B] dark:text-[#FACC15]">
                      <Radio className="h-6 w-6" />
                    </div>
                    <h2 className="text-xl font-bold tracking-tight">
                      Waiting for Live Session
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                      Your instructor hasn&apos;t started the live presentation yet. Browse the <strong>Library</strong>, write in <strong>Me</strong> notes, or warm up below.
                    </p>
                  </div>

                  {/* Pre-Class 30s NEP Bridge Primer Cards */}
                  {bridgePrimerCards.length > 0 && (
                    <div className="rounded-2xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 p-5 space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-[#FACC15]">
                          <Sparkles className="h-4 w-4" />
                          Pre-Class NEP Bridge Primer ({(primerIdx % bridgePrimerCards.length) + 1} / {bridgePrimerCards.length})
                        </span>
                        {bridgePrimerCards.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPrimerIdx((i) => (i + 1) % bridgePrimerCards.length)
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-bold cursor-pointer"
                          >
                            Next Term
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <h3 className="text-base font-bold">
                        {bridgePrimerCards[primerIdx % bridgePrimerCards.length].term}
                      </h3>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {bridgePrimerCards[primerIdx % bridgePrimerCards.length].plain}
                      </p>
                    </div>
                  )}
                </div>
              ) : !viewingBlock ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
                  Instructor is preparing the first slide...
                </div>
              ) : (
                <>
                  {!isFollowingLive && liveBlockId && (
                    <div className="rounded-xl border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-medium">
                        You are viewing an earlier slide.
                      </span>
                      <button
                        type="button"
                        onClick={() => setManualBlockId(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] dark:bg-[#FACC15] px-3 py-1.5 text-xs font-bold text-white dark:text-black cursor-pointer"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        Follow Live
                      </button>
                    </div>
                  )}

                  <div className="relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-8 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                            {viewingBlock.type.replace('_', ' ')}
                          </span>
                          {viewingBlock.id === liveBlockId && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Live Now
                            </span>
                          )}
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                          {viewingBlock.title}
                        </h2>
                      </div>

                      {viewingBlock.type !== 'content' &&
                        viewingBlock.type !== 'embed' &&
                        viewingBlock.type !== 'poll' && (
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-bold">
                            {viewingBlock.points} pts
                          </span>
                        )}
                    </div>

                    <BlockPlayer
                      key={`${viewingBlock.id}-${activeRound}-${existingResponseForViewing?.id ?? 'new'}`}
                      block={viewingBlock}
                      revealStep={activeLecture.reveal_step}
                      revealAnswer={
                        viewingBlock.id === liveBlockId
                          ? activeLecture.reveal_answer
                          : Boolean(existingResponseForViewing)
                      }
                      activeRound={viewingBlock.id === liveBlockId ? activeRound : 1}
                      showAllContentSteps={viewingBlock.id !== liveBlockId}
                      showNepControls={true}
                      isStudentView={true}
                      isTimerExpired={
                        viewingBlock.id === liveBlockId ? isTimerExpired : false
                      }
                      isSessionLive={activeLecture.is_live}
                      existingResponse={existingResponseForViewing}
                      onSubmitAnswer={handleSubmitAnswer}
                    />

                    {/* Synced Instructor Laser, Pen & Scratch Whiteboard */}
                    {isFollowingLive && (
                      <LiveInkOverlay
                        strokes={inkStrokes}
                        laser={laserPoint}
                        whiteboardOpen={whiteboardOpen}
                        isInstructor={false}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'library' && (
            <LibraryView
              items={libraryItems}
              courses={courses}
              checklistProgress={checklistProgress}
              configuredTabs={classroomSettings.libraryTabs}
              onToggleChecklistItem={handleToggleChecklistItem}
            />
          )}

          {activeTab === 'me' && (
            <div className="space-y-4">
              {classroomSettings.showLeaderboardToStudents && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!activeLecture}
                    onClick={() => {
                      setLeaderboardScope('lecture');
                      setLeaderboardOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2 text-xs font-bold hover:border-[#F59E0B] disabled:opacity-40 cursor-pointer"
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#F59E0B] dark:text-[#FACC15]" />
                    Lecture Leaderboard
                  </button>
                  {activeCourse && classroomSettings.showCourseAndOverallLeaderboard && (
                    <button
                      type="button"
                      onClick={() => {
                        setLeaderboardScope('course');
                        setLeaderboardOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
                    >
                      <Trophy className="h-3.5 w-3.5 text-emerald-600" />
                      Course Leaderboard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLeaderboardScope('overall');
                      setLeaderboardOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-3.5 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Overall Cohort
                  </button>
                </div>
              )}
              <MeTabView
                classroomId={classroom.id}
                lectures={lectures}
                blocks={blocks}
                activeLectureId={activeLecture?.id ?? null}
                notes={notes}
                responses={responses}
                totalPoints={totalPoints}
                onNoteSaved={(savedNote) => {
                  setNotes((prev) => {
                    const idx = prev.findIndex(
                      (n) => n.lecture_id === savedNote.lecture_id
                    );
                    if (idx >= 0) {
                      const copy = [...prev];
                      copy[idx] = savedNote;
                      return copy;
                    }
                    return [...prev, savedNote];
                  });
                }}
              />
            </div>
          )}
        </main>
      </div>

      {/* FIXED 3-TAB BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Classroom tabs"
        className="fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[var(--border-subtle)] bg-[var(--surface)] grid grid-cols-3"
      >
        {(
          [
            { id: 'live', label: 'Live', icon: Radio },
            { id: 'library', label: 'Library', icon: BookOpen },
            { id: 'me', label: 'Me', icon: User },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'border-t-4 border-[#F59E0B] dark:border-[#FACC15] text-[var(--text-primary)] bg-[var(--surface-muted)]/60'
                  : 'border-t-4 border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className={`h-5 w-5 ${
                  active ? 'text-[#F59E0B] dark:text-[#FACC15]' : ''
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {classroomSettings.showLeaderboardToStudents && (
        <LeaderboardModal
          open={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
          classroomId={classroom.id}
          classroomTitle={classroom.title}
          scope={leaderboardScope}
          onScopeChange={setLeaderboardScope}
          lectureId={activeLecture?.id ?? null}
          lectureTitle={activeLecture?.title ?? null}
          courseId={activeCourse?.id ?? null}
          courseTitle={activeCourse?.title ?? null}
          courses={courses}
          isAdmin={false}
          refreshKey={leaderboardRefreshKey}
        />
      )}
    </div>
  );
}
