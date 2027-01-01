-- =============================================================================
-- Migration: Multi-Faculty Course Ownership (Option B), NEP Open Access,
--            Think-Pair-Share Rounds, Tactile Blocks ('hotspot', 'slider')
-- =============================================================================
-- Safe & idempotent: preserves all existing classrooms, lectures, blocks,
-- library items, and student responses on an existing PulseRoom database.
-- =============================================================================

-- 1. Extend profiles with 'faculty' role & NEP background_stream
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

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS background_stream TEXT NOT NULL DEFAULT '';

-- 2. Faculty invite codes table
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

-- 3. Courses table inside cohort classrooms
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

CREATE INDEX IF NOT EXISTS idx_courses_classroom ON public.courses(classroom_id, order_index);
CREATE INDEX IF NOT EXISTS idx_courses_faculty ON public.courses(faculty_id);

-- 4. Update lectures & library_items for Option B ownership + visibility + rounds
ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'faculty_readonly',
  ADD COLUMN IF NOT EXISTS is_exam_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active_round INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS forked_from_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL;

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

CREATE INDEX IF NOT EXISTS idx_lectures_course ON public.lectures(course_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lectures_owner ON public.lectures(owner_id);

ALTER TABLE public.library_items
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_library_items_course ON public.library_items(course_id);

-- Backfill existing lectures/library items without courses into a default General course per classroom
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

-- 5. Allow 'hotspot' and 'slider' block types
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

-- 6. Think-Pair-Share rounds on student_responses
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

CREATE INDEX IF NOT EXISTS idx_student_responses_block ON public.student_responses(block_id, round_number);

-- 7. Helper functions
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

-- Prevent self-escalation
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

-- Open NEP enrollment RPC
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

-- Upgrade Leaderboard RPC to support course filter, streams & streaks
DROP FUNCTION IF EXISTS public.get_classroom_leaderboard(UUID, UUID);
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

-- 8. RLS updates
ALTER TABLE public.faculty_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles: self or admin read" ON public.profiles;
DROP POLICY IF EXISTS "Profiles: self or staff read" ON public.profiles;
CREATE POLICY "Profiles: self or staff read"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_staff()));

DROP POLICY IF EXISTS "Profiles: self or admin update" ON public.profiles;
DROP POLICY IF EXISTS "Profiles: self or super admin update" ON public.profiles;
CREATE POLICY "Profiles: self or super admin update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT private.is_super_admin()))
  WITH CHECK ((SELECT auth.uid()) = id OR (SELECT private.is_super_admin()));

DROP POLICY IF EXISTS "Faculty invites: super admin all" ON public.faculty_invites;
CREATE POLICY "Faculty invites: super admin all"
  ON public.faculty_invites FOR ALL
  TO authenticated
  USING ((SELECT private.is_super_admin()))
  WITH CHECK ((SELECT private.is_super_admin()));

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

DROP POLICY IF EXISTS "Lecture attendance: self or admin select" ON public.lecture_attendance;
DROP POLICY IF EXISTS "Lecture attendance: self or staff select" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: self or staff select"
  ON public.lecture_attendance FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_staff())
    OR ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member(classroom_id)))
  );

DROP POLICY IF EXISTS "Lecture attendance: admin delete" ON public.lecture_attendance;
DROP POLICY IF EXISTS "Lecture attendance: lecture owner delete" ON public.lecture_attendance;
CREATE POLICY "Lecture attendance: lecture owner delete"
  ON public.lecture_attendance FOR DELETE
  TO authenticated
  USING ((SELECT private.owns_lecture(lecture_id)));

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

-- 9. Realtime on courses
ALTER TABLE public.courses REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'courses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.courses;
  END IF;
END $$;
