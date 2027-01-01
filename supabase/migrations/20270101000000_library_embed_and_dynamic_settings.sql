-- =============================================================================
-- Migration: Library HTML Embed, Attendance/Leaderboard, & Dynamic Admin Settings
-- =============================================================================
-- Safe & idempotent: can be executed on an existing PulseRoom Supabase database
-- without losing any data.
-- =============================================================================

-- 1. Allow 'embed' item_type in public.library_items
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.library_items'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%item_type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.library_items DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.library_items
  ADD CONSTRAINT library_items_item_type_check
  CHECK (item_type IN ('accordion', 'checklist', 'table', 'glossary', 'embed'));

-- 2. Add dynamic per-classroom settings JSONB column
ALTER TABLE public.classrooms
  ADD COLUMN IF NOT EXISTS settings_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Create lecture_attendance table for accurate lecture attendance counts
CREATE TABLE IF NOT EXISTS public.lecture_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lecture_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_lecture_attendance_classroom
  ON public.lecture_attendance(classroom_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_lecture
  ON public.lecture_attendance(lecture_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_user
  ON public.lecture_attendance(user_id);

-- 4. Create global dynamic app_settings table (branding, legal text, verification meta)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (id, settings_json)
VALUES ('default', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 5. Enable Row-Level Security & Policies
ALTER TABLE public.lecture_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture attendance: self or admin select" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: self or admin select"
  ON public.lecture_attendance FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_admin())
    OR ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  );

DROP POLICY IF EXISTS "Lecture attendance: self active member insert" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: self active member insert"
  ON public.lecture_attendance FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT private.is_active_member(classroom_id))
  );

DROP POLICY IF EXISTS "Lecture attendance: self active member update" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: self active member update"
  ON public.lecture_attendance FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Lecture attendance: admin delete" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: admin delete"
  ON public.lecture_attendance FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "App settings: public read" ON public.app_settings;
CREATE POLICY "App settings: public read"
  ON public.app_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "App settings: admin insert" ON public.app_settings;
CREATE POLICY "App settings: admin insert"
  ON public.app_settings FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "App settings: admin update" ON public.app_settings;
CREATE POLICY "App settings: admin update"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "App settings: admin delete" ON public.app_settings;
CREATE POLICY "App settings: admin delete"
  ON public.app_settings FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 6. Safe leaderboard RPC (students see rankings, admins see full details)
CREATE OR REPLACE FUNCTION public.get_classroom_leaderboard(
  p_classroom_id UUID,
  p_lecture_id UUID DEFAULT NULL
)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  roll_number TEXT,
  email TEXT,
  is_blocked BOOLEAN,
  total_points INTEGER,
  lecture_points INTEGER,
  lectures_attended INTEGER,
  attended_current_lecture BOOLEAN,
  current_lecture_answered INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_is_admin BOOLEAN := private.is_admin();
  v_show_to_students BOOLEAN := true;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT private.is_active_member(p_classroom_id) THEN
      RAISE EXCEPTION 'Not authorized to view this classroom leaderboard';
    END IF;

    SELECT COALESCE((c.settings_json->>'showLeaderboardToStudents')::boolean, true)
    INTO v_show_to_students
    FROM public.classrooms c
    WHERE c.id = p_classroom_id;

    IF NOT COALESCE(v_show_to_students, true) THEN
      RAISE EXCEPTION 'Leaderboard is hidden by the instructor';
    END IF;
  END IF;

  RETURN QUERY
  WITH attendance_union AS (
    SELECT la.user_id, la.lecture_id
    FROM public.lecture_attendance la
    WHERE la.classroom_id = p_classroom_id
    UNION
    SELECT sr.user_id, sr.lecture_id
    FROM public.student_responses sr
    WHERE sr.classroom_id = p_classroom_id
  ),
  att_counts AS (
    SELECT
      au.user_id,
      COUNT(DISTINCT au.lecture_id)::INTEGER AS lectures_attended,
      BOOL_OR(p_lecture_id IS NOT NULL AND au.lecture_id = p_lecture_id) AS attended_current_lecture
    FROM attendance_union au
    GROUP BY au.user_id
  ),
  score_counts AS (
    SELECT
      sr.user_id,
      COALESCE(SUM(sr.points_awarded), 0)::INTEGER AS total_points,
      COALESCE(SUM(CASE WHEN p_lecture_id IS NOT NULL AND sr.lecture_id = p_lecture_id THEN sr.points_awarded ELSE 0 END), 0)::INTEGER AS lecture_points,
      COALESCE(COUNT(*) FILTER (WHERE p_lecture_id IS NOT NULL AND sr.lecture_id = p_lecture_id), 0)::INTEGER AS current_lecture_answered
    FROM public.student_responses sr
    WHERE sr.classroom_id = p_classroom_id
    GROUP BY sr.user_id
  )
  SELECT
    cm.user_id,
    COALESCE(p.full_name, '')::TEXT AS full_name,
    COALESCE(p.roll_number, '')::TEXT AS roll_number,
    CASE WHEN v_is_admin THEN COALESCE(p.email, '')::TEXT ELSE ''::TEXT END AS email,
    cm.is_blocked,
    COALESCE(sc.total_points, 0)::INTEGER AS total_points,
    COALESCE(sc.lecture_points, 0)::INTEGER AS lecture_points,
    COALESCE(ac.lectures_attended, 0)::INTEGER AS lectures_attended,
    COALESCE(ac.attended_current_lecture, false)::BOOLEAN AS attended_current_lecture,
    COALESCE(sc.current_lecture_answered, 0)::INTEGER AS current_lecture_answered
  FROM public.classroom_members cm
  JOIN public.profiles p ON p.id = cm.user_id
  LEFT JOIN att_counts ac ON ac.user_id = cm.user_id
  LEFT JOIN score_counts sc ON sc.user_id = cm.user_id
  WHERE cm.classroom_id = p_classroom_id
    AND (v_is_admin OR cm.is_blocked = false);
END;
$$;

REVOKE ALL ON FUNCTION public.get_classroom_leaderboard(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_classroom_leaderboard(UUID, UUID) TO authenticated;

-- 7. Realtime publication & replica identity
ALTER TABLE public.lecture_attendance REPLICA IDENTITY FULL;
ALTER TABLE public.app_settings REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY['lecture_attendance', 'app_settings'];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;
