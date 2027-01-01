-- =============================================================================
-- PulseRoom — Unified Idempotent Schema & Upgrade Script (RUN THIS IN SUPABASE)
-- =============================================================================
-- Safe to paste & run multiple times on ANY PulseRoom database (v1, v2, or blank).
-- Fixes all schema cache errors:
--   - public.faculty_invites
--   - public.app_settings
--   - public.courses
--   - public.lecture_attendance
--   - public.lectures (course_id, owner_id, visibility, is_exam_mode, active_round, forked_from_id)
--   - public.library_items ('embed' HTML type, course_id, owner_id)
--   - public.lecture_blocks ('hotspot', 'slider')
--   - public.student_responses (round_number UNIQUE(block_id, user_id, round_number))
--   - Reloads PostgREST schema cache automatically at the end.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS private;

-- -----------------------------------------------------------------------------
-- 1. CORE & NEW TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL DEFAULT '',
  background_stream TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS background_stream TEXT NOT NULL DEFAULT '';

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.profiles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('student', 'faculty', 'admin'));

CREATE TABLE IF NOT EXISTS public.faculty_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  target_role TEXT NOT NULL DEFAULT 'faculty' CHECK (target_role IN ('faculty', 'admin')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  max_uses INTEGER NOT NULL DEFAULT 25,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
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

ALTER TABLE public.classrooms
  ADD COLUMN IF NOT EXISTS settings_json JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  faculty_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  course_code TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL DEFAULT 0,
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
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'faculty_readonly',
  is_live BOOLEAN NOT NULL DEFAULT false,
  is_exam_mode BOOLEAN NOT NULL DEFAULT false,
  active_round INTEGER NOT NULL DEFAULT 1,
  forked_from_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  current_block_id UUID,
  reveal_step INTEGER NOT NULL DEFAULT 0,
  reveal_answer BOOLEAN NOT NULL DEFAULT false,
  timer_ends_at TIMESTAMPTZ,
  timer_paused_remaining_ms INTEGER,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'faculty_readonly',
  ADD COLUMN IF NOT EXISTS is_exam_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active_round INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS forked_from_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS timer_paused_remaining_ms INTEGER;

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.lectures'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%visibility%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.lectures DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.lectures
  ADD CONSTRAINT lectures_visibility_check
  CHECK (visibility IN ('faculty_readonly', 'private'));

CREATE TABLE IF NOT EXISTS public.lecture_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  points INTEGER NOT NULL DEFAULT 10,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.lecture_blocks'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.lecture_blocks DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.lecture_blocks
  ADD CONSTRAINT lecture_blocks_type_check
  CHECK (
    type IN (
      'content',
      'scq',
      'mcq',
      'true_false',
      'nat',
      'drag_drop',
      'fill_blank',
      'poll',
      'embed',
      'hotspot',
      'slider'
    )
  );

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
  round_number INTEGER NOT NULL DEFAULT 1,
  answer_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_text TEXT,
  is_correct BOOLEAN,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.student_responses
  ADD COLUMN IF NOT EXISTS round_number INTEGER NOT NULL DEFAULT 1;

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.student_responses'::regclass
    AND contype = 'u'
    AND pg_get_constraintdef(oid) NOT ILIKE '%round_number%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.student_responses DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.student_responses'::regclass
      AND conname = 'student_responses_block_user_round_key'
  ) THEN
    ALTER TABLE public.student_responses
      ADD CONSTRAINT student_responses_block_user_round_key
      UNIQUE (block_id, user_id, round_number);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  tab_name TEXT NOT NULL DEFAULT 'Cheat sheet',
  category_tag TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  item_type TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.library_items
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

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

-- Backfill existing lectures / library items into a default Core Course per classroom
DO $$
DECLARE
  v_cls RECORD;
  v_course_id UUID;
