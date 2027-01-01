-- =============================================================================
-- Live Interactive Classroom Presentation Web App — Supabase PostgreSQL Schema
-- =============================================================================
-- Run this entire script in the Supabase SQL Editor (or via Supabase Migration).
-- It creates all tables, indexes, private RLS helper functions, triggers,
-- strict Row-Level Security policies, and enables Supabase Realtime replication.
-- =============================================================================

-- Extensions & private schema for internal RLS helper functions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS private;

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  join_code TEXT NOT NULL UNIQUE,
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  active_lecture_id UUID,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.classroom_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_blocked BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.lectures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_live BOOLEAN NOT NULL DEFAULT false,
  current_block_id UUID,
  reveal_step INTEGER NOT NULL DEFAULT 0,
  reveal_answer BOOLEAN NOT NULL DEFAULT false,
  timer_ends_at TIMESTAMPTZ,
  timer_paused_remaining_ms INTEGER,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecture_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN (
      'content',
      'scq',
      'mcq',
      'true_false',
      'nat',
      'drag_drop',
      'fill_blank',
      'poll',
      'embed'
    )
  ),
  title TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  points INTEGER NOT NULL DEFAULT 10,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Add deferred foreign keys once both tables exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'classrooms_active_lecture_fkey'
  ) THEN
    ALTER TABLE public.classrooms
      ADD CONSTRAINT classrooms_active_lecture_fkey
      FOREIGN KEY (active_lecture_id)
      REFERENCES public.lectures(id)
      ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'lectures_current_block_fkey'
  ) THEN
    ALTER TABLE public.lectures
      ADD CONSTRAINT lectures_current_block_fkey
      FOREIGN KEY (current_block_id)
      REFERENCES public.lecture_blocks(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.student_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  block_id UUID NOT NULL REFERENCES public.lecture_blocks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answer_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_text TEXT,
  is_correct BOOLEAN,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (block_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  tab_name TEXT NOT NULL DEFAULT 'Cheat sheet',
  category_tag TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (
    item_type IN ('accordion', 'checklist', 'table', 'glossary', 'embed')
  ),
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecture_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lecture_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (id, settings_json)
VALUES ('default', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.student_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content_md TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, lecture_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.student_checklist_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  library_item_id UUID NOT NULL REFERENCES public.library_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checked_indices JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (library_item_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 2. INDEXES (including foreign key indexes for RLS & joins)
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_classrooms_join_code ON public.classrooms(join_code);
CREATE INDEX IF NOT EXISTS idx_classrooms_admin_id ON public.classrooms(admin_id);
CREATE INDEX IF NOT EXISTS idx_classrooms_active_lecture_id ON public.classrooms(active_lecture_id);
CREATE INDEX IF NOT EXISTS idx_classroom_members_classroom ON public.classroom_members(classroom_id);
CREATE INDEX IF NOT EXISTS idx_classroom_members_user ON public.classroom_members(user_id);
CREATE INDEX IF NOT EXISTS idx_lectures_classroom ON public.lectures(classroom_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lectures_current_block_id ON public.lectures(current_block_id);
CREATE INDEX IF NOT EXISTS idx_lecture_blocks_lecture ON public.lecture_blocks(lecture_id, order_index);
CREATE INDEX IF NOT EXISTS idx_student_responses_block ON public.student_responses(block_id);
CREATE INDEX IF NOT EXISTS idx_student_responses_lecture_id ON public.student_responses(lecture_id);
CREATE INDEX IF NOT EXISTS idx_student_responses_user_id ON public.student_responses(user_id);
CREATE INDEX IF NOT EXISTS idx_student_responses_classroom_user ON public.student_responses(classroom_id, user_id);
CREATE INDEX IF NOT EXISTS idx_library_items_classroom ON public.library_items(classroom_id, tab_name, order_index);
CREATE INDEX IF NOT EXISTS idx_student_notes_lookup ON public.student_notes(classroom_id, lecture_id, user_id);
CREATE INDEX IF NOT EXISTS idx_student_notes_lecture_id ON public.student_notes(lecture_id);
CREATE INDEX IF NOT EXISTS idx_student_notes_user_id ON public.student_notes(user_id);
CREATE INDEX IF NOT EXISTS idx_checklist_progress_user ON public.student_checklist_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_classroom ON public.lecture_attendance(classroom_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_lecture ON public.lecture_attendance(lecture_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_user ON public.lecture_attendance(user_id);

-- -----------------------------------------------------------------------------
-- 3. HELPER FUNCTIONS & TRIGGERS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION private.is_active_member(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classroom_members
    WHERE classroom_id = p_classroom_id
      AND user_id = (SELECT auth.uid())
      AND is_blocked = false
  );
$$;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;
REVOKE ALL ON FUNCTION private.is_active_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_active_member(UUID) TO authenticated;

-- Automatically create a profile row whenever a new auth user signs in
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    'student'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Prevent authenticated users from escalating their own role via client queries
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_setting('request.jwt.claim.role', true) = 'authenticated'
       AND NOT private.is_admin() THEN
      RAISE EXCEPTION 'Unauthorized role modification';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_role_self_escalation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_self_escalation();

-- Secure join-code enrollment helper (checks block status)
CREATE OR REPLACE FUNCTION public.join_classroom_by_code(p_join_code TEXT)
RETURNS TABLE (classroom_id UUID, title TEXT, already_member BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_classroom RECORD;
  v_existing RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, classrooms.title
  INTO v_classroom
  FROM public.classrooms
  WHERE upper(trim(join_code)) = upper(trim(p_join_code))
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid classroom join code';
  END IF;

  SELECT id, is_blocked
  INTO v_existing
  FROM public.classroom_members
  WHERE classroom_members.classroom_id = v_classroom.id
    AND classroom_members.user_id = v_user_id
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.is_blocked THEN
      RAISE EXCEPTION 'You have been removed from this classroom';
    END IF;

    RETURN QUERY SELECT v_classroom.id, v_classroom.title, true;
    RETURN;
  END IF;

  INSERT INTO public.classroom_members (classroom_id, user_id, is_blocked)
  VALUES (v_classroom.id, v_user_id, false);

  RETURN QUERY SELECT v_classroom.id, v_classroom.title, false;
END;
$$;

REVOKE ALL ON FUNCTION public.join_classroom_by_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_classroom_by_code(TEXT) TO authenticated;

-- Classroom leaderboard RPC (returns safe public rankings for students, full rows for admins)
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

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lectures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_checklist_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS "Profiles: self or admin read" ON public.profiles;
CREATE POLICY "Profiles: self or admin read"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_admin()));

DROP POLICY IF EXISTS "Profiles: self insert" ON public.profiles;
CREATE POLICY "Profiles: self insert"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id AND role = 'student');

DROP POLICY IF EXISTS "Profiles: self or admin update" ON public.profiles;
CREATE POLICY "Profiles: self or admin update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_admin()))
  WITH CHECK ((SELECT auth.uid()) = id OR (SELECT private.is_admin()));

-- classrooms
DROP POLICY IF EXISTS "Classrooms: active member or admin read" ON public.classrooms;
CREATE POLICY "Classrooms: active member or admin read"
  ON public.classrooms FOR SELECT
  TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_active_member(id)));

DROP POLICY IF EXISTS "Classrooms: admin insert" ON public.classrooms;
CREATE POLICY "Classrooms: admin insert"
  ON public.classrooms FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Classrooms: admin update" ON public.classrooms;
CREATE POLICY "Classrooms: admin update"
  ON public.classrooms FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Classrooms: admin delete" ON public.classrooms;
CREATE POLICY "Classrooms: admin delete"
  ON public.classrooms FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- classroom_members
DROP POLICY IF EXISTS "Classroom members: self or admin read" ON public.classroom_members;
CREATE POLICY "Classroom members: self or admin read"
  ON public.classroom_members FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT private.is_admin()));

DROP POLICY IF EXISTS "Classroom members: admin insert" ON public.classroom_members;
CREATE POLICY "Classroom members: admin insert"
  ON public.classroom_members FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Classroom members: admin update" ON public.classroom_members;
CREATE POLICY "Classroom members: admin update"
  ON public.classroom_members FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Classroom members: admin delete" ON public.classroom_members;
CREATE POLICY "Classroom members: admin delete"
  ON public.classroom_members FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- lectures
DROP POLICY IF EXISTS "Lectures: active member or admin read" ON public.lectures;
CREATE POLICY "Lectures: active member or admin read"
  ON public.lectures FOR SELECT
  TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Lectures: admin insert" ON public.lectures;
CREATE POLICY "Lectures: admin insert"
  ON public.lectures FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Lectures: admin update" ON public.lectures;
CREATE POLICY "Lectures: admin update"
  ON public.lectures FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Lectures: admin delete" ON public.lectures;
CREATE POLICY "Lectures: admin delete"
  ON public.lectures FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- lecture_blocks
DROP POLICY IF EXISTS "Lecture blocks: active member or admin read" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: active member or admin read"
  ON public.lecture_blocks FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.lectures l
      WHERE l.id = lecture_blocks.lecture_id
        AND (SELECT private.is_active_member(l.classroom_id))
    )
  );

