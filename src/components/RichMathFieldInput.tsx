import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ARABIC_CHAR_REGEX,
  formatBlankLineToken,
  hasArabicText,
  hasBlankTokens,
} from '../utils/examMath';
import {
  applyRichFormatOnVisibleRange,
  insertMathTokenAtVisibleOffset,
  markupToStyledChars,
  readDomStyledCharsAndSelection,
  renderRichMarkupIntoDom,
  restoreVisibleSelectionInDom,
  serializeRichDomToMarkup,
  StyledChar,
  styledCharsToMarkup,
} from '../utils/examRichText';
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
import { VisualRowEditor } from './VisualMathEditor';
import { Check, Sparkles, Trash2 } from 'lucide-react';

interface SegmentText {
  kind: 'text';
  start: number;
  end: number;
  text: string;
}

interface SegmentMath {
  kind: 'math';
  eqIdx: number;
  raw: string;
  start: number;
  end: number;
}

interface SegmentBlank {
  kind: 'blank';
  blankIdx: number;
  style: 'solid' | 'dotted';
  start: number;
  end: number;
}

type FieldSegment = SegmentText | SegmentMath | SegmentBlank;

function parseFieldSegments(value: string): FieldSegment[] {
  const segments: FieldSegment[] = [];
  const regex = /⟦([^⟦⟧]*)⟧|⟪blank:(solid|dotted)⟫/g;
  let lastIdx = 0;
  let eqCounter = 0;
  let blankCounter = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value)) !== null) {
    if (match.index >= lastIdx) {
      segments.push({
        kind: 'text',
        start: lastIdx,
        end: match.index,
        text: value.slice(lastIdx, match.index),
      });
    }
    if (match[2]) {
      segments.push({
        kind: 'blank',
        blankIdx: blankCounter++,
        style: match[2] === 'dotted' ? 'dotted' : 'solid',
        start: match.index,
        end: regex.lastIndex,
      });
    } else {
      segments.push({
        kind: 'math',
        eqIdx: eqCounter++,
        raw: (match[1] || '').trim(),
        start: match.index,
        end: regex.lastIndex,
      });
    }
    lastIdx = regex.lastIndex;
  }

  segments.push({
    kind: 'text',
    start: lastIdx,
    end: value.length,
    text: value.slice(lastIdx),
  });

  return segments;
}

interface RichEditableBoxProps {
  value: string;
  dir: 'rtl' | 'ltr';
  multiline: boolean;
  rows?: number;
  inlineSpan?: boolean;
  isTrailingSegment?: boolean;
  canvasMode?: boolean;
  isPlaceholderTarget?: boolean;
  placeholder?: string;
  spellCheck?: boolean;
  stopKeyDownPropagation?: boolean;
  className?: string;
  style?: React.CSSProperties;
  elementRef: (el: HTMLElement | null) => void;
  onFocusBox: () => void;
  onUpdateMarkup: (nextMarkup: string, visStart: number, visEnd: number) => void;
  onSelectionChangeVis: (visStart: number, visEnd: number) => void;
  onApplyShortcutFormat?: (action: 'bold' | 'underline') => void;
  onBackspaceAtZero?: () => void;
  onEnterSingleLine?: () => void;
}