BEGIN
  FOR v_cls IN
    SELECT DISTINCT c.id, c.admin_id
    FROM public.classrooms c
    WHERE EXISTS (
      SELECT 1 FROM public.lectures l WHERE l.classroom_id = c.id AND l.course_id IS NULL
    ) OR EXISTS (
      SELECT 1 FROM public.library_items li WHERE li.classroom_id = c.id AND li.course_id IS NULL
    )
  LOOP
    SELECT id INTO v_course_id
    FROM public.courses
    WHERE classroom_id = v_cls.id
    ORDER BY order_index ASC
    LIMIT 1;

    IF v_course_id IS NULL THEN
      INSERT INTO public.courses (classroom_id, faculty_id, title, description, order_index)
      VALUES (v_cls.id, v_cls.admin_id, 'Core Course', 'Default classroom course', 0)
      RETURNING id INTO v_course_id;
    END IF;

    UPDATE public.lectures
    SET course_id = v_course_id,
        owner_id = COALESCE(owner_id, v_cls.admin_id)
    WHERE classroom_id = v_cls.id
      AND course_id IS NULL;

    UPDATE public.library_items
    SET course_id = v_course_id,
        owner_id = COALESCE(owner_id, v_cls.admin_id)
    WHERE classroom_id = v_cls.id
      AND course_id IS NULL;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. INDEXES
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_classrooms_join_code ON public.classrooms(join_code);
CREATE INDEX IF NOT EXISTS idx_classrooms_admin_id ON public.classrooms(admin_id);
CREATE INDEX IF NOT EXISTS idx_classrooms_active_lecture_id ON public.classrooms(active_lecture_id);
CREATE INDEX IF NOT EXISTS idx_courses_classroom ON public.courses(classroom_id, order_index);
CREATE INDEX IF NOT EXISTS idx_courses_faculty ON public.courses(faculty_id);
CREATE INDEX IF NOT EXISTS idx_classroom_members_classroom ON public.classroom_members(classroom_id);
CREATE INDEX IF NOT EXISTS idx_classroom_members_user ON public.classroom_members(user_id);
CREATE INDEX IF NOT EXISTS idx_lectures_classroom ON public.lectures(classroom_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lectures_course ON public.lectures(course_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lectures_owner ON public.lectures(owner_id);
CREATE INDEX IF NOT EXISTS idx_lectures_current_block_id ON public.lectures(current_block_id);
CREATE INDEX IF NOT EXISTS idx_lecture_blocks_lecture ON public.lecture_blocks(lecture_id, order_index);
CREATE INDEX IF NOT EXISTS idx_student_responses_block ON public.student_responses(block_id, round_number);
CREATE INDEX IF NOT EXISTS idx_student_responses_lecture_id ON public.student_responses(lecture_id);
CREATE INDEX IF NOT EXISTS idx_student_responses_user_id ON public.student_responses(user_id);
CREATE INDEX IF NOT EXISTS idx_student_responses_classroom_user ON public.student_responses(classroom_id, user_id);
CREATE INDEX IF NOT EXISTS idx_library_items_classroom ON public.library_items(classroom_id, tab_name, order_index);
CREATE INDEX IF NOT EXISTS idx_library_items_course ON public.library_items(course_id);
CREATE INDEX IF NOT EXISTS idx_student_notes_lookup ON public.student_notes(classroom_id, lecture_id, user_id);
CREATE INDEX IF NOT EXISTS idx_student_notes_lecture_id ON public.student_notes(lecture_id);
CREATE INDEX IF NOT EXISTS idx_student_notes_user_id ON public.student_notes(user_id);
CREATE INDEX IF NOT EXISTS idx_checklist_progress_user ON public.student_checklist_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_classroom ON public.lecture_attendance(classroom_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_lecture ON public.lecture_attendance(lecture_id, user_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_user ON public.lecture_attendance(user_id);

-- -----------------------------------------------------------------------------
-- 3. HELPER FUNCTIONS, TRIGGERS & RPCs
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_super_admin()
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

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_super_admin();
$$;

CREATE OR REPLACE FUNCTION private.is_staff()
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
      AND role IN ('faculty', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION private.owns_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.courses c
      WHERE c.id = p_course_id
        AND c.faculty_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION private.owns_lecture(p_lecture_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.lectures l
      LEFT JOIN public.courses c ON c.id = l.course_id
      WHERE l.id = p_lecture_id
        AND (
          l.owner_id = (SELECT auth.uid())
          OR c.faculty_id = (SELECT auth.uid())
        )
    );
$$;

CREATE OR REPLACE FUNCTION private.owns_library_item(p_owner_id UUID, p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_super_admin()
    OR p_owner_id = (SELECT auth.uid())
    OR (p_course_id IS NOT NULL AND private.owns_course(p_course_id));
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
REVOKE ALL ON FUNCTION private.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;
REVOKE ALL ON FUNCTION private.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_staff() TO authenticated;
REVOKE ALL ON FUNCTION private.owns_course(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.owns_course(UUID) TO authenticated;
REVOKE ALL ON FUNCTION private.owns_lecture(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.owns_lecture(UUID) TO authenticated;
REVOKE ALL ON FUNCTION private.owns_library_item(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.owns_library_item(UUID, UUID) TO authenticated;
REVOKE ALL ON FUNCTION private.is_active_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_active_member(UUID) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_setting('request.jwt.claim.role', true) = 'authenticated'
       AND NOT private.is_super_admin() THEN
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

CREATE OR REPLACE FUNCTION public.join_open_nep_classroom(p_classroom_id UUID)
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

  SELECT id, classrooms.title, COALESCE((settings_json->>'isOpenNep')::boolean, false) AS is_open
  INTO v_classroom
  FROM public.classrooms
  WHERE id = p_classroom_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Classroom not found';
  END IF;

  IF NOT v_classroom.is_open AND NOT private.is_staff() THEN
    RAISE EXCEPTION 'This classroom requires a Join Code';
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

REVOKE ALL ON FUNCTION public.join_open_nep_classroom(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_open_nep_classroom(UUID) TO authenticated;

DROP FUNCTION IF EXISTS public.get_classroom_leaderboard(UUID, UUID);
DROP FUNCTION IF EXISTS public.get_classroom_leaderboard(UUID, UUID, UUID);
CREATE OR REPLACE FUNCTION public.get_classroom_leaderboard(
  p_classroom_id UUID,
  p_lecture_id UUID DEFAULT NULL,
  p_course_id UUID DEFAULT NULL
)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  roll_number TEXT,
  background_stream TEXT,
  email TEXT,
  is_blocked BOOLEAN,
  total_points INTEGER,
  course_points INTEGER,
  lecture_points INTEGER,
  lectures_attended INTEGER,
  course_lectures_attended INTEGER,
  attended_current_lecture BOOLEAN,
  current_lecture_answered INTEGER,
  current_streak INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_is_staff BOOLEAN := private.is_staff();
  v_show_to_students BOOLEAN := true;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT v_is_staff THEN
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
  WITH course_lectures AS (
    SELECT l.id
    FROM public.lectures l
    WHERE l.classroom_id = p_classroom_id
      AND (p_course_id IS NULL OR l.course_id = p_course_id)
  ),
  attendance_union AS (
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
      COUNT(DISTINCT au.lecture_id) FILTER (
        WHERE p_course_id IS NULL OR au.lecture_id IN (SELECT id FROM course_lectures)
      )::INTEGER AS course_lectures_attended,
      BOOL_OR(p_lecture_id IS NOT NULL AND au.lecture_id = p_lecture_id) AS attended_current_lecture
    FROM attendance_union au
    GROUP BY au.user_id
  ),
  score_counts AS (
    SELECT
      sr.user_id,
      COALESCE(SUM(sr.points_awarded), 0)::INTEGER AS total_points,
      COALESCE(SUM(
        CASE WHEN p_course_id IS NULL OR l.course_id = p_course_id THEN sr.points_awarded ELSE 0 END
      ), 0)::INTEGER AS course_points,
      COALESCE(SUM(
        CASE WHEN p_lecture_id IS NOT NULL AND sr.lecture_id = p_lecture_id THEN sr.points_awarded ELSE 0 END
      ), 0)::INTEGER AS lecture_points,
      COALESCE(COUNT(DISTINCT sr.block_id) FILTER (
        WHERE p_lecture_id IS NOT NULL AND sr.lecture_id = p_lecture_id
      ), 0)::INTEGER AS current_lecture_answered
    FROM public.student_responses sr
    LEFT JOIN public.lectures l ON l.id = sr.lecture_id
    WHERE sr.classroom_id = p_classroom_id
    GROUP BY sr.user_id
  ),
  graded_history AS (
    SELECT
      sr.user_id,
      sr.is_correct,
      ROW_NUMBER() OVER (PARTITION BY sr.user_id ORDER BY sr.submitted_at DESC) AS rn
    FROM public.student_responses sr
    WHERE sr.classroom_id = p_classroom_id
      AND sr.is_correct IS NOT NULL
  ),
  first_wrong AS (
    SELECT gh.user_id, MIN(gh.rn) AS wrong_rn
    FROM graded_history gh
    WHERE gh.is_correct = false
    GROUP BY gh.user_id
  ),
  streak_counts AS (
    SELECT
      gh.user_id,
      COUNT(*)::INTEGER AS current_streak
    FROM graded_history gh
    LEFT JOIN first_wrong fw ON fw.user_id = gh.user_id
    WHERE gh.is_correct = true
      AND (fw.wrong_rn IS NULL OR gh.rn < fw.wrong_rn)
    GROUP BY gh.user_id
  )
  SELECT
    cm.user_id,
    COALESCE(p.full_name, '')::TEXT AS full_name,
    COALESCE(p.roll_number, '')::TEXT AS roll_number,
    COALESCE(p.background_stream, '')::TEXT AS background_stream,
    CASE WHEN v_is_staff THEN COALESCE(p.email, '')::TEXT ELSE ''::TEXT END AS email,
    cm.is_blocked,
    COALESCE(sc.total_points, 0)::INTEGER AS total_points,
    COALESCE(sc.course_points, 0)::INTEGER AS course_points,
    COALESCE(sc.lecture_points, 0)::INTEGER AS lecture_points,
    COALESCE(ac.lectures_attended, 0)::INTEGER AS lectures_attended,
    COALESCE(ac.course_lectures_attended, 0)::INTEGER AS course_lectures_attended,
    COALESCE(ac.attended_current_lecture, false)::BOOLEAN AS attended_current_lecture,
    COALESCE(sc.current_lecture_answered, 0)::INTEGER AS current_lecture_answered,
    COALESCE(stc.current_streak, 0)::INTEGER AS current_streak
  FROM public.classroom_members cm
  JOIN public.profiles p ON p.id = cm.user_id
  LEFT JOIN att_counts ac ON ac.user_id = cm.user_id
  LEFT JOIN score_counts sc ON sc.user_id = cm.user_id
  LEFT JOIN streak_counts stc ON stc.user_id = cm.user_id
  WHERE cm.classroom_id = p_classroom_id
    AND (v_is_staff OR cm.is_blocked = false);
END;
$$;

REVOKE ALL ON FUNCTION public.get_classroom_leaderboard(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_classroom_leaderboard(UUID, UUID, UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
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
DROP POLICY IF EXISTS "Profiles: self or staff read" ON public.profiles;
CREATE POLICY "Profiles: self or staff read"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_staff()));

DROP POLICY IF EXISTS "Profiles: self insert" ON public.profiles;
CREATE POLICY "Profiles: self insert"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id AND role = 'student');

DROP POLICY IF EXISTS "Profiles: self or admin update" ON public.profiles;
DROP POLICY IF EXISTS "Profiles: self or super admin update" ON public.profiles;
CREATE POLICY "Profiles: self or super admin update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_super_admin()))
  WITH CHECK ((SELECT auth.uid()) = id OR (SELECT private.is_super_admin()));

-- faculty_invites
DROP POLICY IF EXISTS "Faculty invites: super admin all" ON public.faculty_invites;
CREATE POLICY "Faculty invites: super admin all"
  ON public.faculty_invites FOR ALL
  TO authenticated
  USING ((SELECT private.is_super_admin()))
  WITH CHECK ((SELECT private.is_super_admin()));

-- classrooms
DROP POLICY IF EXISTS "Classrooms: active member or admin read" ON public.classrooms;
DROP POLICY IF EXISTS "Classrooms: member, staff, or open NEP read" ON public.classrooms;
CREATE POLICY "Classrooms: member, staff, or open NEP read"
  ON public.classrooms FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_staff())
    OR (SELECT private.is_active_member(id))
    OR COALESCE((settings_json->>'isOpenNep')::boolean, false) = true
  );

DROP POLICY IF EXISTS "Classrooms: admin insert" ON public.classrooms;
DROP POLICY IF EXISTS "Classrooms: staff insert" ON public.classrooms;
CREATE POLICY "Classrooms: staff insert"
  ON public.classrooms FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS "Classrooms: admin update" ON public.classrooms;
DROP POLICY IF EXISTS "Classrooms: owner or super admin update" ON public.classrooms;
CREATE POLICY "Classrooms: owner or super admin update"
  ON public.classrooms FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_super_admin()) OR admin_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_super_admin()) OR admin_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Classrooms: admin delete" ON public.classrooms;
DROP POLICY IF EXISTS "Classrooms: owner or super admin delete" ON public.classrooms;
CREATE POLICY "Classrooms: owner or super admin delete"
  ON public.classrooms FOR DELETE
  TO authenticated
  USING ((SELECT private.is_super_admin()) OR admin_id = (SELECT auth.uid()));

-- courses
DROP POLICY IF EXISTS "Courses: member or staff read" ON public.courses;
CREATE POLICY "Courses: member or staff read"
  ON public.courses FOR SELECT
  TO authenticated
  USING ((SELECT private.is_staff()) OR (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Courses: staff insert own" ON public.courses;
CREATE POLICY "Courses: staff insert own"
  ON public.courses FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.is_super_admin())
    OR ((SELECT private.is_staff()) AND faculty_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Courses: owner update" ON public.courses;
CREATE POLICY "Courses: owner update"
  ON public.courses FOR UPDATE
  TO authenticated
  USING ((SELECT private.owns_course(id)))
  WITH CHECK ((SELECT private.owns_course(id)));

DROP POLICY IF EXISTS "Courses: owner delete" ON public.courses;
CREATE POLICY "Courses: owner delete"
  ON public.courses FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_course(id)));

-- classroom_members
DROP POLICY IF EXISTS "Classroom members: self or admin read" ON public.classroom_members;
DROP POLICY IF EXISTS "Classroom members: self or staff read" ON public.classroom_members;
CREATE POLICY "Classroom members: self or staff read"
  ON public.classroom_members FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT private.is_staff()));

DROP POLICY IF EXISTS "Classroom members: admin insert" ON public.classroom_members;
DROP POLICY IF EXISTS "Classroom members: staff insert" ON public.classroom_members;
CREATE POLICY "Classroom members: staff insert"
  ON public.classroom_members FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS "Classroom members: admin update" ON public.classroom_members;
DROP POLICY IF EXISTS "Classroom members: staff update" ON public.classroom_members;
CREATE POLICY "Classroom members: staff update"
  ON public.classroom_members FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_staff()))
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS "Classroom members: admin delete" ON public.classroom_members;
DROP POLICY IF EXISTS "Classroom members: super admin delete" ON public.classroom_members;
CREATE POLICY "Classroom members: super admin delete"
  ON public.classroom_members FOR DELETE
  TO authenticated
  USING ((SELECT private.is_super_admin()));

-- lectures
DROP POLICY IF EXISTS "Lectures: active member or admin read" ON public.lectures;
DROP POLICY IF EXISTS "Lectures: member, owner, or peer showcase read" ON public.lectures;
CREATE POLICY "Lectures: member, owner, or peer showcase read"
  ON public.lectures FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_super_admin())
    OR (SELECT private.is_active_member(classroom_id))
    OR (
      (SELECT private.is_staff())
      AND (visibility = 'faculty_readonly' OR (SELECT private.owns_lecture(id)))
    )
  );

