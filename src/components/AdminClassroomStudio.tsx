'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  GripVertical,
  LogOut,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Presentation,
  Radio,
  RotateCcw,
  Settings,
  Square,
  Timer,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { normalizeClassroomSettings } from '@/lib/settings';
import { ThemeToggle } from '@/components/ThemeToggle';
import { CountdownPill } from '@/components/CountdownPill';
import { BlockPlayer } from '@/components/BlockPlayer';
import { LiveAnalyticsOverlay } from '@/components/LiveAnalyticsOverlay';
import { AdminBlockEditor } from '@/components/AdminBlockEditor';
import { AdminLibraryManager } from '@/components/AdminLibraryManager';
import { AdminClassroomSettingsModal } from '@/components/AdminClassroomSettingsModal';
import {
  LeaderboardModal,
  type LeaderboardScope,
} from '@/components/LeaderboardModal';
import {
  AdminRosterDrawer,
  type RosterStudentRow,
} from '@/components/AdminRosterDrawer';
import type {
  BlockType,
  Classroom,
  ClassroomMember,
  ContentBlockData,
  Lecture,
  LectureBlock,
  LibraryItem,
  Profile,
  StudentResponse,
} from '@/types/database';

const BLOCK_TEMPLATES: Array<{
  type: BlockType;
  label: string;
  desc: string;
  defaultPoints: number;
  defaultContent: Record<string, unknown>;
}> = [
  {
    type: 'content',
    label: 'Content Slide',
    desc: 'Markdown, KaTeX math, tables, callouts & step-by-step bullets',
    defaultPoints: 0,
    defaultContent: {
      markdown: '### New Slide Heading\n\nExplain concepts with **Markdown** and math like $E = mc^2$.',
      revealBullets: ['First key takeaway', 'Second key takeaway'],
      calloutTitle: 'Key Concept',
      calloutBody: 'Summarize the core insight here.',
      calloutTone: 'tip',
    },
  },
  {
    type: 'scq',
    label: 'SCQ (Single Choice)',
    desc: 'Radio options, 1 correct answer, explanation & points',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'Enter your single-choice question here:',
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      correctIndex: 0,
      explanation: 'Explain why Option A is correct.',
    },
  },
  {
    type: 'mcq',
    label: 'MCQ (Multi Select)',
    desc: 'Checkboxes with multiple correct answers',
    defaultPoints: 15,
    defaultContent: {
      prompt: 'Select all statements that apply:',
      options: ['Statement 1', 'Statement 2', 'Statement 3'],
      correctIndices: [0, 2],
      explanation: 'Statements 1 and 3 are correct.',
    },
  },
  {
    type: 'true_false',
    label: 'True / False',
    desc: 'Quick binary check with explanation',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'State a true or false proposition here.',
      correctBoolean: true,
      explanation: 'Explain why this statement holds.',
    },
  },
  {
    type: 'nat',
    label: 'NAT / Word Cloud',
    desc: 'Numeric or short-answer with live weighted word cloud',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'Ask a concise keyword or numeric question:',
      mode: 'text',
      acceptedAnswers: ["Coulomb's Law"],
      placeholder: 'Type your answer...',
      explanation: 'Add explanation here.',
    },
  },
  {
    type: 'drag_drop',
    label: 'Drag & Drop Activity',
    desc: 'Match pairs or arrange sequence steps using drag-and-drop',
    defaultPoints: 15,
    defaultContent: {
      prompt: 'Match each term to its definition:',
      variant: 'match_pairs',
      pairs: [
        { id: 'p1', left: 'Term 1', right: 'Definition 1' },
        { id: 'p2', left: 'Term 2', right: 'Definition 2' },
      ],
      explanation: 'Review the matched pairs.',
    },
  },
  {
    type: 'fill_blank',
    label: 'Fill-in-the-Blank',
    desc: 'Sentence with {{blank}} inputs graded automatically',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'Complete the sentence below:',
      template: 'Electric flux equals enclosed {{blank}} divided by {{blank}}.',
      acceptedPerBlank: ['charge|q', 'permittivity|epsilon_0'],
      explanation: 'Flux = Q_enc / epsilon_0.',
    },
  },
  {
    type: 'poll',
    label: 'Quick Poll',
    desc: 'Unscored live confidence check with instant bar chart',
    defaultPoints: 0,
    defaultContent: {
      prompt: 'How confident do you feel about this topic?',
      options: ['Crystal clear', 'Mostly got it', 'Need another example'],
      allowMultiple: false,
    },
  },
  {
    type: 'embed',
    label: '3D / HTML Embed',
    desc: 'Sandboxed Three.js / HTML+JS snippet or external PhET/GeoGebra URL',
    defaultPoints: 0,
    defaultContent: {
      description: 'Interactive simulation / 3D visual',
      mode: 'html',
      html: '<div style="display:grid;place-items:center;height:100vh;color:#fff;font-family:sans-serif;background:#0f172a"><h2>Interactive HTML / Three.js Canvas</h2></div>',
      height: 400,
    },
  },
];

