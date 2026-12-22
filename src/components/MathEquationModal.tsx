import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ARABIC_CHAR_REGEX,
  MATH_QUICK_TEMPLATES,
} from '../utils/examMath';
import {
  backspaceAtCursor,
  createEmptyVRow,
  getLastCursor,
  insertStructureAtCursor,
  insertSymbolAtCursor,
  insertTextAtCursor,
  jumpToNextEmptyOrSlot,
  latexToVMath,
  moveCursorHorizontal,
  replaceComposingRange,
  VMathCursor,
  VMathRow,
  vmathToLatex,
} from '../utils/visualMathAst';
import { MathExpressionSvg } from './InlineMathText';
import {
  MathToolTabId,
  MINI_KEYPAD_NUMS,
  MINI_KEYPAD_OPS,
  MINI_KEYPAD_VARS,
  VISUAL_TOOL_TABS,
  VisualRowEditor,
  VisualToolDef,
} from './VisualMathEditor';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Delete,
  Eraser,
  FunctionSquare,
  Keyboard,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface MathEquationModalProps {
  isOpen: boolean;
  mode: 'insert' | 'edit';
  initialExpr?: string;
  targetLabel?: string;
  onClose: () => void;
  onConfirm: (expr: string, insertAsNewItem?: boolean) => void;
  onDeleteEquation?: () => void;
}

const KB_SENTINEL = '\u200B';