DROP POLICY IF EXISTS "Lectures: admin insert" ON public.lectures;
DROP POLICY IF EXISTS "Lectures: owner or staff insert" ON public.lectures;
CREATE POLICY "Lectures: owner or staff insert"
  ON public.lectures FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.is_super_admin())
    OR (
      (SELECT private.is_staff())
      AND (owner_id IS NULL OR owner_id = (SELECT auth.uid()))
      AND (course_id IS NULL OR (SELECT private.owns_course(course_id)))
    )
  );

DROP POLICY IF EXISTS "Lectures: admin update" ON public.lectures;
DROP POLICY IF EXISTS "Lectures: owner update" ON public.lectures;
CREATE POLICY "Lectures: owner update"
  ON public.lectures FOR UPDATE
  TO authenticated
  USING ((SELECT private.owns_lecture(id)))
  WITH CHECK ((SELECT private.owns_lecture(id)));

DROP POLICY IF EXISTS "Lectures: admin delete" ON public.lectures;
DROP POLICY IF EXISTS "Lectures: owner delete" ON public.lectures;
CREATE POLICY "Lectures: owner delete"
  ON public.lectures FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_lecture(id)));

-- lecture_blocks
DROP POLICY IF EXISTS "Lecture blocks: active member or admin read" ON public.lecture_blocks;
DROP POLICY IF EXISTS "Lecture blocks: member, owner, or peer read" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: member, owner, or peer read"
  ON public.lecture_blocks FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_super_admin())
    OR EXISTS (
      SELECT 1 FROM public.lectures l
      WHERE l.id = lecture_blocks.lecture_id
        AND (
          (SELECT private.is_active_member(l.classroom_id))
          OR (
            (SELECT private.is_staff())
            AND (l.visibility = 'faculty_readonly' OR (SELECT private.owns_lecture(l.id)))
          )
        )
    )
  );

