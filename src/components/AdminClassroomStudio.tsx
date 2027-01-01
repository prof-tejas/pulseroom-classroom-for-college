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
  GitFork,
  GripVertical,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  PanelLeft,
  Pause,
  PenTool,
  Play,
  Plus,
  Presentation,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { isSuperAdminRole } from '@/lib/roles';
import { normalizeClassroomSettings } from '@/lib/settings';
import { ThemeToggle } from '@/components/ThemeToggle';
import { CountdownPill } from '@/components/CountdownPill';
import { BlockPlayer } from '@/components/BlockPlayer';
import { LiveAnalyticsOverlay } from '@/components/LiveAnalyticsOverlay';
import { AdminBlockEditor } from '@/components/AdminBlockEditor';
import { AdminLibraryManager } from '@/components/AdminLibraryManager';
import { AdminClassroomSettingsModal } from '@/components/AdminClassroomSettingsModal';
import { SlideDeckImporterModal } from '@/components/SlideDeckImporterModal';
import {
  buildWhiteboardSvgDataUrl,
  LiveInkOverlay,
  type InkStroke,
  type InkToolMode,
  type LaserPoint,
} from '@/components/LiveInkOverlay';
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
  Course,
  EmbedBlockData,
  Lecture,
  LectureBlock,
  LibraryItem,
  PresentationMetadata,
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
    desc: 'Markdown, KaTeX math, animated spotlight steps & NEP analogy toggle',
    defaultPoints: 0,
    defaultContent: {
      markdown:
        '### New Slide Heading\n\nExplain concepts with **Markdown** and math like $E = mc^2$.',
      revealBullets: ['First key takeaway', 'Second key takeaway'],
      calloutTitle: 'Key Concept',
      calloutBody: 'Summarize the core insight here.',
      calloutTone: 'tip',
      transition: 'slide',
      bulletAnimation: 'spotlight',
    },
  },
  {
    type: 'scq',
    label: 'SCQ (Single Choice)',
    desc: 'Radio options, 1 correct answer, explanation & Think-Pair-Share ready',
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
    type: 'hotspot',
    label: 'Tap-Diagram Heatmap',
    desc: 'Students tap a diagram; hall projector reveals live tap heatmap',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'Tap directly on the diagram where the target condition occurs:',
      imageUrl: '',
      targetX: 50,
      targetY: 50,
      toleranceRadius: 12,
      explanation: 'Target zone highlighted in green.',
    },
  },
  {
    type: 'slider',
    label: 'Estimation Slider',
    desc: 'Students slide an estimate; shows live class distribution histogram',
    defaultPoints: 10,
    defaultContent: {
      prompt: 'Estimate the value using the slider:',
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      targetValue: 50,
      tolerance: 8,
      explanation: 'Compare your intuition against the exact target.',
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
    desc: 'Sandboxed Three.js / HTML+JS snippet with synced simulation step cues',
    defaultPoints: 0,
    defaultContent: {
      description: 'Interactive simulation / 3D visual',
      mode: 'html',
      html: '<div style="display:grid;place-items:center;height:100vh;color:#fff;font-family:sans-serif;background:#0f172a"><h2>Interactive HTML / Three.js Canvas</h2></div>',
      height: 400,
      embedSteps: [],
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
  dragDisabled,
  onSelect,
}: {
  block: LectureBlock;
  index: number;
  isSelected: boolean;
  isLiveBlock: boolean;
  dragDisabled: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id, disabled: dragDisabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const imp = (block.content_json as PresentationMetadata | undefined)
    ?.importanceLevel;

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
      {!dragDisabled && (
        <button
          type="button"
          aria-label="Drag to reorder block"
          className="touch-none cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 shrink-0"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}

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
          {isLiveBlock && (
            <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
              LIVE
            </span>
          )}
        </div>
      </button>
    </div>
  );
}

interface AdminClassroomStudioProps {
  profile: Profile;
  initialClassroom: Classroom;
  initialCourses?: Course[];
  allCohorts?: Array<{ id: string; title: string }>;
  initialLectures: Lecture[];
  initialBlocks: LectureBlock[];
  initialMembers: ClassroomMember[];
  initialResponses: StudentResponse[];
  initialLibraryItems: LibraryItem[];
  initialRemoteMode?: boolean;
}

export function AdminClassroomStudio({
  profile,
  initialClassroom,
  initialCourses = [],
  allCohorts = [],
  initialLectures,
  initialBlocks,
  initialMembers,
  initialResponses,
  initialLibraryItems,
  initialRemoteMode = false,
}: AdminClassroomStudioProps) {
  const router = useRouter();
  const isSuperAdmin = isSuperAdminRole(profile.role);

  const [classroom, setClassroom] = useState<Classroom>(initialClassroom);
  const [courses, setCourses] = useState<Course[]>(initialCourses);
  const [lectures, setLectures] = useState<Lecture[]>(initialLectures);
  const [blocks, setBlocks] = useState<LectureBlock[]>(initialBlocks);
  const [members, setMembers] = useState<ClassroomMember[]>(initialMembers);
  const [responses, setResponses] =
    useState<StudentResponse[]>(initialResponses);
  const [libraryItems, setLibraryItems] =
    useState<LibraryItem[]>(initialLibraryItems);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    const liveLec = initialLectures.find((l) => l.is_live);
    if (liveLec?.course_id) return liveLec.course_id;
    const ownCourse = initialCourses.find((c) => c.faculty_id === profile.id);
    if (ownCourse) return ownCourse.id;
    return '__all__';
  });

  const [selectedLectureId, setSelectedLectureId] = useState<string>(() => {
    const live = initialLectures.find((l) => l.is_live);
    return (
      live?.id ??
      initialClassroom.active_lecture_id ??
      initialLectures[0]?.id ??
      ''
    );
  });

  const filteredLectures = useMemo(() => {
    if (selectedCourseId === '__all__') return lectures;
    return lectures.filter((l) => l.course_id === selectedCourseId);
  }, [lectures, selectedCourseId]);

  const activeLecture = useMemo(() => {
    return (
      filteredLectures.find((l) => l.id === selectedLectureId) ??
      lectures.find((l) => l.id === selectedLectureId) ??
      filteredLectures[0] ??
      lectures[0] ??
      null
    );
  }, [filteredLectures, lectures, selectedLectureId]);

  const myCourseIds = useMemo(
    () =>
      new Set(
        courses.filter((c) => c.faculty_id === profile.id).map((c) => c.id)
      ),
    [courses, profile.id]
  );

  const canEditActiveLecture = useMemo(() => {
    if (!activeLecture) return true;
    if (isSuperAdmin) return true;
    if (activeLecture.owner_id === profile.id) return true;
    if (activeLecture.course_id && myCourseIds.has(activeLecture.course_id)) {
      return true;
    }
    if (!activeLecture.owner_id && !activeLecture.course_id) {
      return classroom.admin_id === profile.id;
    }
    return false;
  }, [activeLecture, isSuperAdmin, profile.id, myCourseIds, classroom.admin_id]);

  const activeCourse = useMemo(() => {
    if (activeLecture?.course_id) {
      return courses.find((c) => c.id === activeLecture.course_id) ?? null;
    }
    if (selectedCourseId !== '__all__') {
      return courses.find((c) => c.id === selectedCourseId) ?? null;
    }
    return null;
  }, [courses, activeLecture, selectedCourseId]);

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

  // Dry-run sandbox state for peer read-only showcase
  const [dryRunStep, setDryRunStep] = useState(0);
  const [dryRunReveal, setDryRunReveal] = useState(false);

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

  // Studio display modes
  const [studioMode, setStudioMode] = useState<'studio' | 'library'>('studio');
  const [viewMode, setViewMode] = useState<'present' | 'edit'>('present');
  const [zenMode, setZenMode] = useState(false);
  const [remoteMode, setRemoteMode] = useState(initialRemoteMode);
  const [showRemoteModal, setShowRemoteModal] = useState(false);

  const [desktopOutlineOpen, setDesktopOutlineOpen] = useState(true);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [showImporterModal, setShowImporterModal] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardScope, setLeaderboardScope] =
    useState<LeaderboardScope>('overall');
  const [leaderboardCourseId, setLeaderboardCourseId] = useState<string | null>(
    () => activeCourse?.id ?? null
  );
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  // Forms for creating courses, lectures, or cross-cohort cloning
  const [showNewCourseForm, setShowNewCourseForm] = useState(false);
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseCode, setNewCourseCode] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);

  const [newLectureTitle, setNewLectureTitle] = useState('');
  const [creatingLecture, setCreatingLecture] = useState(false);

  const [cloneCohortOpen, setCloneCohortOpen] = useState(false);
  const [targetCloneCohortId, setTargetCloneCohortId] = useState(classroom.id);
  const [forking, setForking] = useState(false);

  // Conflict guard when faculty already live in another classroom
  const [liveConflict, setLiveConflict] = useState<{
    classroomTitle: string;
    lectureTitle: string;
  } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  // Ephemeral Laser Pointer & Ink Whiteboard state
  const [inkToolMode, setInkToolMode] = useState<InkToolMode>('off');
  const [inkStrokes, setInkStrokes] = useState<InkStroke[]>([]);
  const [redoStrokes, setRedoStrokes] = useState<InkStroke[]>([]);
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

  const canEditCohort = useMemo(
    () =>
      isSuperAdmin || !classroom.admin_id || classroom.admin_id === profile.id,
    [isSuperAdmin, classroom.admin_id, profile.id]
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
      .on('broadcast', { event: 'sync_state' }, async () => {
        const { data } = await supabase
          .from('lectures')
          .select('*')
          .eq('classroom_id', classroom.id)
          .order('order_index', { ascending: true });
        if (data) setLectures(data as Lecture[]);
      })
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

  const broadcastInk = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      if (!canEditActiveLecture || !activeLecture) return;
      void roomChannelRef.current?.send({
        type: 'broadcast',
        event,
        payload: { ...payload, lectureId: activeLecture.id },
      });
    },
    [canEditActiveLecture, activeLecture]
  );

  const handleAddStroke = (stroke: InkStroke) => {
    setInkStrokes((prev) => [...prev, stroke]);
    setRedoStrokes([]);
    broadcastInk('ink_stroke', { stroke });
  };

  const handleUndoStroke = useCallback(() => {
    setInkStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const next = prev.slice(0, -1);
      setRedoStrokes((r) => [...r, last]);
      broadcastInk('ink_replace', { strokes: next });
      return next;
    });
  }, [broadcastInk]);

  const handleRedoStroke = useCallback(() => {
    setRedoStrokes((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const restored = prevRedo[prevRedo.length - 1];
      const nextRedo = prevRedo.slice(0, -1);
      setInkStrokes((prevStrokes) => {
        const nextStrokes = [...prevStrokes, restored];
        broadcastInk('ink_replace', { strokes: nextStrokes });
        return nextStrokes;
      });
      return nextRedo;
    });
  }, [broadcastInk]);

  const handleMoveLaser = (point: LaserPoint) => {
    setLaserPoint(point);
    broadcastInk('laser_move', { laser: point });
  };

  const handleClearInk = useCallback(() => {
    setInkStrokes([]);
    setRedoStrokes([]);
    setLaserPoint((p) => ({ ...p, active: false }));
    broadcastInk('ink_clear', {});
  }, [broadcastInk]);

  const handleToggleWhiteboard = useCallback(() => {
    setWhiteboardOpen((prev) => {
      const next = !prev;
      if (next) setInkToolMode('pen');
      else setInkToolMode('off');
      broadcastInk('board_toggle', { open: next });
      return next;
    });
  }, [broadcastInk]);

  const handlePinWhiteboardToLibrary = async (strokes: InkStroke[]) => {
    const svg = buildWhiteboardSvgDataUrl(strokes);
    const html = `<!DOCTYPE html><html><body style="margin:0;background:#0f172a;display:grid;place-items:center;height:100vh;">${svg}</body></html>`;
    const res = await fetch('/api/admin/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        classroomId: classroom.id,
        courseId: activeLecture?.course_id ?? null,
        tab_name: classroomSettings.libraryTabs[0] ?? 'Cheat sheet',
        category_tag: activeLecture?.title ?? 'Whiteboard',
        title: `Live Whiteboard Sketch (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        item_type: 'embed',
        content_json: {
          mode: 'html',
          description: `Pinned live during ${activeLecture?.title ?? 'lecture'}`,
          html,
          height: 360,
        },
      }),
    });
    const data = (await res.json()) as { item?: LibraryItem };
    if (res.ok && data.item) {
      setLibraryItems((prev) => [...prev, data.item!]);
      broadcastSync();
    }
  };

  const patchLecture = useCallback(
    async (patch: {
      is_live?: boolean;
      is_exam_mode?: boolean;
      active_round?: number;
      current_block_id?: string | null;
      reveal_step?: number;
      reveal_answer?: boolean;
      timer_ends_at?: string | null;
      timer_paused_remaining_ms?: number | null;
      forceEndOtherClassroomLive?: boolean;
    }) => {
      if (!activeLecture || !canEditActiveLecture) return;
      setActionError(null);

      // Optimistic local state (snapshot previous in case request fails)
      const previousLectures = lectures;
      const optPatch = { ...patch };
      delete optPatch.forceEndOtherClassroomLive;

      if (!patch.is_live) {
        setLectures((prev) =>
          prev.map((l) => (l.id === activeLecture.id ? { ...l, ...optPatch } : l))
        );
      }

      if (typeof patch.is_exam_mode === 'boolean') {
        broadcastInk('exam_mode_toggle', { isExamMode: patch.is_exam_mode });
      }

      const res = await fetch('/api/admin/lectures', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeLecture.id,
          classroomId: classroom.id,
          ...patch,
        }),
      });
      const data = (await res.json()) as {
        lecture?: Lecture;
        schemaWarning?: string;
        conflictOtherClassroom?: boolean;
        conflictClassroomTitle?: string;
        conflictLectureTitle?: string;
        error?: string;
      };

      if (res.status === 409 && data.conflictOtherClassroom) {
        setLectures(previousLectures);
        setLiveConflict({
          classroomTitle: data.conflictClassroomTitle ?? 'Another classroom',
          lectureTitle: data.conflictLectureTitle ?? 'Live lecture',
        });
        return;
      }

      if (!res.ok) {
        setLectures(previousLectures);
        setActionError(data.error ?? 'Failed to update live lecture.');
        return;
      }

      if (data.schemaWarning) {
        setActionError(data.schemaWarning);
      }

      if (data.lecture) {
        setLectures((prev) =>
          prev.map((l) => {
            if (l.id === data.lecture!.id) return data.lecture!;
            if (patch.is_live === true) {
              if (classroomSettings.liveConcurrencyMode === 'single') {
                return { ...l, is_live: false };
              }
              if (
                activeLecture.course_id &&
                l.course_id === activeLecture.course_id
              ) {
                return { ...l, is_live: false };
              }
            }
            return l;
          })
        );
        broadcastSync();
      }
    },
    [
      activeLecture,
      canEditActiveLecture,
      classroom.id,
      classroomSettings.liveConcurrencyMode,
      broadcastSync,
      broadcastInk,
      lectures,
    ]
  );

  const selectAndPushBlock = useCallback(
    async (blockId: string) => {
      setSelectedBlockId(blockId);
      setMobileOutlineOpen(false);
      setDryRunStep(0);
      setDryRunReveal(false);
      if (inkStrokes.length > 0 && !whiteboardOpen) {
        handleClearInk();
      }
      if (!canEditActiveLecture) {
        // Local dry-run showcase only
        return;
      }
      await patchLecture({
        current_block_id: blockId,
        reveal_step: 0,
        reveal_answer: false,
        ...((activeLecture?.active_round ?? 1) !== 1 ? { active_round: 1 } : {}),
      });
    },
    [
      canEditActiveLecture,
      patchLecture,
      inkStrokes.length,
      whiteboardOpen,
      handleClearInk,
      activeLecture?.active_round,
    ]
  );

  const currentIdx = selectedBlock
    ? lectureBlocks.findIndex((b) => b.id === selectedBlock.id)
    : -1;
  const prevBlock = currentIdx > 0 ? lectureBlocks[currentIdx - 1] : null;
  const nextBlock =
    currentIdx >= 0 && currentIdx < lectureBlocks.length - 1
      ? lectureBlocks[currentIdx + 1]
      : null;

  const contentStepsTotal = useMemo(() => {
    if (!selectedBlock) return 0;
    if (selectedBlock.type === 'content') {
      return (
        (selectedBlock.content_json as ContentBlockData).revealBullets?.length ??
        0
      );
    }
    if (selectedBlock.type === 'embed') {
      return (
        (selectedBlock.content_json as EmbedBlockData).embedSteps?.length ?? 0
      );
    }
    return 0;
  }, [selectedBlock]);

  const effectiveRevealStep = canEditActiveLecture
    ? (activeLecture?.reveal_step ?? 0)
    : dryRunStep;
  const effectiveRevealAnswer = canEditActiveLecture
    ? Boolean(activeLecture?.reveal_answer)
    : dryRunReveal;

  // Continuous flow advance (wireless clicker / Space / ArrowRight)
  const advanceFlowBeat = useCallback(async () => {
    if (!selectedBlock) return;
    if (
      (selectedBlock.type === 'content' || selectedBlock.type === 'embed') &&
      effectiveRevealStep < contentStepsTotal
    ) {
      if (canEditActiveLecture) {
        await patchLecture({ reveal_step: effectiveRevealStep + 1 });
      } else {
        setDryRunStep((s) => s + 1);
      }
      return;
    }

    if (
      selectedBlock.type !== 'content' &&
      selectedBlock.type !== 'embed' &&
      !effectiveRevealAnswer
    ) {
      if (canEditActiveLecture) {
        await patchLecture({ reveal_answer: true });
      } else {
        setDryRunReveal(true);
      }
      return;
    }

    if (nextBlock) {
      await selectAndPushBlock(nextBlock.id);
    }
  }, [
    selectedBlock,
    effectiveRevealStep,
    contentStepsTotal,
    effectiveRevealAnswer,
    canEditActiveLecture,
    patchLecture,
    nextBlock,
    selectAndPushBlock,
  ]);

  const stepBackFlow = useCallback(async () => {
    if (!selectedBlock) return;
    if (
      (selectedBlock.type === 'content' || selectedBlock.type === 'embed') &&
      effectiveRevealStep > 0
    ) {
      if (canEditActiveLecture) {
        await patchLecture({ reveal_step: effectiveRevealStep - 1 });
      } else {
        setDryRunStep((s) => Math.max(0, s - 1));
      }
      return;
    }
    if (prevBlock) {
      await selectAndPushBlock(prevBlock.id);
    }
  }, [
    selectedBlock,
    effectiveRevealStep,
    canEditActiveLecture,
    patchLecture,
    prevBlock,
    selectAndPushBlock,
  ]);

  // Global keyboard / clicker shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (studioMode !== 'studio' || viewMode !== 'present' || remoteMode) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (showTemplatePicker || showImporterModal || settingsOpen || leaderboardOpen) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        void advanceFlowBeat();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        void stepBackFlow();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setZenMode((z) => !z);
      } else if (e.key.toLowerCase() === 'l' && canEditActiveLecture) {
        e.preventDefault();
        setInkToolMode((m) => (m === 'laser' ? 'off' : 'laser'));
      } else if (e.key.toLowerCase() === 'p' && canEditActiveLecture) {
        e.preventDefault();
        setInkToolMode((m) => (m === 'pen' ? 'off' : 'pen'));
      } else if (e.key.toLowerCase() === 'w' && canEditActiveLecture) {
        e.preventDefault();
        handleToggleWhiteboard();
      } else if (e.key.toLowerCase() === 'c' && canEditActiveLecture) {
        e.preventDefault();
        handleClearInk();
      } else if (e.key === 'Escape') {
        if (whiteboardOpen) handleToggleWhiteboard();
        else if (inkToolMode !== 'off') setInkToolMode('off');
        else if (zenMode) setZenMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studioMode,
    viewMode,
    remoteMode,
    showTemplatePicker,
    showImporterModal,
    settingsOpen,
    leaderboardOpen,
    advanceFlowBeat,
    stepBackFlow,
    canEditActiveLecture,
    handleToggleWhiteboard,
    handleClearInk,
    whiteboardOpen,
    inkToolMode,
    zenMode,
  ]);

  const handleDragEndOutline = async (event: DragEndEvent) => {
    if (!canEditActiveLecture) return;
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
      body: JSON.stringify({
        lectureId: activeLecture?.id,
        orderedIds: reordered.map((b) => b.id),
      }),
    });
    broadcastSync();
  };

  const handleAddBlock = async (tpl: (typeof BLOCK_TEMPLATES)[number]) => {
    if (!activeLecture || !canEditActiveLecture) return;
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
    const data = (await res.json()) as { block?: LectureBlock; error?: string };
    if (res.ok && data.block) {
      setBlocks((prev) => [...prev, data.block!]);
      setShowTemplatePicker(false);
      setViewMode('edit');
      await selectAndPushBlock(data.block.id);
    } else if (data.error) {
      setActionError(data.error);
    }
  };

  const handleImportDeckSlides = async (
    items: Array<{
      type: BlockType;
      title: string;
      content_json: Record<string, unknown>;
      points: number;
    }>
  ) => {
    if (!activeLecture || !canEditActiveLecture) return;
    const res = await fetch('/api/admin/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lectureId: activeLecture.id,
        items,
      }),
    });
    const data = (await res.json()) as { blocks?: LectureBlock[]; error?: string };
    if (!res.ok || !data.blocks) {
      throw new Error(data.error ?? 'Failed to import slides');
    }
    setBlocks((prev) => [...prev, ...data.blocks!]);
    if (data.blocks[0]) {
      await selectAndPushBlock(data.blocks[0].id);
    }
    broadcastSync();
  };

  const handleDuplicateBlock = async () => {
    if (!activeLecture || !selectedBlock || !canEditActiveLecture) return;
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
    if (!selectedBlock || !canEditActiveLecture) return;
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
    if (!canEditActiveLecture) return;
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

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    setCreatingCourse(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId: classroom.id,
          title: newCourseTitle.trim(),
          courseCode: newCourseCode.trim(),
        }),
      });
      const data = (await res.json()) as { course?: Course; error?: string };
      if (!res.ok || !data.course) {
        setActionError(data.error ?? 'Failed to create course.');
        return;
      }
      setCourses((prev) => [...prev, data.course!]);
      setSelectedCourseId(data.course.id);
      setNewCourseTitle('');
      setNewCourseCode('');
      setShowNewCourseForm(false);
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleCreateLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLectureTitle.trim()) return;
    setCreatingLecture(true);
    setActionError(null);

    const targetCourseId =
      selectedCourseId !== '__all__' && myCourseIds.has(selectedCourseId)
        ? selectedCourseId
        : (courses.find((c) => c.faculty_id === profile.id)?.id ?? null);

    try {
      const res = await fetch('/api/admin/lectures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId: classroom.id,
          courseId: targetCourseId,
          title: newLectureTitle.trim(),
        }),
      });
      const data = (await res.json()) as { lecture?: Lecture; error?: string };
      if (res.ok && data.lecture) {
        setLectures((prev) => [...prev, data.lecture!]);
        setSelectedLectureId(data.lecture.id);
        setSelectedBlockId(null);
        setNewLectureTitle('');
      } else if (data.error) {
        setActionError(data.error);
      }
    } finally {
      setCreatingLecture(false);
    }
  };

  const handleForkLecture = async (targetClsId?: string) => {
    if (!activeLecture) return;
    setForking(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/lectures/fork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceLectureId: activeLecture.id,
          targetClassroomId: targetClsId ?? classroom.id,
        }),
      });
      const data = (await res.json()) as {
        lecture?: Lecture;
        blocks?: LectureBlock[];
        error?: string;
      };
      if (!res.ok || !data.lecture) {
        setActionError(data.error ?? 'Failed to clone lecture.');
        return;
      }
      setCloneCohortOpen(false);
      if (data.lecture.classroom_id !== classroom.id) {
        router.push(`/admin/classroom/${data.lecture.classroom_id}`);
        return;
      }
      setLectures((prev) => [...prev, data.lecture!]);
      if (data.blocks) {
        setBlocks((prev) => [...prev, ...data.blocks!]);
      }
      if (data.lecture.course_id) {
        setSelectedCourseId(data.lecture.course_id);
      }
      setSelectedLectureId(data.lecture.id);
      setSelectedBlockId(data.lecture.current_block_id ?? null);
    } finally {
      setForking(false);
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

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  const speakerNotes =
    ((selectedBlock?.content_json ?? {}) as PresentationMetadata).speakerNotes ?? '';
  const isQuizBlock =
    selectedBlock &&
    selectedBlock.type !== 'content' &&
    selectedBlock.type !== 'embed';
  const activeRound = activeLecture?.active_round ?? 1;
  const blockResponseCount = selectedBlock
    ? responses.filter(
        (r) =>
          r.block_id === selectedBlock.id &&
          (r.round_number ?? 1) === activeRound
      ).length
    : 0;

  // =========================================================================
  // PHONE-AS-CLICKER REMOTE CONTROLLER (?remote=1)
  // =========================================================================
  if (remoteMode) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] p-4 flex flex-col justify-between max-w-lg mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-[#FACC15]">
              Faculty Phone Remote (Private)
            </span>
            <h1 className="text-base font-bold truncate">
              {classroom.title} · {activeLecture?.title ?? 'No lecture'}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setRemoteMode(false)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            Full Studio
          </button>
        </div>

        {!canEditActiveLecture ? (
          <div className="rounded-2xl border border-amber-400/60 bg-amber-500/10 p-5 text-sm space-y-2">
            <p className="font-bold">Read-Only Peer Lecture</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Switch to one of your own lectures to use remote live controls.
            </p>
          </div>
        ) : (
          <div className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">
                  Slide {currentIdx + 1} / {lectureBlocks.length}
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {onlineStudentCount} online · {blockResponseCount} answered
                </span>
              </div>
              <p className="text-base font-bold">{selectedBlock?.title ?? 'None'}</p>
              <CountdownPill
                timerEndsAt={activeLecture?.timer_ends_at ?? null}
                pausedRemainingMs={activeLecture?.timer_paused_remaining_ms ?? null}
              />
            </div>

            {speakerNotes && (
              <div className="rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-[#FACC15]">
                  Private Speaker Notes
                </p>
                <p className="text-sm whitespace-pre-wrap">{speakerNotes}</p>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void advanceFlowBeat()}
                className="w-full min-h-[76px] rounded-2xl bg-[var(--primary-btn)] text-[var(--primary-btn-text)] text-lg font-extrabold flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <span>NEXT BEAT / SLIDE</span>
                <ChevronRight className="h-6 w-6" />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void stepBackFlow()}
                  className="min-h-[52px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] font-bold text-sm flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                {isQuizBlock ? (
                  <button
                    type="button"
                    onClick={() =>
                      void patchLecture({
                        reveal_answer: !activeLecture?.reveal_answer,
                      })
                    }
                    className="min-h-[52px] rounded-xl bg-[#F59E0B] text-[#0F172A] font-bold text-sm cursor-pointer"
                  >
                    {activeLecture?.reveal_answer ? 'Hide Reveal' : 'Reveal Answer'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleWhiteboard}
                    className="min-h-[52px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] font-bold text-sm cursor-pointer"
                  >
                    {whiteboardOpen ? 'Close Board' : 'Whiteboard (W)'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => void startTimerMinutes(1)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] cursor-pointer"
                >
                  ⏱ 1m Timer
                </button>
                {isQuizBlock ? (
                  <button
                    type="button"
                    onClick={() =>
                      void patchLecture({
                        active_round: activeRound + 1,
                        reveal_answer: false,
                        timer_ends_at: computeTimerEndIso(1),
                      })
                    }
                    className="min-h-[44px] rounded-xl border border-[#F59E0B] bg-[#F59E0B]/15 cursor-pointer"
                  >
                    Round {activeRound + 1} (60s)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen(true)}
                    className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] cursor-pointer"
                  >
                    🏆 Board
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRosterOpen(true)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] cursor-pointer"
                >
                  👥 Kick ({onlineStudentCount})
                </button>
              </div>

              <button
                type="button"
                disabled={!activeLecture}
                onClick={() =>
                  void patchLecture({ is_live: !activeLecture?.is_live })
                }
                className={`w-full min-h-[46px] rounded-xl font-bold text-xs cursor-pointer ${
                  activeLecture?.is_live
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                {activeLecture?.is_live ? 'Go Offline' : 'Go Online'}
              </button>
            </div>
          </div>
        )}

        <AdminRosterDrawer
          open={rosterOpen}
          onClose={() => setRosterOpen(false)}
          students={rosterRows}
          onKick={handleKick}
          onBlock={handleBlock}
          onUnblock={handleUnblock}
        />
        <LeaderboardModal
          open={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
          classroomId={classroom.id}
          classroomTitle={classroom.title}
          scope={leaderboardScope}
          onScopeChange={setLeaderboardScope}
          lectureId={activeLecture?.id ?? null}
          lectureTitle={activeLecture?.title ?? null}
          courseId={leaderboardCourseId}
          courseTitle={activeCourse?.title ?? null}
          courses={courses}
          onCourseChange={setLeaderboardCourseId}
          isAdmin={true}
          onlineUserIds={onlineUserIds}
          refreshKey={leaderboardRefreshKey}
          onKick={handleKick}
          onBlock={handleBlock}
          onUnblock={handleUnblock}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)] flex flex-col">
      {/* TOP BAR (Hidden in Single-Screen Zen Projector Mode) */}
      {!zenMode && (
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
              <h1 className="text-sm font-bold truncate max-w-[180px]">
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

          <div className="flex items-center gap-2">
            {filteredLectures.length > 0 && (
              <select
                value={activeLecture?.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedLectureId(nextId);
                  setDryRunStep(0);
                  setDryRunReveal(false);
                }}
                className="hidden md:block max-w-[200px] rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white"
              >
                {filteredLectures.map((l) => (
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

            {canEditActiveLecture && activeLecture && (
              <button
                type="button"
                onClick={() =>
                  void patchLecture({
                    is_exam_mode: !activeLecture.is_exam_mode,
                  })
                }
                title={
                  activeLecture.is_exam_mode
                    ? 'Exam On: All slides are UNLOCKED for students. Click to switch back to Lecture On.'
                    : 'Lecture On: Future slides are LOCKED until presented. Click to turn Exam On and unlock all slides.'
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-extrabold transition cursor-pointer ${
                  activeLecture.is_exam_mode
                    ? 'border-rose-400 bg-rose-500 text-white shadow-xs'
                    : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                }`}
              >
                {activeLecture.is_exam_mode ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Exam On</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Lecture On</span>
                  </>
                )}
              </button>
            )}
          </div>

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

            {studioMode === 'studio' && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('present');
                  setZenMode(true);
                }}
                title="Zen Single-Screen Projector Mode (Shortcut: F)"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Zen Present</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setLeaderboardCourseId(activeCourse?.id ?? null);
                setLeaderboardScope('overall');
                setLeaderboardOpen(true);
              }}
              title="Cohort & Course Leaderboard"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-2.5 text-xs font-bold text-amber-200 hover:bg-[#F59E0B]/25 cursor-pointer"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Leaderboard</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRemoteModal(true)}
              title="Open Phone-as-Clicker Remote"
              className="hidden sm:inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Cohort & NEP Settings"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>

            <a
              href={`/api/admin/export?classroomId=${classroom.id}${
                activeCourse ? `&courseId=${activeCourse.id}` : ''
              }`}
              title="Export CSV"
              className="hidden sm:inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" />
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
      )}

      {/* BODY */}
      <div className={`${zenMode ? 'pt-3 pb-20' : 'pt-14 pb-20'} flex-1 flex relative`}>
        {!zenMode && mobileOutlineOpen && (
          <div
            className="fixed inset-0 top-14 bottom-16 z-20 bg-black/40 lg:hidden"
            onClick={() => setMobileOutlineOpen(false)}
          />
        )}

        {/* COLLAPSIBLE LEFT OUTLINE WITH OPTION-B COURSE TRACKS */}
        {!zenMode && studioMode === 'studio' && (
          <aside
            className={`${mobileOutlineOpen ? 'fixed flex' : 'hidden'} ${
              desktopOutlineOpen ? 'lg:sticky lg:flex' : 'lg:hidden'
            } top-14 bottom-16 lg:bottom-0 lg:h-[calc(100vh-3.5rem-4rem)] left-0 z-30 w-80 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface)] flex-col overflow-hidden shadow-xl lg:shadow-none`}
          >
            {/* Option B Course Switcher */}
            <div className="p-3 border-b border-[var(--border-subtle)] space-y-2 bg-[var(--surface-muted)]/35">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Course Tracks in Cohort
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewCourseForm((s) => !s)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold hover:border-[#F59E0B] cursor-pointer"
                >
                  + My Course
                </button>
              </div>

              {showNewCourseForm && (
                <form onSubmit={handleCreateCourse} className="space-y-1.5 pt-1">
                  <input
                    type="text"
                    required
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    placeholder="Course title (e.g. Signals & Waves)"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCourseCode}
                      onChange={(e) => setNewCourseCode(e.target.value)}
                      placeholder="Code (e.g. ECE204)"
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs font-mono"
                    />
                    <button
                      type="submit"
                      disabled={creatingCourse}
                      className="rounded-lg bg-[var(--primary-btn)] px-3 py-1 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              <select
                value={selectedCourseId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setSelectedCourseId(cid);
                  const firstLec =
                    cid === '__all__'
                      ? lectures[0]
                      : lectures.find((l) => l.course_id === cid);
                  if (firstLec) setSelectedLectureId(firstLec.id);
                }}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="__all__">All Faculty Courses ({courses.length})</option>
                {courses.map((c) => {
                  const mine = c.faculty_id === profile.id;
                  const facName =
                    c.faculty_profile?.full_name ||
                    c.faculty_profile?.email ||
                    'Peer Faculty';
                  return (
                    <option key={c.id} value={c.id}>
                      {mine ? '★ My Course: ' : `🔒 View-Only (${facName}): `}
                      {c.title}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Slide Outline {canEditActiveLecture ? '(Drag)' : '(View Only)'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOutlineOpen(false)}
                  className="lg:hidden rounded-lg p-1 hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateLecture} className="flex gap-1.5">
                <input
                  type="text"
                  value={newLectureTitle}
                  onChange={(e) => setNewLectureTitle(e.target.value)}
                  placeholder="New lecture in my course..."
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

              {canEditActiveLecture && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!activeLecture}
                    onClick={() => setShowTemplatePicker(true)}
                    className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--primary-btn)] px-2.5 py-2 text-xs font-bold text-[var(--primary-btn-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Block
                  </button>
                  <button
                    type="button"
                    disabled={!activeLecture}
                    onClick={() => setShowImporterModal(true)}
                    className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2 text-xs font-bold hover:border-[#F59E0B] disabled:opacity-50 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Import Deck
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
              {!activeLecture ? (
                <p className="p-3 text-xs text-[var(--text-secondary)]">
                  Create a lecture above to add slides, PPTX decks, and interactive blocks.
                </p>
              ) : lectureBlocks.length === 0 ? (
                <p className="p-3 text-xs text-[var(--text-secondary)]">
                  No slides yet. Click <strong>Add Block</strong> or <strong>Import Deck</strong>.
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
                        dragDisabled={!canEditActiveLecture}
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
        <main
          className={`flex-1 min-w-0 w-full mx-auto space-y-5 ${
            zenMode
              ? 'px-4 sm:px-10 py-3 max-w-6xl'
              : 'px-4 sm:px-6 lg:px-8 py-6 max-w-5xl'
          }`}
        >
          {actionError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-700/60 dark:bg-rose-950/30 dark:text-rose-200 flex items-center justify-between gap-2">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {studioMode === 'library' ? (
            <AdminLibraryManager
              classroomId={classroom.id}
              courseId={
                activeCourse && myCourseIds.has(activeCourse.id)
                  ? activeCourse.id
                  : null
              }
              currentUserId={profile.id}
              isSuperAdmin={isSuperAdmin}
              items={libraryItems}
              configuredTabs={classroomSettings.libraryTabs}
              onItemsChanged={(next) => {
                setLibraryItems(next);
                broadcastSync();
              }}
            />
          ) : !activeLecture ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center space-y-3">
              <p className="text-base font-bold">No lectures in this view</p>
              <p className="text-sm text-[var(--text-secondary)]">
                Create a lecture in the left panel or switch to another faculty course track.
              </p>
            </div>
          ) : (
            <>
              {/* PEER READ-ONLY SHOWCASE BANNER */}
              {!canEditActiveLecture && (
                <div className="rounded-2xl border border-[#F59E0B]/60 bg-[#F59E0B]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#FACC15]" />
                    <div>
                      <span className="font-bold">
                        Peer Read-Only Showcase ({activeCourse?.title ?? 'Peer Lecture'})
                      </span>
                      <span className="block text-[var(--text-secondary)]">
                        Preview slides &amp; animations safely in Dry-Run Sandbox without affecting live class state, or fork a copy into your own studio.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={forking}
                    onClick={() => void handleForkLecture(classroom.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-3.5 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer disabled:opacity-50"
                  >
                    <GitFork className="h-3.5 w-3.5" />
                    {forking ? 'Cloning...' : 'Fork Copy to My Course'}
                  </button>
                </div>
              )}

              {!selectedBlock ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center space-y-4">
                  <p className="text-base font-bold">{activeLecture.title}</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Build fresh animated slides &amp; interactive checks, or import an existing PowerPoint / Image deck.
                  </p>
                  {canEditActiveLecture && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowTemplatePicker(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-2.5 text-sm font-bold text-[var(--primary-btn-text)] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        Choose Block Template
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowImporterModal(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-5 py-2.5 text-sm font-bold cursor-pointer"
                      >
                        <Layers className="h-4 w-4" />
                        Import PPTX / Images
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Block Toolbar (hidden in Zen Mode so projector stays spotless!) */}
                  {!zenMode && (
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
                        {canEditActiveLecture && (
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
                        )}
                      </div>

                      {canEditActiveLecture && (
                        <div className="flex flex-wrap items-center gap-2">
                          {allCohorts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setCloneCohortOpen(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
                            >
                              <GitFork className="h-3.5 w-3.5" />
                              Copy Lecture to Cohort
                            </button>
                          )}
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
                      )}
                    </div>
                  )}

                  {viewMode === 'edit' && canEditActiveLecture && !zenMode ? (
                    <AdminBlockEditor
                      key={selectedBlock.id}
                      block={selectedBlock}
                      onSave={handleSaveBlockEdit}
                    />
                  ) : (
                    <div className="space-y-5">
                      {/* Presentation Canvas with Synced Live Ink / Laser / Scratch Whiteboard */}
                      <div
                        className={`relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-sm space-y-5 ${
                          zenMode ? 'p-6 sm:p-10 min-h-[70vh]' : 'p-5 sm:p-8'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                                {selectedBlock.type.replace('_', ' ')}
                              </span>
                              {activeLecture.is_live &&
                                activeLecture.current_block_id === selectedBlock.id && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live to Hall
                                  </span>
                                )}
                              {zenMode && (
                                <span className="text-xs font-medium text-[var(--text-secondary)]">
                                  {onlineStudentCount} online
                                </span>
                              )}
                            </div>
                            <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
                              {selectedBlock.title}
                            </h2>
                          </div>

                          {zenMode && (
                            <CountdownPill
                              timerEndsAt={activeLecture?.timer_ends_at ?? null}
                              pausedRemainingMs={
                                activeLecture?.timer_paused_remaining_ms ?? null
                              }
                            />
                          )}
                        </div>

                        <BlockPlayer
                          key={selectedBlock.id}
                          block={selectedBlock}
                          revealStep={effectiveRevealStep}
                          revealAnswer={effectiveRevealAnswer}
                          activeRound={activeRound}
                          showNepControls={false}
                          isTimerExpired={false}
                          isSessionLive={true}
                          readOnly={true}
                        />

                        <LiveInkOverlay
                          strokes={inkStrokes}
                          laser={laserPoint}
                          whiteboardOpen={whiteboardOpen}
                          isInstructor={canEditActiveLecture}
                          canUndo={inkStrokes.length > 0}
                          canRedo={redoStrokes.length > 0}
                          toolMode={inkToolMode}
                          onToolModeChange={setInkToolMode}
                          onAddStroke={handleAddStroke}
                          onUndoStroke={handleUndoStroke}
                          onRedoStroke={handleRedoStroke}
                          onMoveLaser={handleMoveLaser}
                          onClearInk={handleClearInk}
                          onToggleWhiteboard={handleToggleWhiteboard}
                          onPinWhiteboardToLibrary={handlePinWhiteboardToLibrary}
                        />
                      </div>

                      {canEditActiveLecture && (
                        <LiveAnalyticsOverlay
                          block={selectedBlock}
                          responses={responses}
                          activeStudentCount={Math.max(
                            onlineStudentCount,
                            activeEnrolledCount
                          )}
                          activeRound={activeRound}
                          revealAnswer={effectiveRevealAnswer}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </main>
      </div>

      {/* TEMPLATE PICKER MODAL */}
      {showTemplatePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="max-w-3xl w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Add Interactive Block</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Choose a slide, heatmap tap, estimation slider, quiz, word cloud, drag-and-drop, or 3D embed.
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

      {/* SLIDE DECK IMPORTER MODAL */}
      <SlideDeckImporterModal
        open={showImporterModal}
        onClose={() => setShowImporterModal(false)}
        onImportSlides={handleImportDeckSlides}
      />

      {/* CROSS-COHORT COPY MODAL */}
      {cloneCohortOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Copy Lecture to Cohort</h3>
              <button
                type="button"
                onClick={() => setCloneCohortOpen(false)}
                className="p-1 rounded cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Duplicate <strong>{activeLecture?.title}</strong> and all its slides/quizzes into another classroom you teach (e.g., Second Year → Major).
            </p>
            <select
              value={targetCloneCohortId}
              onChange={(e) => setTargetCloneCohortId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-sm"
            >
              {allCohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloneCohortOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={forking}
                onClick={() => void handleForkLecture(targetCloneCohortId)}
                className="rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
              >
                {forking ? 'Copying...' : 'Copy Lecture'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SINGLE-CLASSROOM LIVE CONFLICT GUARD MODAL */}
      {liveConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="max-w-md w-full rounded-2xl border border-[#F59E0B] bg-[var(--surface)] p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Active Live Session Detected</h3>
            <p className="text-sm text-[var(--text-secondary)]">
              You are currently presenting <strong>{liveConflict.lectureTitle}</strong> live in{' '}
              <strong>{liveConflict.classroomTitle}</strong>. Since faculty visit one classroom at a time, end that session before going live here?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLiveConflict(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setLiveConflict(null);
                  void patchLecture({
                    is_live: true,
                    forceEndOtherClassroomLive: true,
                  });
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                End Previous &amp; Go Live Here
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PHONE REMOTE LINK MODAL */}
      {showRemoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#F59E0B]" />
                Phone-as-Clicker Remote
              </h3>
              <button
                type="button"
                onClick={() => setShowRemoteModal(false)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Teaching on a mirrored single-screen projector? Open this URL on your phone (signed in with your Faculty account) to control beats, timers, speaker notes, and Kick privately from your hand:
            </p>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 font-mono text-xs break-all">
              {typeof window !== 'undefined'
                ? `${window.location.origin}/admin/classroom/${classroom.id}?remote=1`
                : `/admin/classroom/${classroom.id}?remote=1`}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    void navigator.clipboard.writeText(
                      `${window.location.origin}/admin/classroom/${classroom.id}?remote=1`
                    );
                  }
                }}
                className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-bold cursor-pointer"
              >
                Copy Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRemoteModal(false);
                  setRemoteMode(true);
                }}
                className="rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
              >
                Test Remote View Here
              </button>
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

      {/* DUAL-SCOPE LEADERBOARD MODAL */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        classroomId={classroom.id}
        classroomTitle={classroom.title}
        scope={leaderboardScope}
        onScopeChange={setLeaderboardScope}
        lectureId={activeLecture?.id ?? null}
        lectureTitle={activeLecture?.title ?? null}
        courseId={leaderboardCourseId}
        courseTitle={
          courses.find((c) => c.id === leaderboardCourseId)?.title ?? null
        }
        courses={courses}
        onCourseChange={setLeaderboardCourseId}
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
        canEditCohort={canEditCohort}
        currentUserId={profile.id}
        isSuperAdmin={isSuperAdmin}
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

      {/* FIXED BOTTOM BAR (Adapts into sleek floating Zen dock in Zen Projector Mode) */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-40 transition-all ${
          zenMode
            ? 'pb-3 px-4 flex justify-center pointer-events-none'
            : 'h-16 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-2 sm:px-6 flex items-center justify-between gap-2'
        }`}
      >
        <div
          className={
            zenMode
              ? 'pointer-events-auto rounded-full border border-[var(--border-subtle)] bg-[var(--surface)]/92 backdrop-blur-md shadow-xl px-3 py-1.5 flex flex-wrap items-center gap-1.5'
              : 'contents'
          }
        >
          {/* Prev | Reveal / Next Content | Next | Leaderboard */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={!prevBlock && effectiveRevealStep <= 0}
              onClick={() => void stepBackFlow()}
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 sm:px-3.5 text-xs font-bold disabled:opacity-40 hover:border-[#F59E0B] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            {selectedBlock?.type === 'content' || selectedBlock?.type === 'embed' ? (
              <>
                <button
                  type="button"
                  disabled={effectiveRevealStep >= contentStepsTotal}
                  onClick={() =>
                    canEditActiveLecture
                      ? void patchLecture({
                          reveal_step: Math.min(
                            contentStepsTotal,
                            effectiveRevealStep + 1
                          ),
                        })
                      : setDryRunStep((s) => Math.min(contentStepsTotal, s + 1))
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-3 sm:px-4 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-45 cursor-pointer"
                >
                  <span>
                    Next Content ({Math.min(effectiveRevealStep, contentStepsTotal)}/
                    {contentStepsTotal})
                  </span>
                </button>
                {effectiveRevealStep > 0 && (
                  <button
                    type="button"
                    title="Reset revealed steps"
                    onClick={() =>
                      canEditActiveLecture
                        ? void patchLecture({ reveal_step: 0 })
                        : setDryRunStep(0)
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            ) : selectedBlock ? (
              <button
                type="button"
                onClick={() =>
                  canEditActiveLecture
                    ? void patchLecture({
                        reveal_answer: !effectiveRevealAnswer,
                      })
                    : setDryRunReveal((r) => !r)
                }
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 sm:px-4 text-xs font-bold cursor-pointer ${
                  effectiveRevealAnswer
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15] dark:text-black'
                }`}
              >
                <Eye className="h-4 w-4" />
                <span>
                  {effectiveRevealAnswer ? 'Answer Revealed' : 'Reveal Answer'}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={!nextBlock}
              onClick={() => nextBlock && void selectAndPushBlock(nextBlock.id)}
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 sm:px-3.5 text-xs font-bold disabled:opacity-40 hover:border-[#F59E0B] cursor-pointer"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={!activeLecture}
              onClick={() => {
                setLeaderboardCourseId(activeCourse?.id ?? null);
                setLeaderboardScope('lecture');
                setLeaderboardOpen(true);
              }}
              title="Lecture Leaderboard"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-2.5 sm:px-3 text-xs font-bold text-amber-800 dark:border-[#FACC15]/50 dark:bg-[#FACC15]/15 dark:text-[#FACC15] hover:bg-[#F59E0B]/25 disabled:opacity-40 cursor-pointer"
            >
              <Trophy className="h-4 w-4" />
              <span className="hidden md:inline">Leaderboard</span>
            </button>

            {canEditActiveLecture && isQuizBlock && selectedBlock?.type !== 'poll' && (
              <button
                type="button"
                title="Trigger Round 2 Think-Pair-Share Re-Poll"
                onClick={() =>
                  void patchLecture({
                    active_round: activeRound + 1,
                    reveal_answer: false,
                    timer_ends_at: null,
                    timer_paused_remaining_ms: null,
                  })
                }
                className="hidden sm:inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-Poll (R{activeRound + 1})</span>
              </button>
            )}
          </div>

          {/* Right Controls: Ink Tools, Timer, Go Live, Roster, Zen Exit */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {canEditActiveLecture && viewMode === 'present' && studioMode === 'studio' && (
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  title="Laser Pointer (L)"
                  onClick={() =>
                    setInkToolMode((m) => (m === 'laser' ? 'off' : 'laser'))
                  }
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border text-xs font-bold cursor-pointer ${
                    inkToolMode === 'laser'
                      ? 'border-rose-500 bg-rose-500 text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Telestrator Pen (P)"
                  onClick={() =>
                    setInkToolMode((m) => (m === 'pen' ? 'off' : 'pen'))
                  }
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border text-xs font-bold cursor-pointer ${
                    inkToolMode === 'pen'
                      ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0F172A]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                  }`}
                >
                  <PenTool className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="1-Second Scratch Whiteboard (W)"
                  onClick={handleToggleWhiteboard}
                  className={`inline-flex h-10 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
                    whiteboardOpen
                      ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0F172A]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                  }`}
                >
                  <span>Board</span>
                </button>
              </div>
            )}

            {canEditActiveLecture && (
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
            )}

            {canEditActiveLecture && (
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
                    <span className="hidden md:inline">Go Offline</span>
                    <span className="md:hidden">Offline</span>
                  </>
                ) : (
                  <>
                    <Radio className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Go Online</span>
                    <span className="md:hidden">Online</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setRosterOpen(true)}
              title="Live Roster & Kick/Block"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
            >
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="tabular-nums">{onlineStudentCount}</span>
            </button>

            {zenMode && (
              <button
                type="button"
                onClick={() => setZenMode(false)}
                title="Exit Zen Projector Mode (Esc / F)"
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 text-xs font-bold cursor-pointer"
              >
                <Minimize2 className="h-4 w-4" />
                <span>Exit</span>
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
