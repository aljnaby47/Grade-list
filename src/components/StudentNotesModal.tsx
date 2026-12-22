import React, { useState, useMemo } from 'react';
import {
  Student,
  StudentNote,
  AcademicYear,
  GradeLevel,
  ClassSection,
} from '../types';
import {
  Paperclip,
  PenLine,
  History,
  Trash2,
  X,
  Check,
  Search,
  AlertTriangle,
  Calendar,
  User,
  MessageSquare,
} from 'lucide-react';

interface StudentNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  students: Student[];
  notes: StudentNote[];
  onSaveNote: (note: {
    yearId: string;
    gradeId: string;
    sectionId: string;
    studentId: string;
    studentName: string;
    noteText: string;
  }) => void;
  onDeleteNote: (noteId: string) => void;
  initialStudentId?: string;
}

export const StudentNotesModal: React.FC<StudentNotesModalProps> = ({
  isOpen,
  onClose,
  currentYear,
  currentGrade,
  currentSection,
  students,
  notes,
  onSaveNote,
  onDeleteNote,
  initialStudentId,
}) => {
  // Tabs: 'new' = ملاحظة, 'history' = السابقة
  const [activeTab, setActiveTab] = useState<'new' | 'history'>('new');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudentId || students[0]?.id || ''
  );
  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [noteText, setNoteText] = useState('');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // State for confirming note deletion
  const [noteToDelete, setNoteToDelete] = useState<StudentNote | null>(null);

  // Filter notes belonging to this section
  const sectionNotes = useMemo(() => {
    return notes.filter(
      (n) =>
        n.yearId === currentYear.id &&
        n.gradeId === currentGrade.id &&
        n.sectionId === currentSection.id
    );
  }, [notes, currentYear.id, currentGrade.id, currentSection.id]);

  // Map of studentId -> count of notes in this section
  const studentNoteCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const n of sectionNotes) {
      map[n.studentId] = (map[n.studentId] || 0) + 1;
    }
    return map;
  }, [sectionNotes]);

  // Filtered students for student picker in tab 1
  const filteredStudents = useMemo(() => {
    if (!studentSearchTerm.trim()) return students;
    return students.filter((s) =>
      s.name.toLowerCase().includes(studentSearchTerm.trim().toLowerCase())
    );
  }, [students, studentSearchTerm]);

  // Filtered notes for history tab
  const filteredHistoryNotes = useMemo(() => {
    if (!historySearchTerm.trim()) return sectionNotes;
    const q = historySearchTerm.trim().toLowerCase();
    return sectionNotes.filter(
      (n) =>
        n.studentName.toLowerCase().includes(q) ||
        n.noteText.toLowerCase().includes(q)
    );
  }, [sectionNotes, historySearchTerm]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId);

  // Helper for notification toast
  const notify = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Handle saving new note
  const handleSave = () => {
    if (!selectedStudent || !noteText.trim()) return;

    onSaveNote({
      yearId: currentYear.id,
      gradeId: currentGrade.id,
      sectionId: currentSection.id,
      studentId: selectedStudent.id,
      studentName: selectedStudent.name,
      noteText: noteText.trim(),
    });

    setNoteText('');
    notify(`تم حفظ الملاحظة بنجاح للطالب «${selectedStudent.name}» ✓`);
  };

  // Format date nicely
  const formatDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('ar-IQ', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoStr;
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-red-600 to-rose-700 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl shadow-xs">
              <Paperclip className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">ملاحظات طلاب الشعبة</h2>
              <p className="text-red-100 text-[11px]">
                سنة {currentYear.yearName} • {currentGrade.name} • شعبة ({currentSection.name})
              </p>
            </div>
          </div>
          <button
            id="close_student_notes_modal_btn"
            onClick={onClose}
            className="p-1.5 text-red-100 hover:text-white hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Top 2 Tabs */}
        <div className="bg-slate-100 p-1.5 border-b border-slate-200 flex items-center gap-1 shrink-0">
          <button
            type="button"
            id="tab_new_note_btn"
            onClick={() => setActiveTab('new')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeTab === 'new'
                ? 'bg-white text-red-700 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <PenLine className="w-3.5 h-3.5 text-red-600" />
            ملاحظة
          </button>

          <button
            type="button"
            id="tab_history_notes_btn"
            onClick={() => setActiveTab('history')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer relative ${
              activeTab === 'history'
                ? 'bg-white text-red-700 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <History className="w-3.5 h-3.5 text-red-600" />
            السابقة
            {sectionNotes.length > 0 && (
              <span className="bg-red-600 text-white text-[10px] font-mono font-bold px-2 py-0.2 rounded-full mr-1">
                {sectionNotes.length}
              </span>
            )}
          </button>
        </div>

        {/* Toast alert banner */}
        {toastMessage && (
          <div className="bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-bold px-4 py-2 flex items-center gap-1.5 animate-fade-in shrink-0">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Tab 1: New Note (ملاحظة) */}
        {activeTab === 'new' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-slate-800">
            {/* Student Picker Card */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-red-600" />
                  اختر الطالب لكتابة ملاحظة عليه:
                </label>

                {/* Filter student */}
                <div className="relative">
                  <Search className="w-3 h-3 absolute right-2.5 top-2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={studentSearchTerm}
                    onChange={(e) => setStudentSearchTerm(e.target.value)}
                    placeholder="تصفية الأسماء..."
                    className="text-xs pr-7 pl-6 py-1 border border-slate-300 rounded-lg bg-white w-full sm:w-44 focus:outline-none focus:ring-1 focus:ring-red-500"
                  />
                  {studentSearchTerm && (
                    <button
                      onClick={() => setStudentSearchTerm('')}
                      className="absolute left-1.5 top-1 text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Students clickable chips */}
              <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-1 bg-white border border-slate-200 rounded-lg">
                {filteredStudents.length === 0 ? (
                  <p className="text-xs text-slate-400 p-2 text-center w-full">لا يوجد طالب بهذا الاسم</p>
                ) : (
                  filteredStudents.map((st) => {
                    const isSelected = st.id === selectedStudentId;
                    const hasNote = (studentNoteCounts[st.id] || 0) > 0;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        id={`select_student_note_${st.id}`}
                        onClick={() => setSelectedStudentId(st.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all border cursor-pointer ${
                          isSelected
                            ? 'bg-red-600 text-white border-red-600 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <span>{st.name}</span>
                        {hasNote && (
                          <span
                            className={`font-black text-xs select-none ${
                              isSelected ? 'text-yellow-200' : 'text-red-600'
                            }`}
                            title={`توجد ${studentNoteCounts[st.id]} ملاحظة مسجلة على هذا الطالب`}
                          >
                            *
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {selectedStudent && (
                <div className="mt-2 text-xs flex items-center justify-between text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                  <span className="font-semibold flex items-center gap-1">
                    الطالب المحدد:
                    <span className="text-red-700 font-bold">{selectedStudent.name}</span>
                    {(studentNoteCounts[selectedStudent.id] || 0) > 0 && (
                      <span className="text-red-600 font-black text-sm">*</span>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {(studentNoteCounts[selectedStudent.id] || 0) > 0
                      ? `الملاحظات السابقة: ${studentNoteCounts[selectedStudent.id]}`
                      : 'لا توجد ملاحظات سابقة'}
                  </span>
                </div>
              )}
            </div>

            {/* Note text input */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-red-600" />
                نص الملاحظة:
              </label>
              <textarea
                id="student_note_textarea"
                rows={4}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="اكتب الملاحظة هنا (مثال: يحتاج إلى متابعة منزلية، متميز في الواجبات، غياب متكرر، لا يحضر الدفتر...)"
                className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-slate-800 leading-relaxed shadow-2xs"
              />
            </div>

            {/* Footer action */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-500">
                * عند حفظ الملاحظة، ستظهر علامة (*) باللون الأحمر بجانب اسم الطالب في الجدول للتذكير.
              </span>
              <button
                type="button"
                id="save_student_note_btn"
                disabled={!selectedStudent || !noteText.trim()}
                onClick={handleSave}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                حفظ الملاحظة
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: History (السابقة) */}
        {activeTab === 'history' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1 text-slate-800">
            {/* Search within notes */}
            {sectionNotes.length > 0 && (
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 absolute right-3 top-2.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={historySearchTerm}
                  onChange={(e) => setHistorySearchTerm(e.target.value)}
                  placeholder="بحث في الملاحظات السابقة باسم الطالب أو نص الملاحظة..."
                  className="w-full pr-8 pl-8 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-50 focus:bg-white transition-colors"
                />
                {historySearchTerm && (
                  <button
                    onClick={() => setHistorySearchTerm('')}
                    className="absolute left-2.5 top-2 text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* List of notes */}
            {sectionNotes.length === 0 ? (
              <div className="py-12 px-4 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/60">
                <div className="w-12 h-12 bg-red-100 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-slate-700 mb-1">لا توجد ملاحظات مسجلة</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
                  لم يتم تدوين أي ملاحظة لطلاب شعبة ({currentSection.name}) حتى الآن.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('new')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-all cursor-pointer shadow-xs"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  تدوين أول ملاحظة الآن
                </button>
              </div>
            ) : filteredHistoryNotes.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">
                لا توجد نتائج مطابقة لبحثك في الملاحظات السابقة.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredHistoryNotes.map((note) => (
                  <div
                    key={note.id}
                    className="relative border border-slate-200 hover:border-slate-300 bg-white rounded-xl p-3.5 shadow-2xs transition-all group"
                  >
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-red-50 border border-red-200 text-red-600 font-bold text-xs flex items-center justify-center shrink-0">
                          {note.studentName.charAt(0)}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-800 flex items-center gap-1">
                            <span>{note.studentName}</span>
                            <span className="text-red-600 font-black text-xs">*</span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{formatDate(note.createdAt)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Small 🗑️ trash icon in top corner */}
                      <button
                        type="button"
                        id={`delete_note_btn_${note.id}`}
                        onClick={() => setNoteToDelete(note)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200 transition-colors cursor-pointer shadow-2xs"
                        title="حذف هذه الملاحظة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Note Content */}
                    <div className="bg-slate-50 border border-slate-100 rounded-lg p-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {note.noteText}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500">
            إجمالي الملاحظات في الشعبة: <strong className="text-slate-800">{sectionNotes.length}</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>

        {/* Sub-Dialog: Confirmation for Note Deletion */}
        {noteToDelete && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-fade-in">
            <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden p-5 text-center">
              <div className="w-12 h-12 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <h4 className="text-sm font-bold text-slate-800 mb-1.5">
                تأكيد حذف الملاحظة
              </h4>

              <p className="text-xs text-slate-600 mb-4 leading-relaxed">
                هل أنت متأكد من رغبتك في حذف هذه الملاحظة الخاصة بالطالب{' '}
                <span className="font-bold text-red-700">«{noteToDelete.studentName}»</span>؟
                <br />
                <span className="text-slate-400 text-[11px] block mt-1">
                  (في حال لم تكن هناك ملاحظات أخرى مسجلة لهذا الطالب، ستُحذف علامة * من اسمه تلقائياً)
                </span>
              </p>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  id="cancel_delete_note_btn"
                  onClick={() => setNoteToDelete(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  id="confirm_delete_note_btn"
                  onClick={() => {
                    const deletedId = noteToDelete.id;
                    const stName = noteToDelete.studentName;
                    onDeleteNote(deletedId);
                    setNoteToDelete(null);
                    notify(`تم حذف الملاحظة للطالب «${stName}» بنجاح`);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg shadow-sm transition-all cursor-pointer active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  نعم، تأكيد الحذف
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
