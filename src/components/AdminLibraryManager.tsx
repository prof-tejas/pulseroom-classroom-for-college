'use client';

import React, { useState } from 'react';
import { Plus, Trash2, BookOpen } from 'lucide-react';
import type { LibraryItem, LibraryItemType } from '@/types/database';

const TABS = [
  'Cheat sheet',
  'Notes & Prompts',
  'Checklists',
  'Important Qs',
  'Glossary',
];

interface AdminLibraryManagerProps {
  classroomId: string;
  items: LibraryItem[];
  onItemsChanged: (items: LibraryItem[]) => void;
}

export function AdminLibraryManager({
  classroomId,
  items,
  onItemsChanged,
}: AdminLibraryManagerProps) {
  const [tabName, setTabName] = useState('Cheat sheet');
  const [categoryTag, setCategoryTag] = useState('Core');
  const [title, setTitle] = useState('');
  const [itemType, setItemType] = useState<LibraryItemType>('accordion');
  const [markdown, setMarkdown] = useState('');
  const [listText, setListText] = useState('');
  const [pairsText, setPairsText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);

    let contentJson: Record<string, unknown> = {};
    if (itemType === 'accordion') {
      contentJson = { markdown };
    } else if (itemType === 'checklist') {
      contentJson = {
        items: listText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
    } else if (itemType === 'table') {
      const rows = pairsText
        .split('\n')
        .map((line) => line.split('|').map((c) => c.trim()))
        .filter((r) => r.length >= 2 && r[0]);
      contentJson = { headers: ['Concept / Law', 'Details'], rows };
    } else {
      const entries = pairsText
        .split('\n')
        .map((line) => {
          const [term, ...rest] = line.split('|');
          return { term: (term ?? '').trim(), definition: rest.join('|').trim() };
        })
        .filter((e) => e.term);
      contentJson = { entries };
    }

    try {
      const res = await fetch('/api/admin/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId,
          tab_name: tabName,
          category_tag: categoryTag,
          title,
          item_type: itemType,
          content_json: contentJson,
        }),
      });
      const data = (await res.json()) as { item?: LibraryItem };
      if (res.ok && data.item) {
        onItemsChanged([...items, data.item]);
        setTitle('');
        setMarkdown('');
        setListText('');
        setPairsText('');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/admin/library?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onItemsChanged(items.filter((i) => i.id !== id));
    }
  };

  const inputCls =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]';

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-4"
      >
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Plus className="h-5 w-5 text-[#F59E0B] dark:text-[#FACC15]" />
          Add Classroom Library Item
        </h2>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Sub-Tab
            </label>
            <select
              value={tabName}
              onChange={(e) => setTabName(e.target.value)}
              className={inputCls}
            >
              {TABS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Type
            </label>
            <select
              value={itemType}
              onChange={(e) => setItemType(e.target.value as LibraryItemType)}
              className={inputCls}
            >
              <option value="accordion">Expandable Dropdown</option>
              <option value="checklist">Tickable Checklist</option>
              <option value="table">Two-Column Recap Table</option>
              <option value="glossary">Glossary Terms</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Category Tag
            </label>
            <input
              type="text"
              value={categoryTag}
              onChange={(e) => setCategoryTag(e.target.value)}
              placeholder="e.g. Formulas"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Gauss Law Cheat Sheet"
              className={inputCls}
            />
          </div>
        </div>

        {itemType === 'accordion' && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Content (Markdown + KaTeX)
            </label>
            <textarea
              rows={4}
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              placeholder="Formatted explanation, formulas, or prompt..."
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
        )}

        {itemType === 'checklist' && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Checklist Items (one per line)
            </label>
            <textarea
              rows={4}
              value={listText}
              onChange={(e) => setListText(e.target.value)}
              placeholder={'Review Coulomb superposition\nPractice Gauss sphere derivation'}
              className={inputCls}
            />
          </div>
        )}

        {(itemType === 'table' || itemType === 'glossary') && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
              Rows (format: Left Term | Right Definition, one per line)
            </label>
            <textarea
              rows={4}
              value={pairsText}
              onChange={(e) => setPairsText(e.target.value)}
              placeholder={
                itemType === 'table'
                  ? "Gauss's Law | $\\nabla \\cdot \\vec{E} = \\rho / \\varepsilon_0$"
                  : 'Permittivity | Vacuum dielectric constant $\\varepsilon_0$'
              }
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-50 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {saving ? 'Adding...' : 'Add to Library'}
        </button>
      </form>

      {/* Existing items */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-3">
        <h3 className="text-base font-bold flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
          Library Items ({items.length})
        </h3>
        {items.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No library items created for this classroom yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-4 py-3 bg-[var(--surface)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm truncate">
                      {item.title}
                    </span>
                    <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {item.tab_name}
                    </span>
                    <span className="rounded-full bg-[#F59E0B]/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-[#FACC15]">
                      {item.category_tag} · {item.item_type}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  aria-label="Delete library item"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
