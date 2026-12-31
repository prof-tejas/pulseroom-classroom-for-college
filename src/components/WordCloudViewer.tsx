'use client';

import React, { useMemo, useState } from 'react';
import { buildWordCloudClusters } from '@/lib/word-cloud';
import type { StudentResponse } from '@/types/database';

const TONES = [
  'text-[#0F172A] dark:text-white',
  'text-amber-700 dark:text-[#FACC15]',
  'text-sky-800 dark:text-white',
  'text-emerald-800 dark:text-[#FDE047]',
  'text-indigo-800 dark:text-zinc-200',
];

export function WordCloudViewer({
  responses,
}: {
  responses: StudentResponse[];
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const clusters = useMemo(() => {
    const raw = responses
      .map((r) => ({
        rawText: String((r.answer_json as { text?: string })?.text ?? ''),
        normalizedText: r.normalized_text,
      }))
      .filter((x) => x.rawText.trim().length > 0);
    return buildWordCloudClusters(raw);
  }, [responses]);

  // Interleave largest & smaller terms around the center for an authentic cloud look
  const arranged = useMemo(() => {
    const left: typeof clusters = [];
    const right: typeof clusters = [];
    clusters.forEach((c, idx) => {
      if (idx === 0) return;
      if (idx % 2 === 1) left.unshift(c);
      else right.push(c);
    });
    return clusters.length > 0 ? [...left, clusters[0], ...right] : [];
  }, [clusters]);

  if (clusters.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)] p-8 text-center text-sm text-[var(--text-secondary)]">
        Waiting for student responses to build the live word cloud...
      </div>
    );
  }

  const hovered = clusters.find((c) => c.key === hoveredKey) ?? null;

  return (
    <div className="space-y-4">
      <div className="relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-5 py-8 min-h-[200px] flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
        {arranged.map((entry) => (
          <button
            key={entry.key}
            type="button"
            onMouseEnter={() => setHoveredKey(entry.key)}
            onMouseLeave={() => setHoveredKey(null)}
            onFocus={() => setHoveredKey(entry.key)}
            onBlur={() => setHoveredKey(null)}
            title={`${entry.label}: ${entry.count} response${entry.count === 1 ? '' : 's'} (${entry.percentage}%)`}
            style={{
              fontSize: `${entry.fontSizePx}px`,
              fontWeight: entry.fontWeight,
              lineHeight: 1.15,
            }}
            className={`relative rounded-xl px-2.5 py-1 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] cursor-default ${
              TONES[entry.toneIndex]
            }`}
          >
            {entry.label}
            {hoveredKey === entry.key && (
              <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0F172A] dark:bg-[#FACC15] px-2.5 py-1 text-xs font-semibold text-white dark:text-black shadow-md z-20">
                {entry.count} response{entry.count === 1 ? '' : 's'} ({entry.percentage}%)
              </span>
            )}
          </button>
        ))}

        {hovered && (
          <div className="sr-only">
            {hovered.label}: {hovered.count} responses
          </div>
        )}
      </div>

      {/* Exact cluster summary */}
      <div className="flex flex-wrap gap-2">
        {clusters.slice(0, 8).map((c) => (
          <span
            key={c.key}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1 text-xs"
          >
            <span className="font-semibold">{c.label}</span>
            <span className="rounded-full bg-[#F59E0B]/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-[#FBBF24]">
              {c.count}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
