import { createClient } from '@supabase/supabase-js';
import type { AppSettings, ClassroomSettings } from '@/types/database';

export const DEFAULT_LIBRARY_TABS = [
  'Cheat sheet',
  'Notes & Prompts',
  'Checklists',
  'Important Qs',
  'Glossary',
  'Interactive HTML',
];

export const DEFAULT_TIMER_PRESETS = [1, 2, 3, 5];

export const DEFAULT_NEP_STREAMS = [
  'Engineering / Tech',
  'Science',
  'Commerce / Mgmt',
  'Arts / Humanities',
  'Design / Media',
  'Other',
];

export const DEFAULT_GOOGLE_SITE_VERIFICATION =
  'sSHhnSUSTUgGje_3za4oOlDEzf9tIDLylqjz_zOaDZs';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  appName: 'PulseRoom',
  tagline: 'Live Interactive Classroom',
  contactEmail: '',
  googleSiteVerification: DEFAULT_GOOGLE_SITE_VERIFICATION,
  defaultLibraryTabs: DEFAULT_LIBRARY_TABS,
  defaultTimerPresets: DEFAULT_TIMER_PRESETS,
  privacyPolicyMarkdown: '',
  termsMarkdown: '',
  allowedFacultyDomains: [],
  defaultNepStreams: DEFAULT_NEP_STREAMS,
};

export function normalizeStringList(
  value: unknown,
  fallback: string[]
): string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = Array.from(
    new Set(
      value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    )
  );
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeTimerPresets(
  value: unknown,
  fallback: number[] = DEFAULT_TIMER_PRESETS
): number[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = Array.from(
    new Set(
      value
        .map((item) => Number(item))
        .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 180)
    )
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeClassroomSettings(
  raw: unknown,
  appDefaults?: Partial<AppSettings>
): Required<ClassroomSettings> {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const fallbackTabs = normalizeStringList(
    appDefaults?.defaultLibraryTabs,
    DEFAULT_LIBRARY_TABS
  );
  const fallbackTimers = normalizeTimerPresets(
    appDefaults?.defaultTimerPresets,
    DEFAULT_TIMER_PRESETS
  );
  const fallbackStreams = normalizeStringList(
    appDefaults?.defaultNepStreams,
    DEFAULT_NEP_STREAMS
  );
  const rawPoints = Number(obj.defaultBlockPoints);
  const rawStreakBonus = Number(obj.streakBonusPoints);

  return {
    libraryTabs: normalizeStringList(obj.libraryTabs, fallbackTabs),
    timerPresets: normalizeTimerPresets(obj.timerPresets, fallbackTimers),
    defaultBlockPoints:
      Number.isFinite(rawPoints) && rawPoints >= 0 && rawPoints <= 1000
        ? Math.round(rawPoints)
        : 10,
    showLeaderboardToStudents:
      typeof obj.showLeaderboardToStudents === 'boolean'
        ? obj.showLeaderboardToStudents
        : true,
    allowAnonymousLeaderboard:
      typeof obj.allowAnonymousLeaderboard === 'boolean'
        ? obj.allowAnonymousLeaderboard
        : false,
    announcementBanner:
      typeof obj.announcementBanner === 'string'
        ? obj.announcementBanner.trim()
        : '',
    isOpenNep: typeof obj.isOpenNep === 'boolean' ? obj.isOpenNep : false,
    liveConcurrencyMode:
      obj.liveConcurrencyMode === 'parallel' ? 'parallel' : 'single',
    enableStreaks:
      typeof obj.enableStreaks === 'boolean' ? obj.enableStreaks : true,
    streakBonusPoints:
      Number.isFinite(rawStreakBonus) && rawStreakBonus >= 0 && rawStreakBonus <= 50
        ? Math.round(rawStreakBonus)
        : 2,
    showCourseAndOverallLeaderboard:
      typeof obj.showCourseAndOverallLeaderboard === 'boolean'
        ? obj.showCourseAndOverallLeaderboard
        : true,
    nepStreams: normalizeStringList(obj.nepStreams, fallbackStreams),
  };
}

export function normalizeAppSettings(raw: unknown): AppSettings {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const envContactEmail =
    (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((item) => item.trim())
      .find(Boolean) ?? '';

  const rawDomains = Array.isArray(obj.allowedFacultyDomains)
    ? Array.from(
        new Set(
          obj.allowedFacultyDomains
            .map((d) => (typeof d === 'string' ? d.trim().toLowerCase().replace(/^@/, '') : ''))
            .filter(Boolean)
        )
      )
    : [];

  return {
    appName:
      typeof obj.appName === 'string' && obj.appName.trim()
        ? obj.appName.trim()
        : DEFAULT_APP_SETTINGS.appName,
    tagline:
      typeof obj.tagline === 'string' && obj.tagline.trim()
        ? obj.tagline.trim()
        : DEFAULT_APP_SETTINGS.tagline,
    contactEmail:
      typeof obj.contactEmail === 'string' && obj.contactEmail.trim()
        ? obj.contactEmail.trim()
        : envContactEmail,
    googleSiteVerification:
      typeof obj.googleSiteVerification === 'string'
        ? obj.googleSiteVerification.trim()
        : DEFAULT_APP_SETTINGS.googleSiteVerification,
    defaultLibraryTabs: normalizeStringList(
      obj.defaultLibraryTabs,
      DEFAULT_LIBRARY_TABS
    ),
    defaultTimerPresets: normalizeTimerPresets(
      obj.defaultTimerPresets,
      DEFAULT_TIMER_PRESETS
    ),
    privacyPolicyMarkdown:
      typeof obj.privacyPolicyMarkdown === 'string'
        ? obj.privacyPolicyMarkdown
        : '',
    termsMarkdown:
      typeof obj.termsMarkdown === 'string' ? obj.termsMarkdown : '',
    allowedFacultyDomains: rawDomains,
    defaultNepStreams: normalizeStringList(
      obj.defaultNepStreams,
      DEFAULT_NEP_STREAMS
    ),
  };
}

export async function getPublicAppSettings(): Promise<AppSettings> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (
    !url ||
    !anonKey ||
    !url.startsWith('http') ||
    url.includes('your-project-ref') ||
    anonKey.includes('your-supabase-anon-key')
  ) {
    return normalizeAppSettings({});
  }

  try {
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            signal: AbortSignal.timeout(2000),
            cache: 'no-store',
          }),
      },
    });

    const { data, error } = await supabase
      .from('app_settings')
      .select('settings_json')
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) {
      return normalizeAppSettings({});
    }

    return normalizeAppSettings(data.settings_json);
  } catch {
    return normalizeAppSettings({});
  }
}