DROP POLICY IF EXISTS "Lecture blocks: admin insert" ON public.lecture_blocks;
DROP POLICY IF EXISTS "Lecture blocks: lecture owner insert" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: lecture owner insert"
  ON public.lecture_blocks FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.owns_lecture(lecture_id)));

DROP POLICY IF EXISTS "Lecture blocks: admin update" ON public.lecture_blocks;
DROP POLICY IF EXISTS "Lecture blocks: lecture owner update" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: lecture owner update"
  ON public.lecture_blocks FOR UPDATE
  TO authenticated
  USING ((SELECT private.owns_lecture(lecture_id)))
  WITH CHECK ((SELECT private.owns_lecture(lecture_id)));

DROP POLICY IF EXISTS "Lecture blocks: admin delete" ON public.lecture_blocks;
DROP POLICY IF EXISTS "Lecture blocks: lecture owner delete" ON public.lecture_blocks;
CREATE POLICY "Lecture blocks: lecture owner delete"
  ON public.lecture_blocks FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_lecture(lecture_id)));

-- student_responses
DROP POLICY IF EXISTS "Student responses: self or admin read" ON public.student_responses;
DROP POLICY IF EXISTS "Student responses: self or staff read" ON public.student_responses;
CREATE POLICY "Student responses: self or staff read"
  ON public.student_responses FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_staff())
    OR ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  );

