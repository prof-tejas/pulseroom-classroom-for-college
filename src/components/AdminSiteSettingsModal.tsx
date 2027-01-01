'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Globe,
  Plus,
  Save,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AppSettings, FacultyInvite, Profile, UserRole } from '@/types/database';
import { DEFAULT_NEP_STREAMS } from '@/lib/settings';

interface AdminSiteSettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialSettings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function AdminSiteSettingsModal({
  open,
  onClose,
  initialSettings,
  onSettingsUpdated,
}: AdminSiteSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'branding' | 'faculty'>('branding');

  const [appName, setAppName] = useState(initialSettings.appName);
  const [tagline, setTagline] = useState(initialSettings.tagline);
  const [contactEmail, setContactEmail] = useState(initialSettings.contactEmail);
  const [googleSiteVerification, setGoogleSiteVerification] = useState(
    initialSettings.googleSiteVerification
  );
  const [defaultLibraryTabsText, setDefaultLibraryTabsText] = useState(
    initialSettings.defaultLibraryTabs.join(', ')
  );
  const [defaultTimerPresetsText, setDefaultTimerPresetsText] = useState(
    initialSettings.defaultTimerPresets.join(', ')
  );
  const [allowedDomainsText, setAllowedDomainsText] = useState(
    (initialSettings.allowedFacultyDomains ?? []).join(', ')
  );
  const [nepStreamsText, setNepStreamsText] = useState(
    (initialSettings.defaultNepStreams ?? DEFAULT_NEP_STREAMS).join(', ')
  );
  const [privacyPolicyMarkdown, setPrivacyPolicyMarkdown] = useState(
    initialSettings.privacyPolicyMarkdown
  );
  const [termsMarkdown, setTermsMarkdown] = useState(initialSettings.termsMarkdown);

  // Dynamic Faculty & Invite management state
  const [users, setUsers] = useState<Profile[]>([]);
  const [invites, setInvites] = useState<FacultyInvite[]>([]);
  const [facultyLoading, setFacultyLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || activeTab !== 'faculty') return;
    let cancelled = false;

    fetch('/api/admin/faculty', { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json()) as {
          users?: Profile[];
          invites?: FacultyInvite[];
          error?: string;
        };
        if (cancelled) return;
        if (res.ok) {
          setUsers(data.users ?? []);
          setInvites(data.invites ?? []);
        } else if (data.error) {
          setError(data.error);
        }
      })
      .finally(() => {
        if (!cancelled) setFacultyLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeTab]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  if (!open) return null;

  const inputCls =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    const payload: AppSettings = {
      appName: appName.trim() || 'PulseRoom',
      tagline: tagline.trim() || 'Live Interactive Classroom',
      contactEmail: contactEmail.trim(),
      googleSiteVerification: googleSiteVerification.trim(),
      defaultLibraryTabs: defaultLibraryTabsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      defaultTimerPresets: defaultTimerPresetsText
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 180),
      allowedFacultyDomains: allowedDomainsText
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean),
      defaultNepStreams: nepStreamsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      privacyPolicyMarkdown,
      termsMarkdown,
    };

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: payload }),
      });
      const data = (await res.json()) as { settings?: AppSettings; error?: string };
      if (!res.ok || !data.settings) {
        setError(data.error ?? 'Failed to save global site settings.');
        return;
      }
      onSettingsUpdated(data.settings);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch {
      setError('Network error while saving site settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    const res = await fetch('/api/admin/faculty', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, role }),
    });
    const data = (await res.json()) as { user?: Profile; error?: string };
    if (res.ok && data.user) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? data.user! : u)));
    } else if (data.error) {
      setError(data.error);
    }
  };

  const handleCreateInvite = async (targetRole: 'faculty' | 'admin') => {
    setError(null);
    const res = await fetch('/api/admin/faculty', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetRole, maxUses: 25, expiresInDays: 30 }),
    });
    const data = (await res.json()) as { invite?: FacultyInvite; error?: string };
    if (res.ok && data.invite) {
      setInvites((prev) => [data.invite!, ...prev]);
    } else if (data.error) {
      setError(data.error);
    }
  };

  const handleDeleteInvite = async (id: string) => {
    const res = await fetch(`/api/admin/faculty?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      setInvites((prev) => prev.filter((i) => i.id !== id));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] text-[#0F172A] dark:text-black">
              <Globe className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Institute Control Center
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Manage faculty access dynamically without code edits, plus branding &amp; NEP defaults.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('branding')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer ${
                  activeTab === 'branding'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Site &amp; Defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  setFacultyLoading(true);
                  setActiveTab('faculty');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer ${
                  activeTab === 'faculty'
                    ? 'bg-[var(--primary-btn)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Faculty &amp; Invites
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {activeTab === 'faculty' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {/* Faculty Invite Codes */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">1-Click Faculty Invite Codes</h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Share an invite code with colleagues so they unlock their own Faculty Studio after Google Sign-In.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCreateInvite('faculty')}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary-btn)] px-3.5 py-2 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Generate Faculty Code
                  </button>
                </div>
              </div>

              {invites.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)]">
                  No invite codes created yet. Generate one above or promote existing accounts below.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold tracking-wider">
                            {inv.code}
                          </span>
                          <span className="rounded-full bg-[#F59E0B]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-[#FACC15]">
                            {inv.target_role}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Uses: {inv.uses_count} / {inv.max_uses}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(inv.code);
                            setCopiedCode(inv.code);
                            window.setTimeout(() => setCopiedCode(null), 1500);
                          }}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          {copiedCode === inv.code ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteInvite(inv.id)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* User Directory Role Assignment */}
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#F59E0B] dark:text-[#FACC15]" />
                  Signed-Up Accounts &amp; Role Grants ({users.length})
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search email or name..."
                    className={`${inputCls} pl-8 py-1.5 text-xs`}
                  />
                </div>
              </div>

              {facultyLoading ? (
                <p className="text-xs text-[var(--text-secondary)] py-4">
                  Loading directory...
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] max-h-72 overflow-y-auto">
                  {filteredUsers.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[var(--surface)] text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {u.full_name || u.email || 'Unnamed user'}
                        </p>
                        <p className="text-[var(--text-secondary)] truncate">
                          {u.email}
                          {u.background_stream ? ` · ${u.background_stream}` : ''}
                        </p>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) =>
                          void handleRoleChange(u.id, e.target.value as UserRole)
                        }
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-bold"
                      >
                        <option value="student">Student</option>
                        <option value="faculty">Faculty (Own Studio + Peer View)</option>
                        <option value="admin">Super Admin (Full Institute)</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </section>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">App Name</label>
                <input
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Public Contact Email (/privacy &amp; /terms)
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="instructor@example.edu"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Google Site Verification Meta Token
                </label>
                <input
                  type="text"
                  value={googleSiteVerification}
                  onChange={(e) => setGoogleSiteVerification(e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Auto-Faculty Email Domains (comma-separated, optional)
                </label>
                <input
                  type="text"
                  value={allowedDomainsText}
                  onChange={(e) => setAllowedDomainsText(e.target.value)}
                  placeholder="faculty.college.edu, dept.ac.in"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  NEP Background Streams (comma-separated)
                </label>
                <input
                  type="text"
                  value={nepStreamsText}
                  onChange={(e) => setNepStreamsText(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Default Library Tabs (comma-separated)
                </label>
                <input
                  type="text"
                  value={defaultLibraryTabsText}
                  onChange={(e) => setDefaultLibraryTabsText(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Default Timer Presets in min (comma-separated)
                </label>
                <input
                  type="text"
                  value={defaultTimerPresetsText}
                  onChange={(e) => setDefaultTimerPresetsText(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Custom Privacy Policy Markdown (optional)
                </label>
                <textarea
                  rows={3}
                  value={privacyPolicyMarkdown}
                  onChange={(e) => setPrivacyPolicyMarkdown(e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Custom Terms of Service Markdown (optional)
                </label>
                <textarea
                  rows={3}
                  value={termsMarkdown}
                  onChange={(e) => setTermsMarkdown(e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-4 w-4" />
                    Site settings saved!
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-btn)] px-5 py-2 text-xs font-bold text-[var(--primary-btn-text)] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Site Settings'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