DROP POLICY IF EXISTS "Lecture blocks: admin insert" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: admin insert"
  ON public.lecture_blocks FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Lecture blocks: admin update" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: admin update"
  ON public.lecture_blocks FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Lecture blocks: admin delete" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: admin delete"
  ON public.lecture_blocks FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- student_responses (read own or admin; writes controlled via server API / admin)
DROP POLICY IF EXISTS "Student responses: self or admin read" ON public.student_responses;
CREATE POLICY "Student responses: self or admin read"
  ON public.student_responses FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_admin())
    OR ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  );

DROP POLICY IF EXISTS "Student responses: admin insert" ON public.student_responses;
CREATE POLICY "Student responses: admin insert"
  ON public.student_responses FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Student responses: admin update" ON public.student_responses;
CREATE POLICY "Student responses: admin update"
  ON public.student_responses FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Student responses: admin delete" ON public.student_responses;
CREATE POLICY "Student responses: admin delete"
  ON public.student_responses FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- library_items
DROP POLICY IF EXISTS "Library items: active member or admin read" ON public.library_items;
CREATE POLICY "Library items: active member or admin read"
  ON public.library_items FOR SELECT
  TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Library items: admin insert" ON public.library_items;
CREATE POLICY "Library items: admin insert"
  ON public.library_items FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Library items: admin update" ON public.library_items;