DROP POLICY IF EXISTS "Student responses: admin insert" ON public.student_responses;
DROP POLICY IF EXISTS "Student responses: staff insert" ON public.student_responses;
CREATE POLICY "Student responses: staff insert"
  ON public.student_responses FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS "Student responses: admin update" ON public.student_responses;
DROP POLICY IF EXISTS "Student responses: staff update" ON public.student_responses;
CREATE POLICY "Student responses: staff update"
  ON public.student_responses FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_staff()))
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS "Student responses: admin delete" ON public.student_responses;
DROP POLICY IF EXISTS "Student responses: lecture owner delete" ON public.student_responses;
CREATE POLICY "Student responses: lecture owner delete"
  ON public.student_responses FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_lecture(lecture_id)));

-- library_items
DROP POLICY IF EXISTS "Library items: active member or admin read" ON public.library_items;
DROP POLICY IF EXISTS "Library items: active member or staff read" ON public.library_items;
CREATE POLICY "Library items: active member or staff read"
  ON public.library_items FOR SELECT
  TO authenticated
  USING ((SELECT private.is_staff()) OR (SELECT private.is_active_member(classroom_id)));

DROP POLICY IF EXISTS "Library items: admin insert" ON public.library_items;
DROP POLICY IF EXISTS "Library items: owner or staff insert" ON public.library_items;
CREATE POLICY "Library items: owner or staff insert"
  ON public.library_items FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.is_super_admin())
    OR (
      (SELECT private.is_staff())
      AND (owner_id IS NULL OR owner_id = (SELECT auth.uid()))
      AND (course_id IS NULL OR (SELECT private.owns_course(course_id)))
    )
  );

