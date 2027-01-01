'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { compressImageBlobToDataUrl } from '@/lib/deck-importer';
import type {
  BlockType,
  BulletAnimationType,
  ContentBlockData,
  DragDropBlockData,
  EmbedBlockData,
  EmbedStep,
  FillBlankBlockData,
  HotspotBlockData,
  ImageLayout,
  ImportanceLevel,
  JargonTerm,
  LectureBlock,
  McqBlockData,
  NatBlockData,
  PollBlockData,
  PresentationMetadata,
  ScqBlockData,
  SliderBlockData,
  SlideTransitionType,
  TrueFalseBlockData,
} from '@/types/database';

interface AdminBlockEditorProps {
  block: LectureBlock;
  onSave: (updated: {
    id: string;
    title: string;
    type: BlockType;
    points: number;
    content_json: Record<string, unknown>;
  }) => Promise<void>;
}

export function AdminBlockEditor({ block, onSave }: AdminBlockEditorProps) {
  const [title, setTitle] = useState(block.title);
  const [points, setPoints] = useState(block.points ?? 10);
  const [content, setContent] = useState<Record<string, unknown>>(
    (block.content_json ?? {}) as Record<string, unknown>
  );
  const [showFlowConfig, setShowFlowConfig] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        id: block.id,
        title: title.trim() || 'Untitled Block',
        type: block.type,
        points,
        content_json: content,
      });
    } finally {
      setSaving(false);
    }
  };

  const updateField = (key: string, value: unknown) => {
    setContent((prev) => ({ ...prev, [key]: value }));
  };

  const inputCls =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]';
  const labelCls =
    'block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1';

  const meta = content as unknown as PresentationMetadata;
  const jargonTerms = meta.jargonTerms ?? [];

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-xs space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#F59E0B] dark:text-[#FACC15]">
            Editing {block.type.replace('_', ' ')} block
          </span>
          <h3 className="text-lg font-bold">Block Configuration</h3>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-bold text-[var(--primary-btn-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-6">
        <div
          className={
            block.type !== 'content' && block.type !== 'embed' && block.type !== 'poll'
              ? 'sm:col-span-3'
              : 'sm:col-span-4'
          }
        >
          <label className={labelCls}>Slide / Question Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>Exam Importance Tag (IMP)</label>
          <select
            value={meta.importanceLevel ?? 'none'}
            onChange={(e) =>
              updateField('importanceLevel', e.target.value as ImportanceLevel)
            }
            className={inputCls}
          >
            <option value="none">Standard Slide</option>
            <option value="important">IMP (Important Question / Topic)</option>
            <option value="most_important">MOST IMP (High Exam Priority)</option>
          </select>
        </div>
        {block.type !== 'content' && block.type !== 'embed' && block.type !== 'poll' && (
          <div className="sm:col-span-1">
            <label className={labelCls}>Points</label>
            <input
              type="number"
              min={0}
              max={1000}
              value={points}
              onChange={(e) => setPoints(Number(e.target.value) || 0)}
              className={inputCls}
            />
          </div>
        )}
      </div>

      {/* CONTENT */}
      {block.type === 'content' && (() => {
        const d = content as unknown as ContentBlockData;
        const bullets = d.revealBullets ?? [];
        const stepImages = Array.isArray(d.stepImages) ? d.stepImages : [];
        const imageLayout: ImageLayout = d.imageLayout ?? 'top';
        const imageScalePct =
          typeof d.imageScalePct === 'number'
            ? d.imageScalePct
            : imageLayout === 'top'
              ? 100
              : 45;

        return (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className={labelCls}>
                  Base Diagram / Image (shown on slide open &amp; carried across derivation steps)
                </label>
                {d.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateField('imageDataUrl', undefined)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs text-rose-600 cursor-pointer"
                  >
                    Remove Base Image
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await compressImageBlobToDataUrl(f, 1280, 0.82);
                    updateField('imageDataUrl', url);
                  }}
                  className="text-xs"
                />
                <input
                  type="text"
                  value={d.imageDataUrl ?? ''}
                  onChange={(e) =>
                    updateField('imageDataUrl', e.target.value || undefined)
                  }
                  placeholder="Or paste Image URL / SVG data URI..."
                  className={`${inputCls} text-xs bg-[var(--surface)]`}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2 pt-1">
                <div>
                  <label className={labelCls}>
                    Diagram Position Queue (Derivation Side-by-Side)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'top', label: 'Top' },
                        { id: 'left', label: 'Left Side' },
                        { id: 'right', label: 'Right Side' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setContent((prev) => ({
                            ...prev,
                            imageLayout: opt.id,
                            imageScalePct:
                              typeof prev.imageScalePct === 'number'
                                ? prev.imageScalePct
                                : opt.id === 'top'
                                  ? 100
                                  : 45,
                          }));
                        }}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-bold cursor-pointer transition ${
                          imageLayout === opt.id
                            ? 'border-[#F59E0B] bg-[#F59E0B] text-[#0F172A]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[#F59E0B]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Diagram Size ({imageScalePct}%)
                    </label>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {imageLayout === 'top'
                        ? 'Width on Slide'
                        : `${imageScalePct}% Diagram / ${Math.max(25, 100 - Math.min(72, imageScalePct))}% Steps`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={100}
                    step={5}
                    value={imageScalePct}
                    onChange={(e) =>
                      updateField('imageScalePct', Number(e.target.value))
                    }
                    className="w-full accent-[#F59E0B] cursor-pointer"
                  />
                </div>
              </div>

              <input
                type="text"
                value={d.imageCaption ?? ''}
                onChange={(e) => updateField('imageCaption', e.target.value)}
                placeholder="Optional diagram caption (e.g., Fig 1: Gaussian Sphere around point charge +Q)"
                className={`${inputCls} text-xs bg-[var(--surface)]`}
              />
            </div>

            <div>
              <label className={labelCls}>
                Slide Intro / Main Content (Markdown + KaTeX `$...$` / `$$...$$` + GFM Tables)
              </label>
              <textarea
                rows={6}
                value={d.markdown ?? ''}
                onChange={(e) => updateField('markdown', e.target.value)}
                className={`${inputCls} font-mono text-xs`}
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Step-by-Step Reveal Bullets / Derivation Steps
                  </label>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Full Markdown + KaTeX (`$...$` / `$$...$$`) + GFM Tables (`| Col | Col |`). Optional diagram per step auto-carries forward!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setContent((prev) => {
                      const prevBullets = Array.isArray(prev.revealBullets)
                        ? (prev.revealBullets as string[])
                        : [];
                      return {
                        ...prev,
                        revealBullets: [...prevBullets, 'New derivation step or key point'],
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Step
                </button>
              </div>
              {bullets.map((b, i) => {
                const stepImg = stepImages[i] ?? '';
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <span className="mt-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] dark:bg-[#FACC15] text-xs font-bold text-[#0F172A]">
                        {i + 1}
                      </span>
                      <textarea
                        rows={3}
                        value={b}
                        onChange={(e) => {
                          const next = [...bullets];
                          next[i] = e.target.value;
                          updateField('revealBullets', next);
                        }}
                        placeholder="Step markdown, KaTeX math ($E = \frac{F}{q}$ or $$...$$), or GFM Table..."
                        className={`${inputCls} font-mono text-xs bg-[var(--surface)]`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextBullets = bullets.filter((_, idx) => idx !== i);
                          const nextImgs = [...stepImages];
                          if (i < nextImgs.length) nextImgs.splice(i, 1);
                          setContent((prev) => ({
                            ...prev,
                            revealBullets: nextBullets,
                            stepImages: nextImgs,
                          }));
                        }}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        title="Remove step"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Step {i + 1} Diagram:
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await compressImageBlobToDataUrl(f, 1280, 0.82);
                          const nextImgs = Array.from(
                            { length: Math.max(bullets.length, stepImages.length) },
                            (_, idx) => stepImages[idx] ?? ''
                          );
                          nextImgs[i] = url;
                          updateField('stepImages', nextImgs);
                        }}
                        className="text-[11px]"
                      />
                      {stepImg ? (
                        <div className="inline-flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={stepImg}
                            alt={`Step ${i + 1} diagram`}
                            className="h-7 w-11 rounded border border-[var(--border-subtle)] object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextImgs = [...stepImages];
                              nextImgs[i] = '';
                              updateField('stepImages', nextImgs);
                            }}
                            className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Clear Step Diagram
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--text-secondary)] italic">
                          (Uses previous uploaded diagram automatically)
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Callout Tone</label>
                <select
                  value={d.calloutTone ?? 'info'}
                  onChange={(e) => updateField('calloutTone', e.target.value)}
                  className={inputCls}
                >
                  <option value="info">Info</option>
                  <option value="tip">Tip</option>
                  <option value="warning">Warning</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Callout Title (optional)</label>
                <input
                  type="text"
                  value={d.calloutTitle ?? ''}
                  onChange={(e) => updateField('calloutTitle', e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Callout Body (optional)</label>
              <textarea
                rows={2}
                value={d.calloutBody ?? ''}
                onChange={(e) => updateField('calloutBody', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* SCQ */}
      {block.type === 'scq' && (() => {
        const d = content as unknown as ScqBlockData;
        const options = d.options ?? [];
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Question Prompt (Markdown + KaTeX)</label>
              <textarea
                rows={3}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>Options (select single correct radio)</label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('options', [...options, `Option ${options.length + 1}`])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Option
                </button>
              </div>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`scq-${block.id}`}
                    checked={d.correctIndex === idx}
                    onChange={() => updateField('correctIndex', idx)}
                    className="h-4 w-4 accent-[#F59E0B]"
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = e.target.value;
                      updateField('options', next);
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => updateField('options', options.filter((_, i) => i !== idx))}
                    className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div>
              <label className={labelCls}>Explanation (shown on Reveal Answer)</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* MCQ */}
      {block.type === 'mcq' && (() => {
        const d = content as unknown as McqBlockData;
        const options = d.options ?? [];
        const correctSet = new Set(d.correctIndices ?? []);
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Question Prompt</label>
              <textarea
                rows={3}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>Options (check all correct)</label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('options', [...options, `Option ${options.length + 1}`])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Option
                </button>
              </div>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={correctSet.has(idx)}
                    onChange={() => {
                      const next = new Set(correctSet);
                      if (next.has(idx)) next.delete(idx);
                      else next.add(idx);
                      updateField('correctIndices', Array.from(next).sort((a, b) => a - b));
                    }}
                    className="h-4 w-4 accent-[#F59E0B]"
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = e.target.value;
                      updateField('options', next);
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      updateField('options', options.filter((_, i) => i !== idx));
                      updateField(
                        'correctIndices',
                        Array.from(correctSet)
                          .filter((i) => i !== idx)
                          .map((i) => (i > idx ? i - 1 : i))
                      );
                    }}
                    className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* TRUE / FALSE */}
      {block.type === 'true_false' && (() => {
        const d = content as unknown as TrueFalseBlockData;
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Statement</label>
              <textarea
                rows={3}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Correct Answer</label>
              <div className="flex gap-3">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => updateField('correctBoolean', v)}
                    className={`rounded-xl border px-5 py-2 text-sm font-bold cursor-pointer ${
                      d.correctBoolean === v
                        ? 'border-[#0F172A] bg-[#F59E0B] text-[#0F172A]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                    }`}
                  >
                    {v ? 'True' : 'False'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* NAT */}
      {block.type === 'nat' && (() => {
        const d = content as unknown as NatBlockData;
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Question Prompt</label>
              <textarea
                rows={3}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Answer Mode</label>
                <select
                  value={d.mode ?? 'text'}
                  onChange={(e) => updateField('mode', e.target.value)}
                  className={inputCls}
                >
                  <option value="text">Short Answer / Keyword (Word Cloud)</option>
                  <option value="numeric">Numeric Value (with tolerance)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Input Placeholder</label>
                <input
                  type="text"
                  value={d.placeholder ?? ''}
                  onChange={(e) => updateField('placeholder', e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            {d.mode === 'numeric' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Numeric Target</label>
                  <input
                    type="number"
                    step="any"
                    value={d.numericTarget ?? 0}
                    onChange={(e) =>
                      updateField('numericTarget', Number(e.target.value))
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Tolerance (±)</label>
                  <input
                    type="number"
                    step="any"
                    value={d.numericTolerance ?? 0.01}
                    onChange={(e) =>
                      updateField('numericTolerance', Number(e.target.value))
                    }
                    className={inputCls}
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className={labelCls}>
                  Accepted Answers (comma-separated, normalized automatically)
                </label>
                <input
                  type="text"
                  value={(d.acceptedAnswers ?? []).join(', ')}
                  onChange={(e) =>
                    updateField(
                      'acceptedAnswers',
                      e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                  placeholder="Coulomb's Law, Coulombs Law"
                  className={inputCls}
                />
              </div>
            )}

            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* DRAG & DROP */}
      {block.type === 'drag_drop' && (() => {
        const d = content as unknown as DragDropBlockData;
        const pairs = d.pairs ?? [];
        const steps = d.steps ?? [];
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Prompt</label>
              <textarea
                rows={2}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Activity Mode</label>
              <select
                value={d.variant ?? 'match_pairs'}
                onChange={(e) => updateField('variant', e.target.value)}
                className={inputCls}
              >
                <option value="match_pairs">Match Pairs (Left Term → Right Definition)</option>
                <option value="order_steps">Order Steps (Correct Sequence)</option>
              </select>
            </div>

            {d.variant === 'order_steps' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Steps in Correct Order</label>
                  <button
                    type="button"
                    onClick={() =>
                      updateField('steps', [...steps, `Step ${steps.length + 1}`])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Step
                  </button>
                </div>
                {steps.map((s, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      value={s}
                      onChange={(e) => {
                        const next = [...steps];
                        next[idx] = e.target.value;
                        updateField('steps', next);
                      }}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateField('steps', steps.filter((_, i) => i !== idx))
                      }
                      className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Matching Pairs</label>
                  <button
                    type="button"
                    onClick={() =>
                      updateField('pairs', [
                        ...pairs,
                        { id: `p${Date.now()}`, left: 'Term', right: 'Definition' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Pair
                  </button>
                </div>
                {pairs.map((p, idx) => (
                  <div key={p.id} className="grid gap-2 sm:grid-cols-11 items-center">
                    <input
                      type="text"
                      value={p.left}
                      onChange={(e) => {
                        const next = [...pairs];
                        next[idx] = { ...p, left: e.target.value };
                        updateField('pairs', next);
                      }}
                      placeholder="Left term"
                      className={`${inputCls} sm:col-span-5`}
                    />
                    <input
                      type="text"
                      value={p.right}
                      onChange={(e) => {
                        const next = [...pairs];
                        next[idx] = { ...p, right: e.target.value };
                        updateField('pairs', next);
                      }}
                      placeholder="Right definition"
                      className={`${inputCls} sm:col-span-5`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateField('pairs', pairs.filter((_, i) => i !== idx))
                      }
                      className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* FILL IN THE BLANK */}
      {block.type === 'fill_blank' && (() => {
        const d = content as unknown as FillBlankBlockData;
        const blankCount = ((d.template ?? '').match(/\{\{blank\}\}/g) ?? []).length;
        const accepted = d.acceptedPerBlank ?? [];
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Prompt / Instruction</label>
              <input
                type="text"
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={labelCls}>
                  Sentence Template (use {'{{blank}}'} for each input)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('template', `${d.template ?? ''} {{blank}}`.trim())
                  }
                  className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-0.5 text-xs font-semibold cursor-pointer"
                >
                  + Insert {'{{blank}}'}
                </button>
              </div>
              <textarea
                rows={3}
                value={d.template ?? ''}
                onChange={(e) => updateField('template', e.target.value)}
                className={inputCls}
              />
            </div>

            {blankCount > 0 && (
              <div className="space-y-2">
                <label className={labelCls}>
                  Accepted Answers Per Blank (separate alternatives with |)
                </label>
                {Array.from({ length: blankCount }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-bold w-16 shrink-0">
                      Blank {idx + 1}:
                    </span>
                    <input
                      type="text"
                      value={accepted[idx] ?? ''}
                      onChange={(e) => {
                        const next = Array.from({ length: blankCount }, (__, j) =>
                          j === idx ? e.target.value : accepted[j] ?? ''
                        );
                        updateField('acceptedPerBlank', next);
                      }}
                      placeholder="e.g. charge|q"
                      className={inputCls}
                    />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* POLL */}
      {block.type === 'poll' && (() => {
        const d = content as unknown as PollBlockData;
        const options = d.options ?? [];
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Poll Question</label>
              <textarea
                rows={2}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(d.allowMultiple)}
                onChange={(e) => updateField('allowMultiple', e.target.checked)}
                className="h-4 w-4 accent-[#F59E0B]"
              />
              Allow students to select multiple options
            </label>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>Poll Choices</label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('options', [...options, `Choice ${options.length + 1}`])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Choice
                </button>
              </div>
              {options.map((opt, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = e.target.value;
                      updateField('options', next);
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField('options', options.filter((_, i) => i !== idx))
                    }
                    className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* EMBED */}
      {block.type === 'embed' && (() => {
        const d = content as unknown as EmbedBlockData;
        const embedSteps = d.embedSteps ?? [];
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Description / Caption</label>
              <textarea
                rows={2}
                value={d.description ?? ''}
                onChange={(e) => updateField('description', e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Embed Mode</label>
                <select
                  value={d.mode ?? 'html'}
                  onChange={(e) => updateField('mode', e.target.value)}
                  className={inputCls}
                >
                  <option value="html">Three.js / Interactive HTML+CSS+JS Snippet</option>
                  <option value="url">External Embed URL (PhET, GeoGebra, Sketchfab)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Frame Height (px)</label>
                <input
                  type="number"
                  min={220}
                  max={900}
                  value={d.height ?? 420}
                  onChange={(e) =>
                    updateField('height', Number(e.target.value) || 420)
                  }
                  className={inputCls}
                />
              </div>
            </div>

            {d.mode === 'url' ? (
              <div>
                <label className={labelCls}>Embed URL (https://...)</label>
                <input
                  type="url"
                  value={d.url ?? ''}
                  onChange={(e) => updateField('url', e.target.value)}
                  placeholder="https://phet.colorado.edu/sims/html/..."
                  className={inputCls}
                />
              </div>
            ) : (
              <div>
                <label className={labelCls}>
                  Interactive HTML / Three.js Source (listens for window message type: pulseroom-step)
                </label>
                <textarea
                  rows={10}
                  value={d.html ?? ''}
                  onChange={(e) => updateField('html', e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>
                  Synced 3D / Sim Step Cues (sent via postMessage on Next Step)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('embedSteps', [
                      ...embedSteps,
                      { label: `Step ${embedSteps.length + 1}`, command: 'next' },
                    ] as EmbedStep[])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Sim Step
                </button>
              </div>
              {embedSteps.map((s, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-11 items-center">
                  <input
                    type="text"
                    value={s.label}
                    onChange={(e) => {
                      const next = [...embedSteps];
                      next[idx] = { ...s, label: e.target.value };
                      updateField('embedSteps', next);
                    }}
                    placeholder="Step label (e.g. Toggle vectors)"
                    className={`${inputCls} sm:col-span-6`}
                  />
                  <input
                    type="text"
                    value={s.command}
                    onChange={(e) => {
                      const next = [...embedSteps];
                      next[idx] = { ...s, command: e.target.value };
                      updateField('embedSteps', next);
                    }}
                    placeholder="Command string"
                    className={`${inputCls} sm:col-span-4 font-mono text-xs`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'embedSteps',
                        embedSteps.filter((_, i) => i !== idx)
                      )
                    }
                    className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* HOTSPOT */}
      {block.type === 'hotspot' && (() => {
        const d = content as unknown as HotspotBlockData;
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Question Prompt</label>
              <textarea
                rows={2}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Upload Diagram Image or Paste URL</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await compressImageBlobToDataUrl(f, 1200, 0.84);
                    updateField('imageUrl', dataUrl);
                  }}
                  className="text-xs mb-2 block"
                />
                <input
                  type="text"
                  value={d.imageUrl ?? ''}
                  onChange={(e) => updateField('imageUrl', e.target.value)}
                  placeholder="https://... or upload image above"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Tolerance Radius (% of image width)</label>
                <input
                  type="number"
                  min={3}
                  max={40}
                  value={d.toleranceRadius ?? 12}
                  onChange={(e) =>
                    updateField('toleranceRadius', Number(e.target.value) || 12)
                  }
                  className={inputCls}
                />
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Target: ({Math.round(d.targetX ?? 50)}%, {Math.round(d.targetY ?? 50)}%) — click image below to set!
                </p>
              </div>
            </div>

            {d.imageUrl && (
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
                  const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
                  setContent((prev) => ({ ...prev, targetX: x, targetY: y }));
                }}
                className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] overflow-hidden cursor-crosshair"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={d.imageUrl}
                  alt="Target preview"
                  draggable={false}
                  className="w-full max-h-72 object-contain mx-auto block"
                />
                {typeof d.targetX === 'number' && typeof d.targetY === 'number' && (
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-emerald-500 bg-emerald-500/25 pointer-events-none"
                    style={{
                      left: `${d.targetX}%`,
                      top: `${d.targetY}%`,
                      width: `${(d.toleranceRadius ?? 12) * 2}%`,
                      aspectRatio: '1 / 1',
                    }}
                  />
                )}
              </div>
            )}

            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* SLIDER */}
      {block.type === 'slider' && (() => {
        const d = content as unknown as SliderBlockData;
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Estimation Question Prompt</label>
              <textarea
                rows={2}
                value={d.prompt ?? ''}
                onChange={(e) => updateField('prompt', e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Min Value</label>
                <input
                  type="number"
                  step="any"
                  value={d.min ?? 0}
                  onChange={(e) => updateField('min', Number(e.target.value))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Max Value</label>
                <input
                  type="number"
                  step="any"
                  value={d.max ?? 100}
                  onChange={(e) => updateField('max', Number(e.target.value))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Step &amp; Unit</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="any"
                    value={d.step ?? 1}
                    onChange={(e) => updateField('step', Number(e.target.value) || 1)}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={d.unit ?? ''}
                    onChange={(e) => updateField('unit', e.target.value)}
                    placeholder="Hz / %"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Target Value</label>
                <input
                  type="number"
                  step="any"
                  value={d.targetValue ?? 50}
                  onChange={(e) => updateField('targetValue', Number(e.target.value))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Tolerance (±)</label>
                <input
                  type="number"
                  step="any"
                  value={d.tolerance ?? 5}
                  onChange={(e) => updateField('tolerance', Number(e.target.value))}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Explanation</label>
              <textarea
                rows={2}
                value={d.explanation ?? ''}
                onChange={(e) => updateField('explanation', e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        );
      })()}

      {/* PRESENTATION ANIMATION, NOTES & NEP MULTIDISCIPLINARY LAYERS */}
      <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
        <button
          type="button"
          onClick={() => setShowFlowConfig((s) => !s)}
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FACC15] cursor-pointer"
        >
          {showFlowConfig ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          <Sparkles className="h-3.5 w-3.5" />
          Presentation Animations, Speaker Notes &amp; NEP Scaffolding
        </button>

        {showFlowConfig && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Slide Transition Effect</label>
                <select
                  value={meta.transition ?? 'slide'}
                  onChange={(e) =>
                    updateField('transition', e.target.value as SlideTransitionType)
                  }
                  className={inputCls}
                >
                  <option value="slide">Smooth Glide (Default)</option>
                  <option value="zoom">Zoom-In Focus</option>
                  <option value="morph">Equation / Concept Morph</option>
                  <option value="fade">Clean Dissolve</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Bullet / Step Spotlight</label>
                <select
                  value={meta.bulletAnimation ?? 'spotlight'}
                  onChange={(e) =>
                    updateField(
                      'bulletAnimation',
                      e.target.value as BulletAnimationType
                    )
                  }
                  className={inputCls}
                >
                  <option value="spotlight">Spotlight Focus (Dim earlier points)</option>
                  <option value="fade_up">Keep All Steps Crisp</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Private Speaker Notes (visible only in Edit &amp; Phone Clicker Remote)
              </label>
              <textarea
                rows={2}
                value={meta.speakerNotes ?? ''}
                onChange={(e) => updateField('speakerNotes', e.target.value)}
                placeholder="Reminder to give Commerce analogy before equation..."
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                NEP Plain-English Analogy (shown ONLY on student phones under Intuition 🌱 tab)
              </label>
              <textarea
                rows={2}
                value={meta.intuitionMarkdown ?? ''}
                onChange={(e) => updateField('intuitionMarkdown', e.target.value)}
                placeholder="Explain this concept in everyday terms for students from Arts/Commerce/Bio..."
                className={inputCls}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>
                  NEP Tap-to-Decode Jargon Chips (shown on student mobile)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('jargonTerms', [
                      ...jargonTerms,
                      { term: 'Term', plain: 'Plain-English meaning' },
                    ] as JargonTerm[])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Term
                </button>
              </div>
              {jargonTerms.map((jt, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-11 items-center">
                  <input
                    type="text"
                    value={jt.term}
                    onChange={(e) => {
                      const next = [...jargonTerms];
                      next[idx] = { ...jt, term: e.target.value };
                      updateField('jargonTerms', next);
                    }}
                    placeholder="Technical term"
                    className={`${inputCls} sm:col-span-4`}
                  />
                  <input
                    type="text"
                    value={jt.plain}
                    onChange={(e) => {
                      const next = [...jargonTerms];
                      next[idx] = { ...jt, plain: e.target.value };
                      updateField('jargonTerms', next);
                    }}
                    placeholder="1-sentence intuitive definition"
                    className={`${inputCls} sm:col-span-6`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'jargonTerms',
                        jargonTerms.filter((_, i) => i !== idx)
                      )
                    }
                    className="rounded-xl border border-[var(--border-subtle)] p-2 text-rose-600 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
