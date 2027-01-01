'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Crosshair,
  HelpCircle,
  Info,
  Lightbulb,
  Lock,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { EmbedFrame } from '@/components/EmbedFrame';
import { DragDropActivity } from '@/components/DragDropActivity';
import type {
  AnswerJson,
  ContentBlockData,
  DragDropBlockData,
  EmbedBlockData,
  FillBlankBlockData,
  HotspotBlockData,
  ImageLayout,
  ImportanceLevel,
  LectureBlock,
  McqBlockData,
  NatBlockData,
  PollBlockData,
  PresentationMetadata,
  ScqBlockData,
  SliderBlockData,
  StudentResponse,
  TrueFalseBlockData,
} from '@/types/database';

function ImportanceFocusToast({
  importance,
  title,
}: {
  importance: ImportanceLevel;
  title: string;
}) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setDismissed(true), 3200);
    return () => window.clearTimeout(id);
  }, []);

  if (dismissed || importance === 'none') return null;

  const isMost = importance === 'most_important';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,440px)] rounded-2xl border-2 px-4 py-3 shadow-2xl flex items-center gap-3 animate-pulse ${
        isMost
          ? 'border-rose-500 bg-rose-950/95 text-white'
          : 'border-[#F59E0B] bg-[#0F172A]/95 text-white'
      }`}
    >
      <span
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          isMost ? 'bg-rose-500 text-white' : 'bg-[#F59E0B] text-[#0F172A]'
        }`}
      >
        {isMost ? (
          <AlertOctagon className="h-5 w-5" />
        ) : (
          <Star className="h-5 w-5" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#FACC15]">
          {isMost
            ? 'MOST IMP • High Exam Priority!'
            : 'IMP • Important Concept / Question'}
        </p>
        <p className="text-xs text-slate-200 truncate">
          Focus on the board: {title}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="rounded-lg p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
        aria-label="Dismiss focus reminder"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

interface BlockPlayerProps {
  block: LectureBlock;
  revealStep: number;
  revealAnswer: boolean;
  activeRound?: number;
  showAllContentSteps?: boolean;
  showNepControls?: boolean;
  isStudentView?: boolean;
  animateTransition?: boolean;
  isTimerExpired: boolean;
  isSessionLive: boolean;
  existingResponse?: StudentResponse;
  onSubmitAnswer?: (answer: AnswerJson) => Promise<void>;
  readOnly?: boolean;
}

export function BlockPlayer({
  block,
  revealStep,
  revealAnswer,
  activeRound = 1,
  showAllContentSteps = false,
  showNepControls = false,
  isStudentView = false,
  animateTransition = true,
  isTimerExpired,
  isSessionLive,
  existingResponse,
  onSubmitAnswer,
  readOnly = false,
}: BlockPlayerProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [nepLens, setNepLens] = useState<'technical' | 'intuition'>('technical');
  const [activeJargonIdx, setActiveJargonIdx] = useState<number | null>(null);

  const initialAns = existingResponse?.answer_json as
    | Record<string, unknown>
    | undefined;

  const [selectedIndex, setSelectedIndex] = useState<number | null>(() =>
    typeof initialAns?.selectedIndex === 'number'
      ? initialAns.selectedIndex
      : null
  );
  const [selectedIndices, setSelectedIndices] = useState<number[]>(() =>
    Array.isArray(initialAns?.selectedIndices)
      ? (initialAns.selectedIndices as number[])
      : []
  );
  const [tfValue, setTfValue] = useState<boolean | null>(() =>
    typeof initialAns?.value === 'boolean' ? initialAns.value : null
  );
  const [natText, setNatText] = useState<string>(() =>
    typeof initialAns?.text === 'string' ? initialAns.text : ''
  );
  const [matches, setMatches] = useState<Record<string, string>>(() =>
    initialAns?.matches && typeof initialAns.matches === 'object'
      ? (initialAns.matches as Record<string, string>)
      : {}
  );
  const [order, setOrder] = useState<string[]>(() => {
    if (block.type !== 'drag_drop') return [];
    if (Array.isArray(initialAns?.order)) return initialAns.order as string[];
    const data = block.content_json as DragDropBlockData;
    return data.shuffledSteps ?? data.steps ?? [];
  });
  const [blanks, setBlanks] = useState<string[]>(() => {
    if (block.type !== 'fill_blank') return [];
    if (Array.isArray(initialAns?.blanks)) return initialAns.blanks as string[];
    const data = block.content_json as FillBlankBlockData;
    const blankCount = (data.template?.match(/\{\{blank\}\}/g) ?? []).length;
    return Array.from({ length: blankCount }, () => '');
  });
  const [hotspotPin, setHotspotPin] = useState<{
    xPct: number;
    yPct: number;
  } | null>(() => {
    if (
      typeof initialAns?.xPct === 'number' &&
      typeof initialAns?.yPct === 'number'
    ) {
      return { xPct: initialAns.xPct, yPct: initialAns.yPct };
    }
    return null;
  });
  const [sliderValue, setSliderValue] = useState<number>(() => {
    if (typeof initialAns?.sliderValue === 'number') {
      return initialAns.sliderValue;
    }
    if (block.type === 'slider') {
      const d = block.content_json as SliderBlockData;
      const min = typeof d.min === 'number' ? d.min : 0;
      const max = typeof d.max === 'number' ? d.max : 100;
      return Math.round(((min + max) / 2) * 100) / 100;
    }
    return 50;
  });

  const meta = (block.content_json ?? {}) as PresentationMetadata;
  const transitionCls = useMemo(() => {
    if (!animateTransition) return '';
    switch (meta.transition) {
      case 'zoom':
        return 'slide-anim-zoom';
      case 'morph':
        return 'slide-anim-morph';
      case 'fade':
        return 'slide-anim-fade';
      case 'slide':
      default:
        return 'slide-anim-slide';
    }
  }, [animateTransition, meta.transition]);

  const hasSubmitted = Boolean(existingResponse);
  const canModifyPoll =
    block.type === 'poll' && !readOnly && isSessionLive && !isTimerExpired;
  const isLocked =
    readOnly ||
    !isSessionLive ||
    (hasSubmitted && !canModifyPoll) ||
    (isTimerExpired && !hasSubmitted);

  const handleSubmit = async (answer: AnswerJson) => {
    if (!onSubmitAnswer || isLocked) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmitAnswer(answer);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderNepAssist = () => {
    if (!showNepControls) return null;
    const hasIntuition = Boolean(meta.intuitionMarkdown?.trim());
    const jargon = meta.jargonTerms ?? [];
    if (!hasIntuition && jargon.length === 0) return null;

    return (
      <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasIntuition && (
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setNepLens('technical')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 cursor-pointer transition ${
                  nepLens === 'technical'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                Core Slide
              </button>
              <button
                type="button"
                onClick={() => setNepLens('intuition')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 cursor-pointer transition ${
                  nepLens === 'intuition'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Sprout className="h-3.5 w-3.5" />
                Intuition / Analogy
              </button>
            </div>
          )}

          {jargon.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1">
                <HelpCircle className="h-3 w-3 text-[#F59E0B]" />
                Terms:
              </span>
              {jargon.map((j, idx) => (
                <button
                  key={`${j.term}-${idx}`}
                  type="button"
                  onClick={() =>
                    setActiveJargonIdx((prev) => (prev === idx ? null : idx))
                  }
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition cursor-pointer ${
                    activeJargonIdx === idx
                      ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[#F59E0B]'
                  }`}
                >
                  {j.term}
                </button>
              ))}
            </div>
          )}
        </div>

        {nepLens === 'intuition' && meta.intuitionMarkdown && (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3.5 text-sm space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Plain-English Analogy (NEP Bridge)
            </p>
            <MarkdownRenderer content={meta.intuitionMarkdown} />
          </div>
        )}

        {activeJargonIdx !== null && jargon[activeJargonIdx] && (
          <div className="rounded-xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 p-3 text-xs space-y-0.5">
            <p className="font-bold text-[var(--text-primary)]">
              {jargon[activeJargonIdx].term}
            </p>
            <p className="text-[var(--text-secondary)]">
              {jargon[activeJargonIdx].plain}
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderResultBanner = (explanation?: string, correctText?: string) => {
    if (!hasSubmitted && !revealAnswer) return null;

    if (hasSubmitted && !revealAnswer && block.type !== 'poll') {
      return (
        <div className="mt-5 rounded-xl border border-amber-300/70 bg-amber-50/90 dark:border-[#FACC15]/40 dark:bg-[#FACC15]/10 p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-amber-600 dark:text-[#FACC15]" />
          <div className="text-sm">
            <p className="font-semibold text-[var(--text-primary)]">
              Response recorded{activeRound > 1 ? ` (Round ${activeRound})` : ''}!
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Waiting for instructor to reveal the answer and explanation.
            </p>
          </div>
        </div>
      );
    }

    if (hasSubmitted && block.type === 'poll' && !revealAnswer) {
      return (
        <div className="mt-5 rounded-xl border border-emerald-300/70 bg-emerald-50/90 dark:border-emerald-500/40 dark:bg-emerald-950/30 p-3.5 flex items-center gap-2.5 text-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="font-medium">Vote recorded! You can update your response while the poll is open.</span>
        </div>
      );
    }

    if (!revealAnswer) return null;

    const isCorrect = existingResponse?.is_correct;
    const pts = existingResponse?.points_awarded ?? 0;

    return (
      <div
        className={`mt-5 rounded-xl border p-4 space-y-2 ${
          existingResponse
            ? isCorrect
              ? 'border-emerald-400/70 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/30'
              : isCorrect === false
                ? 'border-rose-400/70 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/30'
                : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
            : 'border-amber-300/70 bg-amber-50/70 dark:border-[#FACC15]/40 dark:bg-[#FACC15]/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            {existingResponse ? (
              isCorrect ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-800 dark:text-emerald-300">
                    Correct!
                  </span>
                </>
              ) : isCorrect === false ? (
                <>
                  <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  <span className="text-rose-800 dark:text-rose-300">
                    Not quite
                  </span>
                </>
              ) : (
                <span>Answer Revealed</span>
              )
            ) : (
              <span>Answer Revealed</span>
            )}
          </div>
          {existingResponse && block.type !== 'poll' && (
            <span className="rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-2.5 py-0.5 text-xs font-bold text-[#0F172A]">
              +{pts} pts
            </span>
          )}
        </div>

        {correctText && (
          <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
            Correct Answer: <MarkdownRenderer content={correctText} inline />
          </p>
        )}

        {explanation && (
          <div className="pt-1 border-t border-black/10 dark:border-white/10 text-sm">
            <MarkdownRenderer content={explanation} />
          </div>
        )}
      </div>
    );
  };

  const renderStatusNotices = () => (
    <>
      {activeRound > 1 && block.type !== 'content' && block.type !== 'embed' && (
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/50 px-3 py-1 text-xs font-bold text-amber-800 dark:text-[#FACC15]">
          <Sparkles className="h-3.5 w-3.5" />
          Think-Pair-Share · Round {activeRound} Re-Poll
        </div>
      )}
      {!readOnly && !isSessionLive && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
          <Lock className="h-4 w-4 shrink-0" />
          Session is offline. Viewing in read-only mode.
        </div>
      )}
      {!readOnly &&
        isSessionLive &&
        isTimerExpired &&
        !hasSubmitted &&
        block.type !== 'content' &&
        block.type !== 'embed' && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-700/60 dark:bg-rose-950/40 dark:text-rose-200">
            <Lock className="h-4 w-4 shrink-0" />
            Timer expired — submissions are locked for this question.
          </div>
        )}
      {submitError && (
        <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-700/60 dark:bg-rose-950/40 dark:text-rose-200">
          {submitError}
        </div>
      )}
    </>
  );

  // 1. CONTENT SLIDE
  const renderBlockContent = () => {
    if (block.type === 'content') {
      const data = block.content_json as ContentBlockData;
      const bullets = data.revealBullets ?? [];
      const visibleCount = showAllContentSteps
        ? bullets.length
        : Math.min(bullets.length, Math.max(0, revealStep));
      const useSpotlight = (data.bulletAnimation ?? 'spotlight') === 'spotlight';

      // Carry over the latest uploaded step diagram, or fall back to base imageDataUrl
      const stepImgs = Array.isArray(data.stepImages) ? data.stepImages : [];
      let effectiveImageUrl = data.imageDataUrl ?? '';
      for (let i = 0; i < visibleCount; i += 1) {
        const candidate = stepImgs[i]?.trim();
        if (candidate) effectiveImageUrl = candidate;
      }

      const imageLayout: ImageLayout = data.imageLayout ?? 'top';
      const rawScale =
        typeof data.imageScalePct === 'number'
          ? data.imageScalePct
          : imageLayout === 'top'
            ? 100
            : 45;
      const imageScalePct = Math.max(25, Math.min(100, rawScale));
      const sideBasisPct = Math.min(72, Math.max(25, imageScalePct));

      const ToneIcon =
        data.calloutTone === 'warning'
          ? AlertTriangle
          : data.calloutTone === 'tip'
            ? Lightbulb
            : Info;

      const diagramFigure = effectiveImageUrl ? (
        <figure
          className="rounded-xl border border-[var(--border-subtle)] bg-black/5 dark:bg-white/5 overflow-hidden mx-auto"
          style={
            imageLayout === 'top'
              ? { width: `${imageScalePct}%`, maxWidth: '100%' }
              : { width: '100%' }
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={effectiveImageUrl}
            alt={data.imageCaption || block.title}
            className="w-full max-h-[500px] object-contain mx-auto"
          />
          {data.imageCaption && (
            <figcaption className="px-4 py-2 text-xs text-center text-[var(--text-secondary)]">
              {data.imageCaption}
            </figcaption>
          )}
        </figure>
      ) : null;

      const mainStepsAndBody = (
        <div className="min-w-0 flex-1 space-y-5">
          {data.markdown && <MarkdownRenderer content={data.markdown} />}

          {bullets.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <span>Key Takeaways &amp; Derivation Steps</span>
                <span>
                  {visibleCount} / {bullets.length} revealed
                </span>
              </div>

              {visibleCount === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                  Instructor will step through key points shortly...
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {bullets.slice(0, visibleCount).map((bullet, idx) => {
                    const isNewest = idx === visibleCount - 1 && !showAllContentSteps;
                    const dimmed = useSpotlight && visibleCount > 1 && !isNewest;

                    return (
                      <li
                        key={idx}
                        className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm transition-all duration-300 ${
                          isNewest
                            ? 'border-[#F59E0B] dark:border-[#FACC15] bg-[#F59E0B]/10 shadow-xs'
                            : dimmed
                              ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)] opacity-60'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                        }`}
                      >
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] dark:bg-[#FACC15] text-[11px] font-bold text-[#0F172A]">
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0 overflow-x-auto">
                          <MarkdownRenderer content={bullet} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {(data.calloutTitle || data.calloutBody) && (
            <div
              className={`rounded-xl border p-4 flex items-start gap-3 ${
                data.calloutTone === 'warning'
                  ? 'border-rose-300 bg-rose-50/70 dark:border-rose-700/50 dark:bg-rose-950/30'
                  : data.calloutTone === 'tip'
                    ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-700/50 dark:bg-emerald-950/30'
                    : 'border-[#F59E0B]/50 bg-[#F59E0B]/10 dark:border-[#FACC15]/40 dark:bg-[#FACC15]/10'
              }`}
            >
              <ToneIcon className="h-5 w-5 shrink-0 mt-0.5 text-[#F59E0B] dark:text-[#FACC15]" />
              <div className="space-y-1 text-sm min-w-0 flex-1">
                {data.calloutTitle && (
                  <p className="font-bold text-[var(--text-primary)]">
                    {data.calloutTitle}
                  </p>
                )}
                {data.calloutBody && <MarkdownRenderer content={data.calloutBody} />}
              </div>
            </div>
          )}

          {renderNepAssist()}
        </div>
      );

      if (diagramFigure && (imageLayout === 'left' || imageLayout === 'right')) {
        return (
          <div className={`space-y-5 ${transitionCls}`}>
            <div
              style={{ '--diagram-basis': `${sideBasisPct}%` } as React.CSSProperties}
              className={`flex flex-col gap-5 items-start ${
                imageLayout === 'right' ? 'md:flex-row-reverse' : 'md:flex-row'
              }`}
            >
              <div className="w-full md:[flex:0_0_var(--diagram-basis)] md:sticky md:top-16">
                {diagramFigure}
              </div>
              {mainStepsAndBody}
            </div>
          </div>
        );
      }

      return (
        <div className={`space-y-5 ${transitionCls}`}>
          {diagramFigure}
          {mainStepsAndBody}
        </div>
      );
    }

  // 2. EMBED (3D / Interactive HTML with synced step bridge)
  if (block.type === 'embed') {
    const data = block.content_json as EmbedBlockData;
    const steps = data.embedSteps ?? [];
    const activeEmbedStep =
      steps.length > 0 && revealStep > 0
        ? steps[Math.min(steps.length - 1, revealStep - 1)]
        : null;

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {data.description && <MarkdownRenderer content={data.description} />}
        {activeEmbedStep && (
          <div className="inline-flex items-center gap-2 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-3 py-1 text-xs font-bold">
            <span>Synced Simulation Step {revealStep}:</span>
            <span>{activeEmbedStep.label}</span>
          </div>
        )}
        <EmbedFrame
          data={data}
          title={block.title}
          stepCommand={
            activeEmbedStep
              ? {
                  id: revealStep,
                  command: activeEmbedStep.command,
                  label: activeEmbedStep.label,
                }
              : null
          }
        />
        {renderNepAssist()}
      </div>
    );
  }

  // 3. SCQ
  if (block.type === 'scq') {
    const data = block.content_json as ScqBlockData;
    const options = data.options ?? [];

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div className="space-y-2.5 pt-1">
          {options.map((opt, idx) => {
            const isChosen = selectedIndex === idx;
            const isRightOption = revealAnswer && data.correctIndex === idx;
            const isWrongChosen =
              revealAnswer && isChosen && data.correctIndex !== idx;

            return (
              <button
                key={idx}
                type="button"
                disabled={isLocked}
                onClick={() => setSelectedIndex(idx)}
                className={`w-full min-h-[48px] text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition cursor-pointer disabled:cursor-default ${
                  isRightOption
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                    : isWrongChosen
                      ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                      : isChosen
                        ? 'border-[#0F172A] dark:border-[#FACC15] bg-[#F59E0B]/15 ring-2 ring-[#F59E0B]/40'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[#F59E0B]'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                    isChosen
                      ? 'border-[#0F172A] bg-[#0F172A] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-black'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {String.fromCharCode(65 + idx)}
                </span>
                <span className="text-sm font-medium flex-1">
                  <MarkdownRenderer content={opt} inline />
                </span>
              </button>
            );
          })}
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || selectedIndex === null}
            onClick={() =>
              selectedIndex !== null && handleSubmit({ selectedIndex })
            }
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Answer'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          typeof data.correctIndex === 'number'
            ? options[data.correctIndex]
            : undefined
        )}
      </div>
    );
  }

  // 4. MCQ
  if (block.type === 'mcq') {
    const data = block.content_json as McqBlockData;
    const options = data.options ?? [];
    const correctSet = new Set(data.correctIndices ?? []);

    const toggleOption = (idx: number) => {
      setSelectedIndices((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
      );
    };

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <MarkdownRenderer content={data.prompt ?? ''} />
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Select all that apply
        </p>

        <div className="space-y-2.5">
          {options.map((opt, idx) => {
            const isChosen = selectedIndices.includes(idx);
            const isRightOption = revealAnswer && correctSet.has(idx);
            const isWrongChosen =
              revealAnswer && isChosen && !correctSet.has(idx);

            return (
              <button
                key={idx}
                type="button"
                disabled={isLocked}
                onClick={() => toggleOption(idx)}
                className={`w-full min-h-[48px] text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition cursor-pointer disabled:cursor-default ${
                  isRightOption
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                    : isWrongChosen
                      ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                      : isChosen
                        ? 'border-[#0F172A] dark:border-[#FACC15] bg-[#F59E0B]/15 ring-2 ring-[#F59E0B]/40'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[#F59E0B]'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                    isChosen
                      ? 'border-[#0F172A] bg-[#0F172A] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-black'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                  }`}
                >
                  {isChosen ? '✓' : ''}
                </span>
                <span className="text-sm font-medium flex-1">
                  <MarkdownRenderer content={opt} inline />
                </span>
              </button>
            );
          })}
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || selectedIndices.length === 0}
            onClick={() => handleSubmit({ selectedIndices })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Selection'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          data.correctIndices
            ? data.correctIndices.map((i) => options[i]).filter(Boolean).join(', ')
            : undefined
        )}
      </div>
    );
  }

  // 5. TRUE / FALSE
  if (block.type === 'true_false') {
    const data = block.content_json as TrueFalseBlockData;

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div className="grid grid-cols-2 gap-3 pt-1">
          {[true, false].map((val) => {
            const isChosen = tfValue === val;
            const isRight = revealAnswer && data.correctBoolean === val;
            const isWrongChosen =
              revealAnswer && isChosen && data.correctBoolean !== val;

            return (
              <button
                key={String(val)}
                type="button"
                disabled={isLocked}
                onClick={() => setTfValue(val)}
                className={`min-h-[56px] rounded-xl border px-4 py-3 text-base font-bold transition cursor-pointer disabled:cursor-default ${
                  isRight
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 ring-2 ring-emerald-500/30'
                    : isWrongChosen
                      ? 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                      : isChosen
                        ? 'border-[#0F172A] dark:border-[#FACC15] bg-[#F59E0B]/20 ring-2 ring-[#F59E0B]/40'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[#F59E0B]'
                }`}
              >
                {val ? 'True' : 'False'}
              </button>
            );
          })}
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || tfValue === null}
            onClick={() => tfValue !== null && handleSubmit({ value: tfValue })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Answer'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          typeof data.correctBoolean === 'boolean'
            ? data.correctBoolean
              ? 'True'
              : 'False'
            : undefined
        )}
      </div>
    );
  }

  // 6. NAT / SHORT ANSWER
  if (block.type === 'nat') {
    const data = block.content_json as NatBlockData;

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div className="space-y-2">
          <input
            type="text"
            inputMode={data.mode === 'numeric' ? 'decimal' : 'text'}
            disabled={isLocked}
            value={natText}
            onChange={(e) => setNatText(e.target.value)}
            placeholder={
              data.placeholder ||
              (data.mode === 'numeric'
                ? 'Enter numeric answer...'
                : 'Type a concise answer...')
            }
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 text-base text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B] disabled:opacity-70"
          />
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || !natText.trim()}
            onClick={() => handleSubmit({ text: natText.trim() })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Answer'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          data.mode === 'numeric' && typeof data.numericTarget === 'number'
            ? `${data.numericTarget} (±${data.numericTolerance ?? 0.01})`
            : data.acceptedAnswers?.join(' / ')
        )}
      </div>
    );
  }

  // 7. DRAG AND DROP
  if (block.type === 'drag_drop') {
    const data = block.content_json as DragDropBlockData;
    const isMatch = data.variant !== 'order_steps';
    const readyToSubmit = isMatch
      ? (data.pairs ?? []).length > 0 &&
        (data.pairs ?? []).every((p) => Boolean(matches[p.id]))
      : order.length > 0;

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <MarkdownRenderer content={data.prompt ?? ''} />

        <DragDropActivity
          data={data}
          disabled={isLocked}
          matches={matches}
          onMatchesChange={setMatches}
          order={order}
          onOrderChange={setOrder}
        />

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || !readyToSubmit}
            onClick={() => handleSubmit(isMatch ? { matches } : { order })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Arrangement'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          isMatch
            ? data.pairs
                ?.map((p) => (p.right ? `${p.left} → ${p.right}` : ''))
                .filter(Boolean)
                .join(' · ')
            : data.steps?.join(' → ')
        )}
      </div>
    );
  }

  // 8. FILL IN THE BLANK
  if (block.type === 'fill_blank') {
    const data = block.content_json as FillBlankBlockData;
    const parts = (data.template ?? '').split(/(\{\{blank\}\})/g);

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        {data.prompt && <MarkdownRenderer content={data.prompt} />}

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 sm:p-5 text-base leading-loose">
          {parts.map((part, idx) => {
            if (part === '{{blank}}') {
              const currentIdx = parts
                .slice(0, idx)
                .filter((p) => p === '{{blank}}').length;
              return (
                <input
                  key={`blank-${idx}`}
                  type="text"
                  disabled={isLocked}
                  value={blanks[currentIdx] ?? ''}
                  onChange={(e) => {
                    const next = [...blanks];
                    next[currentIdx] = e.target.value;
                    setBlanks(next);
                  }}
                  placeholder={`Blank ${currentIdx + 1}`}
                  className="mx-1.5 my-1 inline-block w-36 sm:w-44 rounded-lg border-2 border-[#F59E0B]/60 bg-[var(--surface)] px-2.5 py-1 text-sm font-medium text-[var(--text-primary)] focus:outline-none focus:border-[#0F172A] dark:focus:border-[#FACC15] disabled:opacity-75"
                />
              );
            }
            return <span key={`txt-${idx}`}>{part}</span>;
          })}
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={
              isLocked ||
              submitting ||
              blanks.length === 0 ||
              blanks.some((b) => !b.trim())
            }
            onClick={() => handleSubmit({ blanks })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Blanks'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          data.acceptedPerBlank
            ?.map((item, i) => `Blank ${i + 1}: ${item.split('|')[0]}`)
            .join(' · ')
        )}
      </div>
    );
  }

  // 9. QUICK POLL
  if (block.type === 'poll') {
    const data = block.content_json as PollBlockData;
    const options = data.options ?? [];

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FACC15]">
          <Sparkles className="h-3.5 w-3.5" />
          Unscored Live Poll
        </div>
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div className="space-y-2.5">
          {options.map((opt, idx) => {
            const isChosen = data.allowMultiple
              ? selectedIndices.includes(idx)
              : selectedIndex === idx;

            return (
              <button
                key={idx}
                type="button"
                disabled={isLocked}
                onClick={() => {
                  if (data.allowMultiple) {
                    setSelectedIndices((prev) =>
                      prev.includes(idx)
                        ? prev.filter((i) => i !== idx)
                        : [...prev, idx]
                    );
                  } else {
                    setSelectedIndex(idx);
                  }
                }}
                className={`w-full min-h-[48px] text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition cursor-pointer disabled:cursor-default ${
                  isChosen
                    ? 'border-[#0F172A] dark:border-[#FACC15] bg-[#F59E0B]/15 ring-2 ring-[#F59E0B]/40'
                    : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[#F59E0B]'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                    isChosen
                      ? 'border-[#0F172A] bg-[#0F172A] text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-black'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                  }`}
                >
                  {isChosen ? '✓' : ''}
                </span>
                <span className="text-sm font-medium">
                  <MarkdownRenderer content={opt} inline />
                </span>
              </button>
            );
          })}
        </div>

        {!readOnly && (
          <button
            type="button"
            disabled={
              isLocked ||
              submitting ||
              (data.allowMultiple
                ? selectedIndices.length === 0
                : selectedIndex === null)
            }
            onClick={() => {
              if (data.allowMultiple) {
                handleSubmit({ selectedIndices });
              } else if (selectedIndex !== null) {
                handleSubmit({ selectedIndex });
              }
            }}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Sending...'
              : hasSubmitted
                ? 'Update Vote'
                : 'Submit Vote'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner()}
      </div>
    );
  }

  // 10. TAP-THE-DIAGRAM HOTSPOT
  if (block.type === 'hotspot') {
    const data = block.content_json as HotspotBlockData;
    const handleTapImage = (e: React.MouseEvent<HTMLDivElement>) => {
      if (isLocked) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      setHotspotPin({
        xPct: Math.round(xPct * 10) / 10,
        yPct: Math.round(yPct * 10) / 10,
      });
    };

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FACC15]">
          <Crosshair className="h-3.5 w-3.5" />
          Tap the Target Zone on the Diagram
        </div>
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div
          onClick={handleTapImage}
          className={`relative rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] overflow-hidden select-none ${
            isLocked ? 'cursor-default' : 'cursor-crosshair'
          }`}
        >
          {data.imageUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.imageUrl}
                alt={block.title}
                draggable={false}
                className="w-full max-h-[420px] object-contain mx-auto block"
              />
            </>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-secondary)]">
              Diagram image not configured yet.
            </div>
          )}

          {hotspotPin && (
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{ left: `${hotspotPin.xPct}%`, top: `${hotspotPin.yPct}%` }}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F59E0B] border-2 border-white shadow-md text-[10px] font-bold text-[#0F172A]">
                ●
              </span>
            </div>
          )}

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

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting || !hotspotPin}
            onClick={() => hotspotPin && handleSubmit(hotspotPin)}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Submitting Pin...'
              : hotspotPin
                ? `Lock Pin (${Math.round(hotspotPin.xPct)}%, ${Math.round(hotspotPin.yPct)}%)`
                : 'Tap diagram above first'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          typeof data.targetX === 'number' && typeof data.targetY === 'number'
            ? `Target Zone (${Math.round(data.targetX)}%, ${Math.round(data.targetY)}%)`
            : undefined
        )}
      </div>
    );
  }

  // 11. ESTIMATION SLIDER DUEL
  if (block.type === 'slider') {
    const data = block.content_json as SliderBlockData;
    const min = typeof data.min === 'number' ? data.min : 0;
    const max = typeof data.max === 'number' ? data.max : 100;
    const step = typeof data.step === 'number' && data.step > 0 ? data.step : 1;
    const unit = data.unit ?? '';

    return (
      <div className={`space-y-4 ${transitionCls}`}>
        {renderStatusNotices()}
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FACC15]">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Estimation Slider
        </div>
        <MarkdownRenderer content={data.prompt ?? ''} />

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[var(--text-secondary)]">
              {min}{unit ? ` ${unit}` : ''}
            </span>
            <span className="rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] px-4 py-1.5 font-mono text-lg font-extrabold text-[#0F172A]">
              {sliderValue}{unit ? ` ${unit}` : ''}
            </span>
            <span className="text-xs font-mono text-[var(--text-secondary)]">
              {max}{unit ? ` ${unit}` : ''}
            </span>
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            disabled={isLocked}
            value={sliderValue}
            onChange={(e) => setSliderValue(Number(e.target.value))}
            className="w-full h-3 rounded-lg accent-[#F59E0B] cursor-pointer"
          />
        </div>

        {!readOnly && !hasSubmitted && (
          <button
            type="button"
            disabled={isLocked || submitting}
            onClick={() => handleSubmit({ sliderValue })}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-btn)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-btn-text)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Lock Estimate'}
          </button>
        )}

        {renderNepAssist()}
        {renderResultBanner(
          data.explanation,
          typeof data.targetValue === 'number'
            ? `${data.targetValue}${unit ? ` ${unit}` : ''} (±${data.tolerance ?? 5})`
            : undefined
        )}
      </div>
    );
  }

  return null;
  };

  const importance: ImportanceLevel = meta.importanceLevel ?? 'none';

  return (
    <>
      {isStudentView && (importance === 'important' || importance === 'most_important') && (
        <ImportanceFocusToast
          key={block.id}
          importance={importance}
          title={block.title}
        />
      )}

      {(importance === 'important' || importance === 'most_important') && (
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
            importance === 'most_important'
              ? 'border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300'
              : 'border-[#F59E0B]/70 bg-[#F59E0B]/15 text-amber-800 dark:text-[#FACC15]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 uppercase tracking-wider">
            {importance === 'most_important' ? (
              <AlertOctagon className="h-4 w-4 shrink-0" />
            ) : (
              <Star className="h-4 w-4 shrink-0" />
            )}
            {importance === 'most_important'
              ? 'MOST IMP — High-Yield Exam Priority'
              : 'IMP — Important Topic / Question'}
          </span>
          <span className="rounded-md bg-[#F59E0B] dark:bg-[#FACC15] px-2 py-0.5 text-[10px] font-black text-[#0F172A]">
            IMP
          </span>
        </div>
      )}

      {renderBlockContent()}
    </>
  );
}
