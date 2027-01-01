'use client';

import React, { useMemo } from 'react';
import { BarChart3, CheckCircle2, Users } from 'lucide-react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { WordCloudViewer } from '@/components/WordCloudViewer';
import type {
  HotspotBlockData,
  LectureBlock,
  McqBlockData,
  PollBlockData,
  ScqBlockData,
  SliderBlockData,
  StudentResponse,
  TrueFalseBlockData,
} from '@/types/database';

interface LiveAnalyticsOverlayProps {
  block: LectureBlock;
  responses: StudentResponse[];
  activeStudentCount: number;
  activeRound?: number;
  revealAnswer?: boolean;
}

export function LiveAnalyticsOverlay({
  block,
  responses,
  activeStudentCount,
  activeRound = 1,
  revealAnswer = false,
}: LiveAnalyticsOverlayProps) {
  const blockResponses = useMemo(
    () => responses.filter((r) => r.block_id === block.id),
    [responses, block.id]
  );

  const hasRound2 = useMemo(
    () => blockResponses.some((r) => (r.round_number ?? 1) >= 2),
    [blockResponses]
  );

  const round1Responses = useMemo(
    () => blockResponses.filter((r) => (r.round_number ?? 1) === 1),
    [blockResponses]
  );

  const currentRoundResponses = useMemo(() => {
    if (!hasRound2 && activeRound === 1) return blockResponses;
    return blockResponses.filter((r) => (r.round_number ?? 1) === activeRound);
  }, [blockResponses, hasRound2, activeRound]);

  if (block.type === 'content' || block.type === 'embed') {
    return null;
  }

  const totalRespondents = currentRoundResponses.length;
  const denominator = Math.max(activeStudentCount, totalRespondents);

  const renderBars = (
    labels: string[],
    counts: number[],
    total: number,
    correctSet: Set<number>,
    r1Counts?: number[],
    r1Total?: number
  ) => {
    return (
      <div className="space-y-3">
        {labels.map((label, idx) => {
          const count = counts[idx] ?? 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          const isCorrect = correctSet.has(idx);
          const r1Count = r1Counts?.[idx] ?? 0;
          const r1Pct =
            r1Counts && (r1Total ?? 0) > 0
              ? Math.round((r1Count / r1Total!) * 100)
              : null;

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
                  {r1Pct !== null && hasRound2
                    ? `R1: ${r1Pct}% → R${activeRound}: ${pct}% (${count})`
                    : `${count} (${pct}%)`}
                </span>
              </div>

              {r1Pct !== null && hasRound2 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="h-full rounded-full bg-slate-400/70 transition-all duration-300"
                    style={{ width: `${r1Pct}%` }}
                  />
                </div>
              )}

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
          <span>
            Live Response Analytics
            {activeRound > 1 ? ` · Think-Pair-Share Round ${activeRound}` : ''}
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-3 py-1 text-xs font-bold tabular-nums">
          <Users className="h-3.5 w-3.5 text-[#F59E0B] dark:text-[#FACC15]" />
          {totalRespondents} / {denominator} students responded
        </span>
      </div>

      {block.type === 'nat' && <WordCloudViewer responses={currentRoundResponses} />}

      {block.type === 'scq' && (() => {
        const data = block.content_json as ScqBlockData;
        const options = data.options ?? [];
        const countByIdx = (list: StudentResponse[]) => {
          const arr = options.map(() => 0);
          for (const r of list) {
            const idx = (r.answer_json as { selectedIndex?: number }).selectedIndex;
            if (typeof idx === 'number' && idx >= 0 && idx < arr.length) arr[idx] += 1;
          }
          return arr;
        };
        const counts = countByIdx(currentRoundResponses);
        const r1Counts = hasRound2 ? countByIdx(round1Responses) : undefined;
        const correctSet = new Set(
          revealAnswer && typeof data.correctIndex === 'number'
            ? [data.correctIndex]
            : []
        );
        return renderBars(
          options,
          counts,
          totalRespondents,
          correctSet,
          r1Counts,
          round1Responses.length
        );
      })()}

      {block.type === 'mcq' && (() => {
        const data = block.content_json as McqBlockData;
        const options = data.options ?? [];
        const countByList = (list: StudentResponse[]) => {
          const arr = options.map(() => 0);
          for (const r of list) {
            const idxs =
              (r.answer_json as { selectedIndices?: number[] }).selectedIndices ?? [];
            for (const idx of idxs) {
              if (idx >= 0 && idx < arr.length) arr[idx] += 1;
            }
          }
          return arr;
        };
        const counts = countByList(currentRoundResponses);
        const r1Counts = hasRound2 ? countByList(round1Responses) : undefined;
        return renderBars(
          options,
          counts,
          totalRespondents,
          revealAnswer ? new Set(data.correctIndices ?? []) : new Set(),
          r1Counts,
          round1Responses.length
        );
      })()}

      {block.type === 'true_false' && (() => {
        const data = block.content_json as TrueFalseBlockData;
        const countTf = (list: StudentResponse[]) => {
          const arr = [0, 0];
          for (const r of list) {
            const val = (r.answer_json as { value?: boolean }).value;
            if (val === true) arr[0] += 1;
            if (val === false) arr[1] += 1;
          }
          return arr;
        };
        const counts = countTf(currentRoundResponses);
        const r1Counts = hasRound2 ? countTf(round1Responses) : undefined;
        const correctSet =
          revealAnswer && typeof data.correctBoolean === 'boolean'
            ? new Set([data.correctBoolean ? 0 : 1])
            : new Set<number>();
        return renderBars(
          ['True', 'False'],
          counts,
          totalRespondents,
          correctSet,
          r1Counts,
          round1Responses.length
        );
      })()}

      {block.type === 'poll' && (() => {
        const data = block.content_json as PollBlockData;
        const options = data.options ?? [];
        const counts = options.map(() => 0);
        for (const r of currentRoundResponses) {
          const ans = r.answer_json as {
            selectedIndex?: number;
            selectedIndices?: number[];
          };
          if (
            typeof ans.selectedIndex === 'number' &&
            counts[ans.selectedIndex] !== undefined
          ) {
            counts[ans.selectedIndex] += 1;
          }
          if (Array.isArray(ans.selectedIndices)) {
            for (const i of ans.selectedIndices) {
              if (counts[i] !== undefined) counts[i] += 1;
            }
          }
        }
        return renderBars(options, counts, totalRespondents, new Set());
      })()}

      {block.type === 'hotspot' && (() => {
        const data = block.content_json as HotspotBlockData;
        const pins = currentRoundResponses
          .map((r) => r.answer_json as { xPct?: number; yPct?: number })
          .filter((a) => typeof a.xPct === 'number' && typeof a.yPct === 'number');
        const accurate = currentRoundResponses.filter((r) => r.is_correct === true).length;

        return (
          <div className="space-y-3">
            <div className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] overflow-hidden">
              {data.imageUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.imageUrl}
                    alt={block.title}
                    className="w-full max-h-[380px] object-contain mx-auto block"
                  />
                </>
              ) : (
                <div className="h-44 flex items-center justify-center text-xs text-[var(--text-secondary)]">
                  Heatmap Overlay
                </div>
              )}

              {pins.map((p, idx) => (
                <div
                  key={idx}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F59E0B]/55 border border-white shadow-sm pointer-events-none"
                  style={{
                    left: `${p.xPct}%`,
                    top: `${p.yPct}%`,
                    width: '16px',
                    height: '16px',
                  }}
                />
              ))}

              {revealAnswer &&
                typeof data.targetX === 'number' &&
                typeof data.targetY === 'number' && (
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-emerald-500 bg-emerald-500/20 pointer-events-none"
                    style={{
                      left: `${data.targetX}%`,
                      top: `${data.targetY}%`,
                      width: `${(data.toleranceRadius ?? 12) * 2}%`,
                      aspectRatio: '1 / 1',
                    }}
                  />
                )}
            </div>
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {pins.length} taps plotted · {accurate} inside target zone
            </p>
          </div>
        );
      })()}

      {block.type === 'slider' && (() => {
        const data = block.content_json as SliderBlockData;
        const min = typeof data.min === 'number' ? data.min : 0;
        const max = typeof data.max === 'number' ? data.max : 100;
        const span = Math.max(1, max - min);
        const unit = data.unit ?? '';
        const vals = currentRoundResponses
          .map((r) => (r.answer_json as { sliderValue?: number }).sliderValue)
          .filter((v): v is number => typeof v === 'number');

        const buckets = 10;
        const counts = Array.from({ length: buckets }, () => 0);
        for (const v of vals) {
          const norm = Math.max(0, Math.min(0.9999, (v - min) / span));
          counts[Math.floor(norm * buckets)] += 1;
        }
        const maxBucket = Math.max(1, ...counts);
        const avg =
          vals.length > 0
            ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
            : null;

        return (
          <div className="space-y-3">
            <div className="h-28 flex items-end gap-1.5 pt-4 px-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)]">
              {counts.map((c, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono font-bold text-[var(--text-secondary)]">
                    {c > 0 ? c : ''}
                  </span>
                  <div
                    className="w-full rounded-t-md bg-[#F59E0B] dark:bg-[#FACC15] transition-all"
                    style={{ height: `${Math.max(4, Math.round((c / maxBucket) * 75))}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
              <span>Range: {min}–{max}{unit ? ` ${unit}` : ''}</span>
              {avg !== null && <span>Class Mean: {avg}{unit ? ` ${unit}` : ''}</span>}
              {revealAnswer && typeof data.targetValue === 'number' && (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  Target: {data.targetValue}{unit ? ` ${unit}` : ''}
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {(block.type === 'drag_drop' || block.type === 'fill_blank') && (() => {
        const correctCount = currentRoundResponses.filter((r) => r.is_correct === true).length;
        const incorrectCount = currentRoundResponses.filter((r) => r.is_correct === false).length;
        return renderBars(
          ['Correct Arrangement / Blanks', 'Incorrect'],
          [correctCount, incorrectCount],
          totalRespondents,
          new Set([0])
        );
      })()}
    </section>
  );
}
