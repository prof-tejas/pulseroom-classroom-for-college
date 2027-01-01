'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  parseImagesToSlides,
  parseMarkdownToSlides,
  parsePptxToSlides,
  type ImportedSlideDraft,
} from '@/lib/deck-importer';
import type { BlockType, SlideTransitionType } from '@/types/database';

interface SlideDeckImporterModalProps {
  open: boolean;
  onClose: () => void;
  onImportSlides: (
    slides: Array<{
      type: BlockType;
      title: string;
      content_json: Record<string, unknown>;
      points: number;
    }>
  ) => Promise<void>;
}

export function SlideDeckImporterModal({
  open,
  onClose,
  onImportSlides,
}: SlideDeckImporterModalProps) {
  const [sourceTab, setSourceTab] = useState<'pptx' | 'images' | 'markdown'>('pptx');
  const [transition, setTransition] = useState<SlideTransitionType>('slide');
  const [markdownInput, setMarkdownInput] = useState(
    `# Wave Propagation\n\nWaves transport energy without net matter movement.\n\n---\n\n# Standing Waves\n\nFormed by two identical waves travelling in opposite directions.`
  );
  const [drafts, setDrafts] = useState<ImportedSlideDraft[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handlePptxSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setError(null);
    try {
      const parsed = await parsePptxToSlides(file, transition);
      setDrafts(parsed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read .pptx file. Try exporting slides as PNG/JPG images and using the Images tab.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleImagesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setParsing(true);
    setError(null);
    try {
      const parsed = await parseImagesToSlides(files, transition);
      setDrafts(parsed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to process slide images.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleMarkdownSplit = () => {
    setError(null);
    const parsed = parseMarkdownToSlides(markdownInput, transition);
    if (parsed.length === 0) {
      setError('Paste Markdown slides separated by --- first.');
      return;
    }
    setDrafts(parsed);
  };

  const selectedCount = drafts.filter((d) => d.selected).length;

  const handleConfirmImport = async () => {
    const chosen = drafts.filter((d) => d.selected);
    if (chosen.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      await onImportSlides(
        chosen.map((d) => ({
          type: d.type,
          title: d.title,
          points: d.points ?? 0,
          content_json: {
            ...(d.extraContent ?? {}),
            ...(d.type === 'content'
              ? {
                  markdown: d.markdown,
                  revealBullets: d.bullets,
                  imageDataUrl: d.imageDataUrl,
                  imageLayout: d.imageLayout,
                  imageScalePct: d.imageScalePct,
                }
              : {}),
            speakerNotes: d.speakerNotes,
            intuitionMarkdown: d.intuitionMarkdown,
            importanceLevel: d.importanceLevel ?? 'none',
            transition,
            bulletAnimation: 'spotlight',
          },
        }))
      );
      setDrafts([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import slides.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] text-[#0F172A] dark:text-black">
              <Layers className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Import Presentation Deck
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Bring PowerPoint (.pptx), exported slide images (from PDF/Keynote), or Markdown decks straight into your lecture, then drop interactive polls between them.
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Source Selector & Transition */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setSourceTab('pptx')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer ${
                  sourceTab === 'pptx'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                PowerPoint (.pptx)
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('images')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer ${
                  sourceTab === 'images'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Slide Images / PDF Pages
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('markdown')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer ${
                  sourceTab === 'markdown'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Markdown (---)
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <span>Slide Animation:</span>
              <select
                value={transition}
                onChange={(e) => setTransition(e.target.value as SlideTransitionType)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="slide">Smooth Push</option>
                <option value="zoom">Zoom Focus</option>
                <option value="morph">Formula Morph</option>
                <option value="fade">Clean Fade</option>
              </select>
            </label>
          </div>

          {sourceTab === 'pptx' && (
            <label className="block rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)] p-8 text-center cursor-pointer hover:border-[#F59E0B] transition">
              <input
                type="file"
                accept=".pptx"
                onChange={(e) => void handlePptxSelect(e)}
                className="hidden"
              />
              <Upload className="mx-auto h-8 w-8 text-[#F59E0B] dark:text-[#FACC15] mb-2" />
              <p className="text-sm font-bold">Choose a PowerPoint (.pptx) file</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Extracts slide headings, bullet steps, speaker notes &amp; embedded images 100% locally in your browser.
              </p>
            </label>
          )}

          {sourceTab === 'images' && (
            <label className="block rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)] p-8 text-center cursor-pointer hover:border-[#F59E0B] transition">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                multiple
                onChange={(e) => void handleImagesSelect(e)}
                className="hidden"
              />
              <ImageIcon className="mx-auto h-8 w-8 text-[#F59E0B] dark:text-[#FACC15] mb-2" />
              <p className="text-sm font-bold">Select Slide Images (PNG, JPG, WebP, SVG)</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Have a PDF or Keynote deck? Export pages as PNG/JPG and drop them all here — automatically compressed for fast 90-phone sync.
              </p>
            </label>
          )}

          {sourceTab === 'markdown' && (
            <div className="space-y-3">
              <textarea
                rows={7}
                value={markdownInput}
                onChange={(e) => setMarkdownInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <button
                type="button"
                onClick={handleMarkdownSplit}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
              >
                Preview Split Slides
              </button>
            </div>
          )}

          {parsing && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Parsing deck slides...
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>
                  Preview Extracted Slides ({selectedCount} / {drafts.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDrafts((prev) =>
                      prev.map((d) => ({ ...d, selected: selectedCount < drafts.length }))
                    )
                  }
                  className="text-amber-700 dark:text-[#FACC15] hover:underline cursor-pointer"
                >
                  {selectedCount === drafts.length ? 'Unselect All' : 'Select All'}
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {drafts.map((d, idx) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setDrafts((prev) =>
                        prev.map((item) =>
                          item.id === d.id
                            ? { ...item, selected: !item.selected }
                            : item
                        )
                      )
                    }
                    className={`text-left rounded-xl border p-3.5 transition space-y-2 cursor-pointer ${
                      d.selected
                        ? 'border-[#F59E0B] bg-[#F59E0B]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">
                        {idx + 1}. {d.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {d.importanceLevel && d.importanceLevel !== 'none' && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
                            {d.importanceLevel === 'most_important' ? 'MOST IMP' : 'IMP'}
                          </span>
                        )}
                        {d.type !== 'content' && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                            {d.type}
                          </span>
                        )}
                        {d.selected ? (
                          <CheckSquare className="h-4 w-4 text-amber-600 dark:text-[#FACC15]" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </div>
                    </div>
                    {d.imageDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.imageDataUrl}
                        alt={d.title}
                        className="w-full h-24 object-contain rounded-lg bg-black/5 dark:bg-white/5"
                      />
                    )}
                    {d.bullets.length > 0 && (
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {d.bullets.length} step bullets · animated spotlight ready
                      </p>
                    )}
                    {d.speakerNotes && (
                      <p className="text-[11px] italic text-[var(--text-secondary)] truncate">
                        Note: {d.speakerNotes}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || selectedCount === 0}
            onClick={() => void handleConfirmImport()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-45 cursor-pointer"
          >
            {importing ? 'Adding Slides...' : `Import ${selectedCount} Slides`}
          </button>
        </div>
      </div>
    </div>
  );
}
