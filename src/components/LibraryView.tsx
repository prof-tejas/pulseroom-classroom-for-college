'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Search,
  BookOpen,
  CheckSquare,
  Square,
} from 'lucide-react';
import { EmbedFrame } from '@/components/EmbedFrame';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { DEFAULT_LIBRARY_TABS } from '@/lib/settings';
import type {
  AccordionLibraryContent,
  ChecklistLibraryContent,
  EmbedLibraryContent,
  GlossaryLibraryContent,
  LibraryItem,
  StudentChecklistProgress,
  TableLibraryContent,
} from '@/types/database';

interface LibraryViewProps {
  items: LibraryItem[];
  courses?: Array<{ id: string; title: string }>;
  checklistProgress: StudentChecklistProgress[];
  configuredTabs?: string[];
  onToggleChecklistItem: (libraryItemId: string, nextIndices: number[]) => Promise<void>;
}

export function LibraryView({
  items,
  courses = [],
  checklistProgress,
  configuredTabs,
  onToggleChecklistItem,
}: LibraryViewProps) {
  const tabs = useMemo(() => {
    const baseTabs =
      configuredTabs && configuredTabs.length > 0
        ? configuredTabs
        : DEFAULT_LIBRARY_TABS;
    const dynamicTabs = items.map((i) => i.tab_name).filter(Boolean);
    return Array.from(new Set([...baseTabs, ...dynamicTabs]));
  }, [items, configuredTabs]);

  const [activeTab, setActiveTab] = useState<string>(() => {
    const firstWithItems = tabs.find((t) =>
      items.some((i) => i.tab_name === t)
    );
    return firstWithItems ?? tabs[0] ?? 'Cheat sheet';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('All');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scopedItems = useMemo(() => {
    if (selectedCourseId === 'All') return items;
    return items.filter(
      (i) => i.course_id === selectedCourseId || !i.course_id
    );
  }, [items, selectedCourseId]);

  const tabItems = useMemo(
    () => scopedItems.filter((item) => item.tab_name === activeTab),
    [scopedItems, activeTab]
  );

  const tags = useMemo(() => {
    const unique = Array.from(
      new Set(tabItems.map((i) => i.category_tag).filter(Boolean))
    );
    return ['All', ...unique];
  }, [tabItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabItems.filter((item) => {
      if (selectedTag !== 'All' && item.category_tag !== selectedTag) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.title} ${item.category_tag} ${JSON.stringify(item.content_json)}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [tabItems, selectedTag, searchQuery]);

  const progressMap = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const p of checklistProgress) {
      map.set(p.library_item_id, p.checked_indices ?? []);
    }
    return map;
  }, [checklistProgress]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const getPlainCopyText = (item: LibraryItem): string => {
    if (item.item_type === 'accordion') {
      const c = item.content_json as AccordionLibraryContent;
      return c.copyText || c.markdown || item.title;
    }
    if (item.item_type === 'checklist') {
      const c = item.content_json as ChecklistLibraryContent;
      return (c.items ?? []).map((line) => `- [ ] ${line}`).join('\n');
    }
    if (item.item_type === 'table') {
      const c = item.content_json as TableLibraryContent;
      const headerLine = (c.headers ?? []).join(' | ');
      const rows = (c.rows ?? []).map((r) => r.join(' | ')).join('\n');
      return `${headerLine}\n${rows}`;
    }
    if (item.item_type === 'embed') {
      const c = item.content_json as EmbedLibraryContent;
      return c.mode === 'url' ? (c.url ?? '') : (c.html ?? '');
    }
    const c = item.content_json as GlossaryLibraryContent;
    return (c.entries ?? [])
      .map((e) => `${e.term}: ${e.definition}`)
      .join('\n');
  };

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = tab === activeTab;
          const count = items.filter((i) => i.tab_name === tab).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                setSelectedTag('All');
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)] shadow-xs'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{tab}</span>
              {count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? 'bg-white/20 dark:bg-black/20'
                      : 'bg-[var(--surface-muted)]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search + Course Filter (Option B) + Category Filter Chips */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeTab.toLowerCase()}...`}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>

          {courses.length > 1 && (
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5 text-xs font-bold text-[var(--text-primary)]"
            >
              <option value="All">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                selectedTag === tag
                  ? 'bg-[#F59E0B] text-[#0F172A] dark:bg-[#FACC15]'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Items */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface)] p-10 text-center space-y-2">
          <BookOpen className="mx-auto h-7 w-7 text-[var(--text-secondary)]" />
          <p className="text-sm font-semibold">No items in {activeTab}</p>
          <p className="text-xs text-[var(--text-secondary)]">
            {searchQuery || selectedTag !== 'All'
              ? 'Try clearing your search or category filter.'
              : 'Your instructor has not added resources to this section yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isExpanded = expandedIds[item.id] ?? item.item_type !== 'accordion';
            const copyText = getPlainCopyText(item);

            if (item.item_type === 'accordion') {
              const data = item.content_json as AccordionLibraryContent;
              const open = expandedIds[item.id] ?? false;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-xs overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [item.id]: !open,
                        }))
                      }
                      className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      {open ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#F59E0B] dark:text-[#FACC15]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                      )}
                      <span className="font-semibold text-sm sm:text-base truncate">
                        {item.title}
                      </span>
                      <span className="shrink-0 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {item.category_tag}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, copyText)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#F59E0B] cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>

                  {open && (
                    <div className="border-t border-[var(--border-subtle)] px-4 sm:px-5 py-4 text-sm">
                      <MarkdownRenderer content={data.markdown ?? ''} />
                    </div>
                  )}
                </div>
              );
            }

            if (item.item_type === 'checklist') {
              const data = item.content_json as ChecklistLibraryContent;
              const list = data.items ?? [];
              const checkedSet = new Set(progressMap.get(item.id) ?? []);

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base">{item.title}</h3>
                      <span className="rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {item.category_tag}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#F59E0B] dark:text-[#FACC15]">
                        {checkedSet.size} / {list.length} done
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.id, copyText)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-medium hover:border-[#F59E0B] cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {data.description && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {data.description}
                    </p>
                  )}

                  <div className="space-y-2">
                    {list.map((text, idx) => {
                      const checked = checkedSet.has(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            const next = new Set(checkedSet);
                            if (checked) next.delete(idx);
                            else next.add(idx);
                            void onToggleChecklistItem(
                              item.id,
                              Array.from(next).sort((a, b) => a - b)
                            );
                          }}
                          className={`w-full min-h-[42px] rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-left text-sm transition cursor-pointer ${
                            checked
                              ? 'border-emerald-400/60 bg-emerald-50/70 dark:border-emerald-600/40 dark:bg-emerald-950/25'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[#F59E0B]'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                          )}
                          <span
                            className={
                              checked
                                ? 'line-through text-[var(--text-secondary)]'
                                : 'text-[var(--text-primary)]'
                            }
                          >
                            {text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (item.item_type === 'table') {
              const data = item.content_json as TableLibraryContent;
              const headers = data.headers ?? ['Concept', 'Summary'];
              const rows = data.rows ?? [];

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => ({
                            ...prev,
                            [item.id]: !isExpanded,
                          }))
                        }
                        className="flex items-center gap-1.5 font-bold text-base cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                        )}
                        {item.title}
                      </button>
                      <span className="rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {item.category_tag}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, copyText)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-medium hover:border-[#F59E0B] cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                      <table className="w-full border-collapse text-sm">
                        <thead className="bg-[var(--surface-muted)] text-left font-semibold">
                          <tr>
                            {headers.map((h, i) => (
                              <th
                                key={i}
                                className="border-b border-[var(--border-subtle)] px-3.5 py-2.5"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="border-b last:border-b-0 border-[var(--border-subtle)]"
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-3.5 py-2.5 align-top">
                                  <MarkdownRenderer content={cell} />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            }

            if (item.item_type === 'embed') {
              const data = item.content_json as EmbedLibraryContent;
              const open = expandedIds[item.id] ?? true;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-xs overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [item.id]: !open,
                        }))
                      }
                      className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      {open ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#F59E0B] dark:text-[#FACC15]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                      )}
                      <span className="font-semibold text-sm sm:text-base truncate">
                        {item.title}
                      </span>
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-[#FACC15]">
                        <Code2 className="h-3 w-3" />
                        Interactive HTML
                      </span>
                      <span className="shrink-0 rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {item.category_tag}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, copyText)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#F59E0B] cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Code
                        </>
                      )}
                    </button>
                  </div>

                  {open && (
                    <div className="border-t border-[var(--border-subtle)] p-4 sm:p-5 space-y-3">
                      {data.description && (
                        <MarkdownRenderer content={data.description} />
                      )}
                      <EmbedFrame
                        data={{
                          mode: data.mode === 'url' ? 'url' : 'html',
                          html: data.html,
                          url: data.url,
                          height: data.height && data.height >= 220 ? data.height : 420,
                        }}
                        title={item.title}
                        containerClassName="bg-white"
                      />
                    </div>
                  )}
                </div>
              );
            }

            // GLOSSARY
            const data = item.content_json as GlossaryLibraryContent;
            const entries = data.entries ?? [];

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base">{item.title}</h3>
                    <span className="rounded-full bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {item.category_tag}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, copyText)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 text-xs font-medium hover:border-[#F59E0B] cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
                  {entries.map((entry, idx) => (
                    <div
                      key={idx}
                      className="grid gap-1 sm:grid-cols-3 bg-[var(--surface)] px-4 py-3 text-sm"
                    >
                      <div className="font-bold text-[var(--text-primary)]">
                        {entry.term}
                      </div>
                      <div className="sm:col-span-2 text-[var(--text-secondary)]">
                        <MarkdownRenderer content={entry.definition} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
