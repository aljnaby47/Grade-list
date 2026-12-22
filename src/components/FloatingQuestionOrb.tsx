import React, { useEffect, useRef, useState } from 'react';
import {
  AlignRight,
  Award,
  FileText,
  FunctionSquare,
  GitBranch,
  ImagePlus,
  ListOrdered,
  Plus,
  Square,
  Table2,
  Tag,
  X,
} from 'lucide-react';

export type FloatingInsertKind =
  | 'section'
  | 'mark'
  | 'mainTitle'
  | 'branch'
  | 'passage'
  | 'wordBox'
  | 'table'
  | 'image'
  | 'equation'
  | 'subItem'
  | 'blankSpace';

interface FloatingQuestionOrbProps {
  hasSelectedQuestion: boolean;
  onSelectOption: (kind: FloatingInsertKind) => void;
  activePageNumber?: number;
  totalPages?: number;
}

const INSERT_OPTIONS: Array<{
  kind: FloatingInsertKind;
  label: string;
  colSpan?: 2;
  Icon: React.FC<{ className?: string }>;
}> = [
  { kind: 'section', label: 'قسم', Icon: Tag },
  { kind: 'mark', label: 'درجة', Icon: Award },
  { kind: 'mainTitle', label: 'سؤال رئيسي', Icon: FileText },
  { kind: 'branch', label: 'فرع', Icon: GitBranch },
  { kind: 'passage', label: 'نص', Icon: AlignRight },
  { kind: 'wordBox', label: 'صندوق', Icon: Square },
  { kind: 'table', label: 'جدول', Icon: Table2 },
  { kind: 'image', label: 'صورة', Icon: ImagePlus },
  { kind: 'equation', label: 'مربع معادلة', colSpan: 2, Icon: FunctionSquare },
  { kind: 'subItem', label: 'نقاط فرعية', colSpan: 2, Icon: ListOrdered },
];

export const FloatingQuestionOrb: React.FC<FloatingQuestionOrbProps> = ({
  hasSelectedQuestion,
  onSelectOption,
  activePageNumber,
  totalPages = 1,
}) => {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!menuPos) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuPos(null);
    };
    const onResize = () => setMenuPos(null);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [menuPos]);

  const handleToggleMenu = () => {
    if (menuPos) {
      setMenuPos(null);
      return;
    }
    const btn = buttonRef.current;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const menuW = Math.min(316, vw - 20);
    const estH = 272;

    if (!btn) {
      setMenuPos({ top: 120, left: Math.max(10, (vw - menuW) / 2), width: menuW });
      return;
    }

    const rect = btn.getBoundingClientRect();
    let left = rect.right - menuW;
    left = Math.max(10, Math.min(vw - menuW - 10, left));

    let top = rect.bottom + 8;
    if (top + estH > vh - 12) {
      top = Math.max(12, rect.top - estH - 8);
    }

    setMenuPos({ top, left, width: menuW });
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          handleToggleMenu();
        }}
        title={
          hasSelectedQuestion
            ? 'إضافة حقل أو عنصر للسؤال المحدد'
            : totalPages > 1 && activePageNumber
            ? `إضافة سؤال جديد في الصفحة ${activePageNumber}`
            : 'إضافة سؤال جديد مع اختيار الحقل المطلوب'
        }
        aria-label="إدراج عناصر السؤال"
        aria-expanded={Boolean(menuPos)}
        className={`w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white border-2 border-white shadow-md flex items-center justify-center shrink-0 cursor-pointer transition-transform ${
          menuPos ? 'ring-2 ring-rose-300' : ''
        }`}
      >
        {menuPos ? (
          <X className="w-4 h-4 stroke-[2.75]" />
        ) : (
          <Plus className="w-4 h-4 stroke-[2.75]" />
        )}
      </button>

      {menuPos && (
        <>
          <div
            className="fixed inset-0 z-40"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setMenuPos(null)}
          />
          <div
            dir="rtl"
            style={{
              left: `${menuPos.left}px`,
              top: `${menuPos.top}px`,
              width: `${menuPos.width}px`,
            }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-50 bg-white border border-slate-200 rounded-2xl shadow-xl p-2.5"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-slate-100">
              <span className="text-[11px] font-black text-rose-700">
                {hasSelectedQuestion
                  ? totalPages > 1 && activePageNumber
                    ? `إضافة عنصر للسؤال المحدد (صفحة ${activePageNumber})`
                    : 'إضافة عنصر للسؤال المحدد'
                  : totalPages > 1 && activePageNumber
                  ? `إضافة سؤال جديد في الصفحة ${activePageNumber}`
                  : 'إضافة سؤال جديد مع العنصر المختار'}
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMenuPos(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {INSERT_OPTIONS.map(({ kind, label, colSpan, Icon }) => (
                <button
                  key={kind}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setMenuPos(null);
                    onSelectOption(kind);
                  }}
                  className={`${
                    colSpan === 2
                      ? 'col-span-2 flex-col py-2 px-1'
                      : 'col-span-1 flex-col py-2 px-1'
                  } touch-manipulation flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 hover:bg-rose-50 active:scale-95 text-slate-800 hover:text-rose-700 border border-slate-200 hover:border-rose-300 cursor-pointer`}
                >
                  <Icon className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
                    {label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
};
