'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Code2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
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
  LibraryItemType,
  TableLibraryContent,
} from '@/types/database';

const SAMPLE_INTERACTIVE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  body { margin: 0; padding: 20px; background: #0f172a; color: #f8fafc; }
  .card { max-width: 520px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 20px; }
  h2 { margin: 0 0 6px; font-size: 18px; color: #facc15; }
  p { margin: 0 0 14px; font-size: 13px; color: #cbd5e1; }
  label { display: flex; justify-content: space-between; font-size: 13px; margin: 10px 0 4px; }
  input[type=range] { width: 100%; accent-color: #facc15; }
  .result { margin-top: 16px; padding: 12px; border-radius: 10px; background: #0f172a; border: 1px solid #facc15; font-weight: 700; text-align: center; font-size: 16px; }
</style>
</head>
<body>
  <div class="card">
    <h2>Interactive Ohm's Law Explorer</h2>
    <p>Move the sliders to calculate current dynamically.</p>
    <label><span>Voltage (V)</span><strong id="vVal">12 V</strong></label>
    <input id="v" type="range" min="1" max="48" value="12" />
    <label><span>Resistance (R)</span><strong id="rVal">4 &Omega;</strong></label>
    <input id="r" type="range" min="1" max="24" value="4" />
    <div class="result" id="out">Current I = 3.00 A</div>
  </div>
  <script>
    const v = document.getElementById('v');
    const r = document.getElementById('r');
    function update() {
      const vv = Number(v.value), rr = Number(r.value);
      document.getElementById('vVal').textContent = vv + ' V';
      document.getElementById('rVal').innerHTML = rr + ' &Omega;';
      document.getElementById('out').textContent = 'Current I = ' + (vv / rr).toFixed(2) + ' A';
    }
    v.addEventListener('input', update);
    r.addEventListener('input', update);
  </script>
</body>
</html>`;

interface FormFields {
  tabName: string;
  customTabName: string;
  categoryTag: string;
  title: string;
  itemType: LibraryItemType;
  markdown: string;
  listText: string;
  pairsText: string;
  embedMode: 'html' | 'url';
  embedHtml: string;
  embedUrl: string;
  embedHeight: number;
  embedDescription: string;
}

function emptyForm(defaultTab: string): FormFields {
  return {
    tabName: defaultTab,
    customTabName: '',
    categoryTag: 'Core',
    title: '',
    itemType: 'accordion',
    markdown: '',
    listText: '',
    pairsText: '',
    embedMode: 'html',
    embedHtml: '',
    embedUrl: '',
    embedHeight: 420,
    embedDescription: '',
  };
}

function itemToForm(item: LibraryItem, knownTabs: string[]): FormFields {
  const base = emptyForm(knownTabs[0] ?? DEFAULT_LIBRARY_TABS[0]);
  base.tabName = knownTabs.includes(item.tab_name) ? item.tab_name : '__custom__';
  base.customTabName = knownTabs.includes(item.tab_name) ? '' : item.tab_name;
  base.categoryTag = item.category_tag || 'General';
  base.title = item.title || '';
  base.itemType = item.item_type;

  if (item.item_type === 'accordion') {
    const c = item.content_json as AccordionLibraryContent;
    base.markdown = c.markdown ?? '';
  } else if (item.item_type === 'checklist') {
    const c = item.content_json as ChecklistLibraryContent;
    base.listText = (c.items ?? []).join('\n');
  } else if (item.item_type === 'table') {
    const c = item.content_json as TableLibraryContent;
    base.pairsText = (c.rows ?? []).map((r) => r.join(' | ')).join('\n');
  } else if (item.item_type === 'glossary') {
    const c = item.content_json as GlossaryLibraryContent;
    base.pairsText = (c.entries ?? [])
      .map((e) => `${e.term} | ${e.definition}`)
      .join('\n');
  } else if (item.item_type === 'embed') {
    const c = item.content_json as EmbedLibraryContent;
    base.embedMode = c.mode === 'url' ? 'url' : 'html';
    base.embedHtml = c.html ?? '';
    base.embedUrl = c.url ?? '';
    base.embedHeight = c.height && c.height >= 220 ? c.height : 420;
    base.embedDescription = c.description ?? '';
  }

  return base;
}

function buildContentJson(form: FormFields): Record<string, unknown> {
  if (form.itemType === 'accordion') {
    return { markdown: form.markdown };
  }
  if (form.itemType === 'checklist') {
    return {
      items: form.listText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }
  if (form.itemType === 'table') {
    const rows = form.pairsText
      .split('\n')
      .map((line) => line.split('|').map((c) => c.trim()))
      .filter((r) => r.length >= 2 && r[0]);
    return { headers: ['Concept / Law', 'Details'], rows };
  }
  if (form.itemType === 'glossary') {
    const entries = form.pairsText
      .split('\n')
      .map((line) => {
        const [term, ...rest] = line.split('|');
        return { term: (term ?? '').trim(), definition: rest.join('|').trim() };
      })
      .filter((e) => e.term);
    return { entries };
  }
  // embed
  const safeHeight = Math.min(900, Math.max(220, Number(form.embedHeight) || 420));
  return {
    mode: form.embedMode,
    description: form.embedDescription.trim(),
    html: form.embedMode === 'html' ? form.embedHtml : '',
    url: form.embedMode === 'url' ? form.embedUrl.trim() : '',
    height: safeHeight,
  };
}

function LibraryItemPreview({
  item,
  showRawCode = false,
}: {
  item: { title: string; item_type: LibraryItemType; content_json: Record<string, unknown> };
  showRawCode?: boolean;
}) {
  if (item.item_type === 'embed') {
    const c = item.content_json as unknown as EmbedLibraryContent;
    if (showRawCode) {
      return (
        <pre className="max-h-72 overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-xs font-mono whitespace-pre-wrap break-words">
          {c.mode === 'url' ? c.url || '(empty URL)' : c.html || '(empty HTML)'}
        </pre>
      );
    }
    return (
      <div className="space-y-3">
        {c.description && <MarkdownRenderer content={c.description} />}
        <EmbedFrame
          data={{
            mode: c.mode === 'url' ? 'url' : 'html',
            html: c.html,
            url: c.url,
            height: c.height && c.height >= 220 ? c.height : 420,
          }}
          title={item.title || 'Interactive Preview'}
          containerClassName="bg-white"
        />
      </div>
    );
  }

  if (item.item_type === 'accordion') {
    const c = item.content_json as unknown as AccordionLibraryContent;
    return <MarkdownRenderer content={c.markdown ?? ''} />;
  }

  if (item.item_type === 'checklist') {
    const c = item.content_json as unknown as ChecklistLibraryContent;
    return (
      <ul className="space-y-1.5 text-sm list-disc pl-5">
        {(c.items ?? []).map((line, idx) => (
          <li key={idx}>{line}</li>
        ))}
      </ul>
    );
  }

  if (item.item_type === 'table') {
    const c = item.content_json as unknown as TableLibraryContent;
    const headers = c.headers ?? ['Concept', 'Summary'];
    return (
      <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-[var(--surface-muted)] text-left font-semibold">
            <tr>
              {headers.map((h, i) => (
                <th key={i} className="border-b border-[var(--border-subtle)] px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(c.rows ?? []).map((row, rIdx) => (
              <tr key={rIdx} className="border-b last:border-b-0 border-[var(--border-subtle)]">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 align-top">
                    <MarkdownRenderer content={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const c = item.content_json as unknown as GlossaryLibraryContent;
  return (
    <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
      {(c.entries ?? []).map((e, i) => (
        <div key={i} className="grid gap-1 sm:grid-cols-3 bg-[var(--surface)] px-3.5 py-2.5 text-sm">
          <div className="font-bold">{e.term}</div>
          <div className="sm:col-span-2 text-[var(--text-secondary)]">
            <MarkdownRenderer content={e.definition} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface AdminLibraryManagerProps {
  classroomId: string;
  courseId?: string | null;
  currentUserId?: string;
  isSuperAdmin?: boolean;
  items: LibraryItem[];
  configuredTabs?: string[];
  onItemsChanged: (items: LibraryItem[]) => void;
}

export function AdminLibraryManager({
  classroomId,
  courseId = null,
  currentUserId,
  isSuperAdmin = false,
  items,
  configuredTabs,
  onItemsChanged,
}: AdminLibraryManagerProps) {
  const availableTabs = useMemo(() => {
    const base =
      configuredTabs && configuredTabs.length > 0
        ? configuredTabs
        : DEFAULT_LIBRARY_TABS;
    const itemTabs = items.map((i) => i.tab_name).filter(Boolean);
    return Array.from(new Set([...base, ...itemTabs]));
  }, [configuredTabs, items]);

  const [addForm, setAddForm] = useState<FormFields>(() =>
    emptyForm(availableTabs[0] ?? 'Cheat sheet')
  );
  const [addPreview, setAddPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [rawCodeIds, setRawCodeIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormFields | null>(null);
  const [editPreview, setEditPreview] = useState(false);
  const [updating, setUpdating] = useState(false);

  const inputCls =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]';

  const resolveTabName = (f: FormFields) =>
    f.tabName === '__custom__'
      ? f.customTabName.trim() || availableTabs[0] || 'Cheat sheet'
      : f.tabName;

  const renderFields = (
    form: FormFields,
    setForm: React.Dispatch<React.SetStateAction<FormFields>>,
    isPreview: boolean,
    setIsPreview: (v: boolean) => void
  ) => (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Sub-Tab
          </label>
          <select
            value={form.tabName}
            onChange={(e) => setForm((f) => ({ ...f, tabName: e.target.value }))}
            className={inputCls}
          >
            {availableTabs.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value="__custom__">+ Custom Tab Name...</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Type
          </label>
          <select
            value={form.itemType}
            onChange={(e) => {
              const nextType = e.target.value as LibraryItemType;
              setForm((f) => ({
                ...f,
                itemType: nextType,
                tabName:
                  nextType === 'embed' &&
                  f.tabName === 'Cheat sheet' &&
                  availableTabs.includes('Interactive HTML')
                    ? 'Interactive HTML'
                    : f.tabName,
              }));
              setIsPreview(false);
            }}
            className={inputCls}
          >
            <option value="accordion">Expandable Dropdown</option>
            <option value="checklist">Tickable Checklist</option>
            <option value="table">Two-Column Recap Table</option>
            <option value="glossary">Glossary Terms</option>
            <option value="embed">HTML Embedded (Interactive)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Category Tag
          </label>
          <input
            type="text"
            value={form.categoryTag}
            onChange={(e) => setForm((f) => ({ ...f, categoryTag: e.target.value }))}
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
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Ohm's Law Simulator"
            className={inputCls}
          />
        </div>
      </div>

      {form.tabName === '__custom__' && (
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Custom Sub-Tab Name
          </label>
          <input
            type="text"
            required
            value={form.customTabName}
            onChange={(e) => setForm((f) => ({ ...f, customTabName: e.target.value }))}
            placeholder="e.g. Simulations, Labs, Viva Prep"
            className={inputCls}
          />
        </div>
      )}

      {form.itemType === 'accordion' && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Content (Markdown + KaTeX)
            </label>
            <button
              type="button"
              onClick={() => setIsPreview(!isPreview)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold hover:border-[#F59E0B] cursor-pointer"
            >
              {isPreview ? <Code2 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {isPreview ? 'Edit Markdown' : 'Preview'}
            </button>
          </div>
          {isPreview ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
              <MarkdownRenderer content={form.markdown || '*Nothing to preview yet.*'} />
            </div>
          ) : (
            <textarea
              rows={5}
              value={form.markdown}
              onChange={(e) => setForm((f) => ({ ...f, markdown: e.target.value }))}
              placeholder="Formatted explanation, formulas, or prompt..."
              className={`${inputCls} font-mono text-xs`}
            />
          )}
        </div>
      )}

      {form.itemType === 'checklist' && (
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Checklist Items (one per line)
          </label>
          <textarea
            rows={4}
            value={form.listText}
            onChange={(e) => setForm((f) => ({ ...f, listText: e.target.value }))}
            placeholder={'Review Coulomb superposition\nPractice Gauss sphere derivation'}
            className={inputCls}
          />
        </div>
      )}

      {(form.itemType === 'table' || form.itemType === 'glossary') && (
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Rows (format: Left Term | Right Definition, one per line)
          </label>
          <textarea
            rows={4}
            value={form.pairsText}
            onChange={(e) => setForm((f) => ({ ...f, pairsText: e.target.value }))}
            placeholder={
              form.itemType === 'table'
                ? "Gauss's Law | $\\nabla \\cdot \\vec{E} = \\rho / \\varepsilon_0$"
                : 'Permittivity | Vacuum dielectric constant $\\varepsilon_0$'
            }
            className={`${inputCls} font-mono text-xs`}
          />
        </div>
      )}

      {form.itemType === 'embed' && (
        <div className="space-y-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-[#FACC15]">
              <Code2 className="h-4 w-4" />
              Interactive HTML Embed (Sandboxed Dynamic Output)
            </span>
            <div className="flex items-center gap-2">
              {form.embedMode === 'html' && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({ ...f, embedHtml: SAMPLE_INTERACTIVE_HTML }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[#F59E0B] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-[#F59E0B]" />
                  Insert Sample
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsPreview(!isPreview)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-btn)] px-2.5 py-1 text-[11px] font-bold text-[var(--primary-btn-text)] cursor-pointer"
              >
                {isPreview ? <Code2 className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {isPreview ? 'Edit Code' : 'Live Preview'}
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Embed Source
              </label>
              <select
                value={form.embedMode}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    embedMode: e.target.value as 'html' | 'url',
                  }))
                }
                className={inputCls}
              >
                <option value="html">HTML / CSS / JS Code</option>
                <option value="url">External HTTPS URL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Height (px)
              </label>
              <input
                type="number"
                min={220}
                max={900}
                value={form.embedHeight}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    embedHeight: Number(e.target.value) || 420,
                  }))
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Caption (optional)
              </label>
              <input
                type="text"
                value={form.embedDescription}
                onChange={(e) =>
                  setForm((f) => ({ ...f, embedDescription: e.target.value }))
                }
                placeholder="Instructions for students..."
                className={inputCls}
              />
            </div>
          </div>

          {isPreview ? (
            <LibraryItemPreview
              item={{
                title: form.title || 'Interactive Preview',
                item_type: 'embed',
                content_json: buildContentJson(form),
              }}
            />
          ) : form.embedMode === 'url' ? (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Embed URL (https://...)
              </label>
              <input
                type="url"
                value={form.embedUrl}
                onChange={(e) => setForm((f) => ({ ...f, embedUrl: e.target.value }))}
                placeholder="https://phet.colorado.edu/sims/html/..."
                className={inputCls}
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                HTML / CSS / JS Code (rendered dynamically inside sandbox=&quot;allow-scripts&quot;)
              </label>
              <textarea
                rows={10}
                value={form.embedHtml}
                onChange={(e) => setForm((f) => ({ ...f, embedHtml: e.target.value }))}
                placeholder="<!DOCTYPE html><html>... interactive HTML, CSS & JS ...</html>"
                className={`${inputCls} font-mono text-xs leading-relaxed`}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.title.trim()) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroomId,
          courseId,
          tab_name: resolveTabName(addForm),
          category_tag: addForm.categoryTag.trim() || 'General',
          title: addForm.title.trim(),
          item_type: addForm.itemType,
          content_json: buildContentJson(addForm),
        }),
      });
      const data = (await res.json()) as { item?: LibraryItem; error?: string };
      if (!res.ok || !data.item) {
        setError(data.error ?? 'Failed to add library item.');
        return;
      }
      onItemsChanged([...items, data.item]);
      setPreviewingId(data.item.id);
      setAddForm(emptyForm(availableTabs[0] ?? 'Cheat sheet'));
      setAddPreview(false);
    } catch {
      setError('Network error while adding library item.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (item: LibraryItem) => {
    setEditingId(item.id);
    setEditForm(itemToForm(item, availableTabs));
    setEditPreview(false);
    setError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editForm || !editForm.title.trim()) return;
    setUpdating(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/library', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          tab_name: resolveTabName(editForm),
          category_tag: editForm.categoryTag.trim() || 'General',
          title: editForm.title.trim(),
          item_type: editForm.itemType,
          content_json: buildContentJson(editForm),
        }),
      });
      const data = (await res.json()) as { item?: LibraryItem; error?: string };
      if (!res.ok || !data.item) {
        setError(data.error ?? 'Failed to update library item.');
        return;
      }
      onItemsChanged(items.map((i) => (i.id === data.item!.id ? data.item! : i)));
      setPreviewingId(data.item.id);
      setEditingId(null);
      setEditForm(null);
      setEditPreview(false);
    } catch {
      setError('Network error while updating library item.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Delete library item "${title}"?`)) return;
    setError(null);
    const res = await fetch(`/api/admin/library?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onItemsChanged(items.filter((i) => i.id !== id));
      if (editingId === id) {
        setEditingId(null);
        setEditForm(null);
      }
      if (previewingId === id) setPreviewingId(null);
    } else {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? 'Failed to delete library item.');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Plus className="h-5 w-5 text-[#F59E0B] dark:text-[#FACC15]" />
            Add Classroom Library Item
          </h2>
          <span className="text-[11px] text-[var(--text-secondary)]">
            Customize sub-tabs anytime in Classroom Settings
          </span>
        </div>

        {renderFields(addForm, setAddForm, addPreview, setAddPreview)}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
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

      {/* Existing items with View / Preview, Edit, and Delete */}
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
          <div className="space-y-3">
            {items.map((item) => {
              const isEditing = editingId === item.id && editForm !== null;
              const isPreviewing = previewingId === item.id && !isEditing;
              const showRaw = Boolean(rawCodeIds[item.id]);
              const canMutate =
                isSuperAdmin ||
                !item.owner_id ||
                item.owner_id === currentUserId;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm truncate">
                          {item.title}
                        </span>
                        <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {item.tab_name}
                        </span>
                        <span className="rounded-full bg-[#F59E0B]/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-[#FACC15]">
                          {item.category_tag} · {item.item_type === 'embed' ? 'HTML Embed' : item.item_type}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) return;
                          setPreviewingId(isPreviewing ? null : item.id);
                        }}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                          isPreviewing
                            ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-amber-800 dark:text-[#FACC15]'
                            : 'border-[var(--border-subtle)] hover:border-[#F59E0B]'
                        }`}
                        title="View interactive content"
                      >
                        {isPreviewing ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            Hide
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </>
                        )}
                      </button>

                      {canMutate && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? (setEditingId(null), setEditForm(null))
                                : handleStartEdit(item)
                            }
                            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                              isEditing
                                ? 'border-[#F59E0B] bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                                : 'border-[var(--border-subtle)] hover:border-[#F59E0B]'
                            }`}
                            title="Edit library item"
                          >
                            {isEditing ? (
                              <>
                                <X className="h-3.5 w-3.5" />
                                Cancel
                              </>
                            ) : (
                              <>
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDelete(item.id, item.title)}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            aria-label="Delete library item"
                            title="Delete library item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isPreviewing && (
                    <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/40 p-4 space-y-3">
                      {item.item_type === 'embed' && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setRawCodeIds((prev) => ({
                                ...prev,
                                [item.id]: !showRaw,
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[#F59E0B] cursor-pointer"
                          >
                            {showRaw ? (
                              <>
                                <Eye className="h-3 w-3" />
                                Show Dynamic Output
                              </>
                            ) : (
                              <>
                                <Code2 className="h-3 w-3" />
                                View HTML Source
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      <LibraryItemPreview
                        item={{
                          title: item.title,
                          item_type: item.item_type,
                          content_json: item.content_json as Record<string, unknown>,
                        }}
                        showRawCode={showRaw}
                      />
                    </div>
                  )}

                  {isEditing && editForm && (
                    <form
                      onSubmit={handleSaveEdit}
                      className="border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/30 p-4 space-y-4"
                    >
                      {renderFields(
                        editForm,
                        setEditForm as React.Dispatch<React.SetStateAction<FormFields>>,
                        editPreview,
                        setEditPreview
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={updating}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-4 py-2 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {updating ? 'Saving...' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditForm(null);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
