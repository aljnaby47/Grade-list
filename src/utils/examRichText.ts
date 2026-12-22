export interface RichInlineRun {
  text: string;
  bold: boolean;
  underline: boolean;
  color: string;
}

export interface TextColorSwatch {
  hex: string;
  label: string;
}

export const TEXT_COLOR_PALETTE: TextColorSwatch[] = [
  { hex: '#000000', label: 'أسود (افتراضي / تراجع عن اللون)' },
  { hex: '#DC2626', label: 'أحمر' },
  { hex: '#2563EB', label: 'أزرق' },
  { hex: '#16A34A', label: 'أخضر' },
  { hex: '#7C3AED', label: 'بنفسجي' },
  { hex: '#D97706', label: 'برتقالي' },
  { hex: '#0891B2', label: 'سماوي داكن' },
  { hex: '#DB2777', label: 'وردي داكن' },
  { hex: '#92400E', label: 'بني' },
  { hex: '#475569', label: 'رمادي داكن' },
];

export function hasRichMarkup(text: string): boolean {
  if (!text) return false;
  return (
    text.includes('**') ||
    text.includes('[u]') ||
    /\[c=#[0-9a-fA-F]{3,8}\]/.test(text)
  );
}

/**
 * Formats an exam question/branch mark for display and PDF export:
 * - Arabic:
 *   - 1 or 2 -> "(N درجة)"
 *   - 3 to 10 -> "(N درجات)"
 *   - 11 and above (e.g. 11..40+) -> "(N درجة)"
 * - English:
 *   - pure number -> "(N M)"
 */
export function formatExamMarkDisplay(
  rawMark: string | undefined,
  isArabic: boolean
): string {
  const trimmed = (rawMark || '').trim();
  if (!trimmed) return '';

  const plain = stripRichMarkup(trimmed).trim();
  const isPureNumber =
    /^[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,٫][0-9\u0660-\u0669\u06F0-\u06F9]+)?$/.test(
      plain
    );

  if (!isPureNumber) {
    return trimmed;
  }

  if (!isArabic) {
    return `(${trimmed} M)`;
  }

  const asciiNum = plain
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[,٫]/g, '.');
  const val = parseFloat(asciiNum);
  if (!Number.isNaN(val)) {
    const unit = val >= 3 && val <= 10 ? 'درجات' : 'درجة';
    return `(${trimmed} ${unit})`;
  }
  return trimmed;
}

interface InlineFormatState {
  bold: boolean;
  underline: boolean;
  color: string;
}

function findMatchingTagEnd(
  src: string,
  fromIdx: number,
  openRegex: RegExp,
  closeTag: string
): number {
  let depth = 1;
  let pos = fromIdx;
  while (pos < src.length) {
    const nextClose = src.indexOf(closeTag, pos);
    if (nextClose === -1) return -1;

    openRegex.lastIndex = pos;
    const nextOpenMatch = openRegex.exec(src);
    if (nextOpenMatch && nextOpenMatch.index < nextClose) {
      depth++;
      pos = nextOpenMatch.index + nextOpenMatch[0].length;
    } else {
      depth--;
      if (depth === 0) return nextClose;
      pos = nextClose + closeTag.length;
    }
  }
  return -1;
}

