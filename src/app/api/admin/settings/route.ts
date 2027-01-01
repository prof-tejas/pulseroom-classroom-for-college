import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/permissions';
import { createAdminSupabaseClient, isServiceRoleConfigured } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getPublicAppSettings, normalizeAppSettings } from '@/lib/settings';
import type { AppSettings } from '@/types/database';

export async function GET() {
  const settings = await getPublicAppSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: Request) {
  const auth = await requireSuperAdmin();
  if (!auth) {
    return NextResponse.json(
      { error: 'Super Admin access required' },
      { status: 403 }
    );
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
    return NextResponse.json(
      {
        error: /schema cache|does not exist|Could not find the table/i.test(error.message)
          ? `${error.message} — Fix: Open Supabase Dashboard -> SQL Editor, paste supabase/RUN_THIS_ALL_IN_ONE.sql, and click Run.`
          : error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    settings: normalizeAppSettings(data?.settings_json),
  });
}
