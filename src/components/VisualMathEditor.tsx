import React from 'react';
import {
  VMathCursor,
  VMathItem,
  VMathRow,
  VMathToolKey,
} from '../utils/visualMathAst';

export type MathToolTabId = 'structures' | 'ops_cmp' | 'sets_geo' | 'calc_trig' | 'templates';

export interface VisualToolDef {
  label: string;
  previewExpr: string;
  title: string;
  structure?: VMathToolKey;
  symbol?: { text: string; latex?: string };
}

export const VISUAL_TOOL_TABS: Record<Exclude<MathToolTabId, 'templates'>, VisualToolDef[]> = {
  structures: [
    { label: 'كسر', previewExpr: '\\frac{\\Box}{\\Box}', structure: 'frac', title: 'كسر بسط ومقام' },
    { label: 'جذر تربيعي', previewExpr: '\\sqrt{\\Box}', structure: 'sqrt', title: 'جذر تربيعي' },
    { label: 'جذر تكعيبي', previewExpr: '\\sqrt[3]{\\Box}', structure: 'cbrt', title: 'جذر تكعيبي' },
    { label: 'جذر نوني', previewExpr: '\\sqrt[n]{\\Box}', structure: 'nroot', title: 'جذر بدليل مخصص' },
    { label: 'تربيع', previewExpr: '\\Box^2', structure: 'sq', title: 'تربيع (أس 2)' },
    { label: 'تكعيب', previewExpr: '\\Box^3', structure: 'cube', title: 'تكعيب (أس 3)' },
    { label: 'أس نوني', previewExpr: '\\Box^n', structure: 'pow', title: 'أس مرفوع لقوة' },
    { label: 'دليل سفلي', previewExpr: '\\Box_n', structure: 'sub', title: 'دليل سفلي' },
    { label: 'قيمة مطلقة', previewExpr: '\\left|\\Box\\right|', structure: 'abs', title: 'قيمة مطلقة متمددة' },
    { label: 'أقواس كبيرة', previewExpr: '\\left(\\Box\\right)', structure: 'parens', title: 'أقواس متمددة تلقائياً' },
    { label: 'x₁', previewExpr: 'x_1', structure: 'x1', title: 'متغير بدليل 1' },
    { label: 'x₂', previewExpr: 'x_2', structure: 'x2', title: 'متغير بدليل 2' },
  ],
  ops_cmp: [
    { label: 'ضرب', previewExpr: '\\times', symbol: { text: '×', latex: '\\times' }, title: 'علامة الضرب' },
    { label: 'قسمة', previewExpr: '\\div', symbol: { text: '÷', latex: '\\div' }, title: 'علامة القسمة' },
    { label: 'موجب/سالب', previewExpr: '\\pm', symbol: { text: '±', latex: '\\pm' }, title: 'موجب أو سالب' },
    { label: 'لا يساوي', previewExpr: '\\neq', symbol: { text: '≠', latex: '\\neq' }, title: 'لا يساوي' },
    { label: 'تقريباً', previewExpr: '\\approx', symbol: { text: '≈', latex: '\\approx' }, title: 'يساوي تقريباً' },
    { label: 'يكافئ', previewExpr: '\\equiv', symbol: { text: '≡', latex: '\\equiv' }, title: 'يطابق أو يكافئ' },
    { label: 'يتناسب', previewExpr: '\\propto', symbol: { text: '∝', latex: '\\propto' }, title: 'يتناسب طردياً' },
    { label: 'إذن', previewExpr: '\\therefore', symbol: { text: '∴', latex: '\\therefore' }, title: 'إذن' },
    { label: 'بما أن', previewExpr: '\\because', symbol: { text: '∵', latex: '\\because' }, title: 'بما أن' },
    { label: 'أصغر/يساوي', previewExpr: '\\le', symbol: { text: '≤', latex: '\\le' }, title: 'أصغر من أو يساوي' },
    { label: 'أكبر/يساوي', previewExpr: '\\ge', symbol: { text: '≥', latex: '\\ge' }, title: 'أكبر من أو يساوي' },
    { label: 'أصغر بكثير', previewExpr: '\\ll', symbol: { text: '≪', latex: '\\ll' }, title: 'أصغر بكثير' },
    { label: 'أكبر بكثير', previewExpr: '\\gg', symbol: { text: '≫', latex: '\\gg' }, title: 'أكبر بكثير' },
  ],
  sets_geo: [
    { label: 'ينتمي', previewExpr: '\\in', symbol: { text: '∈', latex: '\\in' }, title: 'ينتمي إلى' },
    { label: 'لا ينتمي', previewExpr: '\\notin', symbol: { text: '∉', latex: '\\notin' }, title: 'لا ينتمي إلى' },
    { label: 'جزئية', previewExpr: '\\subset', symbol: { text: '⊂', latex: '\\subset' }, title: 'مجموعة جزئية' },
    { label: 'جزئية/تساوي', previewExpr: '\\subseteq', symbol: { text: '⊆', latex: '\\subseteq' }, title: 'جزئية أو تساوي' },
    { label: 'اتحاد', previewExpr: '\\cup', symbol: { text: '∪', latex: '\\cup' }, title: 'اتحاد' },
    { label: 'تقاطع', previewExpr: '\\cap', symbol: { text: '∩', latex: '\\cap' }, title: 'تقاطع' },
    { label: 'فاي ∅', previewExpr: '\\varnothing', symbol: { text: '∅', latex: '\\varnothing' }, title: 'المجموعة الخالية' },
    { label: 'الحقيقية ℝ', previewExpr: '\\mathbb{R}', symbol: { text: 'ℝ', latex: '\\mathbb{R}' }, title: 'الأعداد الحقيقية' },
    { label: 'الصحيحة ℤ', previewExpr: '\\mathbb{Z}', symbol: { text: 'ℤ', latex: '\\mathbb{Z}' }, title: 'الأعداد الصحيحة' },
    { label: 'الطبيعية ℕ', previewExpr: '\\mathbb{N}', symbol: { text: 'ℕ', latex: '\\mathbb{N}' }, title: 'الأعداد الطبيعية' },
    { label: 'لانهاية ∞', previewExpr: '\\infty', symbol: { text: '∞', latex: '\\infty' }, title: 'ما لا نهاية' },
    { label: 'درجة °', previewExpr: '90^\\circ', symbol: { text: '°', latex: '^\\circ' }, title: 'درجة زاوية' },
    { label: 'زاوية ∠', previewExpr: '\\angle', symbol: { text: '∠', latex: '\\angle' }, title: 'زاوية' },
    { label: 'مثلث △', previewExpr: '\\triangle', symbol: { text: '△', latex: '\\triangle' }, title: 'مثلث' },
    { label: 'يوازي ∥', previewExpr: '\\parallel', symbol: { text: '∥', latex: '\\parallel' }, title: 'يوازي' },
    { label: 'عمودي ⊥', previewExpr: '\\perp', symbol: { text: '⊥', latex: '\\perp' }, title: 'عمودي على' },
    { label: 'قطعة AB', previewExpr: '\\overline{AB}', structure: 'overline', title: 'قطعة مستقيمة' },
    { label: 'متجه v', previewExpr: '\\vec{v}', structure: 'vec', title: 'متجه' },
  ],
  calc_trig: [
    { label: 'sin', previewExpr: '\\sin \\theta', symbol: { text: 'sin ', latex: '\\sin ' }, title: 'الجيب sin' },
    { label: 'cos', previewExpr: '\\cos \\theta', symbol: { text: 'cos ', latex: '\\cos ' }, title: 'جيب التمام cos' },
    { label: 'tan', previewExpr: '\\tan \\theta', symbol: { text: 'tan ', latex: '\\tan ' }, title: 'الظل tan' },
    { label: 'باي π', previewExpr: '\\pi', symbol: { text: 'π', latex: '\\pi' }, title: 'النسبة التقريبية π' },
    { label: 'ثيتا θ', previewExpr: '\\theta', symbol: { text: 'θ', latex: '\\theta' }, title: 'الزاوية ثيتا θ' },
    { label: 'مجموع ∑', previewExpr: '\\sum_{i=1}^{n}', structure: 'sum', title: 'مجموع متسلسلة' },
    { label: 'تكامل ∫', previewExpr: '\\int', structure: 'int', title: 'تكامل غير محدد' },
    { label: 'تكامل محدد', previewExpr: '\\int_a^b', structure: 'int_def', title: 'تكامل بحدود عليا وسفلى' },
    { label: 'نهاية lim', previewExpr: '\\lim_{x \\to 0}', structure: 'lim', title: 'نهاية دالة' },
    { label: 'd/dx', previewExpr: '\\frac{d}{dx}', structure: 'ddx', title: 'مشتقة بالنسبة لـ x' },
    { label: 'dy/dx', previewExpr: '\\frac{dy}{dx}', structure: 'dydx', title: 'مشتقة y بالنسبة لـ x' },
    { label: 'دلتا Δ', previewExpr: '\\Delta', symbol: { text: 'Δ', latex: '\\Delta' }, title: 'دلتا / المميز' },
    { label: 'سهم →', previewExpr: '\\to', symbol: { text: '→', latex: '\\to' }, title: 'سهم النهاية' },
    { label: 'لوغاريتم', previewExpr: '\\log x', symbol: { text: 'log ', latex: '\\log ' }, title: 'اللوغاريتم' },
    { label: 'لوغاريتم طبيعي', previewExpr: '\\ln x', symbol: { text: 'ln ', latex: '\\ln ' }, title: 'اللوغاريتم الطبيعي' },
  ],
};

