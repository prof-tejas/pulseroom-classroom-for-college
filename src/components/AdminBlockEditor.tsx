'use client';

import React, { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type {
  BlockType,
  ContentBlockData,
  DragDropBlockData,
  EmbedBlockData,
  FillBlankBlockData,
  LectureBlock,
  McqBlockData,
  NatBlockData,
  PollBlockData,
  ScqBlockData,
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

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-3">
          <label className={labelCls}>Slide / Question Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
            required
          />
        </div>
        {block.type !== 'content' && block.type !== 'embed' && block.type !== 'poll' && (
          <div>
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
        return (
          <div className="space-y-4">
            <div>
              <label className={labelCls}>
                Slide Content (Markdown + KaTeX `$...$` / `$$...$$` + GFM Tables)
              </label>
              <textarea
                rows={7}
                value={d.markdown ?? ''}
                onChange={(e) => updateField('markdown', e.target.value)}
                className={`${inputCls} font-mono text-xs`}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={labelCls}>
                  Step-by-Step Reveal Bullets (revealed via &quot;Next Content&quot;)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateField('revealBullets', [...bullets, 'New key point'])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold hover:border-[#F59E0B] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Step
                </button>
              </div>
              {bullets.map((b, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    type="text"
                    value={b}
                    onChange={(e) => {
                      const next = [...bullets];
                      next[i] = e.target.value;
                      updateField('revealBullets', next);
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'revealBullets',
                        bullets.filter((_, idx) => idx !== i)
                      )
                    }
                    className="rounded-xl border border-[var(--border-subtle)] px-3 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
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
                    onClick={() => {
                      const next = options.filter((_, i) => i !== idx);
                      updateField('options', next);
                    }}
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
                  Interactive HTML / Three.js Source (runs inside sandbox=&quot;allow-scripts&quot;)
                </label>
                <textarea
                  rows={10}
                  value={d.html ?? ''}
                  onChange={(e) => updateField('html', e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
            )}
          </div>
        );
      })()}
    </form>
  );
}
