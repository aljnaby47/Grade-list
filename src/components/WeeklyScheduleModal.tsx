import React, { useState, useEffect } from 'react';
import { AcademicYear } from '../types';
import {
  X,
  CalendarDays,
  Trash2,
  Clock,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Check,
} from 'lucide-react';

interface WeeklyScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentYear: AcademicYear | undefined;
  scheduleForYear: Record<string, string[]>;
  onUpdateSchedule: (updatedYearSchedule: Record<string, string[]>) => void;
}

const WEEK_DAYS = [
  { id: 'sun', label: 'الأحد', jsDay: 0 },
  { id: 'mon', label: 'الإثنين', jsDay: 1 },
  { id: 'tue', label: 'الثلاثاء', jsDay: 2 },
  { id: 'wed', label: 'الأربعاء', jsDay: 3 },
  { id: 'thu', label: 'الخميس', jsDay: 4 },
  { id: 'sat', label: 'السبت', jsDay: 6 },
];

const LESSON_SLOT_ARIA_LABELS = [
  'الدرس الأول',
  'الدرس الثاني',
  'الدرس الثالث',
  'الدرس الرابع',
  'الدرس الخامس',
  'الدرس السادس',
];

interface SlotColorTheme {
  wrapper: string;
  badge: string;
  select: string;
}

const SLOT_COLOR_THEMES: SlotColorTheme[] = [
  {
    wrapper: 'bg-yellow-100 border-yellow-400 text-yellow-950',
    badge: 'bg-yellow-500 text-white',
    select: 'text-yellow-950',
  },
  {
    wrapper: 'bg-sky-100 border-sky-400 text-sky-950',
    badge: 'bg-sky-600 text-white',
    select: 'text-sky-950',
  },
  {
    wrapper: 'bg-emerald-100 border-emerald-400 text-emerald-950',
    badge: 'bg-emerald-600 text-white',
    select: 'text-emerald-950',
  },
  {
    wrapper: 'bg-purple-100 border-purple-400 text-purple-950',
    badge: 'bg-purple-600 text-white',
    select: 'text-purple-950',
  },
  {
    wrapper: 'bg-rose-100 border-rose-400 text-rose-950',
    badge: 'bg-rose-600 text-white',
    select: 'text-rose-950',
  },
  {
    wrapper: 'bg-orange-100 border-orange-400 text-orange-950',
    badge: 'bg-orange-500 text-white',
    select: 'text-orange-950',
  },
  {
    wrapper: 'bg-teal-100 border-teal-400 text-teal-950',
    badge: 'bg-teal-600 text-white',
    select: 'text-teal-950',
  },
  {
    wrapper: 'bg-indigo-100 border-indigo-400 text-indigo-950',
    badge: 'bg-indigo-600 text-white',
    select: 'text-indigo-950',
  },
  {
    wrapper: 'bg-lime-100 border-lime-500 text-lime-950',
    badge: 'bg-lime-600 text-white',
    select: 'text-lime-950',
  },
  {
    wrapper: 'bg-fuchsia-100 border-fuchsia-400 text-fuchsia-950',
    badge: 'bg-fuchsia-600 text-white',
    select: 'text-fuchsia-950',
  },
  {
    wrapper: 'bg-cyan-100 border-cyan-400 text-cyan-950',
    badge: 'bg-cyan-600 text-white',
    select: 'text-cyan-950',
  },
  {
    wrapper: 'bg-amber-100 border-amber-400 text-amber-950',
    badge: 'bg-amber-600 text-white',
    select: 'text-amber-950',
  },
];

