export interface ExamItem {
  id: string;
  name: string;
  maxScore: number;
  isTotal?: boolean;
  formulaSourceIds?: string[]; // IDs of items summed by this total
  divisor?: number; // Divisor for formula (defaults to 1 if not specified)
  formulaType?: 'manual' | 'sum' | 'sum_divide';
}

export interface MonthHeaderGroup {
  id: string;
  name: string;
  itemIds: string[]; // which items in this month belong to this horizontal header
}

export interface MonthConfig {
  id: string;
  name: string;
  items: ExamItem[];
  headerGroups?: MonthHeaderGroup[];
}

export interface TermConfig {
  id: string;
  name: string;
  months: MonthConfig[];
  averageFormula: {
    sourceItemIds: string[]; // which totals or items to sum
    divisor: number;
  };
}

export interface MidyearConfig {
  id: string;
  name: string;
  maxScore: number;
}

export interface AnnualAverageFormula {
  sourceItemIds: string[]; // columns from Term 1, Midyear, Term 2
  divisor: number;
}

export interface GradebookStructure {
  term1: TermConfig;
  midyear: MidyearConfig;
  term2: TermConfig;
  annualAverage: AnnualAverageFormula;
}

export interface Student {
  id: string;
  name: string;
}

export interface ClassSection {
  id: string;
  name: string;
  students: Student[];
}

export interface GradeLevel {
  id: string;
  name: string;
  sections: ClassSection[];
}

export interface AcademicYear {
  id: string;
  yearName: string;
  schoolName?: string;
  subjectName?: string;
  teacherName?: string;
  grades: GradeLevel[];
}

// Student Note
export interface StudentNote {
  id: string;
  yearId: string;
  gradeId: string;
  sectionId: string;
  studentId: string;
  studentName: string;
  noteText: string;
  createdAt: string; // ISO string
}

export type StudentScoreValue = number | 'غ' | null;
export type StudentScoreMap = Record<string, StudentScoreValue>;
export type SectionGradesMap = Record<string, StudentScoreMap>; // studentId -> { columnId: score }
export type AllGradesStore = Record<string, SectionGradesMap>; // sectionKey -> SectionGradesMap

export interface UserAccount {
  uid: string;
  displayName: string;
  username: string;
  createdAt: string;
  updatedAt?: string;
}

export interface UserSession {
  uid: string;
  displayName: string;
  username: string;
  loggedAt: string;
}

// Weekly Lesson Schedule: yearId -> dayId ('sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'sat') -> array of 6 slot values (`${gradeId}::${sectionId}` or '')
export type WeeklyScheduleStore = Record<string, Record<string, string[]>>;

// Exam Question Paper Builder types
export type ExamDirection = 'ltr' | 'rtl';

export type ExamHeaderFieldKey =
  | 'leftTop'
  | 'leftBottom'
  | 'centerTop'
  | 'centerBottom'
  | 'rightTop'
  | 'rightBottom';

export interface ExamHeaderInfo {
  leftTop: string;      // e.g. Grade / Class ("Forth Preparatory")
  leftBottom: string;   // e.g. Attempt ("First attempt" / "الدور الأول")
  centerTop: string;    // e.g. Subject / Exam title ("Final English Examination")
  centerBottom: string; // e.g. Academic Year ("2024/2025")
  rightTop: string;     // e.g. School Name ("Al-Dhaigham Preparatory School")
  rightBottom: string;  // e.g. Time ("Time : 2.5 hours")
  fontSize?: number;
  lineHeight?: number;
  fieldAlignments?: Partial<Record<ExamHeaderFieldKey, ExamQuestionTextAlign>>;
  hidden?: boolean;
}

export type ExamNumberingStyle = '1.' | 'ar_num' | 'A/' | 'ar_alpha' | 'none';

export interface ExamQuestionTable {
  headers?: string[];
  showHeaders?: boolean;
  rows: string[][];
  hasBorders?: boolean;
}

export type ExamImagePlacement =
  | 'before_title'
  | 'after_title'
  | 'before_items'
  | 'after_item'
  | 'after_items';

