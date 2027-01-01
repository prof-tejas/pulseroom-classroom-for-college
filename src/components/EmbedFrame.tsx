'use client';

import { ExternalLink } from 'lucide-react';
import type { EmbedBlockData } from '@/types/database';

function isSafeHttpUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function EmbedFrame({
  data,
  title,
  containerClassName = 'bg-[#0F172A] dark:bg-black',
}: {
  data: EmbedBlockData;
  title: string;
  containerClassName?: string;
}) {
  const height = data.height && data.height >= 220 ? data.height : 420;

  if (data.mode === 'url') {
    if (!isSafeHttpUrl(data.url)) {
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-6 text-center text-sm text-[var(--text-secondary)]">
          Invalid or missing embed URL. Provide an <code className="font-mono">https://</code> URL.
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white dark:bg-black">
          <iframe
            title={title}
            src={data.url}
            sandbox="allow-scripts"
            loading="lazy"
            className="w-full border-0"
            style={{ height: `${height}px` }}
          />
        </div>
        <div className="flex justify-end">
          <a
            href={data.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2"
          >
            Open interactive embed in new tab
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border border-[var(--border-subtle)] ${containerClassName}`}
    >
      <iframe
        title={title}
        srcDoc={data.html ?? '<html><body></body></html>'}
        sandbox="allow-scripts"
        className="w-full border-0"
        style={{ height: `${height}px` }}
      />
    </div>
  );
}