export const WeeklyScheduleModal: React.FC<WeeklyScheduleModalProps> = ({
  isOpen,
  onClose,
  currentYear,
  scheduleForYear,
  onUpdateSchedule,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draftSchedule, setDraftSchedule] = useState<Record<string, string[]>>(scheduleForYear);
  const [confirmClear, setConfirmClear] = useState(false);

  // Sync draft when modal opens or external schedule updates while not actively editing
  useEffect(() => {
    if (isOpen && !isEditing) {
      setDraftSchedule(scheduleForYear);
    }
  }, [isOpen, isEditing, scheduleForYear]);

  // Reset edit mode whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false);
      setConfirmClear(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 3500);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  if (!isOpen) return null;

  const activeSchedule = isEditing ? draftSchedule : scheduleForYear;

  // Build dropdown options from all Grade + Section pairs configured in the active academic year
  const sectionOptions: {
    value: string;
    label: string;
    theme: SlotColorTheme;
  }[] = [];

  if (currentYear?.grades) {
    let colorIdx = 0;
    for (const grade of currentYear.grades) {
      for (const section of grade.sections) {
        sectionOptions.push({
          value: `${grade.id}::${section.id}`,
          label: `${grade.name} - شعبة (${section.name})`,
          theme: SLOT_COLOR_THEMES[colorIdx % SLOT_COLOR_THEMES.length],
        });
        colorIdx += 1;
      }
    }
  }

  const optionByValue = new Map(sectionOptions.map((opt) => [opt.value, opt]));
  const todayJsDay = new Date().getDay();

  const getDaySlots = (dayId: string): string[] => {
    const existing = activeSchedule[dayId] || [];
    return Array.from({ length: 6 }, (_, idx) => existing[idx] || '');
  };

  const handleEnterEditMode = () => {
    setDraftSchedule(scheduleForYear);
    setConfirmClear(false);
    setIsEditing(true);
  };

  const handleSlotChange = (dayId: string, slotIdx: number, newValue: string) => {
    if (!isEditing) return;
    const currentDaySlots = getDaySlots(dayId);
    const updatedDaySlots = [...currentDaySlots];
    updatedDaySlots[slotIdx] = newValue;

    const nextSchedule = {
      ...draftSchedule,
      [dayId]: updatedDaySlots,
    };
    setDraftSchedule(nextSchedule);
    onUpdateSchedule(nextSchedule);
  };

  const handleClearSchedule = () => {
    if (!isEditing) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setDraftSchedule({});
    onUpdateSchedule({});
    setConfirmClear(false);
  };

  const handleSaveAndFinishEditing = () => {
    onUpdateSchedule(draftSchedule);
    setIsEditing(false);
    setConfirmClear(false);
  };

  const handleSaveAndClose = () => {
    if (isEditing) {
      onUpdateSchedule(draftSchedule);
      setIsEditing(false);
      setConfirmClear(false);
    }
    onClose();
  };

  const totalAssignedLessons = WEEK_DAYS.reduce((sum, day) => {
    const slots = getDaySlots(day.id);
    return sum + slots.filter((val) => val && optionByValue.has(val)).length;
  }, 0);

  return (
    <div
      dir="rtl"
      onClick={handleSaveAndClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 sm:py-4 bg-gradient-to-r from-cyan-800 via-teal-800 to-blue-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shadow-inner shrink-0">
              <CalendarDays className="w-5 h-5 text-cyan-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black leading-tight">
                جدول الدروس الأسبوعي
              </h2>
              <p className="text-xs text-cyan-100 mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  {currentYear ? `السنة الدراسية: ${currentYear.yearName}` : 'السنة الدراسية الحالية'}
                </span>
                <span className="text-cyan-300/60">•</span>
                <span className="inline-flex items-center gap-1 bg-white/15 px-2 py-0.5 rounded-full text-[11px] font-bold">
                  <Clock className="w-3 h-3 text-cyan-200" />
                  {totalAssignedLessons} حصة مضافة
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isEditing && totalAssignedLessons > 0 && (
              <button
                type="button"
                onClick={handleClearSchedule}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl transition-all cursor-pointer border ${
                  confirmClear
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400 animate-pulse'
                    : 'bg-white/10 hover:bg-rose-500/80 text-white border-white/20'
                }`}
                title="مسح جميع الدروس من الجدول"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmClear ? 'تأكيد مسح الجدول؟' : 'مسح الجدول'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveAndClose}
              className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-50 space-y-4">
          {sectionOptions.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
              <h3 className="text-sm font-extrabold text-amber-950">
                لا توجد صفوف أو شعب مضافة حالياً
              </h3>
              <p className="text-xs text-amber-800 max-w-md mx-auto leading-relaxed">
                يرجى إضافة الصفوف والشعب أولاً من زر <strong>إضافة السنة الدراسية</strong> في أعلى التطبيق، وبعدها ستظهر مباشرة داخل قوائم الدروس هنا.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {WEEK_DAYS.map((day) => {
                const slots = getDaySlots(day.id);
                const filledCount = slots.filter((v) => v && optionByValue.has(v)).length;
                const isToday = day.jsDay === todayJsDay;

                return (
                  <div
                    key={day.id}
                    className={`bg-white rounded-2xl border shadow-2xs overflow-hidden flex flex-col transition-all ${
                      isToday
                        ? 'border-cyan-500 ring-2 ring-cyan-500/20'
                        : 'border-slate-200'
                    }`}
                  >
                    {/* Day Header */}
                    <div
                      className={`px-3.5 py-2.5 flex items-center justify-between border-b ${
                        isToday
                          ? 'bg-gradient-to-r from-cyan-700 to-teal-700 text-white border-cyan-600'
                          : 'bg-slate-100/90 text-slate-800 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black">{day.label}</span>
                        {isToday && (
                          <span className="text-[10px] font-extrabold bg-white/20 text-white px-2 py-0.5 rounded-full">
                            اليوم
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          isToday
                            ? 'bg-white/15 text-cyan-50'
                            : filledCount > 0
                            ? 'bg-cyan-100 text-cyan-800'
                            : 'bg-slate-200/80 text-slate-500'
                        }`}
                      >
                        {filledCount} / 6 دروس
                      </span>
                    </div>

                    {/* 6 Lesson Slots */}
                    <div className="p-2.5 sm:p-3 space-y-2 flex-1">
                      {LESSON_SLOT_ARIA_LABELS.map((lessonAriaLabel, slotIdx) => {
                        const rawValue = slots[slotIdx] || '';
                        const matchedOption = rawValue ? optionByValue.get(rawValue) : undefined;
                        const selectValue = matchedOption ? rawValue : '';

                        return (
                          <div
                            key={`${day.id}_slot_${slotIdx}`}
                            className={`flex items-center gap-2.5 px-2.5 py-1.5 min-h-[42px] rounded-xl border transition-all ${
                              matchedOption
                                ? matchedOption.theme.wrapper
                                : 'bg-slate-50/80 border-slate-200'
                            } ${isEditing && !matchedOption ? 'hover:border-cyan-400' : ''}`}
                          >
                            {/* Lesson Number Badge Only */}
                            <span
                              title={lessonAriaLabel}
                              className={`w-6 h-6 rounded-lg text-xs font-mono font-black flex items-center justify-center shrink-0 shadow-2xs ${
                                matchedOption
                                  ? matchedOption.theme.badge
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {slotIdx + 1}
                            </span>

                            {isEditing ? (
                              <>
                                {/* Edit Mode: Dropdown Select + Chevron + Clear Button */}
                                <div className="relative flex-1 min-w-0">
                                  <select
                                    aria-label={`${day.label} - ${lessonAriaLabel}`}
                                    value={selectValue}
                                    onChange={(e) =>
                                      handleSlotChange(day.id, slotIdx, e.target.value)
                                    }
                                    className={`w-full text-xs sm:text-[13px] font-extrabold py-1.5 pr-1.5 pl-6 rounded-lg appearance-none focus:outline-none focus:ring-2 focus:ring-cyan-500 transition-colors cursor-pointer bg-transparent ${
                                      matchedOption
                                        ? matchedOption.theme.select
                                        : 'text-slate-500 hover:text-slate-700 font-semibold'
                                    }`}
                                  >
                                    <option value="" className="bg-white text-slate-600 font-medium">
                                      -- اختر الصف والشعبة --
                                    </option>
                                    {sectionOptions.map((opt) => (
                                      <option
                                        key={opt.value}
                                        value={opt.value}
                                        className="bg-white text-slate-900 font-bold"
                                      >
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                  <div
                                    className={`pointer-events-none absolute inset-y-0 left-0 flex items-center pl-1.5 ${
                                      matchedOption ? 'text-slate-700/70' : 'text-slate-400'
                                    }`}
                                  >
                                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                                      <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                                    </svg>
                                  </div>
                                </div>

                                {matchedOption && (
                                  <button
                                    type="button"
                                    onClick={() => handleSlotChange(day.id, slotIdx, '')}
                                    className="p-1 rounded-lg text-slate-700/70 hover:text-rose-700 hover:bg-white/60 transition-colors shrink-0 cursor-pointer"
                                    title="تفريغ الحصة"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : (
                              /* Read-Only View Mode: Clean text only when assigned, completely empty when unassigned */
                              <div className="flex-1 min-w-0 py-1 pr-1 text-right">
                                {matchedOption ? (
                                  <span
                                    className={`block text-xs sm:text-[13px] font-extrabold leading-snug ${matchedOption.theme.select}`}
                                  >
                                    {matchedOption.label}
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {isEditing
                ? 'اختر الصف والشعبة لكل حصة، وعند الانتهاء اضغط على حفظ أو إغلاق.'
                : 'يتم حفظ ترتيب جدول الدروس تلقائياً على جهازك ومزامنته مع حسابك عند الاتصال.'}
            </span>
          </div>

          <div className="flex items-center gap-2 mr-auto">
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg">
              <BookOpen className="w-3.5 h-3.5 text-cyan-700" />
              <span>عدد الصفوف والشعب المتاحة: {sectionOptions.length}</span>
            </div>

            {isEditing ? (
              <button
                id="save_schedule_edit_btn"
                type="button"
                onClick={handleSaveAndFinishEditing}
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer active:scale-95"
              >
                <Check className="w-4 h-4" />
                <span>حفظ</span>
              </button>
            ) : (
              <button
                id="edit_weekly_schedule_btn"
                type="button"
                onClick={handleEnterEditMode}
                disabled={sectionOptions.length === 0}
                className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer active:scale-95"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>تعديل</span>
              </button>
            )}

            <button
              id="close_weekly_schedule_btn"
              type="button"
              onClick={handleSaveAndClose}
              className="bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold px-5 py-2 rounded-xl shadow-xs transition-all cursor-pointer active:scale-95"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