DROP POLICY IF EXISTS "Library items: admin update" ON public.library_items;
DROP POLICY IF EXISTS "Library items: owner update" ON public.library_items;
CREATE POLICY "Library items: owner update"
  ON public.library_items FOR UPDATE
  TO authenticated
  USING ((SELECT private.owns_library_item(owner_id, course_id)))
  WITH CHECK ((SELECT private.owns_library_item(owner_id, course_id)));

DROP POLICY IF EXISTS "Library items: admin delete" ON public.library_items;
DROP POLICY IF EXISTS "Library items: owner delete" ON public.library_items;
CREATE POLICY "Library items: owner delete"
  ON public.library_items FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_library_item(owner_id, course_id)));

-- student_notes
DROP POLICY IF EXISTS "Student notes: self active member read" ON public.student_notes;
CREATE POLICY "Student notes: self active member read"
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
DROP POLICY IF EXISTS "Checklist progress: self active member read" ON public.student_checklist_progress;
CREATE POLICY "Checklist progress: self active member read"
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
DROP POLICY IF EXISTS "Lecture attendance: self or staff select" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: self or staff select"
  ON public.lecture_attendance FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_staff())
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
DROP POLICY IF EXISTS "Lecture attendance: lecture owner delete" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: lecture owner delete"
  ON public.lecture_attendance FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_lecture(lecture_id)));

