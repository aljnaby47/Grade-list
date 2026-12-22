import React, { useState, useRef, useEffect } from 'react';
import {
  AcademicYear,
  GradeLevel,
  ClassSection,
  GradebookStructure,
  StudentScoreMap,
  StudentScoreValue,
  Student,
  StudentNote,
  ExamItem,
} from '../types';
import {
  calculateStudentRowScores,
  isPureSumTotalItem,
  getEffectiveMaxScoreForTotal,
  distributeTotalScore,
  hasAnyMainHeaders,
  getMonthHeaderSegments,
  getItemMainHeaderGroup,
} from '../utils/calculations';
import { secureStorage } from '../utils/secureStorage';
import { exportGradebookToPdf } from '../utils/exportPdf';
import { exportGradebookToExcel } from '../utils/exportExcel';
import { renderVerticalHeaderContent } from '../utils/tableFormatters';
import { PdfExportView } from './PdfExportView';
import { GradeNumericKeypad } from './GradeNumericKeypad';
import { StudentNotesModal } from './StudentNotesModal';
import { SectionSuccessRateModal } from './SectionSuccessRateModal';
import { NumeralMode, formatNumeral } from '../utils/numeralUtils';
import {
  Save,
  FileDown,
  FileSpreadsheet,
  CheckCircle2,
  Users,
  Search,
  Check,
  ChevronDown,
  X,
  Paperclip,
  Info,
  FileCheck2,
  FileText,
  EyeOff,
} from 'lucide-react';

const TOTAL_EDIT_WEEKLY_NOTICE_KEY = 'teacher_gradebook_total_edit_notice_last_shown_v1';
const COMPACT_TABLE_VIEW_KEY = 'teacher_gradebook_compact_name_view_v1';
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface ActiveGradeCell {
  studentId: string;
  studentName: string;
  columnId: string;
  itemName: string;
  maxScore: number;
  isTotalCell?: boolean;
  monthItems?: ExamItem[];
}

interface GradebookTableProps {
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>; // studentId -> { columnId: score }
  onUpdateScore: (studentId: string, columnId: string, value: StudentScoreValue) => void;
  onUpdateStudentScores?: (studentId: string, updates: Record<string, StudentScoreValue>) => void;
  onSaveToStorage: () => void;
  lastSavedAt: string | null;
  studentNotes?: StudentNote[];
  onSaveNote?: (note: {
    yearId: string;
    gradeId: string;
    sectionId: string;
    studentId: string;
    studentName: string;
    noteText: string;
  }) => void;
  onDeleteNote?: (noteId: string) => void;
  numeralMode?: NumeralMode;
}

