import React, { useState, useMemo } from 'react';
import {
  AcademicYear,
  GradeLevel,
  ClassSection,
  GradebookStructure,
  StudentScoreMap,
  StudentScoreValue,
  Student,
} from '../types';
import { calculateStudentRowScores } from '../utils/calculations';
import {
  Percent,
  X,
  Users,
  CheckCircle2,
  XCircle,
  UserX,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

interface SectionSuccessRateModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>;
}

interface StudentFieldResult {
  student: Student;
  score: number | null;
  status: 'passed' | 'failed' | 'absent';
}

interface FieldSuccessStats {
  id: string;
  name: string;
  shortName: string;
  themeColor: 'blue' | 'amber' | 'indigo' | 'emerald';
  maxScore: number;
  totalStudents: number;
  examinedCount: number;
  absentCount: number;
  passedCount: number;
  failedCount: number;
  successRate: number;
  formattedRate: string;
  studentsList: StudentFieldResult[];
}

export const SectionSuccessRateModal: React.FC<SectionSuccessRateModalProps> = ({
  isOpen,
  onClose,
  currentYear,
  currentGrade,
  currentSection,
  structure,
  scores,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'detailed'>('overview');
  const [expandedFieldId, setExpandedFieldId] = useState<string | null>(null);
  const [studentFilter, setStudentFilter] = useState<'all' | 'passed' | 'failed' | 'absent'>('all');

  // Compute all statistics for the 4 specified fields
  const statsList: FieldSuccessStats[] = useMemo(() => {
    const students = currentSection.students || [];
    const totalStudents = students.length;

    const fieldsConfig = [
      {
        id: 'term1_avg',
        name: 'معدل الفصل الأول',
        shortName: 'الفصل الأول',
        themeColor: 'blue' as const,
        maxScore: 100,
      },
      {
        id: structure.midyear?.id || 'midyear',
        name: structure.midyear?.name || 'امتحان نصف السنة',
        shortName: 'نصف السنة',
        themeColor: 'amber' as const,
        maxScore: structure.midyear?.maxScore || 100,
      },
      {
        id: 'term2_avg',
        name: 'معدل الفصل الثاني',
        shortName: 'الفصل الثاني',
        themeColor: 'indigo' as const,
        maxScore: 100,
      },
      {
        id: 'annual_avg',
        name: 'معدل السعي السنوي',
        shortName: 'السعي السنوي',
        themeColor: 'emerald' as const,
        maxScore: 100,
      },
    ];

    // Compute row scores for all students once
    const studentComputedMap = new Map<string, Record<string, StudentScoreValue>>();
    for (const st of students) {
      const raw = scores[st.id] || {};
      const computed = calculateStudentRowScores(raw, structure);
      studentComputedMap.set(st.id, computed);
    }

    return fieldsConfig.map((field) => {
      const studentsList: StudentFieldResult[] = [];
      let examinedCount = 0;
      let absentCount = 0;
      let passedCount = 0;
      let failedCount = 0;

      const passingThreshold = field.maxScore !== 100 ? field.maxScore * 0.5 : 50;

      for (const st of students) {
        const computed = studentComputedMap.get(st.id) || {};
        const val = computed[field.id];

        // Check if grade is recorded or absent
        if (val === null || val === undefined || isNaN(Number(val))) {
          absentCount++;
          studentsList.push({
            student: st,
            score: null,
            status: 'absent',
          });
        } else {
          const numVal = Number(val);
          examinedCount++;

          if (numVal >= passingThreshold) {
            passedCount++;
            studentsList.push({
              student: st,
              score: numVal,
              status: 'passed',
            });
          } else {
            failedCount++;
            studentsList.push({
              student: st,
              score: numVal,
              status: 'failed',
            });
          }
        }
      }

      // Equation: (الناجحون / الممتحنون الفعليون) * 100
      const successRate = examinedCount > 0 ? (passedCount / examinedCount) * 100 : 0;
      const formattedRate =
        examinedCount > 0
          ? `${Number.isInteger(successRate) ? successRate.toString() : successRate.toFixed(1)}%`
          : '0%';

      return {
        id: field.id,
        name: field.name,
        shortName: field.shortName,
        themeColor: field.themeColor,
        maxScore: field.maxScore,
        totalStudents,
        examinedCount,
        absentCount,
        passedCount,
        failedCount,
        successRate,
        formattedRate,
        studentsList,
      };
    });
  }, [currentSection.students, structure, scores]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white px-5 py-4 flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl shadow-inner border border-white/20 flex items-center justify-center">
              <Percent className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  نسب النجاح - شعبة ({currentSection.name})
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white border border-white/20">
                  {currentSection.students?.length || 0} طالب
                </span>
              </div>
              <p className="text-emerald-100 text-xs font-medium mt-0.5">
                {currentGrade.name} • {currentYear.yearName} • {currentYear.subjectName || 'المادة الدراسية'}
              </p>
            </div>
          </div>
          <button
            id="close_success_rate_modal_btn"
            onClick={onClose}
            className="p-1.5 text-emerald-100 hover:text-white hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              بطاقات النسب
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('detailed')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'detailed'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              قوائم الطلاب التفصيلية
            </button>
          </div>
        </div>

        {/* Modal Scrollable Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {/* TAB 1: OVERVIEW CARDS */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {statsList.map((stat) => {
                const isHigh = stat.successRate >= 75;
                const isMedium = stat.successRate >= 50 && stat.successRate < 75;
                const isEmpty = stat.examinedCount === 0;

                const colorClasses = {
                  blue: {
                    border: 'border-blue-200',
                    headerBg: 'bg-blue-50/70',
                    headerText: 'text-blue-900',
                    badge: 'bg-blue-100 text-blue-800 border-blue-200',
                    progress: 'bg-blue-600',
                  },
                  amber: {
                    border: 'border-amber-200',
                    headerBg: 'bg-amber-50/70',
                    headerText: 'text-amber-900',
                    badge: 'bg-amber-100 text-amber-800 border-amber-200',
                    progress: 'bg-amber-500',
                  },
                  indigo: {
                    border: 'border-indigo-200',
                    headerBg: 'bg-indigo-50/70',
                    headerText: 'text-indigo-900',
                    badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
                    progress: 'bg-indigo-600',
                  },
                  emerald: {
                    border: 'border-emerald-200',
                    headerBg: 'bg-emerald-50/70',
                    headerText: 'text-emerald-900',
                    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                    progress: 'bg-emerald-600',
                  },
                }[stat.themeColor];

                return (
                  <div
                    key={stat.id}
                    className={`bg-white border ${colorClasses.border} rounded-2xl p-4 shadow-xs transition-all hover:shadow-md flex flex-col justify-between`}
                  >
                    <div>
                      {/* Card Title & Header */}
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className={`w-2.5 h-2.5 rounded-full ${colorClasses.progress}`}></div>
                          <h3 className={`font-bold text-sm ${colorClasses.headerText}`}>{stat.name}</h3>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${colorClasses.badge}`}>
                          درجة الصغرى: 50
                        </span>
                      </div>

                      {/* Main Percentage Display */}
                      <div className="flex items-end justify-between py-2 border-b border-slate-100 mb-3">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 mb-0.5">نسبة النجاح الفعلية</div>
                          <div
                            className={`text-3xl sm:text-4xl font-black font-mono tracking-tight ${
                              isEmpty
                                ? 'text-slate-400'
                                : isHigh
                                ? 'text-emerald-600'
                                : isMedium
                                ? 'text-blue-600'
                                : 'text-rose-600'
                            }`}
                          >
                            {stat.formattedRate}
                          </div>
                        </div>

                        <div className="text-left">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${
                              isEmpty
                                ? 'bg-slate-100 text-slate-500'
                                : isHigh
                                ? 'bg-emerald-100 text-emerald-800'
                                : isMedium
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isEmpty ? (
                              'لم يمتحن بعد'
                            ) : isHigh ? (
                              <>
                                <TrendingUp className="w-3.5 h-3.5" />
                                <span>ممتاز</span>
                              </>
                            ) : isMedium ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>مقبول</span>
                              </>
                            ) : (
                              <>
                                <TrendingDown className="w-3.5 h-3.5" />
                                <span>دون المطلوب</span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Visual Progress Bar */}
                      <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden mb-4">
                        <div
                          className={`h-2.5 rounded-full transition-all duration-500 ${
                            isEmpty
                              ? 'bg-slate-300'
                              : isHigh
                              ? 'bg-emerald-500'
                              : isMedium
                              ? 'bg-blue-500'
                              : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.min(stat.successRate, 100)}%` }}
                        ></div>
                      </div>

                      {/* Counts Grid */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {/* الممتحنون */}
                        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                          <div className="flex items-center gap-1.5 text-slate-600 text-[11px] font-semibold mb-1">
                            <Users className="w-3.5 h-3.5 text-blue-600" />
                            <span>الممتحنون:</span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span className="text-base font-black text-slate-800 font-mono">
                              {stat.examinedCount}
                            </span>
                            <span className="text-[10px] text-slate-600">طالب</span>
                          </div>
                        </div>

                        {/* الناجحون */}
                        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5">
                          <div className="flex items-center gap-1.5 text-emerald-800 text-[11px] font-semibold mb-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>الناجحون:</span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span className="text-base font-black text-emerald-700 font-mono">
                              {stat.passedCount}
                            </span>
                            <span className="text-[10px] text-emerald-600 font-medium">50 فأعلى</span>
                          </div>
                        </div>

                        {/* الراسبون */}
                        <div className="bg-rose-50/70 border border-rose-200/80 rounded-xl p-2.5">
                          <div className="flex items-center gap-1.5 text-rose-800 text-[11px] font-semibold mb-1">
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            <span>الراسبون:</span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span className="text-base font-black text-rose-700 font-mono">
                              {stat.failedCount}
                            </span>
                            <span className="text-[10px] text-rose-600 font-medium">أقل من 50</span>
                          </div>
                        </div>

                        {/* الغائبون */}
                        <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5">
                          <div className="flex items-center gap-1.5 text-amber-800 text-[11px] font-semibold mb-1">
                            <UserX className="w-3.5 h-3.5 text-amber-600" />
                            <span>الغائبون:</span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span className="text-base font-black text-amber-700 font-mono">
                              {stat.absentCount}
                            </span>
                            <span className="text-[9.5px] text-amber-700 font-bold bg-amber-200/70 px-1 rounded">
                              مستبعد
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom quick toggle to student list */}
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedFieldId(stat.id);
                        setActiveTab('detailed');
                      }}
                      className="mt-3.5 w-full py-1.5 text-center text-xs font-bold text-slate-600 hover:text-emerald-700 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer border border-slate-200/80"
                    >
                      عرض أسماء ودرجات الطلاب ←
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: DETAILED STUDENTS LIST */}
          {activeTab === 'detailed' && (
            <div className="space-y-4">
              {/* Field selector tabs */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
                <span className="text-xs font-bold text-slate-500 ml-1">اختر الحقل:</span>
                {statsList.map((stat) => (
                  <button
                    key={stat.id}
                    type="button"
                    onClick={() => setExpandedFieldId(stat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      (expandedFieldId || statsList[0].id) === stat.id
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {stat.shortName} ({stat.formattedRate})
                  </button>
                ))}
              </div>

              {/* Status Filter buttons */}
              {(() => {
                const currentStat =
                  statsList.find((s) => s.id === (expandedFieldId || statsList[0].id)) || statsList[0];

                const filteredStudents = currentStat.studentsList.filter((item) => {
                  if (studentFilter === 'all') return true;
                  return item.status === studentFilter;
                });

                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-bold text-sm text-slate-800">
                          قائمة طلاب {currentStat.name}
                        </h4>
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                          نسبة النجاح: {currentStat.formattedRate}
                        </span>
                      </div>

                      {/* Filter Pills */}
                      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setStudentFilter('all')}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                            studentFilter === 'all'
                              ? 'bg-white font-bold text-slate-900 shadow-2xs'
                              : 'text-slate-600'
                          }`}
                        >
                          الكل ({currentStat.totalStudents})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentFilter('passed')}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer flex items-center gap-1 ${
                            studentFilter === 'passed'
                              ? 'bg-emerald-600 font-bold text-white shadow-2xs'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          الناجحون ({currentStat.passedCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentFilter('failed')}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer flex items-center gap-1 ${
                            studentFilter === 'failed'
                              ? 'bg-rose-600 font-bold text-white shadow-2xs'
                              : 'text-rose-700 hover:bg-rose-50'
                          }`}
                        >
                          <XCircle className="w-3 h-3" />
                          الراسبون ({currentStat.failedCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentFilter('absent')}
                          className={`px-2.5 py-1 rounded-lg cursor-pointer flex items-center gap-1 ${
                            studentFilter === 'absent'
                              ? 'bg-amber-600 font-bold text-white shadow-2xs'
                              : 'text-amber-700 hover:bg-amber-50'
                          }`}
                        >
                          <UserX className="w-3 h-3" />
                          الغائبون ({currentStat.absentCount})
                        </button>
                      </div>
                    </div>

                    {/* Students Grid List */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-[380px] overflow-y-auto p-1">
                      {filteredStudents.length === 0 ? (
                        <div className="col-span-full py-8 text-center text-slate-400 font-medium text-xs">
                          لا يوجد طلاب يطابقون هذا الفرز
                        </div>
                      ) : (
                        filteredStudents.map((item, idx) => (
                          <div
                            key={item.student.id}
                            className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                              item.status === 'passed'
                                ? 'bg-emerald-50/50 border-emerald-200/80 hover:bg-emerald-50'
                                : item.status === 'failed'
                                ? 'bg-rose-50/50 border-rose-200/80 hover:bg-rose-50'
                                : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100 text-slate-500'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[10px] text-slate-400 font-bold w-5 shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="font-bold text-slate-800 truncate">
                                {item.student.name}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {item.status === 'passed' && (
                                <>
                                  <span className="font-mono font-black text-emerald-700 text-sm">
                                    {item.score}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    ناجح
                                  </span>
                                </>
                              )}

                              {item.status === 'failed' && (
                                <>
                                  <span className="font-mono font-black text-rose-700 text-sm">
                                    {item.score}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                                    راسب
                                  </span>
                                </>
                              )}

                              {item.status === 'absent' && (
                                <>
                                  <span className="font-mono text-slate-400 text-xs">-</span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                                    غائب (مستبعد)
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500 font-medium">
            شعبة ({currentSection.name}) • {currentSection.students?.length || 0} طالب مسجل
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-all cursor-pointer shadow-2xs active:scale-95"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