export const MINI_KEYPAD_VARS = ['x', 'y', 'z', 'a', 'b', 'c', 'n', 'f(x)'];
export const MINI_KEYPAD_NUMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.'];
export const MINI_KEYPAD_OPS = ['+', '-', '×', '*', '÷', '=', '(', ')', '↑', '↓', '⇢', '⇠'];

export const VisualRowEditor: React.FC<{
  row: VMathRow;
  cursor: VMathCursor;
  onSelectCursor: (c: VMathCursor) => void;
  size?: 'normal' | 'small' | 'tiny';
  compact?: boolean;
}> = ({ row, cursor, onSelectCursor, size = 'normal', compact = false }) => {
  const isRowActive = cursor.rowId === row.id;

  const sizeClass = compact
    ? size === 'tiny'
      ? 'text-[9.5px] min-h-[13px] min-w-[11px]'
      : size === 'small'
      ? 'text-[11px] min-h-[16px] min-w-[13px]'
      : 'text-[14.5px] min-h-[22px] min-w-[16px]'
    : size === 'tiny'
    ? 'text-[11px] min-h-[16px] min-w-[14px]'
    : size === 'small'
    ? 'text-[13px] min-h-[20px] min-w-[16px]'
    : 'text-[19px] min-h-[30px] min-w-[20px]';

  const renderCaret = (key: string) => (
    <span
      key={key}
      className="inline-block w-[2px] h-[1.12em] bg-violet-700 animate-pulse align-middle -mx-[1px] rounded-full"
    />
  );

  // Build render elements so consecutive Arabic symbols render as one connected RTL phrase
  const renderItemsWithCarets = () => {
    const out: React.ReactNode[] = [];
    const items = row.items;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (isRowActive && cursor.index === i) {
        out.push(renderCaret(`caret_${i}`));
      }

      // Group consecutive Arabic glyphs visually so letters never disconnect
      if (item.kind === 'sym' && item.rtl) {
        const startIdx = i;
        let j = i;
        let combined = '';
        while (
          j < items.length &&
          items[j].kind === 'sym' &&
          ((items[j] as Extract<VMathItem, { kind: 'sym' }>).rtl ||
            (items[j] as Extract<VMathItem, { kind: 'sym' }>).text === ' ')
        ) {
          combined += (items[j] as Extract<VMathItem, { kind: 'sym' }>).text;
          j++;
        }
        const endIdx = j;
        out.push(
          <span
            key={item.id}
            dir="rtl"
            lang="ar"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const onRightHalf = e.clientX - rect.left > rect.width / 2;
              onSelectCursor({ rowId: row.id, index: onRightHalf ? startIdx : endIdx });
            }}
            className="inline-block px-0.5 font-['Scheherazade_New',serif] font-bold text-slate-900 cursor-pointer hover:bg-violet-100/70 rounded"
          >
            {combined}
          </span>
        );
        i = j - 1;
        continue;
      }

      out.push(renderSingleItem(item, i));
    }

    if (isRowActive && cursor.index === items.length) {
      out.push(renderCaret('caret_end'));
    }

    return out;
  };

  const renderSingleItem = (item: VMathItem, idx: number): React.ReactNode => {
    const handleTapSymbol = (e: React.MouseEvent) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const onLeftHalf = e.clientX - rect.left < rect.width / 2;
      onSelectCursor({ rowId: row.id, index: onLeftHalf ? idx : idx + 1 });
    };

    switch (item.kind) {
      case 'sym': {
        const isOp = '+-−=<>*×÷±≠≈≡∝∴∵≤≥≪≫∈∉⊂⊆∪∩→←↑↓⇢⇠⇒⇔∥⊥'.includes(item.text.trim());
        return (
          <span
            key={item.id}
            onClick={handleTapSymbol}
            className={`inline-block cursor-pointer select-none px-[1px] rounded hover:bg-violet-100/70 ${
              item.italic ? 'italic font-serif' : 'font-serif'
            } ${isOp ? (compact ? 'px-[2.5px] text-slate-800' : 'px-[4px] text-slate-800') : 'text-slate-950'}`}
          >
            {item.text === '-' ? '−' : item.text}
          </span>
        );
      }

      case 'frac':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className={`inline-flex flex-col items-center justify-center align-middle ${
              compact ? 'mx-0.5 px-0.5' : 'mx-1 px-0.5'
            }`}
          >
            <span className="pb-[1.5px] flex items-center justify-center">
              <VisualRowEditor
                row={item.num}
                cursor={cursor}
                onSelectCursor={onSelectCursor}
                size={size === 'normal' ? 'small' : 'tiny'}
                compact={compact}
              />
            </span>
            <span className={`w-full ${compact ? 'min-w-[18px] h-[1.2px]' : 'min-w-[26px] h-[1.5px]'} bg-slate-950 rounded-full`} />
            <span className="pt-[1.5px] flex items-center justify-center">
              <VisualRowEditor
                row={item.den}
                cursor={cursor}
                onSelectCursor={onSelectCursor}
                size={size === 'normal' ? 'small' : 'tiny'}
                compact={compact}
              />
            </span>
          </span>
        );

      case 'sqrt':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-stretch align-middle mx-0.5"
          >
            {item.deg && (
              <span className="self-start -mt-1 -mr-1 z-10">
                <VisualRowEditor
                  row={item.deg}
                  cursor={cursor}
                  onSelectCursor={onSelectCursor}
                  size="tiny"
                  compact={compact}
                />
              </span>
            )}
            <span className="flex items-stretch">
              <svg
                width={compact ? 10 : 13}
                viewBox="0 0 14 28"
                preserveAspectRatio="none"
                className="shrink-0 text-slate-950"
              >
                <path
                  d="M 1 16 L 4 14 L 7.5 26 L 13 1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="border-t-[1.5px] border-slate-950 pt-[1.5px] px-0.5 flex items-center">
                <VisualRowEditor
                  row={item.body}
                  cursor={cursor}
                  onSelectCursor={onSelectCursor}
                  size={size}
                  compact={compact}
                />
              </span>
            </span>
          </span>
        );

      case 'scripts':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-baseline align-baseline mx-[0.5px]"
          >
            <VisualRowEditor
              row={item.base}
              cursor={cursor}
              onSelectCursor={onSelectCursor}
              size={size}
              compact={compact}
            />
            <span className="inline-flex flex-col justify-between items-start ml-[1px]">
              {item.sup && (
                <span className="-translate-y-[0.35em] leading-none">
                  <VisualRowEditor
                    row={item.sup}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    size={size === 'normal' ? 'small' : 'tiny'}
                    compact={compact}
                  />
                </span>
              )}
              {item.sub && (
                <span className="translate-y-[0.25em] leading-none">
                  <VisualRowEditor
                    row={item.sub}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    size={size === 'normal' ? 'small' : 'tiny'}
                    compact={compact}
                  />
                </span>
              )}
            </span>
          </span>
        );

      case 'bigop':
        if (item.op === 'sum') {
          return (
            <span
              key={item.id}
              onClick={handleTapSymbol}
              className="inline-flex flex-col items-center justify-center align-middle mx-1 leading-none"
            >
              {item.hasLimits && (
                <span className="mb-0.5">
                  <VisualRowEditor
                    row={item.sup}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    size="tiny"
                    compact={compact}
                  />
                </span>
              )}
              <span className={`${compact ? 'text-[18px]' : 'text-[24px]'} font-serif text-slate-950 leading-none select-none`}>
                ∑
              </span>
              {item.hasLimits && (
                <span className="mt-0.5">
                  <VisualRowEditor
                    row={item.sub}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    size="tiny"
                    compact={compact}
                  />
                </span>
              )}
            </span>
          );
        }
        return (
          <span
            key={item.id}
            onClick={handleTapSymbol}
            className="inline-flex items-center align-middle mx-1"
          >
            <span className={`${compact ? 'text-[20px]' : 'text-[27px]'} font-serif text-slate-950 leading-none select-none`}>
              ∫
            </span>
            {item.hasLimits && (
              <span className="inline-flex flex-col justify-between gap-0.5 -ml-0.5">
                <VisualRowEditor
                  row={item.sup}
                  cursor={cursor}
                  onSelectCursor={onSelectCursor}
                  size="tiny"
                  compact={compact}
                />
                <VisualRowEditor
                  row={item.sub}
                  cursor={cursor}
                  onSelectCursor={onSelectCursor}
                  size="tiny"
                  compact={compact}
                />
              </span>
            )}
          </span>
        );

      case 'lim':
        return (
          <span
            key={item.id}
            onClick={handleTapSymbol}
            className="inline-flex flex-col items-center align-middle mx-1 leading-none"
          >
            <span className={`font-serif ${compact ? 'text-[14px]' : 'text-[18px]'} text-slate-950 select-none`}>
              lim
            </span>
            <span className="mt-0.5">
              <VisualRowEditor
                row={item.sub}
                cursor={cursor}
                onSelectCursor={onSelectCursor}
                size="tiny"
                compact={compact}
              />
            </span>
          </span>
        );

      case 'delim':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-stretch align-middle mx-0.5"
          >
            <span className="flex items-center font-serif text-slate-900 px-[1px] select-none text-[1.22em]">
              {item.left}
            </span>
            <span className="flex items-center">
              <VisualRowEditor
                row={item.body}
                cursor={cursor}
                onSelectCursor={onSelectCursor}
                size={size}
                compact={compact}
              />
            </span>
            <span className="flex items-center font-serif text-slate-900 px-[1px] select-none text-[1.22em]">
              {item.right}
            </span>
          </span>
        );

      case 'overline':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center border-t-[1.5px] border-slate-950 pt-[1px] mx-0.5 align-baseline"
          >
            <VisualRowEditor
              row={item.body}
              cursor={cursor}
              onSelectCursor={onSelectCursor}
              size={size}
              compact={compact}
            />
          </span>
        );

      case 'vec':
        return (
          <span
            key={item.id}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex flex-col items-center mx-0.5 align-baseline leading-none"
          >
            <span className="text-[10px] font-bold text-slate-950 -mb-0.5 select-none">→</span>
            <VisualRowEditor
              row={item.body}
              cursor={cursor}
              onSelectCursor={onSelectCursor}
              size={size}
              compact={compact}
            />
          </span>
        );
    }
  };

  const isEmpty = row.items.length === 0;

  return (
    <span
      dir="ltr"
      onClick={(e) => {
        e.stopPropagation();
        onSelectCursor({ rowId: row.id, index: row.items.length });
      }}
      className={`inline-flex items-center flex-wrap rounded transition-colors cursor-text ${sizeClass} ${
        isEmpty
          ? isRowActive
            ? 'border border-violet-600 bg-violet-100/80 px-1 justify-center'
            : 'border border-dashed border-violet-400 bg-white/80 px-1 justify-center hover:border-violet-600'
          : isRowActive
          ? 'bg-violet-100/35 px-0.5'
          : 'px-0.5'
      }`}
    >
      {isEmpty ? (
        isRowActive ? (
          renderCaret('empty_caret')
        ) : (
          <span className="text-violet-400 text-[0.72em] leading-none select-none">□</span>
        )
      ) : (
        renderItemsWithCarets()
      )}
    </span>
  );
};
