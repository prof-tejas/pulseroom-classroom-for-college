export type UserRole = 'student' | 'admin';

export type BlockType =
  | 'content'
  | 'scq'
  | 'mcq'
  | 'true_false'
  | 'nat'
  | 'drag_drop'
  | 'fill_blank'
  | 'poll'
  | 'embed';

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
  role: UserRole;
  created_at: string;
}

export interface ClassroomSettings {
  libraryTabs?: string[];
  timerPresets?: number[];
  defaultBlockPoints?: number;
  showLeaderboardToStudents?: boolean;
  allowAnonymousLeaderboard?: boolean;
  announcementBanner?: string;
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
  title: string;
  is_live: boolean;
  current_block_id: string | null;
  reveal_step: number;
  reveal_answer: boolean;
  timer_ends_at: string | null;
  timer_paused_remaining_ms: number | null;
  order_index: number;
  created_at: string;
}

export interface ContentBlockData {
  markdown: string;
  revealBullets?: string[];
  calloutTitle?: string;
  calloutBody?: string;
  calloutTone?: 'info' | 'warning' | 'tip';
}

export interface ScqBlockData {
  prompt: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
}

export interface McqBlockData {
  prompt: string;
  options: string[];
  correctIndices?: number[];
  explanation?: string;
}

export interface TrueFalseBlockData {
  prompt: string;
  correctBoolean?: boolean;
  explanation?: string;
}

export interface NatBlockData {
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

export interface DragDropBlockData {
  prompt: string;
  variant: 'match_pairs' | 'order_steps';
  pairs?: DragDropPair[];
  // Student receives shuffled right-side labels when unrevealed; correct mapping stays server-side
  shuffledRights?: string[];
  steps?: string[];
  shuffledSteps?: string[];
  explanation?: string;
}

export interface FillBlankBlockData {
  prompt: string;
  /** Sentence using {{blank}} placeholders */
  template: string;
  /** One pipe-separated string per blank, e.g. ["charge|q", "epsilon_0|permittivity"] */
  acceptedPerBlank?: string[];
  explanation?: string;
}

export interface PollBlockData {
  prompt: string;
  options: string[];
  allowMultiple?: boolean;
}

export interface EmbedBlockData {
  description?: string;
  mode: 'html' | 'url';
  html?: string;
  url?: string;
  height?: number;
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
  | { blanks: string[] };

export interface StudentResponse {
  id: string;
  classroom_id: string;
  lecture_id: string;
  block_id: string;
  user_id: string;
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
  email?: string;
  isBlocked?: boolean;
  totalPoints: number;
  lecturePoints: number;
  lecturesAttended: number;
  attendedCurrentLecture: boolean;
  currentLectureAnswered: number;
  isCurrentUser?: boolean;
}