CREATE POLICY "Library items: admin update"
  ON public.library_items FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS "Library items: admin delete" ON public.library_items;
CREATE POLICY "Library items: admin delete"
  ON public.library_items FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- student_notes
DROP POLICY IF EXISTS "Student notes: self active member select" ON public.student_notes;
CREATE POLICY "Student notes: self active member select"
  ON public.student_notes FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Student notes: self active member insert" ON public.student_notes;
CREATE POLICY "Student notes: self active member insert"
  ON public.student_notes FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Student notes: self active member update" ON public.student_notes;
CREATE POLICY "Student notes: self active member update"
  ON public.student_notes FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Student notes: self active member delete" ON public.student_notes;
CREATE POLICY "Student notes: self active member delete"
  ON public.student_notes FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)));

-- student_checklist_progress
DROP POLICY IF EXISTS "Checklist progress: self active member select" ON public.student_checklist_progress;
CREATE POLICY "Checklist progress: self active member select"
  ON public.student_checklist_progress FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.library_items li
      WHERE li.id = student_checklist_progress.library_item_id
        AND (SELECT private.is_active_member(li.classroom_id))
    )
  );

DROP POLICY IF EXISTS "Checklist progress: self active member insert" ON public.student_checklist_progress;
CREATE POLICY "Checklist progress: self active member insert"
  ON public.student_checklist_progress FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.library_items li
      WHERE li.id = student_checklist_progress.library_item_id
        AND (SELECT private.is_active_member(li.classroom_id))
    )
  );

DROP POLICY IF EXISTS "Checklist progress: self active member update" ON public.student_checklist_progress;
CREATE POLICY "Checklist progress: self active member update"
  ON public.student_checklist_progress FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.library_items li
      WHERE li.id = student_checklist_progress.library_item_id
        AND (SELECT private.is_active_member(li.classroom_id))
    )
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.library_items li
      WHERE li.id = student_checklist_progress.library_item_id
        AND (SELECT private.is_active_member(li.classroom_id))
    )
  );

DROP POLICY IF EXISTS "Checklist progress: self active member delete" ON public.student_checklist_progress;
CREATE POLICY "Checklist progress: self active member delete"
  ON public.student_checklist_progress FOR DELETE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.library_items li
      WHERE li.id = student_checklist_progress.library_item_id
        AND (SELECT private.is_active_member(li.classroom_id))
    )
  );

-- lecture_attendance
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

-- app_settings (publicly readable site branding, legal text & verification meta; admin-writable only)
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

-- -----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION & REPLICA IDENTITY
-- -----------------------------------------------------------------------------

ALTER TABLE public.classrooms REPLICA IDENTITY FULL;
ALTER TABLE public.classroom_members REPLICA IDENTITY FULL;
ALTER TABLE public.lectures REPLICA IDENTITY FULL;
ALTER TABLE public.lecture_blocks REPLICA IDENTITY FULL;
ALTER TABLE public.student_responses REPLICA IDENTITY FULL;
ALTER TABLE public.library_items REPLICA IDENTITY FULL;
ALTER TABLE public.lecture_attendance REPLICA IDENTITY FULL;
ALTER TABLE public.app_settings REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'classrooms',
    'classroom_members',
    'lectures',
    'lecture_blocks',
    'student_responses',
    'library_items',
    'lecture_attendance',
    'app_settings'
  ];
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