export type ExamImageAlign = 'right' | 'center' | 'left';
export type ExamImageLayout = 'stack' | 'beside_right' | 'beside_left';

export interface ExamQuestionImage {
  id: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  widthPercent: number; // 15..100 of page content width
  placement: ExamImagePlacement;
  afterItemIndex?: number; // 0-based index when placement === 'after_item'
  align: ExamImageAlign;
  layout?: ExamImageLayout; // 'stack' | 'beside_right' | 'beside_left'
  caption?: string;
  hasBorder?: boolean;
}

export type ExamQuestionExtraKind =
  | 'passage'
  | 'wordBox'
  | 'intro'
  | 'table'
  | 'blankSpace';
export type ExamQuestionTextAlign = 'right' | 'center' | 'left';
export type ExamBlankLineStyle = 'solid' | 'dotted';
export type ExamPageBorderStyle =
  | 'none'
  | 'single'
  | 'double'
  | 'dotted'
  | 'thick_thin'
  | 'dashed';

export interface ExamQuestionBranch {
  id: string;
  text: string;
  markText?: string;
}

export interface ExamQuestionBlock {
  id: string;
  sectionTitle?: string;
  sectionTitleStyle?: 'italic_bold' | 'bold';
  questionTitle: string;
  markText: string;
  branchText?: string;
  branchMarkText?: string;
  extraBranches?: ExamQuestionBranch[];
  passageText?: string;
  passageInstruction?: string;
  wordBoxItems?: string[];
  wordBoxText?: string;
  table?: ExamQuestionTable;
  blankSpace?: {
    style: ExamBlankLineStyle;
    lines: number;
    placement?: 'extras' | 'after_items';
  };
  extrasOrder?: ExamQuestionExtraKind[];
  images?: ExamQuestionImage[];
  isImageOnly?: boolean;
  items: string[];
  itemMarks?: Array<string | null>;
  itemsColumns?: 1 | 2;
  numberingStyle?: ExamNumberingStyle;
  hasDividerAfter: boolean;
  pageBreakBefore?: boolean;
  fontSize?: number;
  lineHeight?: number;
  textAlign?: ExamQuestionTextAlign;
}

export type ExamFooterFieldKey =
  | 'teachersHeading'
  | 'teacherNames'
  | 'memberTeacherHeading'
  | 'memberTeacherNames'
  | 'closingPhrase';

export interface ExamFooterInfo {
  teachersHeading: string;
  teacherNames: string[];
  showMemberTeacher?: boolean;
  memberTeacherHeading?: string;
  memberTeacherNames?: string[];
  closingPhrase: string;
  fontSize?: number;
  lineHeight?: number;
  fieldAlignments?: Partial<Record<ExamFooterFieldKey, ExamQuestionTextAlign>>;
  hidden?: boolean;
}

export interface ExamTypographySettings {
  fontSize?: number;   // default 13.5
  lineHeight?: number; // default 1.4
}

export interface ExamFloatingImage {
  id: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  pageIndex: number; // 0-based page index on A4 sheet
  x: number;         // px from left edge of A4 page (0..793)
  y: number;         // px from top edge of A4 page (0..1122)
  width: number;     // px width on A4 page (aspect ratio preserved automatically)
  caption?: string;
  hasBorder?: boolean;
}

export interface ExamPaper {
  id: string;
  title: string;
  subjectType: 'english' | 'arabic' | 'general';
  direction: ExamDirection;
  pageBorder?: ExamPageBorderStyle;
  header: ExamHeaderInfo;
  questions: ExamQuestionBlock[];
  floatingImages?: ExamFloatingImage[];
  footer: ExamFooterInfo;
  typography?: ExamTypographySettings;
  updatedAt: string;
}

export interface CloudGradebookData {
  uid: string;
  years: AcademicYear[];
  structure: GradebookStructure;
  sectionStructures?: Record<string, GradebookStructure>;
  scores: AllGradesStore;
  studentNotes: StudentNote[];
  weeklySchedule?: WeeklyScheduleStore;
  examPapers?: ExamPaper[];
  updatedAt: string;
}


