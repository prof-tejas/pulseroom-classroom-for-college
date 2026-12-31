'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileEdit,
  Loader2,
  Save,
  Trophy,
  XCircle,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { formatAnswerSummary } from '@/lib/quiz';
import type {
  Lecture,
  LectureBlock,
  StudentNote,
  StudentResponse,
} from '@/types/database';

function LectureNotesScratchpad({
  classroomId,
  lectureId,
  initialContent,
  onNoteSaved,
}: {
  classroomId: string;
  lectureId: string;
  initialContent: string;
  onNoteSaved: (note: StudentNote) => void;
}) {
  const [contentMd, setContentMd] = useState(initialContent);
  const [previewMode, setPreviewMode] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const debounceRef = useRef<number | null>(null);
  const lastSavedTextRef = useRef<string>(initialContent);

  const persistNote = async (text: string) => {
    setSaveState('saving');
    try {
      const res = await fetch('/api/notes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId,
          lectureId,
          contentMd: text,
        }),
      });
      if (!res.ok) {
        setSaveState('error');
        return;
      }
      const data = (await res.json()) as { note: StudentNote };
      lastSavedTextRef.current = text;
      setSaveState('saved');
      onNoteSaved(data.note);
    } catch {
      setSaveState('error');
    }
  };

  const handleTextChange = (nextVal: string) => {
    setContentMd(nextVal);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    setSaveState('saving');
    debounceRef.current = window.setTimeout(() => {
      if (nextVal !== lastSavedTextRef.current) {
        void persistNote(nextVal);
      } else {
        setSaveState('saved');
      }
    }, 700);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setPreviewMode((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
        >
          {previewMode ? (
            <>
              <FileEdit className="h-3.5 w-3.5" />
              Edit
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5" />
              Preview
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void persistNote(contentMd)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary-btn)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-btn-text)] cursor-pointer"
        >
          {saveState === 'saving' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {saveState === 'saving'
            ? 'Saving...'
            : saveState === 'saved'
              ? 'Saved'
              : saveState === 'error'
                ? 'Retry Save'
                : 'Save'}
        </button>
      </div>

      {previewMode ? (
        <div className="min-h-[190px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 text-sm">
          {contentMd.trim() ? (
            <MarkdownRenderer content={contentMd} />
          ) : (
            <p className="text-[var(--text-secondary)] italic">
              Nothing written yet. Switch to Edit to take notes.
            </p>
          )}
        </div>
      ) : (
        <textarea
          value={contentMd}
          onChange={(e) => handleTextChange(e.target.value)}
          rows={7}
          placeholder="Write lecture notes in Markdown or LaTeX (e.g. $\vec{E} = \frac{1}{4\pi\varepsilon_0}\frac{q}{r^2}\hat{r}$)..."
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 text-sm font-mono leading-relaxed text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
        />
      )}
    </div>
  );
}

interface MeTabViewProps {
  classroomId: string;
  lectures: Lecture[];
  blocks: LectureBlock[];
  activeLectureId: string | null;
  notes: StudentNote[];
  responses: StudentResponse[];
  totalPoints: number;
  onNoteSaved: (note: StudentNote) => void;
}

export function MeTabView({
  classroomId,
  lectures,
  blocks,
  activeLectureId,
  notes,
  responses,
  totalPoints,
  onNoteSaved,
}: MeTabViewProps) {
  const [selectedLectureId, setSelectedLectureId] = useState<string>(
    () => activeLectureId ?? lectures[0]?.id ?? ''
  );

  const effectiveLectureId =
    selectedLectureId && lectures.some((l) => l.id === selectedLectureId)
      ? selectedLectureId
      : (activeLectureId ?? lectures[0]?.id ?? '');

  const currentNoteText = useMemo(() => {
    return notes.find((n) => n.lecture_id === effectiveLectureId)?.content_md ?? '';
  }, [notes, effectiveLectureId]);

  const blockMap = useMemo(() => {
    const map = new Map<string, LectureBlock>();
    for (const b of blocks) map.set(b.id, b);
    return map;
  }, [blocks]);

  const lectureMap = useMemo(() => {
    const map = new Map<string, Lecture>();
    for (const l of lectures) map.set(l.id, l);
    return map;
  }, [lectures]);

  const lectureSummaries = useMemo(() => {
    return lectures.map((lec) => {
      const lecResponses = responses.filter((r) => r.lecture_id === lec.id);
      const earned = lecResponses.reduce((s, r) => s + (r.points_awarded ?? 0), 0);
      const correctCount = lecResponses.filter((r) => r.is_correct === true).length;
      return {
        lecture: lec,
        earned,
        answered: lecResponses.length,
        correctCount,
      };
    });
  }, [lectures, responses]);

  return (
    <div className="space-y-6">
      {/* Personal Notes */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Personal Notes</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Private Markdown & LaTeX scratchpad synced per lecture — only visible to you.
            </p>
          </div>

          {lectures.length > 0 && (
            <select
              value={effectiveLectureId}
              onChange={(e) => setSelectedLectureId(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {lectures.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {!effectiveLectureId ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Notes become available once this classroom has at least one lecture.
          </p>
        ) : (
          <LectureNotesScratchpad
            key={effectiveLectureId}
            classroomId={classroomId}
            lectureId={effectiveLectureId}
            initialContent={currentNoteText}
            onNoteSaved={onNoteSaved}
          />
        )}
      </section>

      {/* Progress & Score Summary */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              My Progress & History
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Scores and responses saved permanently for this classroom.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-4 py-1.5 text-sm font-extrabold text-[#0F172A]">
            <Trophy className="h-4 w-4" />
            {totalPoints} total pts
          </div>
        </div>

        {/* Per-lecture summary */}
        {lectureSummaries.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {lectureSummaries.map(({ lecture, earned, answered, correctCount }) => (
              <div
                key={lecture.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 space-y-1"
              >
                <p className="text-sm font-bold truncate">{lecture.title}</p>
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>
                    {answered} answered · {correctCount} correct
                  </span>
                  <span className="font-bold text-amber-700 dark:text-[#FACC15]">
                    {earned} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Answer History */}
        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Submitted Answers ({responses.length})
          </h3>
          {responses.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
              No responses submitted in this classroom yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
              {responses.map((resp) => {
                const blk = blockMap.get(resp.block_id);
                const lec = lectureMap.get(resp.lecture_id);
                return (
                  <div
                    key={resp.id}
                    className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold truncate">
                          {blk?.title ?? 'Question'}
                        </span>
                        {lec && (
                          <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                            {lec.title}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        Your answer: {formatAnswerSummary(blk, resp.answer_json)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {resp.is_correct === true ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          +{resp.points_awarded} pts
                        </span>
                      ) : resp.is_correct === false ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                          <XCircle className="h-3.5 w-3.5" />
                          0 pts
                        </span>
                      ) : (
                        <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                          Poll Vote
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
