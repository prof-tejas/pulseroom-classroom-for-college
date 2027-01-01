export type UserRole = 'student' | 'faculty' | 'admin';

export type ImportanceLevel = 'none' | 'important' | 'most_important';
export type ImageLayout = 'top' | 'left' | 'right';
export type SlideTransitionType = 'fade' | 'slide' | 'zoom' | 'morph';
export type BulletAnimationType = 'spotlight' | 'fade_up' | 'none';
export type LiveConcurrencyMode = 'single' | 'parallel';
export type LectureVisibility = 'faculty_readonly' | 'private';

export type BlockType =
  | 'content'
  | 'scq'
  | 'mcq'
  | 'true_false'
  | 'nat'
  | 'drag_drop'
  | 'fill_blank'
  | 'poll'
  | 'embed'
  | 'hotspot'
  | 'slider';

export type LibraryItemType =
  | 'accordion'
  | 'checklist'
  | 'table'
  | 'glossary'
  | 'embed';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  roll_number: string;
  background_stream?: string;
  role: UserRole;
  created_at: string;
}

export interface FacultyInvite {
  id: string;
  code: string;
  target_role: 'faculty' | 'admin';
  created_by: string | null;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  created_at: string;
}

export interface ClassroomSettings {
  libraryTabs?: string[];
  timerPresets?: number[];
  defaultBlockPoints?: number;
  showLeaderboardToStudents?: boolean;
  allowAnonymousLeaderboard?: boolean;
  announcementBanner?: string;
  isOpenNep?: boolean;
  liveConcurrencyMode?: LiveConcurrencyMode;
  enableStreaks?: boolean;
  streakBonusPoints?: number;
  showCourseAndOverallLeaderboard?: boolean;
  nepStreams?: string[];
}

export interface AppSettings {
  appName: string;
  tagline: string;
  contactEmail: string;
  googleSiteVerification: string;
  defaultLibraryTabs: string[];
  defaultTimerPresets: number[];
  privacyPolicyMarkdown: string;
  termsMarkdown: string;
  allowedFacultyDomains?: string[];
  defaultNepStreams?: string[];
}

export interface Classroom {
  id: string;
  title: string;
  description: string;
  join_code: string;
  admin_id: string | null;
  active_lecture_id: string | null;
  settings_json?: ClassroomSettings;
  created_at: string;
}

export interface Course {
  id: string;
  classroom_id: string;
  faculty_id: string | null;
  title: string;
  course_code: string;
  description: string;
  order_index: number;
  created_at: string;
  faculty_profile?: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
}

export interface ClassroomMember {
  id: string;
  classroom_id: string;
  user_id: string;
  is_blocked: boolean;
  joined_at: string;
  profile?: Profile;
}

export interface Lecture {
  id: string;
  classroom_id: string;
  course_id?: string | null;
  owner_id?: string | null;
  title: string;
  visibility?: LectureVisibility;
  is_live: boolean;
  is_exam_mode?: boolean;
  active_round?: number;
  forked_from_id?: string | null;
  current_block_id: string | null;
  reveal_step: number;
  reveal_answer: boolean;
  timer_ends_at: string | null;
  timer_paused_remaining_ms: number | null;
  order_index: number;
  created_at: string;
}

export interface JargonTerm {
  term: string;
  plain: string;
}

export interface PresentationMetadata {
  transition?: SlideTransitionType;
  bulletAnimation?: BulletAnimationType;
  importanceLevel?: ImportanceLevel;
  intuitionMarkdown?: string;
  jargonTerms?: JargonTerm[];
  speakerNotes?: string;
  imageDataUrl?: string;
  imageCaption?: string;
  imageLayout?: ImageLayout;
  imageScalePct?: number;
  stepImages?: string[];
}

export interface ContentBlockData extends PresentationMetadata {
  markdown: string;
  revealBullets?: string[];
  calloutTitle?: string;
  calloutBody?: string;
  calloutTone?: 'info' | 'warning' | 'tip';
}

export interface ScqBlockData extends PresentationMetadata {
  prompt: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
}

export interface McqBlockData extends PresentationMetadata {
  prompt: string;
  options: string[];
  correctIndices?: number[];
  explanation?: string;
}

export interface TrueFalseBlockData extends PresentationMetadata {
  prompt: string;
  correctBoolean?: boolean;
  explanation?: string;
}

export interface NatBlockData extends PresentationMetadata {
  prompt: string;
  mode: 'text' | 'numeric';
  acceptedAnswers?: string[];
  numericTarget?: number;
  numericTolerance?: number;
  placeholder?: string;
  explanation?: string;
}