const RichEditableBox: React.FC<RichEditableBoxProps> = ({
  value,
  dir,
  multiline,
  rows = 2,
  inlineSpan = false,
  isTrailingSegment = true,
  canvasMode = false,
  isPlaceholderTarget = true,
  placeholder,
  spellCheck,
  stopKeyDownPropagation,
  className = '',
  style,
  elementRef,
  onFocusBox,
  onUpdateMarkup,
  onSelectionChangeVis,
  onApplyShortcutFormat,
  onBackspaceAtZero,
  onEnterSingleLine,
}) => {
  const localElRef = useRef<HTMLElement | null>(null);
  const composingRef = useRef(false);
  const lastRenderedValueRef = useRef<string | null>(null);
  const lastEnterTsRef = useRef<number>(0);
  const onSelectionChangeVisRef = useRef(onSelectionChangeVis);
  onSelectionChangeVisRef.current = onSelectionChangeVis;

  const appendTrailingBreak = !inlineSpan || isTrailingSegment;

  useEffect(() => {
    const handleSelectionChange = () => {
      const el = localElRef.current;
      if (!el || composingRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) {
        return;
      }
      const { chars, visStart, visEnd } = readDomStyledCharsAndSelection(el, multiline);
      if (visStart !== null && visEnd !== null) {
        if (visEnd > visStart || document.activeElement === el) {
          onSelectionChangeVisRef.current(visStart, visEnd);
        } else if (chars.length === 0) {
          onSelectionChangeVisRef.current(0, 0);
        }
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [multiline]);

  useLayoutEffect(() => {
    const el = localElRef.current;
    if (!el) return;

    const domSerialized = serializeRichDomToMarkup(el, multiline);
    if (lastRenderedValueRef.current === null || domSerialized !== value) {
      // Preserve live selection if element currently holds focus
      let savedVis: { start: number; end: number } | null = null;
      if (document.activeElement === el) {
        const { visStart, visEnd } = readDomStyledCharsAndSelection(el, multiline);
        if (visStart !== null && visEnd !== null) {
          savedVis = { start: visStart, end: visEnd };
        }
      }

      renderRichMarkupIntoDom(el, value, multiline, appendTrailingBreak);
      lastRenderedValueRef.current = value;

      if (savedVis) {
        restoreVisibleSelectionInDom(el, savedVis.start, savedVis.end);
      }
    }
  }, [value, multiline, appendTrailingBreak]);

  const emitChange = (el: HTMLElement) => {
    const { chars, visStart, visEnd } = readDomStyledCharsAndSelection(el, multiline);
    if (chars.length === 0) {
      // Clear any leftover browser sentinel <br>/<span> so CSS :empty placeholder displays cleanly
      el.replaceChildren();
    }
    const nextMarkup = serializeRichDomToMarkup(el, multiline);
    lastRenderedValueRef.current = nextMarkup;
    const fallbackLen = chars.length;
    onUpdateMarkup(
      nextMarkup,
      visStart ?? fallbackLen,
      visEnd ?? fallbackLen
    );
  };

  const syncSelection = (el: HTMLElement) => {
    const { chars, visStart, visEnd } = readDomStyledCharsAndSelection(el, multiline);
    const fallbackLen = chars.length;
    onSelectionChangeVis(visStart ?? fallbackLen, visEnd ?? fallbackLen);
  };

  const insertNewlineAtSelection = (el: HTMLElement) => {
    const { chars, visStart, visEnd } = readDomStyledCharsAndSelection(el, multiline);
    const s = Math.max(0, Math.min(chars.length, visStart ?? chars.length));
    const e = Math.max(s, Math.min(chars.length, visEnd ?? s));
    const styleSource = s > 0 ? chars[s - 1] : chars[s];
    const nlChar: StyledChar = {
      ch: '\n',
      bold: styleSource?.bold ?? false,
      underline: styleSource?.underline ?? false,
      color: styleSource?.color ?? '#000000',
    };
    const nextChars = [...chars.slice(0, s), nlChar, ...chars.slice(e)];
    const nextMarkup = styledCharsToMarkup(nextChars);
    renderRichMarkupIntoDom(el, nextMarkup, multiline, appendTrailingBreak);
    lastRenderedValueRef.current = nextMarkup;
    const nextCaret = s + 1;
    restoreVisibleSelectionInDom(el, nextCaret, nextCaret);
    onUpdateMarkup(nextMarkup, nextCaret, nextCaret);
  };

  const isEmpty = value.length === 0;
  const Tag = inlineSpan ? 'span' : 'div';
  const minHeightClass = inlineSpan
    ? isEmpty
      ? 'inline-block min-w-[22px] min-h-[1.35em] align-baseline hover:bg-slate-100/70'
      : 'inline'
    : canvasMode
    ? multiline
      ? 'min-h-[1.8em]'
      : 'min-h-[1.35em]'
    : multiline
    ? rows >= 4
      ? 'min-h-[88px]'
      : 'min-h-[58px]'
    : 'min-h-[34px]';

  const placeholderCss = isPlaceholderTarget
    ? 'empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 empty:before:font-normal empty:before:pointer-events-none'
    : '';

  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        localElRef.current = el;
        elementRef(el);
      }}
      role="textbox"
      aria-multiline={multiline}
      contentEditable
      suppressContentEditableWarning
      dir={dir}
      spellCheck={spellCheck}
      data-placeholder={isPlaceholderTarget ? placeholder || '' : ''}
      style={{ whiteSpace: 'break-spaces', wordBreak: 'break-word', ...style }}
      onFocus={(e: React.FocusEvent<HTMLElement>) => {
        onFocusBox();
        syncSelection(e.currentTarget);
      }}
      onMouseUp={(e: React.MouseEvent<HTMLElement>) => {
        syncSelection(e.currentTarget);
      }}
      onTouchEnd={(e: React.TouchEvent<HTMLElement>) => {
        syncSelection(e.currentTarget);
      }}
      onSelect={(e: React.SyntheticEvent<HTMLElement>) => {
        syncSelection(e.currentTarget);
      }}
      onKeyUp={(e: React.KeyboardEvent<HTMLElement>) => {
        if (!composingRef.current) {
          syncSelection(e.currentTarget);
        }
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={(e: React.CompositionEvent<HTMLElement>) => {
        composingRef.current = false;
        emitChange(e.currentTarget);
      }}
      onInput={(e: React.FormEvent<HTMLElement>) => {
        const isComposingEvent = (e.nativeEvent as InputEvent)?.isComposing;
        if (composingRef.current && isComposingEvent === false) {
          composingRef.current = false;
        }
        if (!composingRef.current) {
          emitChange(e.currentTarget);
        }
      }}
      onBeforeInput={(e: React.FormEvent<HTMLElement>) => {
        if (!multiline) return;
        const inputType = (e.nativeEvent as InputEvent)?.inputType;
        if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
          composingRef.current = false;
          e.preventDefault();
          if (Date.now() - lastEnterTsRef.current > 40) {
            lastEnterTsRef.current = Date.now();
            insertNewlineAtSelection(e.currentTarget);
          }
        }
      }}
      onPaste={(e: React.ClipboardEvent<HTMLElement>) => {
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain');
        const cleaned = multiline ? plain : plain.replace(/[\r\n]+/g, ' ');
        document.execCommand('insertText', false, cleaned);
      }}
      onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => {
        if (stopKeyDownPropagation) e.stopPropagation();
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          const lower = e.key.toLowerCase();
          if (lower === 'b' && onApplyShortcutFormat) {
            e.preventDefault();
            onApplyShortcutFormat('bold');
            return;
          }
          if (lower === 'u' && onApplyShortcutFormat) {
            e.preventDefault();
            onApplyShortcutFormat('underline');
            return;
          }
        }
        if (e.key === 'Enter' || e.keyCode === 13) {
          composingRef.current = false;
          e.preventDefault();
          if (!multiline) {
            onEnterSingleLine?.();
          } else if (Date.now() - lastEnterTsRef.current > 40) {
            lastEnterTsRef.current = Date.now();
            insertNewlineAtSelection(e.currentTarget);
          }
          return;
        }
        if (e.key === 'Backspace' && !composingRef.current && onBackspaceAtZero) {
          const { visStart, visEnd } = readDomStyledCharsAndSelection(
            e.currentTarget,
            multiline
          );
          if (visStart === 0 && visEnd === 0) {
            e.preventDefault();
            onBackspaceAtZero();
          }
        }
      }}
      className={
        inlineSpan
          ? canvasMode
            ? `relative z-[2] outline-none text-inherit cursor-text rounded transition-colors ${minHeightClass} ${placeholderCss} ${className}`
            : `relative z-[2] outline-none text-slate-900 font-medium text-xs leading-relaxed cursor-text rounded transition-colors ${minHeightClass} ${placeholderCss} ${className}`
          : `outline-none cursor-text ${minHeightClass} ${placeholderCss} ${className}`
      }
    />
  );
};

export interface VisualRichTextHandle {
  applyRichStyle: (
    action: 'bold' | 'underline' | 'color',
    colorHex?: string
  ) => boolean;
  focusField: () => void;
}

export interface VisualRichTextInputProps {
  value: string;
  onChange: (nextVal: string) => void;
  dir?: 'rtl' | 'ltr';
  multiline?: boolean;
  rows?: number;
  spellCheck?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  canvasMode?: boolean;
  onFocusField?: () => void;
}

export const VisualRichTextInput = forwardRef<
  VisualRichTextHandle,
  VisualRichTextInputProps
