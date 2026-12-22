import React, { useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  AcademicYear,
  GradebookStructure,
  AllGradesStore,
  StudentNote,
  WeeklyScheduleStore,
  ExamPaper,
} from '../types';

interface SecurityBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYears: AcademicYear[];
  structure: GradebookStructure;
  sectionStructures?: Record<string, GradebookStructure>;
  allScores: AllGradesStore;
  studentNotes?: StudentNote[];
  weeklySchedule?: WeeklyScheduleStore;
  examPapers?: ExamPaper[];
  onRestoreBackup: (data: {
    academicYears: AcademicYear[];
    structure: GradebookStructure;
    sectionStructures?: Record<string, GradebookStructure>;
    allScores: AllGradesStore;
    studentNotes?: StudentNote[];
    weeklySchedule?: WeeklyScheduleStore;
    examPapers?: ExamPaper[];
  }) => void;
}

export const SecurityBackupModal: React.FC<SecurityBackupModalProps> = ({
  isOpen,
  onClose,
  academicYears,
  structure,
  sectionStructures,
  allScores,
  studentNotes,
  weeklySchedule,
  examPapers,
  onRestoreBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  if (!isOpen) return null;

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification(null);
    }, 4000);
  };

  // 1. Download Backup as JSON
  const handleDownloadBackup = () => {
    try {
      const backupData = {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        appName: 'سجل المدرس الإلكتروني',
        academicYears,
        structure,
        sectionStructures: sectionStructures || {},
        allScores,
        studentNotes: studentNotes || [],
        weeklySchedule: weeklySchedule || {},
        examPapers: examPapers || [],
      };

      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      link.href = url;
      link.download = `سجل_المدرس_نسخة_احتياطية_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast('تم تحميل النسخة الاحتياطية بنجاح على جهازك.');
    } catch (err) {
      console.error(err);
      showToast('حدث خطأ أثناء تنزيل النسخة الاحتياطية.', 'error');
    }
  };

  // 2. Trigger File Input for Restore
  const handleTriggerUpload = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  // 3. Handle File Upload and Restore
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);

        // Basic validation of backup structure
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          !Array.isArray(parsed.academicYears) ||
          !parsed.structure ||
          !parsed.allScores
        ) {
          throw new Error('تنسيق ملف النسخة الاحتياطية غير صالح.');
        }

        onRestoreBackup({
          academicYears: parsed.academicYears,
          structure: parsed.structure,
          sectionStructures: parsed.sectionStructures && typeof parsed.sectionStructures === 'object' ? parsed.sectionStructures : {},
          allScores: parsed.allScores,
          studentNotes: Array.isArray(parsed.studentNotes) ? parsed.studentNotes : [],
          weeklySchedule:
            parsed.weeklySchedule && typeof parsed.weeklySchedule === 'object'
              ? parsed.weeklySchedule
              : undefined,
          examPapers: Array.isArray(parsed.examPapers) ? parsed.examPapers : undefined,
        });

        showToast('تمت استعادة السجلات والبيانات بنجاح!');
      } catch (err: unknown) {
        console.error(err);
        const errorMsg =
          err instanceof Error
            ? err.message
            : 'ملف غير صالح أو تالف. يرجى اختيار ملف JSON صالح.';
        showToast(errorMsg, 'error');
      }
    };
    reader.onerror = () => {
      showToast('فشل قراءة الملف المرفوع.', 'error');
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto"
      dir="rtl"
    >
      {/* Hidden file input for restore */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".json,application/json"
        className="hidden"
      />

      {/* Modal Container */}
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150 my-8">
        {/* Header with Dark Navy / Indigo gradient */}
        <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white px-6 py-5 border-b border-indigo-900/50 flex items-center justify-between">
          {/* Close button on right in LTR, or left in RTL */}
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition-colors cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Title & Subtitle Centered */}
          <div className="text-center flex-1 px-3">
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
              أمان البيانات والنسخ الاحتياطي
            </h2>
            <p className="text-xs text-slate-300 font-medium mt-0.5">
              بياناتك محفوظة محلياً ومشفرة في متصفحك
            </p>
          </div>

          {/* Shield Check Icon */}
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shadow-inner">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>

        {/* Toast / Notification Banner */}
        {notification && (
          <div
            className={`px-6 py-3 text-xs font-bold flex items-center gap-2 transition-all ${
              notification.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-b border-rose-200'
            }`}
          >
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Card 1: خصوصية تامة لكل مستخدم (Green) */}
          <div className="bg-emerald-50/70 border border-emerald-300/80 rounded-2xl p-4.5 space-y-2">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>خصوصية تامة لكل مستخدم:</span>
            </div>
            <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed font-medium">
              يتم تخزين بيانات السجل والدرجات بشكل مشفر
            </p>
          </div>

          {/* Card 2: تنزيل نسخة احتياطية (JSON) */}
          <div
            onClick={handleDownloadBackup}
            className="flex items-center justify-between p-4 bg-white border border-slate-200 hover:border-blue-400 hover:shadow-xs rounded-2xl transition-all cursor-pointer group"
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                تنزيل نسخة احتياطية (JSON)
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                احفظ نسخة من سجلاتك على جهاز الكمبيوتر أو الهاتف
              </p>
            </div>
            <div className="w-11 h-11 bg-blue-50 text-blue-600 border border-blue-100 rounded-xl flex items-center justify-center shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-xs">
              <Download className="w-5 h-5" />
            </div>
          </div>

          {/* Card 3: استعادة نسخة احتياطية سابقة */}
          <div
            onClick={handleTriggerUpload}
            className="flex items-center justify-between p-4 bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-xs rounded-2xl transition-all cursor-pointer group"
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-emerald-600 transition-colors">
                استعادة نسخة احتياطية سابقة
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                رفع ملف JSON محفوظ سابقاً
              </p>
            </div>
            <div className="w-11 h-11 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-xl flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-all shadow-xs">
              <Upload className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-start">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