function scanRichText(
  src: string,
  state: InlineFormatState,
  out: RichInlineRun[]
): void {
  let buf = '';
  const flush = () => {
    if (!buf) return;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.bold === state.bold &&
      prev.underline === state.underline &&
      prev.color === state.color
    ) {
      prev.text += buf;
    } else {
      out.push({
        text: buf,
        bold: state.bold,
        underline: state.underline,
        color: state.color,
      });
    }
    buf = '';
  };

  let i = 0;
  while (i < src.length) {
    // 1. Color tag: [c=#XXXXXX]...[/c]
    if (src[i] === '[' && src.startsWith('[c=#', i)) {
      const rest = src.slice(i);
      const openMatch = rest.match(/^\[c=(#[0-9a-fA-F]{3,8})\]/);
      if (openMatch) {
        const innerStart = i + openMatch[0].length;
        const closeIdx = findMatchingTagEnd(
          src,
          innerStart,
          /\[c=#[0-9a-fA-F]{3,8}\]/g,
          '[/c]'
        );
        if (closeIdx !== -1) {
          flush();
          const inner = src.slice(innerStart, closeIdx);
          scanRichText(
            inner,
            { ...state, color: openMatch[1] },
            out
          );
          i = closeIdx + 4; // '[/c]'.length
          continue;
        }
      }
    }

    // 2. Underline tag: [u]...[/u]
    if (src.startsWith('[u]', i)) {
      const innerStart = i + 3;
      const closeIdx = findMatchingTagEnd(src, innerStart, /\[u\]/g, '[/u]');
      if (closeIdx !== -1) {
        flush();
        const inner = src.slice(innerStart, closeIdx);
        scanRichText(inner, { ...state, underline: true }, out);
        i = closeIdx + 4; // '[/u]'.length
        continue;
      }
    }

    // 3. Bold tag: **...**
    if (src.startsWith('**', i)) {
      const innerStart = i + 2;
      const closeIdx = src.indexOf('**', innerStart);
      if (closeIdx > innerStart) {
        flush();
        const inner = src.slice(innerStart, closeIdx);
        scanRichText(inner, { ...state, bold: true }, out);
        i = closeIdx + 2;
        continue;
      }
    }

    buf += src[i];
    i++;
  }
  flush();
}

export function parseRichInlineRuns(
  text: string,
  defaults: Partial<InlineFormatState> = {}
): RichInlineRun[] {
  if (!text) return [];
  const state: InlineFormatState = {
    bold: defaults.bold ?? false,
    underline: defaults.underline ?? false,
    color: defaults.color ?? '#000000',
  };
  if (!hasRichMarkup(text)) {
    return [
      {
        text,
        bold: state.bold,
        underline: state.underline,
        color: state.color,
      },
    ];
  }
  const out: RichInlineRun[] = [];
  scanRichText(text, state, out);
  return out;
}

export function stripRichMarkup(text: string): string {
  if (!text) return '';
  if (!hasRichMarkup(text)) return text;
  return parseRichInlineRuns(text)
    .map((r) => r.text)
    .join('');
}

export interface SelectionFormatResult {
  applied: boolean;
  nextText: string;
  nextStart: number;
  nextEnd: number;
}

export function toggleBoldInSelection(
  text: string,
  selStart: number,
  selEnd: number,
  fallbackPlaceholder = 'word'
): SelectionFormatResult {
  const start = Math.max(0, Math.min(text.length, selStart));
  const end = Math.max(start, Math.min(text.length, selEnd));

  if (end > start) {
    const selected = text.slice(start, end);
    if (selected.startsWith('**') && selected.endsWith('**') && selected.length > 4) {
      const inner = selected.slice(2, -2);
      const nextText = text.slice(0, start) + inner + text.slice(end);
      return {
        applied: true,
        nextText,
        nextStart: start,
        nextEnd: start + inner.length,
      };
    }
    if (
      start >= 2 &&
      text.slice(start - 2, start) === '**' &&
      text.slice(end, end + 2) === '**'
    ) {
      const nextText =
        text.slice(0, start - 2) + selected + text.slice(end + 2);
      return {
        applied: true,
        nextText,
        nextStart: start - 2,
        nextEnd: start - 2 + selected.length,
      };
    }
    const wrapped = `**${selected}**`;
    const nextText = text.slice(0, start) + wrapped + text.slice(end);
    return {
      applied: true,
      nextText,
      nextStart: start,
      nextEnd: start + wrapped.length,
    };
  }

  const padLeft = start > 0 && !/\s$/.test(text.slice(0, start)) ? ' ' : '';
  const padRight = end < text.length && !/^\s/.test(text.slice(end)) ? ' ' : '';
  const snippet = `${padLeft}**${fallbackPlaceholder}**${padRight}`;
  const nextText = text.slice(0, start) + snippet + text.slice(end);
  const wordStart = start + padLeft.length + 2;
  return {
    applied: true,
    nextText,
    nextStart: wordStart,
    nextEnd: wordStart + fallbackPlaceholder.length,
  };
}

export function toggleUnderlineInSelection(
  text: string,
  selStart: number,
  selEnd: number
): SelectionFormatResult {
  const start = Math.max(0, Math.min(text.length, selStart));
  const end = Math.max(start, Math.min(text.length, selEnd));

  if (end <= start) {
    return { applied: false, nextText: text, nextStart: start, nextEnd: end };
  }

  const selected = text.slice(start, end);
  if (selected.startsWith('[u]') && selected.endsWith('[/u]') && selected.length > 7) {
    const inner = selected.slice(3, -4);
    const nextText = text.slice(0, start) + inner + text.slice(end);
    return {
      applied: true,
      nextText,
      nextStart: start,
      nextEnd: start + inner.length,
    };
  }
  if (
    start >= 3 &&
    text.slice(start - 3, start) === '[u]' &&
    text.slice(end, end + 4) === '[/u]'
  ) {
    const nextText = text.slice(0, start - 3) + selected + text.slice(end + 4);
    return {
      applied: true,
      nextText,
      nextStart: start - 3,
      nextEnd: start - 3 + selected.length,
    };
  }

  const wrapped = `[u]${selected}[/u]`;
  const nextText = text.slice(0, start) + wrapped + text.slice(end);
  return {
    applied: true,
    nextText,
    nextStart: start,
    nextEnd: start + wrapped.length,
  };
}

export function applyColorToSelection(
  text: string,
  selStart: number,
  selEnd: number,
  hexColor: string
): SelectionFormatResult {
  const start = Math.max(0, Math.min(text.length, selStart));
  const end = Math.max(start, Math.min(text.length, selEnd));

  if (end <= start) {
    return { applied: false, nextText: text, nextStart: start, nextEnd: end };
  }

  const isRevertBlack = hexColor.toUpperCase() === '#000000';
  let before = text.slice(0, start);
  let selected = text.slice(start, end);
  let after = text.slice(end);

  // Unwrap an immediately surrounding [c=#...][/c] if the user highlighted the inner words
  const openBeforeMatch = before.match(/\[c=#[0-9a-fA-F]{3,8}\]$/);
  if (openBeforeMatch && after.startsWith('[/c]')) {
    before = before.slice(0, -openBeforeMatch[0].length);
    after = after.slice(4);
  }

  // Strip any existing [c=#...] / [/c] tags inside the selected text cleanly
  const cleanSelected = selected
    .replace(/\[c=#[0-9a-fA-F]{3,8}\]/g, '')
    .replace(/\[\/c\]/g, '');

  const replacement = isRevertBlack
    ? cleanSelected
    : `[c=${hexColor}]${cleanSelected}[/c]`;

  const nextText = before + replacement + after;
  return {
    applied: true,
    nextText,
    nextStart: before.length,
    nextEnd: before.length + replacement.length,
  };
}

export interface StyledChar {
  ch: string;
  bold: boolean;
  underline: boolean;
  color: string;
}

export interface VisibleFormatResult {
  applied: boolean;
  nextMarkup: string;
  nextVisStart: number;
  nextVisEnd: number;
}

export function normalizeHexColor(colorStr: string | null | undefined): string {
  if (!colorStr) return '#000000';
  const raw = colorStr.trim();
  if (!raw) return '#000000';

  let hex = '';
  if (raw.startsWith('#')) {
    const clean = raw.slice(1);
    if (clean.length === 3) {
      hex = `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
    } else if (clean.length >= 6) {
      hex = `#${clean.slice(0, 6)}`.toUpperCase();
    }
  } else {
    const rgbMatch = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      const toHex = (v: string) =>
        Math.max(0, Math.min(255, Number(v)))
          .toString(16)
          .padStart(2, '0')
          .toUpperCase();
      hex = `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
    }
  }

  if (!hex) return '#000000';
  // Treat default black / Tailwind slate-900 / slate-800 base text colors as default black
  if (hex === '#000000' || hex === '#0F172A' || hex === '#1E293B') {
    return '#000000';
  }
  return hex;
}

export function markupToStyledChars(markup: string): StyledChar[] {
  if (!markup) return [];
  const runs = parseRichInlineRuns(markup);
  const out: StyledChar[] = [];
  for (const run of runs) {
    const col = normalizeHexColor(run.color);
    for (let i = 0; i < run.text.length; i++) {
      out.push({
        ch: run.text[i],
        bold: run.bold,
        underline: run.underline,
        color: col,
      });
    }
  }
  return out;
}

export function styledCharsToMarkup(chars: StyledChar[]): string {
  if (chars.length === 0) return '';

  const runs: RichInlineRun[] = [];
  for (const item of chars) {
    const col = normalizeHexColor(item.color);
    const prev = runs[runs.length - 1];
    if (
      prev &&
      prev.bold === item.bold &&
      prev.underline === item.underline &&
      prev.color === col
    ) {
      prev.text += item.ch;
    } else {
      runs.push({
        text: item.ch,
        bold: item.bold,
        underline: item.underline,
        color: col,
      });
    }
  }

  const wrapSegment = (
    seg: string,
    bold: boolean,
    underline: boolean,
    color: string
  ): string => {
    if (!seg) return '';
    let out = seg;
    if (bold) out = `**${out}**`;
    if (underline) out = `[u]${out}[/u]`;
    if (color && color !== '#000000') out = `[c=${color}]${out}[/c]`;
    return out;
  };

  return runs
    .map((run) => {
      if (!run.bold && !run.underline && run.color === '#000000') {
        return run.text;
      }
      if (!run.text.includes('\n')) {
        return wrapSegment(run.text, run.bold, run.underline, run.color);
      }
      // Keep markup tags balanced within each line so line-splitting never breaks tags
      return run.text
        .split('\n')
        .map((line) => wrapSegment(line, run.bold, run.underline, run.color))
        .join('\n');
    })
    .join('');
}

export function applyRichFormatOnVisibleRange(
  markup: string,
  visStart: number,
  visEnd: number,
  action: 'bold' | 'underline' | 'color',
  colorHex?: string
): VisibleFormatResult {
  const chars = markupToStyledChars(markup);
  const start = Math.max(0, Math.min(chars.length, Math.min(visStart, visEnd)));
  const end = Math.max(start, Math.min(chars.length, Math.max(visStart, visEnd)));

  if (end <= start) {
    return {
      applied: false,
      nextMarkup: markup,
      nextVisStart: start,
      nextVisEnd: end,
    };
  }

  const targetSlice = chars.slice(start, end);
  const nonWs = targetSlice.filter((c) => c.ch.trim() !== '');
  const probe = nonWs.length > 0 ? nonWs : targetSlice;

  if (action === 'bold') {
    const nextBold = !probe.every((c) => c.bold);
    for (let i = start; i < end; i++) {
      chars[i] = { ...chars[i], bold: nextBold };
    }
  } else if (action === 'underline') {
    const nextUnderline = !probe.every((c) => c.underline);
    for (let i = start; i < end; i++) {
      chars[i] = { ...chars[i], underline: nextUnderline };
    }
  } else {
    const nextCol = normalizeHexColor(colorHex || '#000000');
    for (let i = start; i < end; i++) {
      chars[i] = { ...chars[i], color: nextCol };
    }
  }

  return {
    applied: true,
    nextMarkup: styledCharsToMarkup(chars),
    nextVisStart: start,
    nextVisEnd: end,
  };
}

export function insertMathTokenAtVisibleOffset(
  markup: string,
  visStart: number,
  visEnd: number,
  token = '⟦⟧'
): string {
  const chars = markupToStyledChars(markup);
  const start = Math.max(0, Math.min(chars.length, Math.min(visStart, visEnd)));
  const end = Math.max(start, Math.min(chars.length, Math.max(visStart, visEnd)));

  const beforeChars = chars.slice(0, start);
  const afterChars = chars.slice(end);
  const beforePlain = beforeChars.map((c) => c.ch).join('');
  const afterPlain = afterChars.map((c) => c.ch).join('');

  const padLeft = beforePlain.length > 0 && !/[\s\n]$/.test(beforePlain) ? ' ' : '';
  const padRight = afterPlain.length > 0 && !/^[\s\n]/.test(afterPlain) ? ' ' : '';

  return `${styledCharsToMarkup(beforeChars)}${padLeft}${token}${padRight}${styledCharsToMarkup(afterChars)}`;
}

export function renderRichMarkupIntoDom(
  el: HTMLElement,
  markup: string,
  multiline: boolean,
  appendTrailingBreak = true
): void {
  if (!markup) {
    el.replaceChildren();
    return;
  }

  const runs = parseRichInlineRuns(markup);
  const frag = document.createDocumentFragment();

  for (const run of runs) {
    const col = normalizeHexColor(run.color);
    const hasStyle = run.bold || run.underline || col !== '#000000';
    if (!hasStyle) {
      frag.appendChild(document.createTextNode(run.text));
    } else {
      const span = document.createElement('span');
      span.setAttribute('data-rich-run', '1');
      span.style.fontSize = 'inherit';
      if (run.bold) span.style.fontWeight = '700';
      if (run.underline) {
        span.style.textDecoration = 'underline';
        span.style.textUnderlineOffset = '3px';
      }
      if (col !== '#000000') {
        span.style.color = col;
        span.setAttribute('data-rich-color', col);
      }
      span.textContent = run.text;
      frag.appendChild(span);
    }
  }

  if (multiline && appendTrailingBreak && markup.endsWith('\n')) {
    const br = document.createElement('br');
    br.setAttribute('data-trailing-br', '1');
    frag.appendChild(br);
  }

  el.replaceChildren(frag);
}

export function readDomStyledCharsAndSelection(
  rootEl: HTMLElement,
  multiline: boolean
): { chars: StyledChar[]; visStart: number | null; visEnd: number | null } {
  const chars: StyledChar[] = [];
  let visStart: number | null = null;
  let visEnd: number | null = null;
  let hasStartedFlow = false;

  const sel = window.getSelection();
  const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  const trackRange =
    range !== null &&
    rootEl.contains(range.startContainer) &&
    rootEl.contains(range.endContainer);

  const checkBoundary = (container: Node, childIndex: number) => {
    if (!trackRange || !range) return;
    if (range.startContainer === container && range.startOffset === childIndex) {
      visStart = chars.length;
    }
    if (range.endContainer === container && range.endOffset === childIndex) {
      visEnd = chars.length;
    }
  };

  const isEmptyBlockPlaceholderBr = (brEl: Node, parentBlock: HTMLElement | null): boolean => {
    if (!parentBlock) return false;
    const tag = parentBlock.nodeName;
    if (tag !== 'DIV' && tag !== 'P') return false;
    return (
      parentBlock.childNodes.length === 1 &&
      parentBlock.firstChild === brEl
    );
  };

  const walk = (
    node: Node,
    state: InlineFormatState,
    parentBlock: HTMLElement | null
  ) => {
    const children = Array.from(node.childNodes);
    children.forEach((child, idx) => {
      checkBoundary(node, idx);

      if (child.nodeType === Node.TEXT_NODE) {
        let text = (child.textContent || '').replace(/\u00A0/g, ' ');
        if (!multiline) {
          text = text.replace(/\r?\n/g, ' ');
        }
        if (trackRange && range) {
          if (range.startContainer === child) {
            visStart = chars.length + Math.min(text.length, range.startOffset);
          }
          if (range.endContainer === child) {
            visEnd = chars.length + Math.min(text.length, range.endOffset);
          }
        }
        if (text.length > 0) {
          hasStartedFlow = true;
          for (let i = 0; i < text.length; i++) {
            chars.push({
              ch: text[i],
              bold: state.bold,
              underline: state.underline,
              color: state.color,
            });
          }
        }
      } else if (child instanceof HTMLElement) {
        if (child.nodeName === 'BR') {
          if (child.getAttribute('data-trailing-br') === '1') {
            return;
          }
          if (!multiline) return;
          if (isEmptyBlockPlaceholderBr(child, parentBlock)) {
            return;
          }
          // Ignore browser's lone trailing BR when container has zero content
          if (
            node === rootEl &&
            children.length === 1 &&
            chars.length === 0
          ) {
            return;
          }
          hasStartedFlow = true;
          chars.push({
            ch: '\n',
            bold: state.bold,
            underline: state.underline,
            color: state.color,
          });
          return;
        }

        const isBlock = child.nodeName === 'DIV' || child.nodeName === 'P';
        if (isBlock && multiline && hasStartedFlow) {
          chars.push({
            ch: '\n',
            bold: state.bold,
            underline: state.underline,
            color: state.color,
          });
        }
        if (isBlock) {
          hasStartedFlow = true;
        }

        let nextBold = state.bold;
        let nextUnderline = state.underline;
        let nextColor = state.color;

        const tag = child.nodeName;
        if (tag === 'B' || tag === 'STRONG') nextBold = true;
        if (tag === 'U') nextUnderline = true;

        const fontColorAttr = tag === 'FONT' ? child.getAttribute('color') : null;
        if (fontColorAttr) {
          nextColor = normalizeHexColor(fontColorAttr);
        }

        const attrColor = child.getAttribute('data-rich-color');
        if (attrColor) {
          nextColor = normalizeHexColor(attrColor);
        }

        const st = child.style;
        if (st) {
          if (st.fontWeight) {
            const fw = st.fontWeight.toLowerCase();
            if (fw === 'bold' || fw === 'bolder' || parseInt(fw, 10) >= 600) {
              nextBold = true;
            } else if (fw === 'normal' || parseInt(fw, 10) <= 500) {
              nextBold = false;
            }
          }
          const td = (st.textDecorationLine || st.textDecoration || '').toLowerCase();
          if (td.includes('underline')) {
            nextUnderline = true;
          } else if (td === 'none') {
            nextUnderline = false;
          }
          if (!attrColor && st.color) {
            nextColor = normalizeHexColor(st.color);
          }
        }

        walk(
          child,
          { bold: nextBold, underline: nextUnderline, color: nextColor },
          isBlock ? child : parentBlock
        );
      }
    });

    checkBoundary(node, children.length);
  };

  walk(rootEl, { bold: false, underline: false, color: '#000000' }, null);

  return { chars, visStart, visEnd };
}

export function serializeRichDomToMarkup(
  rootEl: HTMLElement,
  multiline: boolean
): string {
  const { chars } = readDomStyledCharsAndSelection(rootEl, multiline);
  return styledCharsToMarkup(chars);
}

export function restoreVisibleSelectionInDom(
  rootEl: HTMLElement,
  visStart: number,
  visEnd: number
): void {
  rootEl.focus();
  const sel = window.getSelection();
  if (!sel) return;

  const targetStart = Math.max(0, Math.min(visStart, visEnd));
  const targetEnd = Math.max(targetStart, Math.max(visStart, visEnd));

  let remainingStart = targetStart;
  let remainingEnd = targetEnd;
  let startNode: Node | null = null;
  let startOffset = 0;
  let endNode: Node | null = null;
  let endOffset = 0;

  const walk = (node: Node) => {
    if (startNode && endNode) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || '').length;
      if (!startNode && remainingStart <= len) {
        startNode = node;
        startOffset = remainingStart;
      } else if (!startNode) {
        remainingStart -= len;
      }

      if (!endNode && remainingEnd <= len) {
        endNode = node;
        endOffset = remainingEnd;
      } else if (!endNode) {
        remainingEnd -= len;
      }
      return;
    }

    if (node instanceof HTMLElement) {
      if (node.nodeName === 'BR') {
        if (node.getAttribute('data-trailing-br') === '1') return;
        const parent = node.parentNode;
        const idx = parent ? Array.from(parent.childNodes).indexOf(node) : 0;
        if (!startNode && remainingStart === 0 && parent) {
          startNode = parent;
          startOffset = idx;
        } else if (!startNode) {
          remainingStart = Math.max(0, remainingStart - 1);
        }
        if (!endNode && remainingEnd === 0 && parent) {
          endNode = parent;
          endOffset = idx;
        } else if (!endNode) {
          remainingEnd = Math.max(0, remainingEnd - 1);
        }
        return;
      }
      node.childNodes.forEach(walk);
    }
  };

  walk(rootEl);

  const range = document.createRange();
  if (startNode && endNode) {
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
  } else {
    range.selectNodeContents(rootEl);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