>(
  (
    {
      value,
      onChange,
      dir = 'rtl',
      multiline = false,
      rows = 2,
      spellCheck,
      placeholder,
      className = '',
      style,
      canvasMode = false,
      onFocusField,
    },
    ref
  ) => {
    const effectiveDir: 'rtl' | 'ltr' =
      dir === 'rtl' || hasArabicText(value) ? 'rtl' : 'ltr';

    const boxRef = useRef<HTMLElement | null>(null);
    const trackedVisRef = useRef<{ start: number; end: number }>({
      start: markupToStyledChars(value).length,
      end: markupToStyledChars(value).length,
    });
    const pendingRestoreRef = useRef<{ start: number; end: number } | null>(null);

    useLayoutEffect(() => {
      if (pendingRestoreRef.current && boxRef.current) {
        const { start, end } = pendingRestoreRef.current;
        pendingRestoreRef.current = null;
        requestAnimationFrame(() => {
          if (boxRef.current) {
            restoreVisibleSelectionInDom(boxRef.current, start, end);
          }
        });
      }
    }, [value]);

    const applyStyle = (
      action: 'bold' | 'underline' | 'color',
      colorHex?: string
    ): boolean => {
      let s = trackedVisRef.current.start;
      let e = trackedVisRef.current.end;

      if (boxRef.current) {
        const live = readDomStyledCharsAndSelection(boxRef.current, multiline);
        if (live.visStart !== null && live.visEnd !== null && live.visEnd > live.visStart) {
          s = live.visStart;
          e = live.visEnd;
        }
      }

      const res = applyRichFormatOnVisibleRange(value, s, e, action, colorHex);
      if (!res.applied) return false;

      trackedVisRef.current = { start: res.nextVisStart, end: res.nextVisEnd };
      pendingRestoreRef.current = { start: res.nextVisStart, end: res.nextVisEnd };
      onChange(res.nextMarkup);
      return true;
    };

    useImperativeHandle(ref, () => ({
      applyRichStyle: applyStyle,
      focusField: () => {
        if (boxRef.current) {
          const len = markupToStyledChars(value).length;
          restoreVisibleSelectionInDom(boxRef.current, len, len);
        }
      },
    }));

    return (
      <RichEditableBox
        value={value}
        dir={effectiveDir}
        multiline={multiline}
        rows={rows}
        inlineSpan={false}
        canvasMode={canvasMode}
        isPlaceholderTarget
        placeholder={placeholder}
        spellCheck={spellCheck}
        className={className}
        style={style}
        elementRef={(el) => {
          boxRef.current = el;
        }}
        onFocusBox={() => onFocusField?.()}
        onSelectionChangeVis={(vs, ve) => {
          trackedVisRef.current = { start: vs, end: ve };
        }}
        onUpdateMarkup={(nextVal, vs, ve) => {
          trackedVisRef.current = { start: vs, end: ve };
          onChange(nextVal);
        }}
        onApplyShortcutFormat={(act) => {
          applyStyle(act);
        }}
      />
    );
  }
);

VisualRichTextInput.displayName = 'VisualRichTextInput';

export interface RichMathFieldHandle {
  insertInlineEquationBox: () => void;
  insertInlineBlankLine: (style?: 'solid' | 'dotted') => void;
  insertBlankSpaceSmart: (style?: 'solid' | 'dotted') => void;
  isDomFocused: () => boolean;
  focusField: () => void;
  applyRichStyle: (
    action: 'bold' | 'underline' | 'color',
    colorHex?: string
  ) => boolean;
  getSelectionRange: () => { start: number; end: number };
  restoreSelectionRange: (start: number, end: number) => void;
}

export interface RichMathFieldInputProps {
  value: string;
  onChange: (nextVal: string) => void;
  dir?: 'rtl' | 'ltr';
  multiline?: boolean;
  rows?: number;
  spellCheck?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  inputRef?: (el: HTMLInputElement | null) => void;
  onTrackCursor?: (startOffset: number, endOffset: number) => void;
  onFocusField?: () => void;
  onEditEquation: (eqIdx: number, rawExpr: string) => void;
  onSelectBlankLine?: (blankIdx: number, style: 'solid' | 'dotted') => void;
  activeBlankIdx?: number | null;
  stopKeyDownPropagation?: boolean;
  canvasMode?: boolean;
}

export const RichMathFieldInput = forwardRef<
  RichMathFieldHandle,
  RichMathFieldInputProps
