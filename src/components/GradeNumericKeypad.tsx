import React, { useEffect, useRef } from 'react';
import { Delete, X, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { NumeralMode, formatNumeral, getDisplayDigit } from '../utils/numeralUtils';
import { StudentScoreValue } from '../types';

interface GradeNumericKeypadProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  itemName: string;
  maxScore: number;
  currentValue: StudentScoreValue;
  onChangeValue: (value: StudentScoreValue) => void;
  onNextStudent?: () => void;
  onPrevStudent?: () => void;
  hasNextStudent?: boolean;
  hasPrevStudent?: boolean;
  numeralMode?: NumeralMode;
}

export const GradeNumericKeypad: React.FC<GradeNumericKeypadProps> = ({
  isOpen,
  onClose,
  studentName,
  itemName,
  maxScore,
  currentValue,
  onChangeValue,
  onNextStudent,
  onPrevStudent,
  hasNextStudent = false,
  hasPrevStudent = false,
  numeralMode = 'western' as NumeralMode,
}) => {
  const keypadRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside of keypad and outside grade table cells
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (keypadRef.current && keypadRef.current.contains(target)) return;
      if (target.closest('[data-ignore-keypad-close="true"]')) return;
      if (target.closest('input[inputmode="none"]') || target.closest('td')) return;
      onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, onClose]);

  // Listen to physical keyboard when open
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'غ') {
        handleAbsent();
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter') {
        if (onNextStudent && hasNextStudent) {
          onNextStudent();
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowDown' && onNextStudent && hasNextStudent) {
        onNextStudent();
      } else if (e.key === 'ArrowUp' && onPrevStudent && hasPrevStudent) {
        onPrevStudent();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentValue, hasNextStudent, hasPrevStudent]);

  if (!isOpen) return null;

  const isAbsent = currentValue === 'غ';
  const currentStr = isAbsent
    ? 'غ'
    : currentValue !== null && currentValue !== undefined
    ? String(currentValue)
    : '';
  const isExceeded =
    !isAbsent &&
    currentValue !== null &&
    currentValue !== undefined &&
    Number(currentValue) > maxScore;

  const vibrate = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(10);
      }
    } catch {
      // ignore
    }
  };

  const handleDigit = (digit: string) => {
    vibrate();
    let nextStr = currentStr;
    if (isAbsent || nextStr === '' || nextStr === '0') {
      nextStr = digit;
    } else {
      if (nextStr.length >= 3) return;
      nextStr = nextStr + digit;
    }
    const val = Number(nextStr);
    if (!isNaN(val)) {
      onChangeValue(val);
    }
  };

  const handleDoubleZero = () => {
    vibrate();
    let nextStr = currentStr;
    if (isAbsent || nextStr === '' || nextStr === '0') {
      nextStr = '0';
    } else {
      if (nextStr.length >= 2) return;
      nextStr = nextStr + '00';
    }
    const val = Number(nextStr);
    if (!isNaN(val)) {
      onChangeValue(val);
    }
  };

  const handleBackspace = () => {
    vibrate();
    if (isAbsent || currentStr.length <= 1) {
      onChangeValue(null);
    } else {
      const nextStr = currentStr.slice(0, -1);
      onChangeValue(Number(nextStr));
    }
  };

  const handleAbsent = () => {
    vibrate();
    onChangeValue('غ');
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center pointer-events-none p-2 sm:p-4 animate-in slide-in-from-bottom duration-150"
      dir="rtl"
    >
      {/* Keypad Container: Card styled precisely like screenshot */}
      <div
        ref={keypadRef}
        className="pointer-events-auto w-full max-w-[360px] bg-slate-100/95 backdrop-blur-md rounded-3xl shadow-2xl border border-slate-300/80 p-3 sm:p-4 space-y-2.5 transition-all select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar: Student context & Value display */}
        <div className="flex items-center justify-between bg-white px-3 py-2 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="min-w-0 flex-1 pl-2">
            <div className="text-[13px] font-bold text-slate-900 truncate">
              {studentName}
            </div>
            <div className="text-[11px] text-slate-500 font-medium truncate flex items-center gap-1.5">
              <span>{itemName}</span>
              <span className="text-slate-300">•</span>
              <span className="text-blue-700 font-semibold">
                الأقصى: <span className="font-mono">{formatNumeral(maxScore, numeralMode)}</span>
              </span>
            </div>
          </div>

          {/* Current Score Display */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`min-w-[54px] px-2.5 py-1 text-center font-mono text-xl font-black rounded-xl border ${
                isAbsent
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : isExceeded
                  ? 'bg-rose-50 text-rose-700 border-rose-300 animate-pulse'
                  : currentStr
                  ? 'bg-blue-50 text-blue-900 border-blue-200'
                  : 'bg-slate-100 text-slate-400 border-slate-200'
              }`}
            >
              {isAbsent ? 'غ' : currentStr !== '' ? formatNumeral(currentStr, numeralMode) : '-'}
            </div>

            {/* Student Navigation arrows */}
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={onPrevStudent}
                disabled={!hasPrevStudent}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="الطالب السابق"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onNextStudent}
                disabled={!hasNextStudent}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="الطالب التالي"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Warning if exceeded max */}
        {isExceeded && (
          <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-xl text-center font-bold">
            الدرجة المدخلة أكبر من الحد الأقصى المسموح ({formatNumeral(maxScore, numeralMode)})
          </div>
        )}

        {/* 4x3 Number Grid - Matching Screenshot Exactly */}
        <div className="grid grid-cols-3 gap-2" dir="ltr">
          {/* Row 1: 1, 2, 3 */}
          <button
            type="button"
            onClick={() => handleDigit('1')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('1', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('2')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('2', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('3')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('3', numeralMode)}
          </button>

          {/* Row 2: 4, 5, 6 */}
          <button
            type="button"
            onClick={() => handleDigit('4')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('4', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('5')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('5', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('6')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('6', numeralMode)}
          </button>

          {/* Row 3: 7, 8, 9 */}
          <button
            type="button"
            onClick={() => handleDigit('7')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('7', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('8')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('8', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('9')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('9', numeralMode)}
          </button>

          {/* Row 4: 00, 0, Backspace (Delete icon) */}
          <button
            type="button"
            onClick={handleDoubleZero}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {formatNumeral('00', numeralMode)}
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-13 sm:h-14 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 font-mono font-extrabold text-2xl sm:text-3xl rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            {getDisplayDigit('0', numeralMode)}
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-13 sm:h-14 bg-slate-200/80 hover:bg-slate-300/80 active:bg-slate-300 text-slate-700 rounded-2xl border border-slate-300/80 shadow-xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            title="حذف آخر رقم"
          >
            <Delete className="w-6 h-6 stroke-[2.2]" />
          </button>
        </div>

        {/* Bottom Toolbar: explicitly includes requested small ❌ close button */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
          {/* Small ❌ close button as explicitly requested */}
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-200/80 hover:bg-rose-100 text-slate-700 hover:text-rose-700 text-xs font-bold transition-all active:scale-95 cursor-pointer"
            title="إغلاق لوحة الأرقام"
          >
            <span className="text-rose-600 text-xs font-black">❌</span>
            <span>إغلاق الكيبورد</span>
          </button>

          {/* Absent & Next student buttons */}
          <div className="flex items-center gap-1.5">
            <button
              id="keypad_absent_btn"
              type="button"
              onClick={handleAbsent}
              className={`flex items-center justify-center px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer border ${
                isAbsent
                  ? 'bg-amber-600 text-white border-amber-700'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
              }`}
              title="تسجيل الطالب غائب (غ = 0)"
            >
              غائب
            </button>

            {hasNextStudent ? (
              <button
                type="button"
                onClick={onNextStudent}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
              >
                <span>الطالب التالي</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تم</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
