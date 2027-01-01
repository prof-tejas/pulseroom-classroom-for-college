import { NextResponse } from 'next/server';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getPublicAppSettings, normalizeAppSettings } from '@/lib/settings';
import type { AppSettings } from '@/types/database';

export async function GET() {
  const settings = await getPublicAppSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: Request) {
  const auth = await getCurrentUserWithProfile();
  if (!auth || auth.profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = (await request.json()) as {
    settings?: Partial<AppSettings>;
  };

  if (!body.settings || typeof body.settings !== 'object') {
    return NextResponse.json(
      { error: 'settings object is required' },
      { status: 400 }
    );
  }

  const normalized = normalizeAppSettings(body.settings);
  const db = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data, error } = await db
    .from('app_settings')
    .upsert(
      {
        id: 'default',
        settings_json: normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .select('settings_json')
    .single();

  if (error) {
    const hint = /app_settings/i.test(error.message)
      ? ' Run supabase/migrations/20270101000000_library_embed_and_dynamic_settings.sql on your database first.'
      : '';
    return NextResponse.json({ error: `${error.message}${hint}` }, { status: 500 });
  }

  return NextResponse.json({ settings: normalizeAppSettings(data?.settings_json) });
}