export interface DragDropPair {
  id: string;
  left: string;
  right: string;
}

export interface DragDropBlockData extends PresentationMetadata {
  prompt: string;
  variant: 'match_pairs' | 'order_steps';
  pairs?: DragDropPair[];
  shuffledRights?: string[];
  steps?: string[];
  shuffledSteps?: string[];
  explanation?: string;
}

export interface FillBlankBlockData extends PresentationMetadata {
  prompt: string;
  /** Sentence using {{blank}} placeholders */
  template: string;
  /** One pipe-separated string per blank, e.g. ["charge|q", "epsilon_0|permittivity"] */
  acceptedPerBlank?: string[];
  explanation?: string;
}

export interface PollBlockData extends PresentationMetadata {
  prompt: string;
  options: string[];
  allowMultiple?: boolean;
}

export interface EmbedStep {
  label: string;
  command: string;
}

export interface EmbedBlockData extends PresentationMetadata {
  description?: string;
  mode: 'html' | 'url';
  html?: string;
  url?: string;
  height?: number;
  embedSteps?: EmbedStep[];
}

export interface HotspotBlockData extends PresentationMetadata {
  prompt: string;
  imageUrl: string;
  targetX?: number;
  targetY?: number;
  toleranceRadius?: number;
  explanation?: string;
}

export interface SliderBlockData extends PresentationMetadata {
  prompt: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  targetValue?: number;
  tolerance?: number;
  explanation?: string;
}

export type BlockContentJson =
  | ContentBlockData
  | ScqBlockData
  | McqBlockData
  | TrueFalseBlockData
  | NatBlockData
  | DragDropBlockData
  | FillBlankBlockData
  | PollBlockData
  | EmbedBlockData
  | HotspotBlockData
  | SliderBlockData
  | Record<string, unknown>;

export interface LectureBlock {
  id: string;
  lecture_id: string;
  type: BlockType;
  title: string;
  content_json: BlockContentJson;
  points: number;
  order_index: number;
  created_at: string;
}

export type AnswerJson =
  | { selectedIndex: number }
  | { selectedIndices: number[] }
  | { value: boolean }
  | { text: string }
  | { matches: Record<string, string> }
  | { order: string[] }
  | { blanks: string[] }
  | { xPct: number; yPct: number }
  | { sliderValue: number };

export interface StudentResponse {
  id: string;
  classroom_id: string;
  lecture_id: string;
  block_id: string;
  user_id: string;
  round_number?: number;
  answer_json: AnswerJson;
  normalized_text: string | null;
  is_correct: boolean | null;
  points_awarded: number;
  submitted_at: string;
}

export interface AccordionLibraryContent {
  markdown: string;
  copyText?: string;
}

export interface ChecklistLibraryContent {
  description?: string;
  items: string[];
}

export interface TableLibraryContent {
  headers: [string, string] | string[];
  rows: string[][];
}

export interface GlossaryLibraryContent {
  entries: Array<{ term: string; definition: string }>;
}

export interface EmbedLibraryContent {
  description?: string;
  mode: 'html' | 'url';
  html?: string;
  url?: string;
  height?: number;
}

export type LibraryContentJson =
  | AccordionLibraryContent
  | ChecklistLibraryContent
  | TableLibraryContent
  | GlossaryLibraryContent
  | EmbedLibraryContent
  | Record<string, unknown>;

export interface LibraryItem {
  id: string;
  classroom_id: string;
  course_id?: string | null;
  owner_id?: string | null;
  tab_name: string;
  category_tag: string;
  title: string;
  item_type: LibraryItemType;
  content_json: LibraryContentJson;
  order_index: number;
  created_at?: string;
}

export interface StudentNote {
  id: string;
  classroom_id: string;
  lecture_id: string;
  user_id: string;
  content_md: string;
  updated_at: string;
}

export interface StudentChecklistProgress {
  id: string;
  library_item_id: string;
  user_id: string;
  checked_indices: number[];
  updated_at: string;
}

export interface LectureAttendance {
  id: string;
  classroom_id: string;
  lecture_id: string;
  user_id: string;
  joined_at: string;
  last_seen_at: string;
}

export interface LeaderboardRow {
  userId: string;
  fullName: string;
  rollNumber: string;
  backgroundStream?: string;
  email?: string;
  isBlocked?: boolean;
  totalPoints: number;
  coursePoints?: number;
  lecturePoints: number;
  lecturesAttended: number;
  courseLecturesAttended?: number;
  attendedCurrentLecture: boolean;
  currentLectureAnswered: number;
  currentStreak?: number;
  isCurrentUser?: boolean;
}