-- app_settings
DROP POLICY IF EXISTS "App settings: public read" ON public.app_settings;
CREATE POLICY "App settings: public read"
  ON public.app_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "App settings: admin insert" ON public.app_settings;
DROP POLICY IF EXISTS "App settings: super admin insert" ON public.app_settings;
CREATE POLICY "App settings: super admin insert"
  ON public.app_settings FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_super_admin()));

DROP POLICY IF EXISTS "App settings: admin update" ON public.app_settings;
DROP POLICY IF EXISTS "App settings: super admin update" ON public.app_settings;
CREATE POLICY "App settings: super admin update"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_super_admin()))
  WITH CHECK ((SELECT private.is_super_admin()));

DROP POLICY IF EXISTS "App settings: admin delete" ON public.app_settings;
DROP POLICY IF EXISTS "App settings: super admin delete" ON public.app_settings;
CREATE POLICY "App settings: super admin delete"
  ON public.app_settings FOR DELETE
  TO authenticated
  USING ((SELECT private.is_super_admin()));

-- -----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME & SCHEMA CACHE RELOAD
-- -----------------------------------------------------------------------------

ALTER TABLE public.classrooms REPLICA IDENTITY FULL;
ALTER TABLE public.courses REPLICA IDENTITY FULL;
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
    'courses',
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

-- Force PostgREST to reload schema cache immediately
NOTIFY pgrst, 'reload schema';
