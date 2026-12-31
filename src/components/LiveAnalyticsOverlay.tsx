'use client';

import React, { useMemo } from 'react';
import { BarChart3, CheckCircle2, Users } from 'lucide-react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { WordCloudViewer } from '@/components/WordCloudViewer';
import type {
  LectureBlock,
  McqBlockData,
  PollBlockData,
  ScqBlockData,
  StudentResponse,
  TrueFalseBlockData,
} from '@/types/database';

interface LiveAnalyticsOverlayProps {
  block: LectureBlock;
  responses: StudentResponse[];
  activeStudentCount: number;
}

export function LiveAnalyticsOverlay({
  block,
  responses,
  activeStudentCount,
}: LiveAnalyticsOverlayProps) {
  const blockResponses = useMemo(
    () => responses.filter((r) => r.block_id === block.id),
    [responses, block.id]
  );

  if (block.type === 'content' || block.type === 'embed') {
    return null;
  }

  const totalRespondents = blockResponses.length;
  const denominator = Math.max(activeStudentCount, totalRespondents);

  const renderBars = (
    labels: string[],
    counts: number[],
    correctSet: Set<number>
  ) => {
    return (
      <div className="space-y-2.5">
        {labels.map((label, idx) => {
          const count = counts[idx] ?? 0;
          const pct =
            totalRespondents > 0
              ? Math.round((count / totalRespondents) * 100)
              : 0;
          const isCorrect = correctSet.has(idx);

          return (
            <div key={idx} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="font-medium flex items-center gap-1.5 min-w-0">
                  {isCorrect && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span className="truncate">
                    <MarkdownRenderer content={label} inline />
                  </span>
                </span>
                <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[var(--text-secondary)]">
                  {count} ({pct}%)
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isCorrect
                      ? 'bg-emerald-500'
                      : 'bg-[#F59E0B] dark:bg-[#FACC15]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <BarChart3 className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
          <span>Live Response Analytics</span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-3 py-1 text-xs font-bold tabular-nums">
          <Users className="h-3.5 w-3.5 text-[#F59E0B] dark:text-[#FACC15]" />
          {totalRespondents} / {denominator} students responded
        </span>
      </div>

      {block.type === 'nat' && <WordCloudViewer responses={blockResponses} />}

      {block.type === 'scq' && (() => {
        const data = block.content_json as ScqBlockData;
        const options = data.options ?? [];
        const counts = options.map(() => 0);
        for (const r of blockResponses) {
          const idx = (r.answer_json as { selectedIndex?: number }).selectedIndex;
          if (typeof idx === 'number' && idx >= 0 && idx < counts.length) {
            counts[idx] += 1;
          }
        }
        const correctSet = new Set(
          typeof data.correctIndex === 'number' ? [data.correctIndex] : []
        );
        return renderBars(options, counts, correctSet);
      })()}

      {block.type === 'mcq' && (() => {
        const data = block.content_json as McqBlockData;
        const options = data.options ?? [];
        const counts = options.map(() => 0);
        for (const r of blockResponses) {
          const idxs =
            (r.answer_json as { selectedIndices?: number[] }).selectedIndices ?? [];
          for (const idx of idxs) {
            if (idx >= 0 && idx < counts.length) counts[idx] += 1;
          }
        }
        return renderBars(options, counts, new Set(data.correctIndices ?? []));
      })()}

      {block.type === 'true_false' && (() => {
        const data = block.content_json as TrueFalseBlockData;
        const counts = [0, 0];
        for (const r of blockResponses) {
          const val = (r.answer_json as { value?: boolean }).value;
          if (val === true) counts[0] += 1;
          if (val === false) counts[1] += 1;
        }
        const correctSet = new Set<number>(
          data.correctBoolean === true ? [0] : data.correctBoolean === false ? [1] : []
        );
        return renderBars(['True', 'False'], counts, correctSet);
      })()}

      {block.type === 'poll' && (() => {
        const data = block.content_json as PollBlockData;
        const options = data.options ?? [];
        const counts = options.map(() => 0);
        for (const r of blockResponses) {
          const ans = r.answer_json as {
            selectedIndex?: number;
            selectedIndices?: number[];
          };
          if (typeof ans.selectedIndex === 'number' && counts[ans.selectedIndex] !== undefined) {
            counts[ans.selectedIndex] += 1;
          }
          if (Array.isArray(ans.selectedIndices)) {
            for (const i of ans.selectedIndices) {
              if (counts[i] !== undefined) counts[i] += 1;
            }
          }
        }
        return renderBars(options, counts, new Set());
      })()}

      {(block.type === 'drag_drop' || block.type === 'fill_blank') && (() => {
        const correctCount = blockResponses.filter((r) => r.is_correct === true).length;
        const incorrectCount = blockResponses.filter((r) => r.is_correct === false).length;
        return renderBars(
          ['Correct Arrangement / Blanks', 'Incorrect'],
          [correctCount, incorrectCount],
          new Set([0])
        );
      })()}
    </section>
  );
}
