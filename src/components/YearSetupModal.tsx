import React, { useEffect, useState } from 'react';
import { AcademicYear, GradeLevel, ClassSection } from '../types';
import {
  Calendar,
  Plus,
  Trash2,
  Users,
  School,
  BookOpen,
  UserCheck,
  X,
  Check,
  Pencil,
  ArrowUpDown,
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';

interface YearSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYears: AcademicYear[];
  currentYearId: string;
  onSaveYears: (years: AcademicYear[], selectedYearId: string) => void;
}

export const YearSetupModal: React.FC<YearSetupModalProps> = ({
  isOpen,
  onClose,
  academicYears,
  currentYearId,
  onSaveYears,
}) => {
  const [years, setYears] = useState<AcademicYear[]>(academicYears);
  const [activeYearId, setActiveYearId] = useState<string>(currentYearId);
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [newYearInput, setNewYearInput] = useState('');
  const [newGradeInput, setNewGradeInput] = useState('');
  const [newSectionInput, setNewSectionInput] = useState('');
  const [studentsTextInput, setStudentsTextInput] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isManualReorderMode, setIsManualReorderMode] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editingStudentNameInput, setEditingStudentNameInput] = useState<string>('');

  // State for deletion of year, grade, or section
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    type: 'year' | 'grade' | 'section';
    targetId: string;
    isConfirming: boolean;
  }>({
    isOpen: false,
    type: 'year',
    targetId: '',
    isConfirming: false,
  });

  useEffect(() => {
    if (isOpen) {
      setYears(academicYears);
      setActiveYearId(currentYearId);
    }
  }, [isOpen, academicYears, currentYearId]);

  if (!isOpen) return null;

  const currentYear = years.find((y) => y.id === activeYearId) || years[0];
  const currentGrade = currentYear?.grades.find((g) => g.id === selectedGradeId) || currentYear?.grades[0];
  const currentSection = currentGrade?.sections.find((s) => s.id === selectedSectionId) || currentGrade?.sections[0];

  // Helper to show momentary toast
  const notify = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Open delete dialog
  const openDeleteDialog = (type: 'year' | 'grade' | 'section') => {
    let initialTargetId = '';
    if (type === 'year') {
      initialTargetId = activeYearId || years[0]?.id || '';
    } else if (type === 'grade') {
      initialTargetId = selectedGradeId || currentGrade?.id || currentYear?.grades[0]?.id || '';
    } else if (type === 'section') {
      initialTargetId = selectedSectionId || currentSection?.id || currentGrade?.sections[0]?.id || '';
    }
    setDeleteModal({
      isOpen: true,
      type,
      targetId: initialTargetId,
      isConfirming: false,
    });
  };

  const closeDeleteDialog = () => {
    setDeleteModal((prev) => ({ ...prev, isOpen: false, isConfirming: false }));
  };

  // Execute deletion after explicit confirmation
  const handleConfirmDelete = () => {
    if (deleteModal.type === 'year') {
      if (years.length <= 1) {
        notify('لا يمكن حذف السنة الدراسية الوحيدة المتبقية في النظام');
        closeDeleteDialog();
        return;
      }
      const yearToDelete = years.find((y) => y.id === deleteModal.targetId);
      const remainingYears = years.filter((y) => y.id !== deleteModal.targetId);
      setYears(remainingYears);

      if (activeYearId === deleteModal.targetId) {
        const nextYear = remainingYears[0];
        setActiveYearId(nextYear.id);
        if (nextYear.grades.length > 0) {
          setSelectedGradeId(nextYear.grades[0].id);
          if (nextYear.grades[0].sections.length > 0) {
            setSelectedSectionId(nextYear.grades[0].sections[0].id);
          } else {
            setSelectedSectionId('');
          }
        } else {
          setSelectedGradeId('');
          setSelectedSectionId('');
        }
      }
      notify(`تم حذف السنة الدراسية «${yearToDelete?.yearName || ''}» بنجاح`);
    } else if (deleteModal.type === 'grade') {
      if (!currentYear) return;
      if (currentYear.grades.length <= 1) {
        notify('لا يمكن حذف الصف الوحيد المتبقي في هذه السنة');
        closeDeleteDialog();
        return;
      }
      const gradeToDelete = currentYear.grades.find((g) => g.id === deleteModal.targetId);
      const remainingGrades = currentYear.grades.filter((g) => g.id !== deleteModal.targetId);

      const updatedYears = years.map((y) =>
        y.id === currentYear.id ? { ...y, grades: remainingGrades } : y
      );
      setYears(updatedYears);

      if (selectedGradeId === deleteModal.targetId) {
        const nextGrade = remainingGrades[0];
        setSelectedGradeId(nextGrade.id);
        if (nextGrade.sections.length > 0) {
          setSelectedSectionId(nextGrade.sections[0].id);
        } else {
          setSelectedSectionId('');
        }
      }
      notify(`تم حذف صف «${gradeToDelete?.name || ''}» بنجاح`);
    } else if (deleteModal.type === 'section') {
      if (!currentYear || !currentGrade) return;
      if (currentGrade.sections.length <= 1) {
        notify('لا يمكن حذف الشعبة الوحيدة المتبقية في هذا الصف');
        closeDeleteDialog();
        return;
      }
      const sectionToDelete = currentGrade.sections.find((s) => s.id === deleteModal.targetId);
      const remainingSections = currentGrade.sections.filter((s) => s.id !== deleteModal.targetId);

      const updatedYears = years.map((y) => {
        if (y.id !== currentYear.id) return y;
        return {
          ...y,
          grades: y.grades.map((g) => {
            if (g.id !== currentGrade.id) return g;
            return { ...g, sections: remainingSections };
          }),
        };
      });
      setYears(updatedYears);

      if (selectedSectionId === deleteModal.targetId) {
        setSelectedSectionId(remainingSections[0].id);
      }
      notify(`تم حذف شعبة «${sectionToDelete?.name || ''}» بنجاح`);
    }
    closeDeleteDialog();
  };

  // Add new academic year
  const handleAddYear = () => {
    if (!newYearInput.trim()) return;
    const newYear: AcademicYear = {
      id: `year_${Date.now()}`,
      yearName: newYearInput.trim(),
      schoolName: currentYear?.schoolName || '',
      subjectName: currentYear?.subjectName || '',
      teacherName: currentYear?.teacherName || '',
      grades: [],
    };
    setYears([...years, newYear]);
    setActiveYearId(newYear.id);
    setSelectedGradeId('');
    setSelectedSectionId('');
    setNewYearInput('');
    notify('تمت إضافة السنة الدراسية بنجاح');
  };

  // Add new grade level
  const handleAddGrade = () => {
    if (!newGradeInput.trim() || !currentYear) return;
    const newGrade: GradeLevel = {
      id: `grade_${Date.now()}`,
      name: newGradeInput.trim(),
      sections: [],
    };
    const updated = years.map((y) =>
      y.id === currentYear.id ? { ...y, grades: [...y.grades, newGrade] } : y
    );
    setYears(updated);
    setSelectedGradeId(newGrade.id);
    setSelectedSectionId('');
    setNewGradeInput('');
    notify('تمت إضافة الصف بنجاح');
  };

  // Add new section
  const handleAddSection = () => {
    if (!newSectionInput.trim() || !currentGrade) return;
    const newSec: ClassSection = {
      id: `sec_${Date.now()}`,
      name: newSectionInput.trim(),
      students: [],
    };
    const updated = years.map((y) => {
      if (y.id !== currentYear.id) return y;
      return {
        ...y,
        grades: y.grades.map((g) => {
          if (g.id !== currentGrade.id) return g;
          return { ...g, sections: [...g.sections, newSec] };
        }),
      };
    });
    setYears(updated);
    setSelectedSectionId(newSec.id);
    setNewSectionInput('');
    notify('تمت إضافة الشعبة بنجاح');
  };

  // Parse and append student names from textarea using comma (، or ,) or newline
  const handleApplyStudentsFromText = () => {
    if (!currentSection || !currentGrade || !currentYear) return;
    // Split by comma (arabic '،' or english ',') or newline
    const rawNames = studentsTextInput
      .split(/[\n،,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (rawNames.length === 0) return;

    const newStudents = rawNames.map((name, idx) => ({
      id: `student_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      name,
    }));

    const updated = years.map((y) => {
      if (y.id !== currentYear.id) return y;
      return {
        ...y,
        grades: y.grades.map((g) => {
          if (g.id !== currentGrade.id) return g;
          return {
            ...g,
            sections: g.sections.map((s) => {
              if (s.id !== currentSection.id) return s;
              // Append to existing students rather than overwriting
              return { ...s, students: [...(s.students || []), ...newStudents] };
            }),
          };
        }),
      };
    });

    setYears(updated);
    setStudentsTextInput('');
    notify(`تمت إضافة ${newStudents.length} طالباً بنجاح إلى شعبة (${currentSection.name})`);
  };

  // Add single student or append
  const handleAppendStudent = (studentName: string) => {
    if (!studentName.trim() || !currentSection || !currentGrade || !currentYear) return;
    const newStudent = { id: `student_${Date.now()}`, name: studentName.trim() };
    const updated = years.map((y) => {
      if (y.id !== currentYear.id) return y;
      return {
        ...y,
        grades: y.grades.map((g) => {
          if (g.id !== currentGrade.id) return g;
          return {
            ...g,
            sections: g.sections.map((s) => {
              if (s.id !== currentSection.id) return s;
              return { ...s, students: [...s.students, newStudent] };
            }),
          };
        }),
      };
    });
    setYears(updated);
  };

  // Delete student
  const handleDeleteStudent = (studentId: string) => {
    if (!currentSection || !currentGrade || !currentYear) return;
    const updated = years.map((y) => {
      if (y.id !== currentYear.id) return y;
      return {
        ...y,
        grades: y.grades.map((g) => {
          if (g.id !== currentGrade.id) return g;
          return {
            ...g,
            sections: g.sections.map((s) => {
              if (s.id !== currentSection.id) return s;
              return { ...s, students: s.students.filter((st) => st.id !== studentId) };
            }),
          };
        }),
      };
    });
    setYears(updated);
  };

  const handleSaveStudentEdit = (studentId: string) => {
    if (!editingStudentNameInput.trim() || !currentSection || !currentGrade || !currentYear) return;
    const updatedStudents = currentSection.students.map((st) =>
      st.id === studentId ? { ...st, name: editingStudentNameInput.trim() } : st
    );
    updateCurrentSectionStudents(updatedStudents);
    setEditingStudentId(null);
    setEditingStudentNameInput('');
    notify('تم تحديث اسم الطالب بنجاح');
  };

  // Helper to update current section's students array
  const updateCurrentSectionStudents = (newStudents: { id: string; name: string }[]) => {
    if (!currentSection || !currentGrade || !currentYear) return;
    const updated = years.map((y) => {
      if (y.id !== currentYear.id) return y;
      return {
        ...y,
        grades: y.grades.map((g) => {
          if (g.id !== currentGrade.id) return g;
          return {
            ...g,
            sections: g.sections.map((s) => {
              if (s.id !== currentSection.id) return s;
              return { ...s, students: newStudents };
            }),
          };
        }),
      };
    });
    setYears(updated);
  };

  // 1- Sort alphabetically (Arabic alphabet collation)
  const handleSortAlphabetically = () => {
    if (!currentSection || currentSection.students.length <= 1) return;
    const sorted = [...currentSection.students].sort((a, b) => {
      // Normalize Arabic alef variants for clean natural sorting
      const cleanA = a.name.trim();
      const cleanB = b.name.trim();
      return cleanA.localeCompare(cleanB, 'ar', { sensitivity: 'base', numeric: true });
    });
    updateCurrentSectionStudents(sorted);
    notify('تم ترتيب أسماء الطلاب أبجدياً بنجاح');
  };

  // 2- Move student index (for drag and drop or manual position shift)
  const handleMoveStudentIndex = (fromIndex: number, toIndex: number) => {
    if (!currentSection) return;
    if (fromIndex === toIndex) return;
    const list = [...currentSection.students];
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) return;
    const [movedItem] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, movedItem);
    updateCurrentSectionStudents(list);
  };

  // Move single step up or down
  const handleStepMove = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    handleMoveStudentIndex(index, targetIndex);
  };

  // Save all changes and close
  const handleFinalSave = () => {
    onSaveYears(years, activeYearId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto font-gradebook-text">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-700 to-indigo-800 text-white px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="p-2 bg-white/10 rounded-lg shrink-0">
              <Calendar className="w-5 h-5 sm:w-6 sm:h-6 text-blue-200" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-bold tracking-tight truncate">إعداد السنة الدراسية والصفوف والطلاب</h2>
              <p className="text-blue-100 text-[11px] sm:text-xs truncate">إدارة السنوات الدراسية، الصفوف، الشعب، وقوائم أسماء الطلاب</p>
            </div>
          </div>
          <button
            id="close_year_modal_btn"
            onClick={onClose}
            className="p-1.5 text-blue-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-3.5 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6 flex-1 text-slate-800">
          {/* General School & Teacher Info */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
              <School className="w-4 h-4 text-blue-600" />
              بيانات المدرسة والمادة
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">اسم المدرسة</label>
                <input
                  id="school_name_input"
                  type="text"
                  disabled={!currentYear}
                  value={currentYear?.schoolName || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setYears(years.map((y) => (y.id === currentYear?.id ? { ...y, schoolName: val } : y)));
                  }}
                  placeholder={currentYear ? 'مثال: ثانوية المتميزين' : 'أضف سنة دراسية أولاً'}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">اسم المادة الدراسية</label>
                <input
                  id="subject_name_input"
                  type="text"
                  disabled={!currentYear}
                  value={currentYear?.subjectName || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setYears(years.map((y) => (y.id === currentYear?.id ? { ...y, subjectName: val } : y)));
                  }}
                  placeholder={currentYear ? 'مثال: اللغة الإنكليزية' : 'أضف سنة دراسية أولاً'}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">مدرس / معلم المادة (يظهر كما تكتبه)</label>
                <input
                  id="teacher_name_input"
                  type="text"
                  disabled={!currentYear}
                  value={currentYear?.teacherName || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setYears(years.map((y) => (y.id === currentYear?.id ? { ...y, teacherName: val } : y)));
                  }}
                  placeholder={currentYear ? 'مثال: مدرس المادة: أ. علي الجنابي أو معلم المادة: ...' : 'أضف سنة دراسية أولاً'}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Academic Years Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <label className="text-sm font-bold text-slate-700 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  السنوات الدراسية:
                </label>
                <button
                  type="button"
                  id="open_delete_year_modal_btn"
                  disabled={years.length === 0}
                  onClick={() => openDeleteDialog('year')}
                  className="inline-flex items-center justify-center p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 bg-rose-50 border border-rose-200 rounded-lg transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                  title="حذف سنة دراسية..."
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="new_year_name_input"
                  type="text"
                  value={newYearInput}
                  onChange={(e) => setNewYearInput(e.target.value)}
                  placeholder="مثال: 2026 - 2027"
                  className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                />
                <button
                  id="add_year_confirm_btn"
                  onClick={handleAddYear}
                  title="إضافة سنة"
                  aria-label="إضافة سنة"
                  className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer flex items-center justify-center shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {years.length === 0 ? (
                <span className="text-xs text-slate-400">لا توجد سنوات دراسية بعد. أضف السنة الدراسية من الأعلى للبدء.</span>
              ) : (
                years.map((yr) => (
                  <button
                    key={yr.id}
                    id={`select_year_${yr.id}`}
                    onClick={() => {
                      setActiveYearId(yr.id);
                      if (yr.grades.length > 0) {
                        setSelectedGradeId(yr.grades[0].id);
                        if (yr.grades[0].sections.length > 0) {
                          setSelectedSectionId(yr.grades[0].sections[0].id);
                        } else {
                          setSelectedSectionId('');
                        }
                      } else {
                        setSelectedGradeId('');
                        setSelectedSectionId('');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                      activeYearId === yr.id
                        ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {yr.yearName}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Grades and Sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Grades Box */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-blue-600" />
                    الصفوف التابعة للسنة:
                  </span>
                  <button
                    type="button"
                    id="open_delete_grade_modal_btn"
                    disabled={!currentYear?.grades.length}
                    onClick={() => openDeleteDialog('grade')}
                    className="inline-flex items-center justify-center p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 bg-rose-50 border border-rose-200 rounded-md transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="حذف صف..."
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    id="new_grade_input"
                    type="text"
                    disabled={!currentYear}
                    value={newGradeInput}
                    onChange={(e) => setNewGradeInput(e.target.value)}
                    placeholder="مثال: الرابع العلمي"
                    className="text-xs px-2 py-1 border border-slate-300 rounded-lg w-28 bg-white disabled:bg-slate-100"
                  />
                  <button
                    id="add_grade_btn"
                    disabled={!currentYear}
                    onClick={handleAddGrade}
                    className="p-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="إضافة صف"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!currentYear ? (
                  <span className="text-xs text-slate-400">أضف سنة دراسية أولاً</span>
                ) : currentYear.grades.length === 0 ? (
                  <span className="text-xs text-slate-400">لا توجد صفوف بعد، أضف صفاً من الأعلى</span>
                ) : (
                  currentYear.grades.map((gr) => (
                    <button
                      key={gr.id}
                      id={`grade_btn_${gr.id}`}
                      onClick={() => {
                        setSelectedGradeId(gr.id);
                        if (gr.sections.length > 0) {
                          setSelectedSectionId(gr.sections[0].id);
                        } else {
                          setSelectedSectionId('');
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                        currentGrade?.id === gr.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {gr.name}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Sections Box */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-600" />
                    {currentGrade ? `الشعب التابعة لصف (${currentGrade.name}):` : 'الشعب:'}
                  </span>
                  <button
                    type="button"
                    id="open_delete_section_modal_btn"
                    disabled={!currentGrade?.sections.length}
                    onClick={() => openDeleteDialog('section')}
                    className="inline-flex items-center justify-center p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-100/80 bg-rose-50 border border-rose-200 rounded-md transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="حذف شعبة..."
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    id="new_section_input"
                    type="text"
                    disabled={!currentGrade}
                    value={newSectionInput}
                    onChange={(e) => setNewSectionInput(e.target.value)}
                    placeholder="شعبة أ"
                    className="text-xs px-2 py-1 border border-slate-300 rounded-lg w-24 bg-white disabled:bg-slate-100"
                  />
                  <button
                    id="add_section_btn"
                    disabled={!currentGrade}
                    onClick={handleAddSection}
                    className="p-1 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="إضافة شعبة"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!currentGrade ? (
                  <span className="text-xs text-slate-400">أضف صفاً أولاً</span>
                ) : currentGrade.sections.length === 0 ? (
                  <span className="text-xs text-slate-400">لا توجد شعب بعد، أضف شعبة من الأعلى</span>
                ) : (
                  currentGrade.sections.map((sec) => (
                    <button
                      key={sec.id}
                      id={`section_btn_${sec.id}`}
                      onClick={() => setSelectedSectionId(sec.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                        currentSection?.id === sec.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      شعبة {sec.name} ({sec.students.length} طالب)
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Students List & Bulk Add */}
          {currentSection && (
            <div className="border border-slate-200 rounded-xl p-5 bg-white shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-blue-600" />
                  <h4 className="font-bold text-sm text-slate-800">
                    أسماء الطلاب - صف {currentGrade?.name} / شعبة {currentSection.name}
                  </h4>
                  <span className="bg-blue-100 text-blue-800 text-xs px-2.5 py-0.5 rounded-full font-bold">
                    {currentSection.students.length} طالب
                  </span>
                </div>
              </div>

              {/* Textarea for bulk students addition as requested */}
              <div className="mb-5 bg-blue-50/50 border border-blue-100 rounded-xl p-4">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  إضافة أسماء الطلاب من خلال مربع نص (افصل بين الأسماء بفاصلة أو سطر جديد):
                </label>
                <p className="text-[11px] text-slate-500 mb-2">
                  يمكنك نسخ قائمة أسماء الطلاب ولصقها هنا مباشرة، وفصلها بالفاصلة العربية (،) أو الإنجليزية (,) أو سطر جديد، وسيتم إضافتها إلى قائمة الأسماء المسجلة مسبقاً دون حذفها.
                </p>
                <textarea
                  id="students_bulk_textarea"
                  rows={4}
                  value={studentsTextInput}
                  onChange={(e) => setStudentsTextInput(e.target.value)}
                  placeholder="أحمد علي حسن، حسين محمد عبد الرضا، علي مهدي صالح، كرار حيدر..."
                  className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white leading-relaxed"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    id="apply_bulk_students_btn"
                    disabled={!studentsTextInput.trim()}
                    onClick={handleApplyStudentsFromText}
                    className="flex items-center gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer shadow-xs"
                  >
                    <Check className="w-4 h-4" />
                    إضافة وحفظ أسماء الطلاب لهذه الشعبة
                  </button>
                </div>
              </div>

              {/* Current Students Table/List */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-100 px-3 sm:px-4 py-2 text-xs font-bold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span>الطلاب المسجلون حالياً ({currentSection.students.length}):</span>
                  </div>

                  {/* The 2 requested buttons: الترتيب ابجديا and الترتيب يدويا */}
                  <div className="flex items-center gap-1.5">
                    {/* Button 1: الترتيب ابجدياً */}
                    <button
                      type="button"
                      id="sort_alphabetical_btn"
                      onClick={handleSortAlphabetically}
                      disabled={currentSection.students.length <= 1}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-[11px] font-bold shadow-2xs transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      title="ترتيب أسماء الطلاب حسب الأبجدية العربية (أ، ب، ت...)"
                    >
                      <ArrowUpDown className="w-3 h-3 text-blue-600" />
                      <span>الترتيب ابجدياً</span>
                    </button>

                    {/* Button 2: الترتيب يدوياً */}
                    <button
                      type="button"
                      id="sort_manually_btn"
                      onClick={() => setIsManualReorderMode(!isManualReorderMode)}
                      disabled={currentSection.students.length <= 1}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        isManualReorderMode
                          ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs ring-1 ring-indigo-400'
                          : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300 shadow-2xs'
                      }`}
                      title="تفعيل الترتيب اليدوي للأسماء باستخدام أزرار الأسهم ⬆️ ⬇️"
                    >
                      <ArrowDownUp className={`w-3 h-3 ${isManualReorderMode ? 'text-white' : 'text-indigo-600'}`} />
                      <span>الترتيب يدوياً</span>
                      {isManualReorderMode && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse"></span>}
                    </button>
                  </div>
                </div>

                <div className="max-h-72 sm:max-h-64 overflow-y-auto divide-y divide-slate-200/80">
                  {currentSection.students.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">لا يوجد طلاب بعد في هذه الشعبة. أضف أسماء عبر مربع النص أعلاه.</div>
                  ) : (
                    currentSection.students.map((st, idx) => {
                      const isEditing = editingStudentId === st.id;
                      return (
                        <div
                          key={st.id}
                          className={`px-3 sm:px-4 py-2 text-xs transition-colors select-none ${
                            isEditing
                              ? 'flex flex-col gap-2 bg-emerald-50/40 py-2.5'
                              : 'flex items-center justify-between hover:bg-slate-50 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                            {/* Sequence number */}
                            <span className="text-slate-500 font-mono font-bold w-6 text-center text-xs shrink-0">
                              {idx + 1}
                            </span>

                            {/* Student name or Edit input */}
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingStudentNameInput}
                                onChange={(e) => setEditingStudentNameInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveStudentEdit(st.id);
                                  if (e.key === 'Escape') setEditingStudentId(null);
                                }}
                                autoFocus
                                className="w-full min-w-0 text-xs px-2.5 py-2 sm:py-1.5 border border-emerald-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white flex-1 font-semibold text-slate-800"
                              />
                            ) : (
                              <span className="font-semibold text-slate-800 truncate">{st.name}</span>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="flex items-center justify-end gap-2 pr-8">
                              <button
                                type="button"
                                onClick={() => handleSaveStudentEdit(st.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-bold text-[11px] transition-colors cursor-pointer shadow-2xs"
                                title="حفظ التعديل"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>حفظ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStudentId(null)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 font-bold text-[11px] transition-colors cursor-pointer"
                                title="إلغاء"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>إلغاء</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0 mr-2">
                              {/* Up / Down arrows ONLY - clean, distinct, responsive */}
                              {isManualReorderMode && (
                                <div className="flex items-center gap-1 bg-slate-100/90 rounded-lg p-1 border border-slate-200/80 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => handleStepMove(idx, 'up')}
                                    disabled={idx === 0}
                                    className="flex items-center gap-0.5 px-1.5 py-1 text-slate-700 hover:text-indigo-700 hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed rounded text-[11px] font-bold transition-all active:scale-95 cursor-pointer"
                                    title="تحريك الاسم لأعلى ⬆️"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5 text-indigo-600" />
                                  </button>
                                  <div className="w-[1px] h-3.5 bg-slate-300"></div>
                                  <button
                                    type="button"
                                    onClick={() => handleStepMove(idx, 'down')}
                                    disabled={idx === currentSection.students.length - 1}
                                    className="flex items-center gap-0.5 px-1.5 py-1 text-slate-700 hover:text-indigo-700 hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed rounded text-[11px] font-bold transition-all active:scale-95 cursor-pointer"
                                    title="تحريك الاسم لأسفل ⬇️"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
                                  </button>
                                </div>
                              )}

                              {/* Green Edit Pencil Button next to Trash Can */}
                              <button
                                type="button"
                                id={`edit_student_${st.id}`}
                                onClick={() => {
                                  setEditingStudentId(st.id);
                                  setEditingStudentNameInput(st.name);
                                }}
                                className="text-emerald-600 hover:text-emerald-700 p-1.5 transition-colors cursor-pointer rounded hover:bg-emerald-50"
                                title="تعديل اسم الطالب"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              <button
                                id={`delete_student_${st.id}`}
                                onClick={() => handleDeleteStudent(st.id)}
                                className="text-slate-400 hover:text-red-600 p-1.5 transition-colors cursor-pointer rounded hover:bg-red-50"
                                title="حذف الطالب"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            {toastMessage && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-3 py-1.5 rounded-lg inline-block animate-fade-in">
                ✓ {toastMessage}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 mr-auto">
            <button
              id="cancel_year_setup_btn"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              إلغاء
            </button>
            <button
              id="save_year_setup_btn"
              onClick={handleFinalSave}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-all cursor-pointer"
            >
              <Check className="w-4 h-4" />
              حفظ وتطبيق الإعدادات
            </button>
          </div>
        </div>
      </div>

      {/* Delete Selection & Confirmation Sub-Modal */}
      {deleteModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 animate-fade-in">
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-rose-600 to-red-700 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-white/20 rounded-lg">
                  <Trash2 className="w-4 h-4 text-white" />
                </div>
                <h3 className="font-bold text-sm">
                  {deleteModal.type === 'year' && 'حذف سنة دراسية'}
                  {deleteModal.type === 'grade' && 'حذف صف دراسي'}
                  {deleteModal.type === 'section' && 'حذف شعبة'}
                </h3>
              </div>
              <button
                type="button"
                id="close_delete_modal_btn"
                onClick={closeDeleteDialog}
                className="p-1 text-white/80 hover:text-white hover:bg-white/20 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5">
              {!deleteModal.isConfirming ? (
                /* Step 1: Selection */
                <div>
                  <p className="text-xs font-bold text-slate-700 mb-3">
                    {deleteModal.type === 'year' && 'حدد السنة الدراسية المراد حذفها:'}
                    {deleteModal.type === 'grade' && `حدد الصف المراد حذفه من (${currentYear?.yearName}):`}
                    {deleteModal.type === 'section' && `حدد الشعبة المراد حذفها من صف (${currentGrade?.name}):`}
                  </p>

                  {/* List of items */}
                  <div className="max-h-56 overflow-y-auto space-y-2 mb-4 pr-0.5">
                    {deleteModal.type === 'year' &&
                      years.map((y) => {
                        const isSelected = deleteModal.targetId === y.id;
                        const gradesCount = y.grades.length;
                        const sectionsCount = y.grades.reduce((acc, g) => acc + g.sections.length, 0);
                        const studentsCount = y.grades.reduce(
                          (acc, g) => acc + g.sections.reduce((sAcc, s) => sAcc + s.students.length, 0),
                          0
                        );
                        return (
                          <div
                            key={y.id}
                            onClick={() => setDeleteModal((prev) => ({ ...prev, targetId: y.id }))}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                              isSelected
                                ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-400'
                                : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                id={`radio_year_${y.id}`}
                                name="selected_year_to_delete"
                                checked={isSelected}
                                onChange={() => setDeleteModal((prev) => ({ ...prev, targetId: y.id }))}
                                className="w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer accent-rose-600"
                              />
                              <div>
                                <div className="font-bold text-slate-800 text-xs">{y.yearName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {gradesCount} صفوف • {sectionsCount} شعب • {studentsCount} طالب
                                </div>
                              </div>
                            </div>
                            {activeYearId === y.id && (
                              <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold shrink-0">
                                الحالية
                              </span>
                            )}
                          </div>
                        );
                      })}

                    {deleteModal.type === 'grade' &&
                      currentYear?.grades.map((g) => {
                        const isSelected = deleteModal.targetId === g.id;
                        const sectionsCount = g.sections.length;
                        const studentsCount = g.sections.reduce((acc, s) => acc + s.students.length, 0);
                        return (
                          <div
                            key={g.id}
                            onClick={() => setDeleteModal((prev) => ({ ...prev, targetId: g.id }))}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                              isSelected
                                ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-400'
                                : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                id={`radio_grade_${g.id}`}
                                name="selected_grade_to_delete"
                                checked={isSelected}
                                onChange={() => setDeleteModal((prev) => ({ ...prev, targetId: g.id }))}
                                className="w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer accent-rose-600"
                              />
                              <div>
                                <div className="font-bold text-slate-800 text-xs">{g.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {sectionsCount} شعب • {studentsCount} طالب
                                </div>
                              </div>
                            </div>
                            {selectedGradeId === g.id && (
                              <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold shrink-0">
                                الصف الحالي
                              </span>
                            )}
                          </div>
                        );
                      })}

                    {deleteModal.type === 'section' &&
                      currentGrade?.sections.map((s) => {
                        const isSelected = deleteModal.targetId === s.id;
                        return (
                          <div
                            key={s.id}
                            onClick={() => setDeleteModal((prev) => ({ ...prev, targetId: s.id }))}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                              isSelected
                                ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-400'
                                : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                id={`radio_section_${s.id}`}
                                name="selected_section_to_delete"
                                checked={isSelected}
                                onChange={() => setDeleteModal((prev) => ({ ...prev, targetId: s.id }))}
                                className="w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer accent-rose-600"
                              />
                              <div>
                                <div className="font-bold text-slate-800 text-xs">شعبة {s.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {s.students.length} طالب مسجل
                                </div>
                              </div>
                            </div>
                            {selectedSectionId === s.id && (
                              <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-bold shrink-0">
                                الشعبة الحالية
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>

                  {/* Safety Warnings if only 1 item remains */}
                  {deleteModal.type === 'year' && years.length <= 1 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex items-start gap-2 mb-4">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>لا يمكن حذف السنة الدراسية الوحيدة في النظام. يجب توفر سنة دراسية واحدة على الأقل.</span>
                    </div>
                  )}

                  {deleteModal.type === 'grade' && (currentYear?.grades.length || 0) <= 1 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex items-start gap-2 mb-4">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>لا يمكن حذف الصف الوحيد المتبقي في هذه السنة الدراسية. يمكنك إضافة صف جديد أولاً ثم حذف هذا الصف.</span>
                    </div>
                  )}

                  {deleteModal.type === 'section' && (currentGrade?.sections.length || 0) <= 1 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex items-start gap-2 mb-4">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>لا يمكن حذف الشعبة الوحيدة المتبقية في هذا الصف. يمكنك إضافة شعبة جديدة أولاً ثم حذف هذه الشعبة.</span>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      id="cancel_delete_select_btn"
                      onClick={closeDeleteDialog}
                      className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      id="proceed_to_confirm_delete_btn"
                      disabled={
                        !deleteModal.targetId ||
                        (deleteModal.type === 'year' && years.length <= 1) ||
                        (deleteModal.type === 'grade' && (currentYear?.grades.length || 0) <= 1) ||
                        (deleteModal.type === 'section' && (currentGrade?.sections.length || 0) <= 1)
                      }
                      onClick={() => setDeleteModal((prev) => ({ ...prev, isConfirming: true }))}
                      className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-xs transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      متابعة الحذف
                    </button>
                  </div>
                </div>
              ) : (
                /* Step 2: Explicit Confirmation */
                <div className="text-center py-2 animate-fade-in">
                  <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold text-slate-800 mb-1.5">
                    تأكيد الحذف النهائي
                  </h4>
                  <div className="text-xs text-slate-600 leading-relaxed mb-4 px-2">
                    {deleteModal.type === 'year' && (
                      <>
                        هل أنت متأكد من رغبتك في حذف السنة الدراسية{' '}
                        <span className="font-bold text-rose-700">
                          «{years.find((y) => y.id === deleteModal.targetId)?.yearName}»
                        </span>
                        ؟
                        <br />
                        <span className="text-rose-600 font-semibold block mt-1">
                          تحذير: سيتم حذف كافة الصفوف والشعب وقوائم الطلاب وسجلات الدرجات في هذه السنة ولا يمكن استرجاعها!
                        </span>
                      </>
                    )}
                    {deleteModal.type === 'grade' && (
                      <>
                        هل أنت متأكد من رغبتك في حذف صف{' '}
                        <span className="font-bold text-rose-700">
                          «{currentYear?.grades.find((g) => g.id === deleteModal.targetId)?.name}»
                        </span>
                        ؟
                        <br />
                        <span className="text-rose-600 font-semibold block mt-1">
                          تحذير: سيتم حذف جميع الشعب والطلاب المسجلين ودرجاتهم التابعة لهذا الصف نهائياً!
                        </span>
                      </>
                    )}
                    {deleteModal.type === 'section' && (
                      <>
                        هل أنت متأكد من رغبتك في حذف شعبة{' '}
                        <span className="font-bold text-rose-700">
                          «{currentGrade?.sections.find((s) => s.id === deleteModal.targetId)?.name}»
                        </span>
                        ؟
                        <br />
                        <span className="text-rose-600 font-semibold block mt-1">
                          تحذير: سيتم حذف جميع الطلاب وسجلات درجاتهم في هذه الشعبة نهائياً!
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      id="abort_delete_btn"
                      onClick={() => setDeleteModal((prev) => ({ ...prev, isConfirming: false }))}
                      className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      تراجع
                    </button>
                    <button
                      type="button"
                      id="execute_confirm_delete_btn"
                      onClick={handleConfirmDelete}
                      className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm transition-all cursor-pointer active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                      نعم، تأكيد الحذف نهائياً
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