export const GradebookTable: React.FC<GradebookTableProps> = ({
  currentYear,
  currentGrade,
  currentSection,
  structure,
  scores,
  onUpdateScore,
  onUpdateStudentScores,
  onSaveToStorage,
  lastSavedAt,
  studentNotes,
  onSaveNote,
  onDeleteNote,
  numeralMode = 'western' as NumeralMode,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState(false);
  const [exportSuccessToast, setExportSuccessToast] = useState(false);
  const [exportExcelSuccessToast, setExportExcelSuccessToast] = useState(false);

  // Student notes modal state
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [selectedStudentForNotes, setSelectedStudentForNotes] = useState<string | undefined>(undefined);

  // Section Success Rate Modal state (%)
  const [isSuccessRateModalOpen, setIsSuccessRateModalOpen] = useState(false);

  // PDF Export Options popup state (with or without scores, landscape or portrait)
  const [isPdfOptionsModalOpen, setIsPdfOptionsModalOpen] = useState(false);
  const [pdfExportOrientation, setPdfExportOrientation] = useState<'landscape' | 'portrait'>('landscape');

  // Compact mobile-friendly gradebook view (hide sequence column & compress name column)
  const [isCompactNameMode, setIsCompactNameMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COMPACT_TABLE_VIEW_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const toggleCompactNameMode = () => {
    setIsCompactNameMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COMPACT_TABLE_VIEW_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Active cell state for the custom numeric keypad
  const [activeCell, setActiveCell] = useState<ActiveGradeCell | null>(null);
  const [exceededTotalOverride, setExceededTotalOverride] = useState<{
    studentId: string;
    columnId: string;
    value: number;
  } | null>(null);
  const [showTotalEditWeeklyNotice, setShowTotalEditWeeklyNotice] = useState(false);

  useEffect(() => {
    if (!showTotalEditWeeklyNotice) return;
    const timer = setTimeout(() => {
      setShowTotalEditWeeklyNotice(false);
    }, 8000);
    return () => clearTimeout(timer);
  }, [showTotalEditWeeklyNotice]);

  const maybeShowTotalEditWeeklyNotice = () => {
    try {
      const lastShown = secureStorage.getItem<number>(TOTAL_EDIT_WEEKLY_NOTICE_KEY, 0);
      const now = Date.now();
      if (!lastShown || now - lastShown >= ONE_WEEK_MS) {
        secureStorage.setItem(TOTAL_EDIT_WEEKLY_NOTICE_KEY, now);
        setShowTotalEditWeeklyNotice(true);
      }
    } catch {
      // ignore storage errors
    }
  };

  const showMainHeadersRow = hasAnyMainHeaders(structure);

  // Search filter
  const students = currentSection.students || [];
  const filteredStudents = students.filter((s) =>
    s.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  // Notes belonging to current section
  const currentSectionNotes = (studentNotes || []).filter(
    (n) =>
      n.yearId === currentYear.id &&
      n.gradeId === currentGrade.id &&
      n.sectionId === currentSection.id
  );

  const studentHasNotes = (studentId: string) => {
    return currentSectionNotes.some((n) => n.studentId === studentId);
  };

  // Active cell student navigation (Next / Previous student)
  const activeStudentIndex = activeCell
    ? filteredStudents.findIndex((s) => s.id === activeCell.studentId)
    : -1;

  const hasNextStudent = activeStudentIndex >= 0 && activeStudentIndex < filteredStudents.length - 1;
  const hasPrevStudent = activeStudentIndex > 0;

  const handleNextStudent = () => {
    if (!hasNextStudent || !activeCell) return;
    setExceededTotalOverride(null);
    const nextStudent = filteredStudents[activeStudentIndex + 1];
    setActiveCell({
      ...activeCell,
      studentId: nextStudent.id,
      studentName: nextStudent.name,
    });
  };

  const handlePrevStudent = () => {
    if (!hasPrevStudent || !activeCell) return;
    setExceededTotalOverride(null);
    const prevStudent = filteredStudents[activeStudentIndex - 1];
    setActiveCell({
      ...activeCell,
      studentId: prevStudent.id,
      studentName: prevStudent.name,
    });
  };

  const handleKeypadChange = (newVal: StudentScoreValue) => {
    if (!activeCell) return;

    if (activeCell.isTotalCell && activeCell.monthItems) {
      if (newVal !== null && newVal !== 'غ' && Number(newVal) > activeCell.maxScore) {
        setExceededTotalOverride({
          studentId: activeCell.studentId,
          columnId: activeCell.columnId,
          value: Number(newVal),
        });
        return;
      }

      setExceededTotalOverride(null);
      const updates = distributeTotalScore(
        activeCell.columnId,
        newVal,
        activeCell.monthItems
      );
      if (onUpdateStudentScores) {
        onUpdateStudentScores(activeCell.studentId, updates);
      } else {
        Object.entries(updates).forEach(([colId, scoreVal]) => {
          onUpdateScore(activeCell.studentId, colId, scoreVal);
        });
      }
      return;
    }

    setExceededTotalOverride(null);
    onUpdateScore(activeCell.studentId, activeCell.columnId, newVal);
  };

  // Handle Save
  const handleSave = () => {
    onSaveToStorage();
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 3000);
  };

  // Handle direct PDF export (with or without scores, landscape or portrait)
  const handleDirectExport = async (includeScores: boolean) => {
    setIsPdfOptionsModalOpen(false);
    setIsExporting(true);
    setExportProgress('جاري معالجة صفحات السجل...');

    const pdfContainerId = 'gradebook_pdf_export_container';
    const baseName = `سجل_درجات_${currentGrade.name.replace(/\s+/g, '_')}_شعبة_${currentSection.name}_${currentYear.yearName.replace(/\s+/g, '_')}`;
    const orientationSuffix = pdfExportOrientation === 'portrait' ? '_عمودي' : '';
    const scoresSuffix = includeScores ? '' : '_بدون_درجات';
    const fileName = `${baseName}${orientationSuffix}${scoresSuffix}`;

    await exportGradebookToPdf({
      containerElementId: pdfContainerId,
      currentYear,
      currentGrade,
      currentSection,
      structure,
      scores,
      fileName,
      includeScores,
      orientation: pdfExportOrientation,
      numeralMode,
      onProgress: (current, total) => {
        setExportProgress(`جاري إنشاء صفحة ${current} من ${total}...`);
      },
      onComplete: () => {
        setIsExporting(false);
        setExportProgress(null);
        setExportSuccessToast(true);
        setTimeout(() => setExportSuccessToast(false), 3500);
      },
      onError: () => {
        setIsExporting(false);
        setExportProgress(null);
        alert('حدث خطأ أثناء تصدير ملف الـ PDF. يرجى المحاولة مرة أخرى.');
      },
    });
  };

  // Handle direct Excel export
  const handleDirectExcelExport = async () => {
    setIsExportingExcel(true);
    const fileName = `سجل_درجات_${currentGrade.name.replace(/\s+/g, '_')}_شعبة_${currentSection.name}_${currentYear.yearName.replace(/\s+/g, '_')}`;

    await exportGradebookToExcel({
      currentYear,
      currentGrade,
      currentSection,
      structure,
      scores,
      fileName,
      onComplete: () => {
        setIsExportingExcel(false);
        setExportExcelSuccessToast(true);
        setTimeout(() => setExportExcelSuccessToast(false), 3500);
      },
      onError: (err) => {
        setIsExportingExcel(false);
        alert('حدث خطأ أثناء تصدير ملف الـ Excel. يرجى المحاولة مرة أخرى.');
      },
    });
  };

  return (
    <div className={`space-y-4 transition-all ${activeCell ? 'pb-72 sm:pb-80' : ''}`}>
      {/* Table Toolbar & Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
              <Users className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="whitespace-nowrap">طلاب شعبة ({currentSection.name}):</span>
              <span className="bg-blue-600 text-white px-2 py-0.5 rounded-full text-[11px] font-mono">
                {formatNumeral(students.length, numeralMode)}
              </span>
            </div>

            {/* Red Paperclip Button for Section Student Notes */}
            <button
              id="open_student_notes_btn"
              type="button"
              onClick={() => {
                setSelectedStudentForNotes(undefined);
                setIsNotesModalOpen(true);
              }}
              className="relative inline-flex items-center justify-center p-1.5 text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 active:bg-red-200 border border-red-200 rounded-lg transition-all cursor-pointer shadow-2xs active:scale-95"
              title="ملاحظات طلاب الشعبة"
            >
              <Paperclip className="w-4 h-4 text-red-600" />
              {currentSectionNotes.length > 0 && (
                <span className="absolute -top-1.5 -left-1.5 bg-red-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
                  {currentSectionNotes.length}
                </span>
              )}
            </button>

            {/* Button: حساب نسبة النجاح للشعبة % */}
            <button
              id="open_section_success_rate_btn"
              type="button"
              onClick={() => setIsSuccessRateModalOpen(true)}
              className="relative inline-flex items-center justify-center w-[32px] h-[32px] text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-300 rounded-lg transition-all cursor-pointer shadow-2xs active:scale-95 font-black text-sm"
              title="حساب نسبة النجاح للشعبة %"
            >
              <span className="font-black text-sm leading-none">%</span>
            </button>

            {/* Button: إخفاء التسلسل وضغط خانة الاسم لتوسيع رؤية الدرجات */}
            <button
              id="toggle_compact_name_view_btn"
              type="button"
              onClick={toggleCompactNameMode}
              aria-pressed={isCompactNameMode}
              className={`inline-flex items-center justify-center w-[32px] h-[32px] rounded-lg border transition-all cursor-pointer shadow-2xs active:scale-95 ${
                isCompactNameMode
                  ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-800 border-slate-300'
              }`}
              title={
                isCompactNameMode
                  ? 'إظهار عمود التسلسل وتوسيع حقل الاسم'
                  : 'إخفاء التسلسل وضغط حقل الاسم لتوسيع عرض الدرجات'
              }
              aria-label={
                isCompactNameMode
                  ? 'إظهار عمود التسلسل وتوسيع حقل الاسم'
                  : 'إخفاء التسلسل وضغط حقل الاسم'
              }
            >
              <EyeOff className="w-4 h-4" />
            </button>
          </div>

          <div className="relative flex-1 max-w-full sm:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute right-2.5 top-2.5 text-slate-400 pointer-events-none" />
            <input
              id="student_search_input"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث عن اسم طالب..."
              className="w-full pr-8 pl-8 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none bg-slate-50 focus:bg-white transition-colors"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute left-2.5 top-2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                title="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Gradebook Table */}
      <div className="relative isolate bg-white border border-slate-300 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[72vh]">
          <table className="w-full text-center border-separate border-spacing-0 text-xs select-none">
            {/* Header Tier 1 */}
            <thead className="sticky top-0 z-30 shadow-xs">
              <tr className="bg-slate-700 text-white font-bold border-b border-slate-600">
                {/* Sequence Header (Sticky Right #1) */}
                {!isCompactNameMode && (
                  <th
                    rowSpan={showMainHeadersRow ? 4 : 3}
                    className="sticky right-0 top-0 z-40 bg-slate-100 border-b-2 border-l border-slate-300 w-[44px] min-w-[44px] max-w-[44px] px-1 py-2.5 text-center text-slate-800 text-xs font-bold shadow-[0_1px_0_0_#cbd5e1]"
                  >
                    ت
                  </th>
                )}

                {/* Student Name Header (Sticky Right #2 or #1 when sequence is hidden) */}
                <th
                  rowSpan={showMainHeadersRow ? 4 : 3}
                  className={`sticky ${
                    isCompactNameMode
                      ? 'right-0 w-px whitespace-nowrap px-1.5 py-2'
                      : 'right-[44px] w-[180px] min-w-[180px] max-w-[180px] sm:w-[220px] sm:min-w-[220px] sm:max-w-[220px] px-3 py-2.5'
                  } top-0 z-40 bg-slate-100 border-b-2 border-l-2 border-slate-400 text-right text-slate-900 font-extrabold text-xs sm:text-sm shadow-[-4px_1px_6px_-2px_rgba(0,0,0,0.12)]`}
                >
                  <div className={`flex items-center ${isCompactNameMode ? 'gap-1' : 'gap-1.5'}`}>
                    <Users className={`${isCompactNameMode ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-blue-600 shrink-0`} />
                    <span>اسم الطالب</span>
                  </div>
                </th>

                {/* Term 1 Super Header */}
                <th
                  colSpan={
                    structure.term1.months.reduce((acc, m) => acc + m.items.length, 0) + 1
                  }
                  className="border-b border-l border-blue-800 px-3 py-2.5 bg-blue-700 text-white font-extrabold text-sm tracking-normal whitespace-nowrap shadow-xs"
                >
                  {structure.term1.name}
                </th>

                {/* Midyear Header */}
                <th
                  rowSpan={showMainHeadersRow ? 4 : 3}
                  className="border-b-2 border-l border-amber-700 bg-amber-600 text-white font-extrabold text-xs shadow-xs min-w-[56px] max-w-[64px] p-0 relative overflow-hidden align-middle text-center"
                  style={{ height: showMainHeadersRow ? '186px' : '160px' }}
                >
                  {renderVerticalHeaderContent({
                    name: 'نصف السنة',
                    scoreText: structure.midyear.maxScore,
                    cellHeight: showMainHeadersRow ? 186 : 160,
                    fontSize: '11px',
                    color: '#ffffff',
                  })}
                </th>

                {/* Term 2 Super Header */}
                <th
                  colSpan={
                    structure.term2.months.reduce((acc, m) => acc + m.items.length, 0) + 1
                  }
                  className="border-b border-l border-indigo-800 px-3 py-2.5 bg-indigo-700 text-white font-extrabold text-sm tracking-normal whitespace-nowrap shadow-xs"
                >
                  {structure.term2.name}
                </th>

                {/* Annual Average Super Header */}
                <th
                  rowSpan={showMainHeadersRow ? 4 : 3}
                  className="border-b-2 border-emerald-800 bg-emerald-700 text-white font-extrabold text-xs shadow-xs min-w-[60px] max-w-[68px] p-0 relative overflow-hidden align-middle text-center"
                  style={{ height: showMainHeadersRow ? '186px' : '160px' }}
                >
                  {renderVerticalHeaderContent({
                    name: 'معدل السعي السنوي',
                    cellHeight: showMainHeadersRow ? 186 : 160,
                    fontSize: '11px',
                    color: '#ffffff',
                  })}
                </th>
              </tr>

              {/* Header Tier 2: Months & Term Averages */}
              <tr className="border-b border-slate-600 font-bold text-xs" style={{ height: '30px' }}>
                {/* Term 1 Months */}
                {structure.term1.months.map((m) => (
                  <th
                    key={m.id}
                    colSpan={m.items.length}
                    className="border-b border-l border-blue-800/80 px-2 py-1 bg-[#173f8a] text-blue-50 font-bold text-xs whitespace-nowrap"
                  >
                    {m.name}
                  </th>
                ))}
                <th
                  rowSpan={showMainHeadersRow ? 3 : 2}
                  className="border-b-2 border-l-2 border-blue-800 bg-blue-600 text-white font-bold text-xs min-w-[54px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center"
                  style={{ height: showMainHeadersRow ? '152px' : '126px' }}
                >
                  {renderVerticalHeaderContent({
                    name: 'معدل الفصل الأول',
                    cellHeight: showMainHeadersRow ? 152 : 126,
                    fontSize: '11px',
                    color: '#ffffff',
                  })}
                </th>

                {/* Term 2 Months */}
                {structure.term2.months.map((m) => (
                  <th
                    key={m.id}
                    colSpan={m.items.length}
                    className="border-b border-l border-indigo-800/80 px-2 py-1 bg-[#2a296e] text-indigo-50 font-bold text-xs whitespace-nowrap"
                  >
                    {m.name}
                  </th>
                ))}
                <th
                  rowSpan={showMainHeadersRow ? 3 : 2}
                  className="border-b-2 border-l-2 border-indigo-800 bg-indigo-600 text-white font-bold text-xs min-w-[54px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center"
                  style={{ height: showMainHeadersRow ? '152px' : '126px' }}
                >
                  {renderVerticalHeaderContent({
                    name: 'معدل الفصل الثاني',
                    cellHeight: showMainHeadersRow ? 152 : 126,
                    fontSize: '11px',
                    color: '#ffffff',
                  })}
                </th>
              </tr>

              {/* Header Tier 2.5 (Optional): Horizontal Main Headers (e.g., الشفهي / التحريري) */}
              {showMainHeadersRow && (
                <tr className="font-bold text-[11px]" style={{ height: '26px' }}>
                  {structure.term1.months.flatMap((m) =>
                    getMonthHeaderSegments(m).flatMap((seg) => {
                      if (seg.name) {
                        return (
                          <th
                            key={seg.key}
                            colSpan={seg.colSpan}
                            className="border-b border-l px-2 py-0.5 whitespace-nowrap text-center bg-[#0f2c64] text-blue-50 border-blue-800/80 font-bold"
                          >
                            {seg.name}
                          </th>
                        );
                      }
                      return seg.items.map((it) => {
                        const isDivide =
                          it.isTotal &&
                          (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));
                        return (
                          <th
                            key={it.id}
                            rowSpan={2}
                            className={`border-b-2 border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center ${
                              isDivide
                                ? 'bg-purple-100 text-purple-950 font-extrabold border-l-purple-300'
                                : it.isTotal
                                ? 'bg-blue-100 text-blue-950 font-extrabold border-l-blue-300'
                                : 'bg-slate-50 text-slate-800 font-semibold'
                            }`}
                            style={{ height: '122px' }}
                          >
                            {renderVerticalHeaderContent({
                              name: it.name,
                              scoreText: it.maxScore,
                              cellHeight: 122,
                              fontSize: '10.5px',
                              isTotal: it.isTotal,
                              color: isDivide ? '#581c87' : it.isTotal ? '#172554' : '#1e293b',
                            })}
                          </th>
                        );
                      });
                    })
                  )}
                  {structure.term2.months.flatMap((m) =>
                    getMonthHeaderSegments(m).flatMap((seg) => {
                      if (seg.name) {
                        return (
                          <th
                            key={seg.key}
                            colSpan={seg.colSpan}
                            className="border-b border-l px-2 py-0.5 whitespace-nowrap text-center bg-[#1f1e59] text-indigo-50 border-indigo-800/80 font-bold"
                          >
                            {seg.name}
                          </th>
                        );
                      }
                      return seg.items.map((it) => {
                        const isDivide =
                          it.isTotal &&
                          (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));
                        return (
                          <th
                            key={it.id}
                            rowSpan={2}
                            className={`border-b-2 border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center ${
                              isDivide
                                ? 'bg-purple-100 text-purple-950 font-extrabold border-l-purple-300'
                                : it.isTotal
                                ? 'bg-indigo-100 text-indigo-950 font-extrabold border-l-indigo-300'
                                : 'bg-slate-50 text-slate-800 font-semibold'
                            }`}
                            style={{ height: '122px' }}
                          >
                            {renderVerticalHeaderContent({
                              name: it.name,
                              scoreText: it.maxScore,
                              cellHeight: 122,
                              fontSize: '10.5px',
                              isTotal: it.isTotal,
                              color: isDivide ? '#581c87' : it.isTotal ? '#1e1b4b' : '#1e293b',
                            })}
                          </th>
                        );
                      });
                    })
                  )}
                </tr>
              )}

              {/* Header Tier 3: Exam Categories & Max Scores */}
              <tr className="font-semibold text-xs" style={{ height: '96px' }}>
                {/* Term 1 items */}
                {structure.term1.months.flatMap((m) =>
                  m.items
                    .filter((it) => !showMainHeadersRow || getItemMainHeaderGroup(m, it.id) !== null)
                    .map((it) => {
                      const isDivide =
                        it.isTotal &&
                        (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));

                      return (
                        <th
                          key={it.id}
                          className={`border-b-2 border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center ${
                            isDivide
                              ? 'bg-purple-100 text-purple-950 font-extrabold border-l-purple-300'
                              : it.isTotal
                              ? 'bg-blue-100 text-blue-950 font-extrabold border-l-blue-300'
                              : 'bg-slate-50 text-slate-800'
                          }`}
                          style={{ height: '96px' }}
                        >
                          {renderVerticalHeaderContent({
                            name: it.name,
                            scoreText: it.maxScore,
                            cellHeight: 96,
                            fontSize: '10.5px',
                            isTotal: it.isTotal,
                            color: isDivide ? '#581c87' : it.isTotal ? '#172554' : '#1e293b',
                          })}
                        </th>
                      );
                    })
                )}

                {/* Term 2 items */}
                {structure.term2.months.flatMap((m) =>
                  m.items
                    .filter((it) => !showMainHeadersRow || getItemMainHeaderGroup(m, it.id) !== null)
                    .map((it) => {
                      const isDivide =
                        it.isTotal &&
                        (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));

                      return (
                        <th
                          key={it.id}
                          className={`border-b-2 border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] p-0 relative overflow-hidden align-middle text-center ${
                            isDivide
                              ? 'bg-purple-100 text-purple-950 font-extrabold border-l-purple-300'
                              : it.isTotal
                              ? 'bg-indigo-100 text-indigo-950 font-extrabold border-l-indigo-300'
                              : 'bg-slate-50 text-slate-800'
                          }`}
                          style={{ height: '96px' }}
                        >
                          {renderVerticalHeaderContent({
                            name: it.name,
                            scoreText: it.maxScore,
                            cellHeight: 96,
                            fontSize: '10.5px',
                            isTotal: it.isTotal,
                            color: isDivide ? '#581c87' : it.isTotal ? '#1e1b4b' : '#1e293b',
                          })}
                        </th>
                      );
                    })
                )}
              </tr>
            </thead>

            {/* Table Rows: Students and Grades */}
            <tbody className="bg-white">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={50}
                    className="p-8 text-center text-slate-400 font-medium"
                  >
                    لا توجد بيانات طلاب للعرض. يمكنك إضافة طلاب من خلال زر &quot;إضافة السنة الدراسية&quot; في الأعلى.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => {
                  const rawScores = scores[student.id] || {};
                  const computedRow = calculateStudentRowScores(rawScores, structure);

                  return (
                    <tr
                      key={student.id}
                      className={`group hover:bg-blue-50/50 transition-colors ${
                        idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
                      }`}
                    >
                       {/* Sequence (Sticky Right #1) */}
                      {!isCompactNameMode && (
                        <td
                          className={`sticky right-0 z-20 border-b border-l border-slate-300 w-[44px] min-w-[44px] max-w-[44px] px-1 py-2 font-mono text-slate-700 font-bold text-xs text-center transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50 group-hover:bg-blue-50' : 'bg-white group-hover:bg-blue-50'
                          }`}
                        >
                          {formatNumeral(idx + 1, numeralMode)}
                        </td>
                      )}

                      {/* Student Name (Sticky Right #2 or #1 when sequence is hidden) */}
                      <td
                        className={`sticky ${
                          isCompactNameMode
                            ? 'right-0 w-px whitespace-nowrap px-1.5 py-2'
                            : 'right-[44px] w-[180px] min-w-[180px] max-w-[180px] sm:w-[220px] sm:min-w-[220px] sm:max-w-[220px] px-3 py-2'
                        } z-20 border-b border-l-2 border-slate-400 text-right transition-colors shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.1)] ${
                          idx % 2 === 1 ? 'bg-slate-50 group-hover:bg-blue-50' : 'bg-white group-hover:bg-blue-50'
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between gap-1 ${
                            isCompactNameMode ? 'max-w-[145px] sm:max-w-[200px]' : ''
                          }`}
                        >
                          <span className="font-semibold text-slate-800 text-xs truncate" title={student.name}>
                            {student.name}
                          </span>
                          {studentHasNotes(student.id) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudentForNotes(student.id);
                                setIsNotesModalOpen(true);
                              }}
                              className="text-red-600 hover:text-red-700 font-black text-sm select-none shrink-0 px-0.5 cursor-pointer leading-none transition-transform hover:scale-125 inline-flex items-center"
                              title="توجد ملاحظة مسجلة على هذا الطالب - انقر لعرض الملاحظات"
                            >
                              *
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Term 1 Scores (Items) with clear borders */}
                      {structure.term1.months.flatMap((m) =>
                        m.items.map((it) => {
                          const val = computedRow[it.id];
                          const isDivide =
                            it.isTotal &&
                            (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));
                          const isPureSumTotal = isPureSumTotalItem(it);
                          const effectiveMax = isPureSumTotal
                            ? getEffectiveMaxScoreForTotal(it.id, m.items)
                            : it.maxScore;
                          const isEditable = !it.isTotal || (isPureSumTotal && effectiveMax > 0);
                          const displayMaxScore = isPureSumTotal
                            ? (it.maxScore > 0 ? Math.min(it.maxScore, effectiveMax) : effectiveMax)
                            : it.maxScore;
                          const cellIsActive =
                            activeCell?.studentId === student.id && activeCell?.columnId === it.id;

                          return (
                            <td
                              key={it.id}
                              title={
                                isPureSumTotal && isEditable
                                  ? 'انقر لكتابة درجة المجموع وتوزيعها تلقائياً على الحقول المرتبطة'
                                  : undefined
                              }
                              onClick={() => {
                                if (isEditable) {
                                  setExceededTotalOverride(null);
                                  if (isPureSumTotal) {
                                    maybeShowTotalEditWeeklyNotice();
                                  }
                                  setActiveCell({
                                    studentId: student.id,
                                    studentName: student.name,
                                    columnId: it.id,
                                    itemName: `${m.name} - ${it.name}`,
                                    maxScore: displayMaxScore,
                                    isTotalCell: isPureSumTotal,
                                    monthItems: isPureSumTotal ? m.items : undefined,
                                  });
                                }
                              }}
                              className={`border-b border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] px-1 py-1.5 font-mono text-xs font-semibold text-center transition-all ${
                                isDivide
                                  ? 'bg-purple-50/90 text-purple-950 font-bold border-l-2 border-r-2 border-purple-400 border-b-2 border-b-purple-300'
                                  : it.isTotal
                                  ? `bg-blue-50/80 text-blue-900 font-bold border-l-2 border-r-2 border-blue-400 border-b-2 border-b-blue-300 ${
                                      isEditable ? 'cursor-pointer hover:bg-blue-100 active:bg-blue-200/80' : ''
                                    }`
                                  : isEditable
                                  ? 'cursor-pointer hover:bg-blue-100/60 active:bg-blue-200/70'
                                  : 'text-slate-700'
                              } ${cellIsActive ? 'ring-2 ring-blue-500 ring-inset bg-blue-100 font-bold' : ''}`}
                            >
                              {val === 'غ' ? (
                                <span className="text-amber-700 font-bold">غ</span>
                              ) : val !== undefined && val !== null ? (
                                formatNumeral(val, numeralMode)
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })
                      )}

                      {/* Term 1 Average with prominent grid borders */}
                      <td className="border-b border-l-2 border-r-2 border-blue-500 bg-blue-100/90 text-blue-950 font-mono text-xs font-extrabold px-1.5 py-2 min-w-[54px] max-w-[62px] text-center shadow-xs">
                        {computedRow['term1_avg'] !== undefined && computedRow['term1_avg'] !== null ? (
                          formatNumeral(computedRow['term1_avg'], numeralMode)
                        ) : (
                          <span className="text-blue-300">-</span>
                        )}
                      </td>

                      {/* Midyear Grade with prominent grid borders */}
                      {(() => {
                        const midyearVal = computedRow[structure.midyear.id];
                        const cellIsActive =
                          activeCell?.studentId === student.id &&
                          activeCell?.columnId === structure.midyear.id;

                        return (
                          <td
                            onClick={() => {
                              setExceededTotalOverride(null);
                              setActiveCell({
                                studentId: student.id,
                                studentName: student.name,
                                columnId: structure.midyear.id,
                                itemName: 'امتحان نصف السنة',
                                maxScore: structure.midyear.maxScore,
                              });
                            }}
                            className={`border-b border-l-2 border-r-2 border-amber-500 bg-amber-50/90 text-amber-950 font-mono text-xs font-extrabold px-1.5 py-2 min-w-[56px] max-w-[64px] text-center cursor-pointer transition-all shadow-xs hover:bg-amber-100/90 active:bg-amber-200 ${
                              cellIsActive ? 'ring-2 ring-amber-500 ring-inset bg-amber-200 font-bold' : ''
                            }`}
                          >
                            {midyearVal === 'غ' ? (
                              <span className="text-amber-700 font-bold">غ</span>
                            ) : midyearVal !== undefined && midyearVal !== null ? (
                              formatNumeral(midyearVal, numeralMode)
                            ) : (
                              <span className="text-amber-300">-</span>
                            )}
                          </td>
                        );
                      })()}

                      {/* Term 2 Scores (Items) with clear borders */}
                      {structure.term2.months.flatMap((m) =>
                        m.items.map((it) => {
                          const val = computedRow[it.id];
                          const isDivide =
                            it.isTotal &&
                            (it.formulaType === 'sum_divide' || (it.divisor !== undefined && it.divisor > 1));
                          const isPureSumTotal = isPureSumTotalItem(it);
                          const effectiveMax = isPureSumTotal
                            ? getEffectiveMaxScoreForTotal(it.id, m.items)
                            : it.maxScore;
                          const isEditable = !it.isTotal || (isPureSumTotal && effectiveMax > 0);
                          const displayMaxScore = isPureSumTotal
                            ? (it.maxScore > 0 ? Math.min(it.maxScore, effectiveMax) : effectiveMax)
                            : it.maxScore;
                          const cellIsActive =
                            activeCell?.studentId === student.id && activeCell?.columnId === it.id;

                          return (
                            <td
                              key={it.id}
                              title={
                                isPureSumTotal && isEditable
                                  ? 'انقر لكتابة درجة المجموع وتوزيعها تلقائياً على الحقول المرتبطة'
                                  : undefined
                              }
                              onClick={() => {
                                if (isEditable) {
                                  setExceededTotalOverride(null);
                                  if (isPureSumTotal) {
                                    maybeShowTotalEditWeeklyNotice();
                                  }
                                  setActiveCell({
                                    studentId: student.id,
                                    studentName: student.name,
                                    columnId: it.id,
                                    itemName: `${m.name} - ${it.name}`,
                                    maxScore: displayMaxScore,
                                    isTotalCell: isPureSumTotal,
                                    monthItems: isPureSumTotal ? m.items : undefined,
                                  });
                                }
                              }}
                              className={`border-b border-l border-slate-300 min-w-[50px] sm:min-w-[56px] max-w-[62px] px-1 py-1.5 font-mono text-xs font-semibold text-center transition-all ${
                                isDivide
                                  ? 'bg-purple-50/90 text-purple-950 font-bold border-l-2 border-r-2 border-purple-400 border-b-2 border-b-purple-300'
                                  : it.isTotal
                                  ? `bg-indigo-50/80 text-indigo-900 font-bold border-l-2 border-r-2 border-indigo-400 border-b-2 border-b-indigo-300 ${
                                      isEditable ? 'cursor-pointer hover:bg-indigo-100 active:bg-indigo-200/80' : ''
                                    }`
                                  : isEditable
                                  ? 'cursor-pointer hover:bg-indigo-100/60 active:bg-indigo-200/70'
                                  : 'text-slate-700'
                              } ${cellIsActive ? 'ring-2 ring-indigo-500 ring-inset bg-indigo-100 font-bold' : ''}`}
                            >
                              {val === 'غ' ? (
                                <span className="text-amber-700 font-bold">غ</span>
                              ) : val !== undefined && val !== null ? (
                                formatNumeral(val, numeralMode)
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })
                      )}

                      {/* Term 2 Average with prominent grid borders */}
                      <td className="border-b border-l-2 border-r-2 border-indigo-500 bg-indigo-100/90 text-indigo-950 font-mono text-xs font-extrabold px-1.5 py-2 min-w-[54px] max-w-[62px] text-center shadow-xs">
                        {computedRow['term2_avg'] !== undefined && computedRow['term2_avg'] !== null ? (
                          formatNumeral(computedRow['term2_avg'], numeralMode)
                        ) : (
                          <span className="text-indigo-300">-</span>
                        )}
                      </td>

                      {/* Annual Average with prominent grid borders */}
                      <td className="border-b border-l-2 border-r-2 border-emerald-500 bg-emerald-100/90 text-emerald-950 font-mono text-xs font-extrabold px-1.5 py-2 min-w-[60px] max-w-[68px] text-center shadow-xs">
                        {computedRow['annual_avg'] !== undefined && computedRow['annual_avg'] !== null ? (
                          formatNumeral(computedRow['annual_avg'], numeralMode)
                        ) : (
                          <span className="text-emerald-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Floating/Bar Actions: Save and Export PDF */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          {/* Save Button */}
          <button
            id="save_grades_bottom_btn"
            onClick={handleSave}
            className="flex items-center gap-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm hover:shadow transition-all cursor-pointer active:scale-95"
          >
            <Save className="w-4 h-4" />
            <span>حفظ</span>
          </button>

          {/* Export PDF Button: Opens options modal (with or without scores) */}
          <button
            id="export_pdf_bottom_btn"
            onClick={() => {
              setPdfExportOrientation('landscape');
              setIsPdfOptionsModalOpen(true);
            }}
            disabled={isExporting}
            className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm hover:shadow transition-all cursor-pointer active:scale-95"
          >
            <FileDown className="w-4 h-4" />
            <span>
              {isExporting && pdfExportOrientation === 'landscape'
                ? 'جاري تصدير السجل...'
                : 'تصدير (PDF)'}
            </span>
          </button>

          {/* Export Excel Button: Directly beside Export PDF button as requested */}
          <button
            id="export_excel_bottom_btn"
            onClick={handleDirectExcelExport}
            disabled={isExportingExcel}
            className="flex items-center gap-2 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm hover:shadow transition-all cursor-pointer active:scale-95"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isExportingExcel ? 'جاري تصدير Excel...' : 'تصدير Excel'}</span>
          </button>

          {/* Export Portrait PDF Button: تصدير عمودياً */}
          <button
            id="export_pdf_portrait_bottom_btn"
            onClick={() => {
              setPdfExportOrientation('portrait');
              setIsPdfOptionsModalOpen(true);
            }}
            disabled={isExporting}
            className="flex items-center gap-2 bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-400 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm hover:shadow transition-all cursor-pointer active:scale-95"
          >
            <FileDown className="w-4 h-4" />
            <span>
              {isExporting && pdfExportOrientation === 'portrait'
                ? 'جاري تصدير السجل...'
                : 'تصدير عمودياً'}
            </span>
          </button>

          {/* Real-time Status / Last Saved info */}
          {lastSavedAt && (
            <span className="text-[11px] text-slate-500">
              آخر حفظ تم في: {lastSavedAt}
            </span>
          )}
        </div>

        {/* Live Export Progress / Toast Notification */}
        <div className="flex items-center gap-2">
          {saveToast && (
            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-800 bg-blue-100 px-3 py-1.5 rounded-lg">
              <Check className="w-4 h-4 text-blue-600" />
              <span>تم حفظ الدرجات في الذاكرة بنجاح</span>
            </div>
          )}

          {exportSuccessToast && (
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100 px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>تم تنزيل ملف الـ PDF للشعبة بنجاح!</span>
            </div>
          )}

          {exportExcelSuccessToast && (
            <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800 bg-teal-100 px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>تم تنزيل ملف الـ Excel للشعبة بنجاح!</span>
            </div>
          )}

          {isExporting && exportProgress && (
            <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg animate-pulse font-medium">
              <div className="w-3 h-3 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
              <span>{exportProgress}</span>
            </div>
          )}
        </div>
      </div>

      {/* Hidden offscreen printable container for exact high-res PDF generation */}
      <PdfExportView
        containerId="gradebook_pdf_export_container"
        currentYear={currentYear}
        currentGrade={currentGrade}
        currentSection={currentSection}
        structure={structure}
        scores={scores}
      />

      {/* Student Notes Modal */}
      <StudentNotesModal
        isOpen={isNotesModalOpen}
        onClose={() => setIsNotesModalOpen(false)}
        currentYear={currentYear}
        currentGrade={currentGrade}
        currentSection={currentSection}
        students={students}
        notes={studentNotes || []}
        onSaveNote={onSaveNote || (() => {})}
        onDeleteNote={onDeleteNote || (() => {})}
        initialStudentId={selectedStudentForNotes}
      />

      {/* Section Success Rate Modal (%) */}
      <SectionSuccessRateModal
        isOpen={isSuccessRateModalOpen}
        onClose={() => setIsSuccessRateModalOpen(false)}
        currentYear={currentYear}
        currentGrade={currentGrade}
        currentSection={currentSection}
        structure={structure}
        scores={scores}
      />

      {/* Small Popup Modal for PDF Export Options */}
      {isPdfOptionsModalOpen && (
        <div
          dir="rtl"
          onClick={() => setIsPdfOptionsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FileDown className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  {pdfExportOrientation === 'portrait'
                    ? 'خيارات التصدير العمودي (PDF)'
                    : 'خيارات تصدير السجل (PDF)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPdfOptionsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Options */}
            <div className="p-4 space-y-2.5">
              <button
                id="export_pdf_with_scores_btn"
                type="button"
                onClick={() => handleDirectExport(true)}
                className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 active:scale-[0.99] transition-all text-right cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:bg-emerald-700 transition-colors">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-extrabold text-emerald-950">تصدير مع الدرجات</div>
                  <div className="text-[11px] text-emerald-800/80 mt-0.5">
                    تصدير السجل بصيغة PDF شاملاً كافة الدرجات والمعدلات المسجلة
                  </div>
                </div>
              </button>

              <button
                id="export_pdf_without_scores_btn"
                type="button"
                onClick={() => handleDirectExport(false)}
                className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-blue-50/70 hover:border-blue-300 active:scale-[0.99] transition-all text-right cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-700 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:bg-blue-700 transition-colors">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-extrabold text-slate-900">تصدير بدون الدرجات</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    تصدير السجل بأسماء الطلاب فقط مع حقول فارغة للكتابة يدوياً
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Once-Only Floating Notification for Direct Total Editing */}
      {showTotalEditWeeklyNotice && (
        <div
          data-ignore-keypad-close="true"
          dir="rtl"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md pointer-events-auto animate-in fade-in slide-in-from-top duration-200"
        >
          <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-xl border border-blue-400/30 px-3.5 py-2.5 flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 text-right">
              <div className="text-xs font-bold text-blue-200 mb-0.5">
                ملاحظة التعديل على دالة المجموع
              </div>
              <p className="text-[11px] leading-relaxed text-slate-200">
                عند كتابة الدرجة في حقل المجموع، يتم تقسيمها وتوزيعها تلقائياً وبشكل متوازن على الحقول الفرعية المرتبطة به.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTotalEditWeeklyNotice(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* On-Screen Custom Numeric Keypad */}
      <GradeNumericKeypad
        isOpen={activeCell !== null}
        onClose={() => {
          setActiveCell(null);
          setExceededTotalOverride(null);
        }}
        studentName={activeCell?.studentName || ''}
        itemName={activeCell?.itemName || ''}
        maxScore={activeCell?.maxScore || 100}
        currentValue={(() => {
          if (!activeCell) return null;
          if (
            exceededTotalOverride &&
            exceededTotalOverride.studentId === activeCell.studentId &&
            exceededTotalOverride.columnId === activeCell.columnId
          ) {
            return exceededTotalOverride.value;
          }
          if (activeCell.isTotalCell) {
            const computed = calculateStudentRowScores(
              scores[activeCell.studentId] || {},
              structure
            );
            return computed[activeCell.columnId] ?? null;
          }
          return scores[activeCell.studentId]?.[activeCell.columnId] ?? null;
        })()}
        onChangeValue={handleKeypadChange}
        onNextStudent={handleNextStudent}
        onPrevStudent={handlePrevStudent}
        hasNextStudent={hasNextStudent}
        hasPrevStudent={hasPrevStudent}
      />
    </div>
  );
};