function computeTimerEndIso(mins: number): string {
  return new Date(Date.now() + mins * 60_000).toISOString();
}

function computeRemainingMs(endsAt: string): number {
  return Math.max(0, new Date(endsAt).getTime() - Date.now());
}

function computeResumeEndIso(remainingMs: number): string {
  return new Date(Date.now() + remainingMs).toISOString();
}

function SortableOutlineItem({
  block,
  index,
  isSelected,
  isLiveBlock,
  onSelect,
}: {
  block: LectureBlock;
  index: number;
  isSelected: boolean;
  isLiveBlock: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
        isSelected
          ? 'border-[#0F172A] dark:border-[#FACC15] bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
          : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--surface-muted)]'
      } ${isDragging ? 'z-30 opacity-85 shadow-lg' : ''}`}
    >
      <button
        type="button"
        aria-label="Drag to reorder block"
        className="touch-none cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 shrink-0"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={onSelect}
        className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 cursor-pointer"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono opacity-75">{index + 1}.</span>
            <span className="text-[10px] font-bold uppercase opacity-75">
              {block.type.replace('_', ' ')}
            </span>
          </div>
          <p className="text-xs font-semibold truncate">{block.title}</p>
        </div>

        {isLiveBlock && (
          <span className="shrink-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
            LIVE
          </span>
        )}
      </button>
    </div>
  );
}

interface AdminClassroomStudioProps {
  profile: Profile;
  initialClassroom: Classroom;
  initialLectures: Lecture[];
  initialBlocks: LectureBlock[];
  initialMembers: ClassroomMember[];
  initialResponses: StudentResponse[];
  initialLibraryItems: LibraryItem[];
}

export function AdminClassroomStudio({
  profile,
  initialClassroom,
  initialLectures,
  initialBlocks,
  initialMembers,
  initialResponses,
  initialLibraryItems,
}: AdminClassroomStudioProps) {
  const router = useRouter();
  const [classroom, setClassroom] = useState<Classroom>(initialClassroom);
  const [lectures, setLectures] = useState<Lecture[]>(initialLectures);
  const [blocks, setBlocks] = useState<LectureBlock[]>(initialBlocks);
  const [members, setMembers] = useState<ClassroomMember[]>(initialMembers);
  const [responses, setResponses] =
    useState<StudentResponse[]>(initialResponses);
  const [libraryItems, setLibraryItems] =
    useState<LibraryItem[]>(initialLibraryItems);

  const [selectedLectureId, setSelectedLectureId] = useState<string>(() => {
    const live = initialLectures.find((l) => l.is_live);
    return (
      live?.id ??
      initialClassroom.active_lecture_id ??
      initialLectures[0]?.id ??
      ''
    );
  });

  const activeLecture = useMemo(
    () => lectures.find((l) => l.id === selectedLectureId) ?? lectures[0] ?? null,
    [lectures, selectedLectureId]
  );

  const lectureBlocks = useMemo(() => {
    if (!activeLecture) return [];
    return blocks
      .filter((b) => b.lecture_id === activeLecture.id)
      .sort((a, b) => a.order_index - b.order_index);
  }, [blocks, activeLecture]);

  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(() => {
    const lec =
      initialLectures.find((l) => l.is_live) ??
      initialLectures.find((l) => l.id === initialClassroom.active_lecture_id) ??
      initialLectures[0];
    return lec?.current_block_id ?? null;
  });

  const effectiveSelectedBlockId = useMemo(() => {
    if (!activeLecture) return null;
    if (selectedBlockId && lectureBlocks.some((b) => b.id === selectedBlockId)) {
      return selectedBlockId;
    }
    return activeLecture.current_block_id ?? lectureBlocks[0]?.id ?? null;
  }, [activeLecture, lectureBlocks, selectedBlockId]);

  const selectedBlock = useMemo(
    () =>
      lectureBlocks.find((b) => b.id === effectiveSelectedBlockId) ??
      lectureBlocks[0] ??
      null,
    [lectureBlocks, effectiveSelectedBlockId]
  );

  const [studioMode, setStudioMode] = useState<'studio' | 'library'>('studio');
  const [viewMode, setViewMode] = useState<'present' | 'edit'>('present');
  const [desktopOutlineOpen, setDesktopOutlineOpen] = useState(true);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardScope, setLeaderboardScope] =
    useState<LeaderboardScope>('overall');
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [newLectureTitle, setNewLectureTitle] = useState('');
  const [creatingLecture, setCreatingLecture] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const classroomSettings = useMemo(
    () => normalizeClassroomSettings(classroom.settings_json),
    [classroom.settings_json]
  );

  const roomChannelRef = useRef<ReturnType<
    ReturnType<typeof createClient>['channel']
  > | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 140, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Realtime: track online student presence & live incoming responses / members
  useEffect(() => {
    const supabase = createClient();

    const roomChannel = supabase.channel(`classroom:${classroom.id}`, {
      config: {
        presence: { key: `admin:${profile.id}` },
      },
    });
    roomChannelRef.current = roomChannel;

    const syncPresence = () => {
      const state = roomChannel.presenceState() as Record<
        string,
        Array<{ user_id?: string }>
      >;
      const online = new Set<string>();
      for (const list of Object.values(state)) {
        for (const entry of list) {
          if (entry.user_id) online.add(entry.user_id);
        }
      }
      setOnlineUserIds(online);
    };

    roomChannel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe();

    const dbChannel = supabase
      .channel(`admin-db:${classroom.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'student_responses',
          filter: `classroom_id=eq.${classroom.id}`,
        },
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          const row = payload.new as StudentResponse | undefined;
          if (!row?.id) return;
          setResponses((prev) => {
            const idx = prev.findIndex((r) => r.id === row.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = row;
              return copy;
            }
            return [row, ...prev];
          });
          setLeaderboardRefreshKey((k) => k + 1);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'classroom_members',
          filter: `classroom_id=eq.${classroom.id}`,
        },
        async () => {
          const { data } = await supabase
            .from('classroom_members')
            .select('*, profile:profiles(*)')
            .eq('classroom_id', classroom.id);
          if (data) setMembers(data as ClassroomMember[]);
          setLeaderboardRefreshKey((k) => k + 1);
        }
      )
      .subscribe();

    return () => {
      roomChannelRef.current = null;
      void supabase.removeChannel(roomChannel);
      void supabase.removeChannel(dbChannel);
    };
  }, [classroom.id, profile.id]);

  const broadcastSync = useCallback(() => {
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'sync_state',
      payload: { at: Date.now() },
    });
  }, []);

  const patchLecture = useCallback(
    async (patch: {
      is_live?: boolean;
      current_block_id?: string | null;
      reveal_step?: number;
      reveal_answer?: boolean;
      timer_ends_at?: string | null;
      timer_paused_remaining_ms?: number | null;
    }) => {
      if (!activeLecture) return;

      // Optimistic update
      setLectures((prev) =>
        prev.map((l) => {
          if (l.id === activeLecture.id) {
            return { ...l, ...patch };
          }
          if (patch.is_live === true) {
            return { ...l, is_live: false };
          }
          return l;
        })
      );

      const res = await fetch('/api/admin/lectures', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeLecture.id,
          classroomId: classroom.id,
          ...patch,
        }),
      });
      const data = (await res.json()) as { lecture?: Lecture };
      if (res.ok && data.lecture) {
        setLectures((prev) =>
          prev.map((l) => (l.id === data.lecture!.id ? data.lecture! : l))
        );
        broadcastSync();
      }
    },
    [activeLecture, classroom.id, broadcastSync]
  );

  // Clicking a block jumps to it AND broadcasts to all students immediately
  const selectAndPushBlock = useCallback(
    async (blockId: string) => {
      setSelectedBlockId(blockId);
      setMobileOutlineOpen(false);
      await patchLecture({
        current_block_id: blockId,
        reveal_step: 0,
        reveal_answer: false,
      });
    },
    [patchLecture]
  );

  const handleDragEndOutline = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = lectureBlocks.findIndex((b) => b.id === active.id);
    const newIdx = lectureBlocks.findIndex((b) => b.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;

    const reordered = arrayMove(lectureBlocks, oldIdx, newIdx).map((b, i) => ({
      ...b,
      order_index: i,
    }));

    setBlocks((prev) => {
      const others = prev.filter((b) => b.lecture_id !== activeLecture?.id);
      return [...others, ...reordered];
    });

    await fetch('/api/admin/blocks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: reordered.map((b) => b.id) }),
    });
    broadcastSync();
  };

  const handleAddBlock = async (tpl: (typeof BLOCK_TEMPLATES)[number]) => {
    if (!activeLecture) return;
    const res = await fetch('/api/admin/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lectureId: activeLecture.id,
        type: tpl.type,
        title: `${lectureBlocks.length + 1}. ${tpl.label}`,
        content_json: tpl.defaultContent,
        points:
          tpl.defaultPoints > 0
            ? classroomSettings.defaultBlockPoints
            : 0,
      }),
    });
    const data = (await res.json()) as { block?: LectureBlock };
    if (res.ok && data.block) {
      setBlocks((prev) => [...prev, data.block!]);
      setShowTemplatePicker(false);
      setViewMode('edit');
      await selectAndPushBlock(data.block.id);
    }
  };

  const handleDuplicateBlock = async () => {
    if (!activeLecture || !selectedBlock) return;
    const res = await fetch('/api/admin/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lectureId: activeLecture.id,
        type: selectedBlock.type,
        title: `${selectedBlock.title} (Copy)`,
        content_json: selectedBlock.content_json,
        points: selectedBlock.points,
      }),
    });
    const data = (await res.json()) as { block?: LectureBlock };
    if (res.ok && data.block) {
      setBlocks((prev) => [...prev, data.block!]);
      await selectAndPushBlock(data.block.id);
    }
  };

  const handleDeleteBlock = async () => {
    if (!selectedBlock) return;
    if (!window.confirm(`Delete "${selectedBlock.title}"?`)) return;
    const delId = selectedBlock.id;
    const res = await fetch(`/api/admin/blocks?id=${delId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const remaining = lectureBlocks.filter((b) => b.id !== delId);
      setBlocks((prev) => prev.filter((b) => b.id !== delId));
      const fallbackId = remaining[0]?.id ?? null;
      setSelectedBlockId(fallbackId);
      if (activeLecture?.current_block_id === delId) {
        await patchLecture({ current_block_id: fallbackId });
      } else {
        broadcastSync();
      }
    }
  };

  const handleSaveBlockEdit = async (updated: {
    id: string;
    title: string;
    type: BlockType;
    points: number;
    content_json: Record<string, unknown>;
  }) => {
    const res = await fetch('/api/admin/blocks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    const data = (await res.json()) as { block?: LectureBlock };
    if (res.ok && data.block) {
      setBlocks((prev) =>
        prev.map((b) => (b.id === data.block!.id ? data.block! : b))
      );
      setViewMode('present');
      broadcastSync();
    }
  };

  const handleCreateLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLectureTitle.trim()) return;
    setCreatingLecture(true);
    try {
      const res = await fetch('/api/admin/lectures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId: classroom.id,
          title: newLectureTitle.trim(),
        }),
      });
      const data = (await res.json()) as { lecture?: Lecture };
      if (res.ok && data.lecture) {
        setLectures((prev) => [...prev, data.lecture!]);
        setSelectedLectureId(data.lecture.id);
        setSelectedBlockId(null);
        setNewLectureTitle('');
      }
    } finally {
      setCreatingLecture(false);
    }
  };

  // Timer controls
  const startTimerMinutes = async (mins: number) => {
    const endsAt = computeTimerEndIso(mins);
    setShowTimerMenu(false);
    await patchLecture({
      timer_ends_at: endsAt,
      timer_paused_remaining_ms: null,
    });
  };

  const togglePauseTimer = async () => {
    if (!activeLecture) return;
    if (activeLecture.timer_ends_at) {
      const rem = computeRemainingMs(activeLecture.timer_ends_at);
      await patchLecture({
        timer_ends_at: null,
        timer_paused_remaining_ms: rem > 0 ? rem : null,
      });
    } else if (
      typeof activeLecture.timer_paused_remaining_ms === 'number' &&
      activeLecture.timer_paused_remaining_ms > 0
    ) {
      const endsAt = computeResumeEndIso(activeLecture.timer_paused_remaining_ms);
      await patchLecture({
        timer_ends_at: endsAt,
        timer_paused_remaining_ms: null,
      });
    }
  };

  const resetTimer = async () => {
    setShowTimerMenu(false);
    await patchLecture({
      timer_ends_at: null,
      timer_paused_remaining_ms: null,
    });
  };

  // Roster computations
  const rosterRows: RosterStudentRow[] = useMemo(() => {
    const scoreMap = new Map<string, number>();
    for (const r of responses) {
      scoreMap.set(
        r.user_id,
        (scoreMap.get(r.user_id) ?? 0) + (r.points_awarded ?? 0)
      );
    }
    return members.map((m) => ({
      userId: m.user_id,
      profile: m.profile ?? null,
      isBlocked: m.is_blocked,
      isOnline: onlineUserIds.has(m.user_id),
      totalPoints: scoreMap.get(m.user_id) ?? 0,
    }));
  }, [members, responses, onlineUserIds]);

  const onlineStudentCount = rosterRows.filter(
    (s) => s.isOnline && !s.isBlocked
  ).length;
  const activeEnrolledCount = rosterRows.filter((s) => !s.isBlocked).length;

  const handleKick = async (userId: string) => {
    await fetch('/api/admin/roster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classroomId: classroom.id, userId, action: 'kick' }),
    });
    await roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'student_kicked',
      payload: { userId },
    });
  };

  const handleBlock = async (userId: string) => {
    const res = await fetch('/api/admin/roster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classroomId: classroom.id, userId, action: 'block' }),
    });
    if (res.ok) {
      setMembers((prev) =>
        prev.map((m) => (m.user_id === userId ? { ...m, is_blocked: true } : m))
      );
      await roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'student_blocked',
        payload: { userId },
      });
    }
  };

  const handleUnblock = async (userId: string) => {
    const res = await fetch('/api/admin/roster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        classroomId: classroom.id,
        userId,
        action: 'unblock',
      }),
    });
    if (res.ok) {
      setMembers((prev) =>
        prev.map((m) =>
          m.user_id === userId ? { ...m, is_blocked: false } : m
        )
      );
    }
  };

  const currentIdx = selectedBlock
    ? lectureBlocks.findIndex((b) => b.id === selectedBlock.id)
    : -1;
  const prevBlock = currentIdx > 0 ? lectureBlocks[currentIdx - 1] : null;
  const nextBlock =
    currentIdx >= 0 && currentIdx < lectureBlocks.length - 1
      ? lectureBlocks[currentIdx + 1]
      : null;

  const contentBulletsTotal =
    selectedBlock?.type === 'content'
      ? ((selectedBlock.content_json as ContentBlockData).revealBullets?.length ?? 0)
      : 0;
  const revealStep = activeLecture?.reveal_step ?? 0;

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
      {/* TOP BAR */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 bg-[var(--topbar)] text-[var(--topbar-text)] border-b border-white/10 px-3 sm:px-4 flex items-center justify-between gap-2">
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
            title="Toggle Block Outline"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <Link
            href="/admin"
            title="Back to Classrooms"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0 hidden sm:block">
            <h1 className="text-sm font-bold truncate max-w-[200px]">
              {classroom.title}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(classroom.join_code);
              setCopiedCode(true);
              window.setTimeout(() => setCopiedCode(false), 1500);
            }}
            title="Copy Join Code"
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-amber-200 hover:bg-white/20 cursor-pointer"
          >
            <span>{classroom.join_code}</span>
            {copiedCode ? (
              <Check className="h-3 w-3 text-emerald-300" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>
        </div>

        {/* Center: Timer + Lecture Switcher */}
        <div className="flex items-center gap-2">
          {lectures.length > 0 && (
            <select
              value={activeLecture?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedLectureId(nextId);
                void fetch('/api/admin/classrooms', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: classroom.id,
                    activeLectureId: nextId,
                  }),
                }).then(() => setClassroom((c) => ({ ...c, active_lecture_id: nextId })));
              }}
              className="hidden md:block max-w-[220px] rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white"
            >
              {lectures.map((l) => (
                <option key={l.id} value={l.id} className="text-slate-900">
                  {l.is_live ? '● LIVE: ' : ''}
                  {l.title}
                </option>
              ))}
            </select>
          )}
          <CountdownPill
            timerEndsAt={activeLecture?.timer_ends_at ?? null}
            pausedRemainingMs={activeLecture?.timer_paused_remaining_ms ?? null}
          />
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex rounded-lg border border-white/15 bg-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setStudioMode('studio')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                studioMode === 'studio'
                  ? 'bg-[#F59E0B] text-[#0F172A]'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Presentation className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('library')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                studioMode === 'library'
                  ? 'bg-[#F59E0B] text-[#0F172A]'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Library</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setLeaderboardScope('overall');
              setLeaderboardOpen(true);
            }}
            title="Overall Classroom Leaderboard"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-2.5 text-xs font-bold text-amber-200 hover:bg-[#F59E0B]/25 cursor-pointer"
          >
            <Trophy className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leaderboard</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Dynamic Classroom Settings"
            aria-label="Classroom Settings"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Settings</span>
          </button>

          <a
            href={`/api/admin/export?classroomId=${classroom.id}`}
            title="Export CSV of attendance and scores"
            className="hidden sm:inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">CSV</span>
          </a>

          <ThemeToggle />

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* BODY */}
      <div className="pt-14 pb-20 flex-1 flex relative">
        {mobileOutlineOpen && (
          <div
            className="fixed inset-0 top-14 bottom-16 z-20 bg-black/40 lg:hidden"
            onClick={() => setMobileOutlineOpen(false)}
          />
        )}

        {/* COLLAPSIBLE LEFT OUTLINE (DND-KIT REORDERABLE) */}
        {studioMode === 'studio' && (
          <aside
            className={`${mobileOutlineOpen ? 'fixed flex' : 'hidden'} ${
              desktopOutlineOpen ? 'lg:sticky lg:flex' : 'lg:hidden'
            } top-14 bottom-16 lg:bottom-0 lg:h-[calc(100vh-3.5rem-4rem)] left-0 z-30 w-76 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface)] flex-col overflow-hidden shadow-xl lg:shadow-none`}
          >
            <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Slide Outline (Drag to Reorder)
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOutlineOpen(false)}
                  className="lg:hidden rounded-lg p-1 hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* New Lecture quick form */}
              <form onSubmit={handleCreateLecture} className="flex gap-1.5">
                <input
                  type="text"
                  value={newLectureTitle}
                  onChange={(e) => setNewLectureTitle(e.target.value)}
                  placeholder="New lecture title..."
                  className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
                <button
                  type="submit"
                  disabled={creatingLecture || !newLectureTitle.trim()}
                  className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-semibold hover:border-[#F59E0B] disabled:opacity-50 cursor-pointer"
                >
                  + Lec
                </button>
              </form>

              <button
                type="button"
                disabled={!activeLecture}
                onClick={() => setShowTemplatePicker(true)}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-3 py-2 text-xs font-bold text-[var(--primary-btn-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Interactive Block
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
              {!activeLecture ? (
                <p className="p-3 text-xs text-[var(--text-secondary)]">
                  Create a lecture above to add slides and quizzes.
                </p>
              ) : lectureBlocks.length === 0 ? (
                <p className="p-3 text-xs text-[var(--text-secondary)]">
                  No blocks yet. Click <strong>Add Interactive Block</strong> to begin.
                </p>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e) => void handleDragEndOutline(e)}
                >
                  <SortableContext
                    items={lectureBlocks.map((b) => b.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {lectureBlocks.map((block, idx) => (
                      <SortableOutlineItem
                        key={block.id}
                        block={block}
                        index={idx}
                        isSelected={block.id === selectedBlock?.id}
                        isLiveBlock={
                          block.id === activeLecture.current_block_id &&
                          activeLecture.is_live
                        }
                        onSelect={() => void selectAndPushBlock(block.id)}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              )}
            </div>
          </aside>
        )}

        {/* MAIN STAGE */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-5xl mx-auto w-full space-y-6">
          {studioMode === 'library' ? (
            <AdminLibraryManager
              classroomId={classroom.id}
              items={libraryItems}
              configuredTabs={classroomSettings.libraryTabs}
              onItemsChanged={(next) => {
                setLibraryItems(next);
                broadcastSync();
              }}
            />
          ) : !activeLecture ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center space-y-3">
              <p className="text-base font-bold">No lectures in this classroom</p>
              <p className="text-sm text-[var(--text-secondary)]">
                Use the left outline panel to create your first lecture session.
              </p>
            </div>
          ) : !selectedBlock ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center space-y-4">
              <p className="text-base font-bold">{activeLecture.title}</p>
              <p className="text-sm text-[var(--text-secondary)]">
                Add your first slide, quiz, word cloud, drag-and-drop, or 3D embed block.
              </p>
              <button
                type="button"
                onClick={() => setShowTemplatePicker(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-2.5 text-sm font-bold text-[var(--primary-btn-text)] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Choose Template
              </button>
            </div>
          ) : (
            <>
              {/* Block Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('present')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      viewMode === 'present'
                        ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--surface)]'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Present View
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      viewMode === 'edit'
                        ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--surface)]'
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Block
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDuplicateBlock()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteBlock()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              {viewMode === 'edit' ? (
                <AdminBlockEditor
                  key={selectedBlock.id}
                  block={selectedBlock}
                  onSave={handleSaveBlockEdit}
                />
              ) : (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-8 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                            {selectedBlock.type.replace('_', ' ')}
                          </span>
                          {activeLecture.is_live &&
                            activeLecture.current_block_id === selectedBlock.id && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Synced to Students
                              </span>
                            )}
                        </div>
                        <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
                          {selectedBlock.title}
                        </h2>
                      </div>
                    </div>

                    <BlockPlayer
                      key={selectedBlock.id}
                      block={selectedBlock}
                      revealStep={revealStep}
                      revealAnswer={activeLecture.reveal_answer}
                      isTimerExpired={false}
                      isSessionLive={true}
                      readOnly={true}
                    />
                  </div>

                  <LiveAnalyticsOverlay
                    block={selectedBlock}
                    responses={responses}
                    activeStudentCount={Math.max(
                      onlineStudentCount,
                      activeEnrolledCount
                    )}
                  />
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* TEMPLATE PICKER MODAL */}
      {showTemplatePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="max-w-2xl w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Add Interactive Block</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Choose a slide, quiz, word-cloud, drag-and-drop, or 3D embed template.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplatePicker(false)}
                className="rounded-lg p-1.5 hover:bg-[var(--surface-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {BLOCK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.type}
                  type="button"
                  onClick={() => void handleAddBlock(tpl)}
                  className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 hover:border-[#F59E0B] transition space-y-1 cursor-pointer"
                >
                  <p className="text-sm font-bold">{tpl.label}</p>
                  <p className="text-xs text-[var(--text-secondary)] leading-snug">
                    {tpl.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ADMIN ROSTER DRAWER */}
      <AdminRosterDrawer
        open={rosterOpen}
        onClose={() => setRosterOpen(false)}
        students={rosterRows}
        onKick={handleKick}
        onBlock={handleBlock}
        onUnblock={handleUnblock}
      />

      {/* LEADERBOARD MODAL (OVERALL & PER-LECTURE) */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        classroomId={classroom.id}
        classroomTitle={classroom.title}
        scope={leaderboardScope}
        onScopeChange={setLeaderboardScope}
        lectureId={activeLecture?.id ?? null}
        lectureTitle={activeLecture?.title ?? null}
        isAdmin={true}
        onlineUserIds={onlineUserIds}
        refreshKey={leaderboardRefreshKey}
        onKick={handleKick}
        onBlock={handleBlock}
        onUnblock={handleUnblock}
      />

      {/* DYNAMIC CLASSROOM SETTINGS MODAL */}
      <AdminClassroomSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        classroom={classroom}
        lectures={lectures}
        onClassroomUpdated={(updated) => {
          setClassroom(updated);
          setLeaderboardRefreshKey((k) => k + 1);
          broadcastSync();
        }}
        onLecturesUpdated={(nextLectures) => {
          setLectures(nextLectures);
          if (
            selectedLectureId &&
            !nextLectures.some((l) => l.id === selectedLectureId)
          ) {
            setSelectedLectureId(nextLectures[0]?.id ?? '');
            setSelectedBlockId(null);
          }
          broadcastSync();
        }}
      />

      {/* FIXED 4-CONTROL ADMIN BOTTOM BAR */}
      <footer className="fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-2 sm:px-6 flex items-center justify-between gap-2">
        {/* 1 & 2. Prev | Next Content / Reveal Answer | Next */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={!prevBlock}
            onClick={() => prevBlock && void selectAndPushBlock(prevBlock.id)}
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 sm:px-3.5 text-xs font-bold disabled:opacity-40 hover:border-[#F59E0B] dark:hover:border-[#FACC15] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {selectedBlock?.type === 'content' ? (
            <>
              <button
                type="button"
                disabled={revealStep >= contentBulletsTotal}
                onClick={() =>
                  void patchLecture({
                    reveal_step: Math.min(contentBulletsTotal, revealStep + 1),
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-3 sm:px-4 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-45 cursor-pointer"
              >
                <span>
                  Next Content ({Math.min(revealStep, contentBulletsTotal)}/
                  {contentBulletsTotal})
                </span>
              </button>
              {revealStep > 0 && (
                <button
                  type="button"
                  title="Reset revealed steps"
                  onClick={() => void patchLecture({ reveal_step: 0 })}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B] dark:hover:border-[#FACC15] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          ) : selectedBlock && selectedBlock.type !== 'embed' ? (
            <button
              type="button"
              onClick={() =>
                void patchLecture({
                  reveal_answer: !activeLecture?.reveal_answer,
                })
              }
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 sm:px-4 text-xs font-bold cursor-pointer ${
                activeLecture?.reveal_answer
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black'
              }`}
            >
              <Eye className="h-4 w-4" />
              <span>
                {activeLecture?.reveal_answer
                  ? 'Answer Revealed'
                  : 'Reveal Answer'}
              </span>
            </button>
          ) : (
            <span className="text-xs text-[var(--text-secondary)] px-2 hidden md:inline">
              Interactive Embed Active
            </span>
          )}

          <button
            type="button"
            disabled={!nextBlock}
            onClick={() => nextBlock && void selectAndPushBlock(nextBlock.id)}
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 sm:px-3.5 text-xs font-bold disabled:opacity-40 hover:border-[#F59E0B] dark:hover:border-[#FACC15] cursor-pointer"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={!activeLecture}
            onClick={() => {
              setLeaderboardScope('lecture');
              setLeaderboardOpen(true);
            }}
            title="Lecture Leaderboard (this lecture's score & attendance)"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-2.5 sm:px-3 text-xs font-bold text-amber-800 dark:border-[#FACC15]/50 dark:bg-[#FACC15]/15 dark:text-[#FACC15] hover:bg-[#F59E0B]/25 disabled:opacity-40 cursor-pointer"
          >
            <Trophy className="h-4 w-4" />
            <span className="hidden md:inline">Leaderboard</span>
          </button>
        </div>

        {/* 3 & 4. Timer + Go Live / End Session + Compact Roster */}
        <div className="flex items-center gap-1.5 sm:gap-2">
        <div className="relative">
          {showTimerMenu && (
            <div className="absolute bottom-14 right-0 w-60 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3 shadow-2xl space-y-2.5 z-50">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Countdown Timer
                </span>
                <button
                  type="button"
                  onClick={() => setShowTimerMenu(false)}
                  className="p-0.5 rounded hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {classroomSettings.timerPresets.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void startTimerMinutes(m)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] py-1.5 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={
                    !activeLecture?.timer_ends_at &&
                    !activeLecture?.timer_paused_remaining_ms
                  }
                  onClick={() => void togglePauseTimer()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {activeLecture?.timer_ends_at ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void resetTimer()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] py-1.5 text-xs font-semibold text-rose-600 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!activeLecture}
            onClick={() => setShowTimerMenu((s) => !s)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-bold hover:border-[#F59E0B] disabled:opacity-40 cursor-pointer"
          >
            <Timer className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
            <span className="hidden sm:inline">Timer</span>
          </button>
        </div>

        {/* 4. Go Live / End Session + Compact Roster */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!activeLecture}
            onClick={() =>
              void patchLecture({ is_live: !activeLecture?.is_live })
            }
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 sm:px-4 text-xs font-bold transition disabled:opacity-40 cursor-pointer ${
              activeLecture?.is_live
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {activeLecture?.is_live ? (
              <>
                <Square className="h-3.5 w-3.5" />
                <span className="hidden md:inline">End Session</span>
                <span className="md:hidden">End</span>
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Go Live</span>
                <span className="md:hidden">Live</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setRosterOpen(true)}
            title="Live Roster & Kick/Block"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
          >
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="tabular-nums">{onlineStudentCount}</span>
            <span className="hidden lg:inline">online</span>
          </button>
        </div>
        </div>
      </footer>
    </div>
  );
}
