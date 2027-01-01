'use client';

import React, { useState } from 'react';
import { AlertCircle, Check, Globe, Save, X } from 'lucide-react';
import type { AppSettings } from '@/types/database';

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
  const [privacyPolicyMarkdown, setPrivacyPolicyMarkdown] = useState(
    initialSettings.privacyPolicyMarkdown
  );
  const [termsMarkdown, setTermsMarkdown] = useState(initialSettings.termsMarkdown);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F59E0B] dark:bg-[#FACC15] text-[#0F172A] dark:text-black">
              <Globe className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Global Site Settings
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Edit branding, verification code, defaults &amp; legal pages dynamically without modifying code.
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
                Public Contact Email (shown on /privacy &amp; /terms)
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
                placeholder="content=... token"
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 border-t border-[var(--border-subtle)] pt-4">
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
                Custom Privacy Policy Markdown (optional — leave blank to use built-in policy)
              </label>
              <textarea
                rows={4}
                value={privacyPolicyMarkdown}
                onChange={(e) => setPrivacyPolicyMarkdown(e.target.value)}
                placeholder="# Privacy Policy..."
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Custom Terms of Service Markdown (optional — leave blank to use built-in terms)
              </label>
              <textarea
                rows={4}
                value={termsMarkdown}
                onChange={(e) => setTermsMarkdown(e.target.value)}
                placeholder="# Terms of Service..."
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
      </div>
    </div>
  );
}