export const MathEquationModal: React.FC<MathEquationModalProps> = ({
  isOpen,
  mode,
  initialExpr = '',
  targetLabel = 'المربع النشط',
  onClose,
  onConfirm,
  onDeleteEquation,
}) => {
  const [root, setRoot] = useState<VMathRow>(() => createEmptyVRow());
  const [cursor, setCursor] = useState<VMathCursor>({ rowId: '', index: 0 });
  const [activeTab, setActiveTab] = useState<MathToolTabId>('structures');
  const [kbBridgeVal, setKbBridgeVal] = useState(KB_SENTINEL);
  const kbInputRef = useRef<HTMLInputElement | null>(null);
  const kbComposingRef = useRef(false);
  const compAnchorRef = useRef<VMathCursor | null>(null);
  const compCountRef = useRef(0);
  const rootRef = useRef<VMathRow>(root);
  const cursorRef = useRef<VMathCursor>(cursor);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);

  const commitAst = (nextRoot: VMathRow, nextCursor: VMathCursor) => {
    rootRef.current = nextRoot;
    cursorRef.current = nextCursor;
    setRoot(nextRoot);
    setCursor(nextCursor);
  };

  const restoreSentinel = (el: HTMLInputElement | null = kbInputRef.current) => {
    setKbBridgeVal(KB_SENTINEL);
    if (el) {
      el.value = KB_SENTINEL;
      if (document.activeElement === el) {
        try {
          el.setSelectionRange(1, 1);
        } catch {
          // ignore
        }
      }
    }
  };

  const resetCompositionBridge = () => {
    kbComposingRef.current = false;
    compAnchorRef.current = null;
    compCountRef.current = 0;
    restoreSentinel(kbInputRef.current);
  };

  useLayoutEffect(() => {
    const el = kbInputRef.current;
    if (el && document.activeElement === el && !kbComposingRef.current && el.value === KB_SENTINEL) {
      if (el.selectionStart !== 1 || el.selectionEnd !== 1) {
        try {
          el.setSelectionRange(1, 1);
        } catch {
          // ignore
        }
      }
    }
  }, [kbBridgeVal, root, cursor]);

  useEffect(() => {
    if (isOpen) {
      const parsedRoot = initialExpr.trim()
        ? latexToVMath(initialExpr)
        : createEmptyVRow();
      const endCursor = getLastCursor(parsedRoot);
      commitAst(parsedRoot, endCursor);
      resetCompositionBridge();
      setTimeout(() => {
        canvasBoxRef.current?.focus();
      }, 40);
    }
  }, [isOpen, initialExpr]);

  const compiledExpr = useMemo(() => vmathToLatex(root), [root]);
  const hasRealContent = root.items.length > 0 && compiledExpr.trim().length > 0;

  if (!isOpen) return null;

  const handleInsertSym = (text: string, latex?: string) => {
    resetCompositionBridge();
    const res = insertSymbolAtCursor(rootRef.current, cursorRef.current, text, latex);
    commitAst(res.root, res.cursor);
  };

  const handleCommitBridgeText = (val: string) => {
    if (!val) return;
    resetCompositionBridge();
    const res = insertTextAtCursor(rootRef.current, cursorRef.current, val);
    commitAst(res.root, res.cursor);
  };

  const handleInsertTool = (tool: VisualToolDef) => {
    resetCompositionBridge();
    if (tool.structure) {
      const res = insertStructureAtCursor(rootRef.current, cursorRef.current, tool.structure);
      commitAst(res.root, res.cursor);
    } else if (tool.symbol) {
      const res = insertSymbolAtCursor(
        rootRef.current,
        cursorRef.current,
        tool.symbol.text,
        tool.symbol.latex
      );
      commitAst(res.root, res.cursor);
    }
  };

  const handleStep = (dir: -1 | 1) => {
    resetCompositionBridge();
    const nextCursor = moveCursorHorizontal(rootRef.current, cursorRef.current, dir);
    commitAst(rootRef.current, nextCursor);
  };

  const handleJumpNext = () => {
    resetCompositionBridge();
    const nextCursor = jumpToNextEmptyOrSlot(rootRef.current, cursorRef.current);
    commitAst(rootRef.current, nextCursor);
  };

  const handleBackspace = () => {
    resetCompositionBridge();
    const res = backspaceAtCursor(rootRef.current, cursorRef.current);
    commitAst(res.root, res.cursor);
  };

  const handleClear = () => {
    resetCompositionBridge();
    const empty = createEmptyVRow();
    commitAst(empty, { rowId: empty.id, index: 0 });
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      handleJumpNext();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleStep(-1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleStep(1);
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      handleBackspace();
      return;
    }
    if (e.key === '^') {
      e.preventDefault();
      const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'pow');
      commitAst(res.root, res.cursor);
      return;
    }
    if (e.key === '_') {
      e.preventDefault();
      const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'sub');
      commitAst(res.root, res.cursor);
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'frac');
      commitAst(res.root, res.cursor);
      return;
    }
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      if (/[A-Za-z0-9+\-=<>()., |*]/.test(e.key) || ARABIC_CHAR_REGEX.test(e.key)) {
        e.preventDefault();
        handleInsertSym(e.key);
      }
    }
  };

  const activeTools =
    activeTab !== 'templates' ? VISUAL_TOOL_TABS[activeTab] : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white text-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag affordance on mobile bottom sheet */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-indigo-700">
          <span className="w-10 h-1 rounded-full bg-white/40" />
        </div>

        {/* Modal Header */}
        <div className="bg-gradient-to-r from-violet-700 via-indigo-700 to-blue-700 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FunctionSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                لوحة الرموز والهياكل الرياضية
              </h3>
              <p className="text-[11px] text-indigo-100 truncate">
                الموضع: {targetLabel} — اختر الرموز أو عدّل المعادلة مباشرة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/15 text-white transition-colors cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {/* 1. Interactive WYSIWYG Equation Box */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-700">
                مربع المعادلة النشط:
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleStep(-1)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                  title="تحريك المؤشر لليسار"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(1)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                  title="تحريك المؤشر لليمين"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleJumpNext}
                  className="flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold cursor-pointer"
                  title="الانتقال السريع إلى الخانة التالية مثل المقام"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>الخانة التالية ⇥</span>
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-bold cursor-pointer"
                  title="حذف للخلف"
                >
                  <Delete className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  title="مسح المعادلة"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Pure Visual Equation Canvas Box */}
            <div
              ref={canvasBoxRef}
              tabIndex={0}
              onKeyDown={handleCanvasKeyDown}
              onClick={() => {
                resetCompositionBridge();
                commitAst(rootRef.current, getLastCursor(rootRef.current));
                canvasBoxRef.current?.focus();
              }}
              dir="ltr"
              className="w-full min-h-[72px] bg-violet-50/45 border-2 border-violet-500 focus:border-violet-700 rounded-2xl px-4 py-3 flex items-center justify-center overflow-x-auto shadow-inner outline-none cursor-text"
            >
              <VisualRowEditor
                row={root}
                cursor={cursor}
                onSelectCursor={(c) => {
                  resetCompositionBridge();
                  commitAst(rootRef.current, c);
                  canvasBoxRef.current?.focus();
                }}
              />
            </div>

            {/* Instant Mobile & Desktop Keyboard Input Bridge */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <div className="relative flex-1 min-w-0">
                {kbBridgeVal.replace(/\u200B/g, '') === '' && (
                  <span className="pointer-events-none absolute inset-y-0 right-2.5 left-2.5 flex items-center text-xs text-slate-400 truncate select-none">
                    أو اكتب بكيبورد الجهاز هنا...
                  </span>
                )}
                <input
                  ref={kbInputRef}
                  type="text"
                  value={kbBridgeVal}
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  onFocus={(e) => {
                    const el = e.currentTarget;
                    if (!el.value) {
                      restoreSentinel(el);
                    } else if (el.value === KB_SENTINEL) {
                      try {
                        el.setSelectionRange(1, 1);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  onClick={(e) => {
                    const el = e.currentTarget;
                    if (!kbComposingRef.current && el.value === KB_SENTINEL) {
                      try {
                        el.setSelectionRange(1, 1);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  onCompositionStart={() => {
                    kbComposingRef.current = true;
                    compAnchorRef.current = cursorRef.current;
                    compCountRef.current = 0;
                  }}
                  onCompositionEnd={(e) => {
                    if (!kbComposingRef.current && !compAnchorRef.current) return;
                    const committed = e.currentTarget.value.replace(/\u200B/g, '');
                    kbComposingRef.current = false;
                    const anchor = compAnchorRef.current ?? cursorRef.current;
                    const res = replaceComposingRange(
                      rootRef.current,
                      anchor,
                      compCountRef.current,
                      committed
                    );
                    commitAst(res.root, res.cursor);
                    compAnchorRef.current = null;
                    compCountRef.current = 0;
                    restoreSentinel(e.currentTarget);
                  }}
                  onBeforeInput={(e) => {
                    const inputType = (e.nativeEvent as InputEvent)?.inputType;
                    const el = e.currentTarget;
                    if (
                      inputType === 'deleteContentBackward' &&
                      !kbComposingRef.current &&
                      el.value === KB_SENTINEL &&
                      (el.selectionStart ?? 1) === 0
                    ) {
                      e.preventDefault();
                      const res = backspaceAtCursor(rootRef.current, cursorRef.current);
                      commitAst(res.root, res.cursor);
                      restoreSentinel(el);
                    }
                  }}
                  onChange={(e) => {
                    const el = e.target;
                    const rawVal = el.value;
                    const cleanVal = rawVal.replace(/\u200B/g, '');

                    // Sentinel itself was deleted by Android soft-keyboard Backspace -> delete backward in purple box!
                    if (rawVal === '') {
                      if (kbComposingRef.current && compCountRef.current > 0) {
                        const anchor = compAnchorRef.current ?? cursorRef.current;
                        const cleared = replaceComposingRange(
                          rootRef.current,
                          anchor,
                          compCountRef.current,
                          ''
                        );
                        commitAst(cleared.root, cleared.cursor);
                      } else {
                        const res = backspaceAtCursor(rootRef.current, cursorRef.current);
                        commitAst(res.root, res.cursor);
                      }
                      kbComposingRef.current = false;
                      compAnchorRef.current = null;
                      compCountRef.current = 0;
                      restoreSentinel(el);
                      return;
                    }

                    if (kbComposingRef.current) {
                      setKbBridgeVal(rawVal);
                      const anchor = compAnchorRef.current ?? cursorRef.current;
                      compAnchorRef.current = anchor;
                      const res = replaceComposingRange(
                        rootRef.current,
                        anchor,
                        compCountRef.current,
                        cleanVal
                      );
                      compCountRef.current = res.insertedCount;
                      commitAst(res.root, res.cursor);
                      return;
                    }

                    if (compAnchorRef.current) {
                      compAnchorRef.current = null;
                      compCountRef.current = 0;
                      if (!cleanVal) {
                        restoreSentinel(el);
                        return;
                      }
                    }

                    if (cleanVal) {
                      if (cleanVal === '^') {
                        const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'pow');
                        commitAst(res.root, res.cursor);
                      } else if (cleanVal === '_') {
                        const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'sub');
                        commitAst(res.root, res.cursor);
                      } else if (cleanVal === '/') {
                        const res = insertStructureAtCursor(rootRef.current, cursorRef.current, 'frac');
                        commitAst(res.root, res.cursor);
                      } else {
                        const res = insertTextAtCursor(rootRef.current, cursorRef.current, cleanVal);
                        commitAst(res.root, res.cursor);
                      }
                    }
                    restoreSentinel(el);
                  }}
                  onKeyDown={(e) => {
                    if (kbComposingRef.current) return;
                    const cleanVal = e.currentTarget.value.replace(/\u200B/g, '');
                    if (e.key === 'Backspace' && !cleanVal) {
                      e.preventDefault();
                      handleBackspace();
                      return;
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      handleJumpNext();
                      return;
                    }
                    if (e.key === 'ArrowLeft' && !cleanVal) {
                      e.preventDefault();
                      handleStep(-1);
                      return;
                    }
                    if (e.key === 'ArrowRight' && !cleanVal) {
                      e.preventDefault();
                      handleStep(1);
                      return;
                    }
                  }}
                  aria-label="أو اكتب بكيبورد الجهاز هنا"
                  className="w-full bg-slate-50 border border-slate-200 focus:border-violet-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  kbInputRef.current?.focus();
                  restoreSentinel(kbInputRef.current);
                }}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                title="فتح لوحة مفاتيح الهاتف"
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 2. Built-in Math Mini-Keypad */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-1.5" dir="ltr">
            <div className="flex flex-wrap gap-1 justify-center">
              {MINI_KEYPAD_VARS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    if (v === 'f(x)') {
                      handleCommitBridgeText('f(x)');
                    } else {
                      handleInsertSym(v);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-violet-50 text-violet-950 border border-slate-200 text-xs font-serif italic font-bold shadow-2xs cursor-pointer active:scale-95"
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 justify-center">
              {MINI_KEYPAD_NUMS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleInsertSym(k)}
                  className="min-w-[30px] px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 text-xs font-bold shadow-2xs cursor-pointer active:scale-95"
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 justify-center">
              {MINI_KEYPAD_OPS.map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => handleInsertSym(op)}
                  className="min-w-[32px] px-2 py-1.5 rounded-lg bg-white hover:bg-violet-50 text-slate-900 border border-slate-200 text-xs font-bold shadow-2xs cursor-pointer active:scale-95"
                >
                  {op}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Categorized Visual Math Tools Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setActiveTab('structures')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'structures'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              كسور وجذور وأسس
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ops_cmp')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'ops_cmp'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              العمليات والمتباينات
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sets_geo')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'sets_geo'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              المجموعات والهندسة
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calc_trig')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'calc_trig'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              مثلثات وتفاضل وتكامل
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'templates'
                  ? 'bg-purple-600 text-white shadow-2xs'
                  : 'bg-purple-50 text-purple-800 border border-purple-200 hover:bg-purple-100'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>قوالب جاهزة</span>
            </button>
          </div>

          {/* 4. Active Tab Buttons Grid */}
          {activeTab === 'templates' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MATH_QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    resetCompositionBridge();
                    const nextRoot = latexToVMath(tpl.expr);
                    commitAst(nextRoot, getLastCursor(nextRoot));
                  }}
                  className="flex items-center justify-between gap-2 bg-slate-50 hover:bg-purple-50 border border-slate-200 hover:border-purple-300 rounded-xl px-3 py-2.5 text-right transition-colors cursor-pointer active:scale-[0.99]"
                >
                  <span className="text-[11px] font-bold text-slate-700 shrink-0">
                    {tpl.label}
                  </span>
                  <div dir="ltr" className="overflow-x-auto py-0.5">
                    <MathExpressionSvg
                      expr={tpl.expr}
                      fontSize={13.5}
                      color="#0f172a"
                    />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1.5">
              {activeTools.map((tool) => (
                <button
                  key={tool.title + tool.label}
                  type="button"
                  onClick={() => handleInsertTool(tool)}
                  title={tool.title}
                  className="flex flex-col items-center justify-center gap-1 min-h-[58px] px-1.5 py-2 rounded-xl bg-white hover:bg-violet-50 border border-slate-200 hover:border-violet-300 shadow-2xs transition-all cursor-pointer active:scale-95"
                >
                  <div dir="ltr" className="flex items-center justify-center min-h-[24px]">
                    <MathExpressionSvg
                      expr={tool.previewExpr}
                      fontSize={14}
                      color="#0f172a"
                    />
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 leading-tight text-center">
                    {tool.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'edit' && onDeleteEquation && (
              <button
                type="button"
                onClick={onDeleteEquation}
                className="flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف المربع</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'insert' && (
              <button
                type="button"
                disabled={!hasRealContent}
                onClick={() => onConfirm(compiledExpr, true)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                title="إضافة المعادلة في نقطة فرعية جديدة داخل السؤال"
              >
                إضافة كنقطة جديدة
              </button>
            )}
            <button
              id="confirm_math_equation_btn"
              type="button"
              disabled={!hasRealContent}
              onClick={() => onConfirm(compiledExpr, false)}
              className="flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-black shadow-sm transition-all cursor-pointer disabled:opacity-50 active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>
                {mode === 'edit' ? 'تطبيق في المربع' : 'إدراج المربع في النص'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