>(
  (
    {
      value,
      onChange,
      dir = 'rtl',
      multiline = false,
      rows = 2,
      spellCheck,
      placeholder,
      className = '',
      style,
      onTrackCursor,
      onFocusField,
      onEditEquation,
      onSelectBlankLine,
      activeBlankIdx = null,
      stopKeyDownPropagation = false,
      canvasMode = false,
    },
    ref
  ) => {
    const effectiveDir: 'rtl' | 'ltr' =
      dir === 'rtl' || hasArabicText(value) ? 'rtl' : 'ltr';

    const hasInlineBoxes = /⟦[^⟦⟧]*⟧|⟪blank:(?:solid|dotted)⟫/.test(value);

    const [activeEqIdx, setActiveEqIdx] = useState<number | null>(null);
    const [mathRoot, setMathRoot] = useState<VMathRow>(() => createEmptyVRow());
    const [mathCursor, setMathCursor] = useState<VMathCursor>({
      rowId: '',
      index: 0,
    });

    const plainBoxRef = useRef<HTMLElement | null>(null);
    const spanRefs = useRef<Record<number, HTMLElement | null>>({});
    const mathHiddenInputRef = useRef<HTMLInputElement | null>(null);
    const mathComposingRef = useRef(false);
    const mathCompAnchorRef = useRef<VMathCursor | null>(null);
    const mathCompCountRef = useRef(0);
    const mathRootRef = useRef(mathRoot);
    const mathCursorRef = useRef(mathCursor);
    mathRootRef.current = mathRoot;
    mathCursorRef.current = mathCursor;

    // Tracks visible offsets: when !hasInlineBoxes, segIdx = -1 over full `value`;
    // when hasInlineBoxes, segIdx = sIdx over that SegmentText.
    const activeSegIdxRef = useRef<number>(-1);
    const trackedVisRef = useRef<{ start: number; end: number }>({
      start: markupToStyledChars(value).length,
      end: markupToStyledChars(value).length,
    });
    const pendingRestoreRef = useRef<{
      segIdx: number;
      start: number;
      end: number;
    } | null>(null);
    const lastCompiledRef = useRef<string>('');
    const pendingFocusAfterIdxRef = useRef<number | null>(null);

    const updateTrackedVis = (segIdx: number, s: number, e: number) => {
      activeSegIdxRef.current = segIdx;
      trackedVisRef.current = { start: s, end: e };
      onTrackCursor?.(s, e);
    };

    useLayoutEffect(() => {
      if (!pendingRestoreRef.current) return;
      const { segIdx, start, end } = pendingRestoreRef.current;
      pendingRestoreRef.current = null;
      const targetEl =
        segIdx === -1 ? plainBoxRef.current : spanRefs.current[segIdx];
      if (targetEl) {
        requestAnimationFrame(() => {
          restoreVisibleSelectionInDom(targetEl, start, end);
        });
      }
    }, [value]);

    // Sync external edits (like Symbols Modal confirm or Undo/Redo) into active AST
    useEffect(() => {
      if (activeEqIdx === null) return;
      const segs = parseFieldSegments(value);
      const targetSeg = segs.find(
        (s): s is SegmentMath => s.kind === 'math' && s.eqIdx === activeEqIdx
      );
      if (!targetSeg) {
        setActiveEqIdx(null);
        return;
      }
      if (targetSeg.raw !== lastCompiledRef.current) {
        const parsed = targetSeg.raw
          ? latexToVMath(targetSeg.raw)
          : createEmptyVRow();
        setMathRoot(parsed);
        setMathCursor(getLastCursor(parsed));
        lastCompiledRef.current = targetSeg.raw;
      }
    }, [value, activeEqIdx]);

    const focusInlineMathSentinel = () => {
      const el = mathHiddenInputRef.current;
      if (!el) return;
      el.focus();
      if (!mathComposingRef.current) {
        el.value = '\u200B';
        try {
          el.setSelectionRange(1, 1);
        } catch {
          // ignore
        }
      }
    };

    const activateEquationAt = (eqIdx: number, raw: string) => {
      const parsed = raw ? latexToVMath(raw) : createEmptyVRow();
      lastCompiledRef.current = raw;
      mathRootRef.current = parsed;
      const endCur = getLastCursor(parsed);
      mathCursorRef.current = endCur;
      setMathRoot(parsed);
      setMathCursor(endCur);
      setActiveEqIdx(eqIdx);
      setTimeout(() => {
        focusInlineMathSentinel();
      }, 20);
    };

    const replaceEqTokenByIdx = (
      sourceVal: string,
      targetIdx: number,
      newRawExpr: string | null
    ): string => {
      const regex = /⟦([^⟦⟧]*)⟧/g;
      let idx = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(sourceVal)) !== null) {
        if (idx === targetIdx) {
          const before = sourceVal.slice(0, match.index);
          const after = sourceVal.slice(regex.lastIndex);
          if (newRawExpr === null) {
            const joined =
              before.replace(/[ \t]+$/, '') +
              (before.trim() && after.trim() ? ' ' : '') +
              after.replace(/^[ \t]+/, '');
            return joined;
          }
          return `${before}⟦${newRawExpr}⟧${after}`;
        }
        idx++;
      }
      return sourceVal;
    };

    const commitAstChange = (nextRoot: VMathRow, nextCursor: VMathCursor) => {
      if (activeEqIdx === null) return;
      mathRootRef.current = nextRoot;
      mathCursorRef.current = nextCursor;
      setMathRoot(nextRoot);
      setMathCursor(nextCursor);
      const compiled = vmathToLatex(nextRoot);
      lastCompiledRef.current = compiled;
      const nextFull = replaceEqTokenByIdx(value, activeEqIdx, compiled);
      onChange(nextFull);
    };

    const closeActiveEquationBox = (moveCaretAfter = false) => {
      if (activeEqIdx === null) return;
      const closingIdx = activeEqIdx;
      const compiled = vmathToLatex(mathRoot).trim();
      setActiveEqIdx(null);

      if (!compiled) {
        const cleaned = replaceEqTokenByIdx(value, closingIdx, null);
        lastCompiledRef.current = '';
        onChange(cleaned);
        return;
      }

      if (moveCaretAfter) {
        pendingFocusAfterIdxRef.current = closingIdx;
      }
    };

    useEffect(() => {
      if (pendingFocusAfterIdxRef.current !== null && activeEqIdx === null) {
        const targetEqIdx = pendingFocusAfterIdxRef.current;
        pendingFocusAfterIdxRef.current = null;
        const segs = parseFieldSegments(value);
        const mathPos = segs.findIndex(
          (s) => s.kind === 'math' && s.eqIdx === targetEqIdx
        );
        const nextTextIdx = mathPos !== -1 ? mathPos + 1 : segs.length - 1;
        const spanEl = spanRefs.current[nextTextIdx];
        if (spanEl) {
          setTimeout(() => restoreVisibleSelectionInDom(spanEl, 0, 0), 10);
        }
      }
    }, [activeEqIdx, value]);

    const applyRichStyleInternal = (
      action: 'bold' | 'underline' | 'color',
      colorHex?: string,
      segIdxOverride?: number
    ): boolean => {
      if (!hasInlineBoxes) {
        let s = trackedVisRef.current.start;
        let e = trackedVisRef.current.end;
        if (plainBoxRef.current) {
          const live = readDomStyledCharsAndSelection(plainBoxRef.current, multiline);
          if (live.visStart !== null && live.visEnd !== null && live.visEnd > live.visStart) {
            s = live.visStart;
            e = live.visEnd;
          }
        }
        const res = applyRichFormatOnVisibleRange(value, s, e, action, colorHex);
        if (!res.applied) return false;
        trackedVisRef.current = { start: res.nextVisStart, end: res.nextVisEnd };
        pendingRestoreRef.current = {
          segIdx: -1,
          start: res.nextVisStart,
          end: res.nextVisEnd,
        };
        onChange(res.nextMarkup);
        return true;
      }

      const segs = parseFieldSegments(value);
      let chosenSegIdx =
        segIdxOverride !== undefined ? segIdxOverride : activeSegIdxRef.current;

      // Check which span currently holds DOM selection if any
      for (let i = 0; i < segs.length; i++) {
        if (segs[i].kind !== 'text') continue;
        const sp = spanRefs.current[i];
        if (sp) {
          const live = readDomStyledCharsAndSelection(sp, multiline);
          if (live.visStart !== null && live.visEnd !== null && live.visEnd > live.visStart) {
            chosenSegIdx = i;
            const segObj = segs[i] as SegmentText;
            const res = applyRichFormatOnVisibleRange(
              segObj.text,
              live.visStart,
              live.visEnd,
              action,
              colorHex
            );
            if (!res.applied) return false;
            const nextFull =
              value.slice(0, segObj.start) + res.nextMarkup + value.slice(segObj.end);
            activeSegIdxRef.current = i;
            trackedVisRef.current = {
              start: res.nextVisStart,
              end: res.nextVisEnd,
            };
            pendingRestoreRef.current = {
              segIdx: i,
              start: res.nextVisStart,
              end: res.nextVisEnd,
            };
            onChange(nextFull);
            return true;
          }
        }
      }

      const segCandidate = segs[chosenSegIdx];
      if (!segCandidate || segCandidate.kind !== 'text') return false;

      const res = applyRichFormatOnVisibleRange(
        segCandidate.text,
        trackedVisRef.current.start,
        trackedVisRef.current.end,
        action,
        colorHex
      );
      if (!res.applied) return false;
      const nextFull =
        value.slice(0, segCandidate.start) +
        res.nextMarkup +
        value.slice(segCandidate.end);
      activeSegIdxRef.current = chosenSegIdx;
      trackedVisRef.current = {
        start: res.nextVisStart,
        end: res.nextVisEnd,
      };
      pendingRestoreRef.current = {
        segIdx: chosenSegIdx,
        start: res.nextVisStart,
        end: res.nextVisEnd,
      };
      onChange(nextFull);
      return true;
    };

    useImperativeHandle(ref, () => ({
      insertInlineEquationBox: () => {
        onFocusField?.();
        if (activeEqIdx !== null) {
          mathHiddenInputRef.current?.focus();
          return;
        }

        if (!hasInlineBoxes) {
          let s = trackedVisRef.current.start;
          let e = trackedVisRef.current.end;
          if (plainBoxRef.current) {
            const live = readDomStyledCharsAndSelection(plainBoxRef.current, multiline);
            if (live.visStart !== null && live.visEnd !== null) {
              s = live.visStart;
              e = live.visEnd;
            }
          }
          const nextVal = insertMathTokenAtVisibleOffset(value, s, e, '⟦⟧');
          const emptyAst = createEmptyVRow();
          const startCur = { rowId: emptyAst.id, index: 0 };
          lastCompiledRef.current = '';
          mathRootRef.current = emptyAst;
          mathCursorRef.current = startCur;
          setMathRoot(emptyAst);
          setMathCursor(startCur);
          setActiveEqIdx(0);
          onChange(nextVal);
          setTimeout(() => {
            focusInlineMathSentinel();
          }, 30);
          return;
        }

        const segs = parseFieldSegments(value);
        let chosenIdx = activeSegIdxRef.current;
        if (!segs[chosenIdx] || segs[chosenIdx].kind !== 'text') {
          chosenIdx = segs.length - 1;
        }
        const targetSeg = segs[chosenIdx];
        if (!targetSeg || targetSeg.kind !== 'text') return;

        let localS = trackedVisRef.current.start;
        let localE = trackedVisRef.current.end;
        const sp = spanRefs.current[chosenIdx];
        if (sp) {
          const live = readDomStyledCharsAndSelection(sp, multiline);
          if (live.visStart !== null && live.visEnd !== null) {
            localS = live.visStart;
            localE = live.visEnd;
          }
        }

        const updatedSegText = insertMathTokenAtVisibleOffset(
          targetSeg.text,
          localS,
          localE,
          '⟦⟧'
        );
        const beforeFull = value.slice(0, targetSeg.start);
        const beforeMatches = beforeFull.match(/⟦[^⟦⟧]*⟧/g);
        const newEqIdx = beforeMatches ? beforeMatches.length : 0;

        const nextVal =
          beforeFull + updatedSegText + value.slice(targetSeg.end);

        const emptyAst = createEmptyVRow();
        const startCur = { rowId: emptyAst.id, index: 0 };
        lastCompiledRef.current = '';
        mathRootRef.current = emptyAst;
        mathCursorRef.current = startCur;
        setMathRoot(emptyAst);
        setMathCursor(startCur);
        setActiveEqIdx(newEqIdx);
        onChange(nextVal);
        setTimeout(() => {
          focusInlineMathSentinel();
        }, 30);
      },
      insertInlineBlankLine: (blankStyle: 'solid' | 'dotted' = 'solid') => {
        onFocusField?.();
        const token = formatBlankLineToken(blankStyle);
        if (!hasInlineBoxes) {
          let s = trackedVisRef.current.start;
          let e = trackedVisRef.current.end;
          if (plainBoxRef.current) {
            const live = readDomStyledCharsAndSelection(plainBoxRef.current, multiline);
            if (live.visStart !== null && live.visEnd !== null) {
              s = live.visStart;
              e = live.visEnd;
            }
          }
          const nextVal = insertMathTokenAtVisibleOffset(value, s, e, token);
          activeSegIdxRef.current = 2;
          trackedVisRef.current = { start: 0, end: 0 };
          pendingRestoreRef.current = { segIdx: 2, start: 0, end: 0 };
          onChange(nextVal);
          onSelectBlankLine?.(0, blankStyle);
          return;
        }

        const segs = parseFieldSegments(value);
        let chosenIdx = activeSegIdxRef.current;
        if (!segs[chosenIdx] || segs[chosenIdx].kind !== 'text') {
          chosenIdx = segs.length - 1;
        }
        const targetSeg = segs[chosenIdx];
        if (!targetSeg || targetSeg.kind !== 'text') return;

        let localS = trackedVisRef.current.start;
        let localE = trackedVisRef.current.end;
        const sp = spanRefs.current[chosenIdx];
        if (sp) {
          const live = readDomStyledCharsAndSelection(sp, multiline);
          if (live.visStart !== null && live.visEnd !== null) {
            localS = live.visStart;
            localE = live.visEnd;
          }
        }

        const updatedSegText = insertMathTokenAtVisibleOffset(
          targetSeg.text,
          localS,
          localE,
          token
        );
        const beforeFull = value.slice(0, targetSeg.start);
        const beforeBlanks = beforeFull.match(/⟪blank:(?:solid|dotted)⟫/g);
        const newBlankIdx = beforeBlanks ? beforeBlanks.length : 0;
        const nextVal = beforeFull + updatedSegText + value.slice(targetSeg.end);
        const nextSegs = parseFieldSegments(nextVal);
        const afterBlankSegIdx = Math.min(
          nextSegs.length - 1,
          nextSegs.findIndex((sg) => sg.kind === 'blank' && sg.blankIdx === newBlankIdx) + 1
        );
        activeSegIdxRef.current = Math.max(0, afterBlankSegIdx);
        trackedVisRef.current = { start: 0, end: 0 };
        pendingRestoreRef.current = { segIdx: Math.max(0, afterBlankSegIdx), start: 0, end: 0 };
        onChange(nextVal);
        onSelectBlankLine?.(newBlankIdx, blankStyle);
      },
      insertBlankSpaceSmart: (blankStyle: 'solid' | 'dotted' = 'solid') => {
        onFocusField?.();
        const token = formatBlankLineToken(blankStyle);

        if (!hasInlineBoxes) {
          let s = trackedVisRef.current.start;
          let e = trackedVisRef.current.end;
          if (plainBoxRef.current) {
            const live = readDomStyledCharsAndSelection(plainBoxRef.current, multiline);
            if (live.visStart !== null && live.visEnd !== null) {
              s = live.visStart;
              e = live.visEnd;
            }
          }
          const nextVal = insertMathTokenAtVisibleOffset(value, s, e, token);
          activeSegIdxRef.current = 2;
          trackedVisRef.current = { start: 0, end: 0 };
          pendingRestoreRef.current = { segIdx: 2, start: 0, end: 0 };
          onChange(nextVal);
          onSelectBlankLine?.(0, blankStyle);
          return;
        }

        const segs = parseFieldSegments(value);
        let chosenIdx = activeSegIdxRef.current;
        if (!segs[chosenIdx] || segs[chosenIdx].kind !== 'text') {
          chosenIdx = segs.length - 1;
        }
        const targetSeg = segs[chosenIdx];
        if (!targetSeg || targetSeg.kind !== 'text') return;

        let localS = trackedVisRef.current.start;
        let localE = trackedVisRef.current.end;
        const sp = spanRefs.current[chosenIdx];
        if (sp) {
          const live = readDomStyledCharsAndSelection(sp, multiline);
          if (live.visStart !== null && live.visEnd !== null) {
            localS = live.visStart;
            localE = live.visEnd;
          }
        }

        const segChars = markupToStyledChars(targetSeg.text);
        const clampedVis = Math.max(0, Math.min(segChars.length, localS));
        const nlCountBefore = segChars.slice(0, clampedVis).filter((c) => c.ch === '\n').length;
        let rawAnchorInSeg = 0;
        for (let n = 0; n < nlCountBefore; n++) {
          const nextNl = targetSeg.text.indexOf('\n', rawAnchorInSeg);
          if (nextNl === -1) break;
          rawAnchorInSeg = nextNl + 1;
        }
        const absCursorPos = targetSeg.start + rawAnchorInSeg;
        const prevNl = absCursorPos > 0 ? value.lastIndexOf('\n', absCursorPos - 1) : -1;
        const lineStart = prevNl === -1 ? 0 : prevNl + 1;
        const nextNl = value.indexOf('\n', absCursorPos);
        const lineEnd = nextNl === -1 ? value.length : nextNl;
        const currentLineSlice = value.slice(lineStart, lineEnd);

        if (hasBlankTokens(currentLineSlice)) {
          // Current line already has an inline blank -> append a new blank line directly BELOW
          const nextVal = `${value.slice(0, lineEnd)}\n${token}${value.slice(lineEnd)}`;
          const beforeBlanks = value.slice(0, lineEnd).match(/⟪blank:(?:solid|dotted)⟫/g);
          const newBlankIdx = beforeBlanks ? beforeBlanks.length : 0;
          const nextSegs = parseFieldSegments(nextVal);
          const foundBlankPos = nextSegs.findIndex(
            (sg) => sg.kind === 'blank' && sg.blankIdx === newBlankIdx
          );
          const afterBlankSegIdx =
            foundBlankPos !== -1
              ? Math.min(nextSegs.length - 1, foundBlankPos + 1)
              : nextSegs.length - 1;
          activeSegIdxRef.current = afterBlankSegIdx;
          trackedVisRef.current = { start: 0, end: 0 };
          pendingRestoreRef.current = { segIdx: afterBlankSegIdx, start: 0, end: 0 };
          onChange(nextVal);
          onSelectBlankLine?.(newBlankIdx, blankStyle);
          return;
        }

        // Current line has no blank yet -> insert beside text on this line
        const updatedSegText = insertMathTokenAtVisibleOffset(
          targetSeg.text,
          localS,
          localE,
          token
        );
        const beforeFull = value.slice(0, targetSeg.start);
        const beforeBlanks = beforeFull.match(/⟪blank:(?:solid|dotted)⟫/g);
        const newBlankIdx = beforeBlanks ? beforeBlanks.length : 0;
        const nextVal = beforeFull + updatedSegText + value.slice(targetSeg.end);
        const nextSegs = parseFieldSegments(nextVal);
        const foundBlankPos = nextSegs.findIndex(
          (sg) => sg.kind === 'blank' && sg.blankIdx === newBlankIdx
        );
        const afterBlankSegIdx =
          foundBlankPos !== -1
            ? Math.min(nextSegs.length - 1, foundBlankPos + 1)
            : nextSegs.length - 1;
        activeSegIdxRef.current = afterBlankSegIdx;
        trackedVisRef.current = { start: 0, end: 0 };
        pendingRestoreRef.current = { segIdx: afterBlankSegIdx, start: 0, end: 0 };
        onChange(nextVal);
        onSelectBlankLine?.(newBlankIdx, blankStyle);
      },
      isDomFocused: () => {
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        if (!activeEl) return false;
        if (plainBoxRef.current && (plainBoxRef.current === activeEl || plainBoxRef.current.contains(activeEl))) {
          return true;
        }
        return (Object.values(spanRefs.current) as Array<HTMLElement | null>).some(
          (sp) => sp && (sp === activeEl || sp.contains(activeEl))
        );
      },
      focusField: () => {
        if (plainBoxRef.current) {
          const len = markupToStyledChars(value).length;
          restoreVisibleSelectionInDom(plainBoxRef.current, len, len);
          return;
        }
        const segKeys = Object.keys(spanRefs.current).map(Number);
        const lastKey = segKeys.length ? Math.max(...segKeys) : 0;
        const el = spanRefs.current[lastKey];
        if (el) {
          const len = (el.textContent || '').length;
          restoreVisibleSelectionInDom(el, len, len);
        }
      },
      applyRichStyle: (action, colorHex) =>
        applyRichStyleInternal(action, colorHex),
      getSelectionRange: () => ({ ...trackedVisRef.current }),
      restoreSelectionRange: (start: number, end: number) => {
        trackedVisRef.current = { start, end };
        const el = plainBoxRef.current;
        if (el) {
          requestAnimationFrame(() => {
            restoreVisibleSelectionInDom(el, start, end);
          });
        }
      },
    }));

    // Visual WYSIWYG Rich Box when no inline math equation tokens are present
    if (!hasInlineBoxes) {
      return (
        <RichEditableBox
          value={value}
          dir={effectiveDir}
          multiline={multiline}
          rows={rows}
          inlineSpan={false}
          canvasMode={canvasMode}
          isPlaceholderTarget
          placeholder={placeholder}
          spellCheck={spellCheck}
          stopKeyDownPropagation={stopKeyDownPropagation}
          className={className}
          style={style}
          elementRef={(el) => {
            plainBoxRef.current = el;
          }}
          onFocusBox={() => onFocusField?.()}
          onSelectionChangeVis={(vs, ve) => {
            updateTrackedVis(-1, vs, ve);
          }}
          onUpdateMarkup={(nextVal, vs, ve) => {
            updateTrackedVis(-1, vs, ve);
            onChange(nextVal);
          }}
          onApplyShortcutFormat={(act) => {
            applyRichStyleInternal(act);
          }}
        />
      );
    }

    // Word-Style Inline Rich Paragraph + Equation Box Composer
    const segments = parseFieldSegments(value);

    const handleInlineMathKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (stopKeyDownPropagation) e.stopPropagation();
      if (mathComposingRef.current) return;

      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        closeActiveEquationBox(true);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setMathCursor((prev) => jumpToNextEmptyOrSlot(mathRoot, prev));
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setMathCursor((prev) => moveCursorHorizontal(mathRoot, prev, -1));
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setMathCursor((prev) => moveCursorHorizontal(mathRoot, prev, 1));
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        const res = backspaceAtCursor(mathRoot, mathCursor);
        commitAstChange(res.root, res.cursor);
        return;
      }
      if (e.key === '^') {
        e.preventDefault();
        const res = insertStructureAtCursor(mathRoot, mathCursor, 'pow');
        commitAstChange(res.root, res.cursor);
        return;
      }
      if (e.key === '_') {
        e.preventDefault();
        const res = insertStructureAtCursor(mathRoot, mathCursor, 'sub');
        commitAstChange(res.root, res.cursor);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        const res = insertStructureAtCursor(mathRoot, mathCursor, 'frac');
        commitAstChange(res.root, res.cursor);
        return;
      }
    };

    const handleInlineMathInput = (val: string) => {
      if (!val) return;
      let nextRoot = mathRoot;
      let nextCursor = mathCursor;

      for (const ch of val) {
        if (ch === '^') {
          const r = insertStructureAtCursor(nextRoot, nextCursor, 'pow');
          nextRoot = r.root;
          nextCursor = r.cursor;
        } else if (ch === '_') {
          const r = insertStructureAtCursor(nextRoot, nextCursor, 'sub');
          nextRoot = r.root;
          nextCursor = r.cursor;
        } else if (ch === '/') {
          const r = insertStructureAtCursor(nextRoot, nextCursor, 'frac');
          nextRoot = r.root;
          nextCursor = r.cursor;
        } else if (
          /[A-Za-z0-9+\-=<>()., |*]/.test(ch) ||
          ARABIC_CHAR_REGEX.test(ch)
        ) {
          const r = insertSymbolAtCursor(nextRoot, nextCursor, ch);
          nextRoot = r.root;
          nextCursor = r.cursor;
        } else {
          const r = insertTextAtCursor(nextRoot, nextCursor, ch);
          nextRoot = r.root;
          nextCursor = r.cursor;
        }
      }
      commitAstChange(nextRoot, nextCursor);
    };

    const activeMathSeg =
      activeEqIdx !== null
        ? segments.find(
            (s): s is SegmentMath => s.kind === 'math' && s.eqIdx === activeEqIdx
          )
        : undefined;

    const containsInlineBlank = hasBlankTokens(value);

    return (
      <div className="space-y-1.5 w-full">
        {/* Flowing Word-Style RTL/LTR Rich Paragraph Container */}
        <div
          dir={effectiveDir}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              if (activeEqIdx !== null) {
                closeActiveEquationBox(true);
              } else {
                const lastTextIdx = segments.length - 1;
                const el = spanRefs.current[lastTextIdx];
                if (el) {
                  const len = (el.textContent || '').length;
                  restoreVisibleSelectionInDom(el, len, len);
                }
              }
            }
          }}
          className={
            canvasMode
              ? `w-full bg-transparent outline-none cursor-text min-h-[1.35em] whitespace-break-spaces break-words ${
                  containsInlineBlank ? 'overflow-hidden pe-2 ' : ''
                }${effectiveDir === 'rtl' ? 'text-right' : 'text-left'} ${className}`
              : `w-full bg-slate-50 focus-within:bg-white border border-slate-200 focus-within:border-blue-500 rounded-xl px-3 py-2 text-xs leading-[1.9] text-slate-900 transition-colors cursor-text whitespace-break-spaces break-words ${
                  containsInlineBlank ? 'overflow-hidden pe-2 ' : ''
                }${multiline ? 'min-h-[76px]' : 'min-h-[42px]'} ${
                  effectiveDir === 'rtl' ? 'text-right' : 'text-left'
                }`
          }
          style={canvasMode ? style : undefined}
        >
          {segments.map((seg, sIdx) => {
            if (seg.kind === 'blank') {
              const prevSegForBlank = sIdx > 0 ? segments[sIdx - 1] : null;
              const afterStr = segments
                .slice(sIdx + 1)
                .map((s) => (s.kind === 'text' ? s.text : 'X'))
                .join('');
              const isEndOfLine = afterStr === '' || /^\s*\n/.test(afterStr);
              const startsAtLineBegin =
                sIdx === 0 ||
                (prevSegForBlank?.kind === 'text' &&
                  (prevSegForBlank.text === '' || /\n$/.test(prevSegForBlank.text)));
              const isBlankSelected = activeBlankIdx === seg.blankIdx;
              const lineCss: React.CSSProperties =
                seg.style === 'dotted'
                  ? {
                      borderBottom: isBlankSelected
                        ? '2px dotted #0284c7'
                        : '1.75px dotted rgba(100, 116, 139, 0.56)',
                    }
                  : {
                      borderBottom: isBlankSelected
                        ? '1.75px solid #0284c7'
                        : '1.25px solid rgba(100, 116, 139, 0.5)',
                    };

              if (isEndOfLine) {
                return (
                  <span
                    key={`blank_${seg.blankIdx}_${seg.start}`}
                    className="relative inline-block w-0 h-[1.15em] align-baseline z-[1]"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectBlankLine?.(seg.blankIdx, seg.style);
                      }}
                      title="فراغ للكتابة (انقر لاختيار نوع الخط أو الحذف)"
                      style={{
                        position: 'absolute',
                        insetInlineStart: startsAtLineBegin ? '0px' : '6px',
                        bottom: '0.12em',
                        width: '780px',
                        height: '1.15em',
                        zIndex: 1,
                      }}
                      className={`cursor-pointer text-start rounded-sm ${
                        isBlankSelected ? 'bg-sky-100/60' : 'hover:bg-sky-50/50'
                      }`}
                    >
                      <span
                        className="block w-full h-[0.85em]"
                        style={lineCss}
                      />
                    </button>
                  </span>
                );
              }

              return (
                <button
                  key={`blank_${seg.blankIdx}_${seg.start}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectBlankLine?.(seg.blankIdx, seg.style);
                  }}
                  title="فراغ للكتابة (انقر لاختيار نوع الخط أو الحذف)"
                  style={{
                    display: 'inline-block',
                    width: '88px',
                    height: '1em',
                    verticalAlign: 'baseline',
                    margin: '0 4px',
                    ...lineCss,
                  }}
                  className={`cursor-pointer rounded-sm ${
                    isBlankSelected ? 'bg-sky-100/70' : 'hover:bg-sky-50/50'
                  }`}
                />
              );
            }

            if (seg.kind === 'math') {
              const isBoxActive = activeEqIdx === seg.eqIdx;

              if (isBoxActive) {
                return (
                  <span
                    key={`eq_active_${seg.eqIdx}`}
                    dir="ltr"
                    onClick={(e) => {
                      e.stopPropagation();
                      focusInlineMathSentinel();
                    }}
                    className="relative inline-flex items-center align-middle mx-1 px-2 py-0.5 rounded-md bg-violet-50/90 border-[1.5px] border-violet-600 ring-2 ring-violet-200/70 shadow-2xs cursor-text"
                  >
                    <input
                      ref={mathHiddenInputRef}
                      type="text"
                      autoCapitalize="off"
                      autoCorrect="off"
                      autoComplete="off"
                      spellCheck={false}
                      defaultValue={'\u200B'}
                      onFocus={(e) => {
                        const el = e.currentTarget;
                        if (!mathComposingRef.current) {
                          if (!el.value) el.value = '\u200B';
                          if (el.value === '\u200B') {
                            try {
                              el.setSelectionRange(1, 1);
                            } catch {
                              // ignore
                            }
                          }
                        }
                      }}
                      onCompositionStart={() => {
                        mathComposingRef.current = true;
                        mathCompAnchorRef.current = mathCursorRef.current;
                        mathCompCountRef.current = 0;
                      }}
                      onCompositionEnd={(e) => {
                        if (!mathComposingRef.current && !mathCompAnchorRef.current) {
                          e.currentTarget.value = '\u200B';
                          return;
                        }
                        const committed = e.currentTarget.value.replace(/\u200B/g, '');
                        mathComposingRef.current = false;
                        const anchor = mathCompAnchorRef.current ?? mathCursorRef.current;
                        const res = replaceComposingRange(
                          mathRootRef.current,
                          anchor,
                          mathCompCountRef.current,
                          committed
                        );
                        mathCompAnchorRef.current = null;
                        mathCompCountRef.current = 0;
                        e.currentTarget.value = '\u200B';
                        if (document.activeElement === e.currentTarget) {
                          try {
                            e.currentTarget.setSelectionRange(1, 1);
                          } catch {
                            // ignore
                          }
                        }
                        commitAstChange(res.root, res.cursor);
                      }}
                      onBeforeInput={(e) => {
                        const inputType = (e.nativeEvent as InputEvent)?.inputType;
                        const el = e.currentTarget;
                        if (
                          inputType === 'deleteContentBackward' &&
                          !mathComposingRef.current &&
                          el.value === '\u200B' &&
                          (el.selectionStart ?? 1) === 0
                        ) {
                          e.preventDefault();
                          const res = backspaceAtCursor(
                            mathRootRef.current,
                            mathCursorRef.current
                          );
                          commitAstChange(res.root, res.cursor);
                          try {
                            el.setSelectionRange(1, 1);
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      onChange={(e) => {
                        const el = e.target;
                        const rawVal = el.value;
                        const typed = rawVal.replace(/\u200B/g, '');

                        if (rawVal === '') {
                          if (mathComposingRef.current && mathCompCountRef.current > 0) {
                            const anchor = mathCompAnchorRef.current ?? mathCursorRef.current;
                            const cleared = replaceComposingRange(
                              mathRootRef.current,
                              anchor,
                              mathCompCountRef.current,
                              ''
                            );
                            commitAstChange(cleared.root, cleared.cursor);
                          } else {
                            const res = backspaceAtCursor(
                              mathRootRef.current,
                              mathCursorRef.current
                            );
                            commitAstChange(res.root, res.cursor);
                          }
                          mathComposingRef.current = false;
                          mathCompAnchorRef.current = null;
                          mathCompCountRef.current = 0;
                          el.value = '\u200B';
                          if (document.activeElement === el) {
                            try {
                              el.setSelectionRange(1, 1);
                            } catch {
                              // ignore
                            }
                          }
                          return;
                        }

                        if (mathComposingRef.current) {
                          const anchor = mathCompAnchorRef.current ?? mathCursorRef.current;
                          mathCompAnchorRef.current = anchor;
                          const res = replaceComposingRange(
                            mathRootRef.current,
                            anchor,
                            mathCompCountRef.current,
                            typed
                          );
                          mathCompCountRef.current = res.insertedCount;
                          commitAstChange(res.root, res.cursor);
                          return;
                        }
                        mathCompAnchorRef.current = null;
                        mathCompCountRef.current = 0;
                        el.value = '\u200B';
                        if (document.activeElement === el) {
                          try {
                            el.setSelectionRange(1, 1);
                          } catch {
                            // ignore
                          }
                        }
                        if (typed) {
                          handleInlineMathInput(typed);
                        }
                      }}
                      onKeyDown={handleInlineMathKeyDown}
                      aria-label="كتابة المعادلة"
                      className="absolute inset-0 w-full h-full opacity-0 pointer-events-none text-[16px]"
                    />

                    <VisualRowEditor
                      row={mathRoot}
                      cursor={mathCursor}
                      compact
                      onSelectCursor={(c) => {
                        setMathCursor(c);
                        mathHiddenInputRef.current?.focus();
                      }}
                    />
                  </span>
                );
              }

              return (
                <button
                  key={`eq_chip_${seg.eqIdx}_${seg.start}`}
                  type="button"
                  dir="ltr"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (activeEqIdx !== null && activeEqIdx !== seg.eqIdx) {
                      closeActiveEquationBox(false);
                    }
                    activateEquationAt(seg.eqIdx, seg.raw);
                  }}
                  title="انقر لتعديل المعادلة مباشرة في مكانها"
                  className="inline-flex items-center align-middle mx-1 px-1.5 py-0.5 rounded-md bg-violet-50/60 hover:bg-violet-100/80 border border-violet-300/80 hover:border-violet-500 transition-colors cursor-pointer"
                >
                  {seg.raw ? (
                    <MathExpressionSvg
                      expr={seg.raw}
                      fontSize={13.5}
                      color="#1e1b4b"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-violet-500 px-1">
                      □
                    </span>
                  )}
                </button>
              );
            }

            const prevSeg = sIdx > 0 ? segments[sIdx - 1] : null;
            const isTrailing = sIdx === segments.length - 1;

            return (
              <RichEditableBox
                key={`txt_${sIdx}`}
                value={seg.text}
                dir={effectiveDir}
                multiline={multiline}
                inlineSpan
                isTrailingSegment={isTrailing}
                canvasMode={canvasMode}
                isPlaceholderTarget={isTrailing && segments.length <= 2}
                placeholder={placeholder || 'أكمل الكتابة هنا...'}
                spellCheck={spellCheck}
                stopKeyDownPropagation={stopKeyDownPropagation}
                elementRef={(el) => {
                  spanRefs.current[sIdx] = el;
                }}
                onFocusBox={() => {
                  onFocusField?.();
                  if (activeEqIdx !== null) {
                    closeActiveEquationBox(false);
                  }
                }}
                onSelectionChangeVis={(lStart, lEnd) => {
                  updateTrackedVis(sIdx, lStart, lEnd);
                }}
                onUpdateMarkup={(nextLocalMarkup, lStart, lEnd) => {
                  const nextFull =
                    value.slice(0, seg.start) +
                    nextLocalMarkup +
                    value.slice(seg.end);
                  updateTrackedVis(sIdx, lStart, lEnd);
                  onChange(nextFull);
                }}
                onApplyShortcutFormat={(act) => {
                  applyRichStyleInternal(act, undefined, sIdx);
                }}
                onBackspaceAtZero={
                  prevSeg && prevSeg.kind === 'math'
                    ? () => activateEquationAt(prevSeg.eqIdx, prevSeg.raw)
                    : prevSeg && prevSeg.kind === 'blank'
                    ? () => {
                        const removeStart =
                          prevSeg.start > 0 && value[prevSeg.start - 1] === ' '
                            ? prevSeg.start - 1
                            : prevSeg.start;
                        const nextFull =
                          value.slice(0, removeStart) + value.slice(prevSeg.end);
                        onChange(nextFull);
                      }
                    : undefined
                }
                onEnterSingleLine={() => {
                  spanRefs.current[sIdx]?.blur();
                }}
              />
            );
          })}
        </div>

        {/* Active Equation Box Compact Toolbar (Symbols, Done, Delete only) */}
        {activeEqIdx !== null && activeMathSeg && (
          <div
            dir="rtl"
            onMouseDown={(e) => e.preventDefault()}
            className="flex flex-wrap items-center justify-between gap-2 bg-violet-50/90 border border-violet-200 rounded-xl px-2.5 py-1.5 shadow-2xs"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEditEquation(activeEqIdx, activeMathSeg.raw)}
                className="flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                title="فتح لوحة الرموز والهياكل الكاملة والقوالب"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>لوحة الرموز</span>
              </button>

              <button
                type="button"
                onClick={() => closeActiveEquationBox(true)}
                className="flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-colors cursor-pointer whitespace-nowrap"
                title="العودة للكتابة العربية بعد المربع"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تم</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const deletingIdx = activeEqIdx;
                setActiveEqIdx(null);
                const cleaned = replaceEqTokenByIdx(value, deletingIdx, null);
                onChange(cleaned);
              }}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
              title="حذف مربع المعادلة"
              aria-label="حذف مربع المعادلة"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }
);

RichMathFieldInput.displayName = 'RichMathFieldInput';
