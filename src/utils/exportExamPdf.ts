import jsPDF from 'jspdf';
import {
  ExamFloatingImage,
  ExamPageBorderStyle,
  ExamPaper,
  ExamQuestionBlock,
  ExamQuestionTextAlign,
} from '../types';
import {
  formatItemPrefix,
  getQuestionExtrasOrder,
  stripItemPrefix,
} from './examTemplates';
import {
  drawMixedLineOnCanvas,
  hasArabicText,
  hasMathTokens,
  wrapMixedTextLines,
  WrappedMixedLine,
} from './examMath';
import {
  formatExamMarkDisplay,
  hasRichMarkup,
  parseRichInlineRuns,
  stripRichMarkup,
} from './examRichText';

export interface ExportExamPdfOptions {
  paper: ExamPaper;
  fileName?: string;
  onStart?: () => void;
  onComplete?: () => void;
  onError?: (err: unknown) => void;
}

export const EXAM_PAGE_W = 793; // A4 Portrait at 96 DPI (210mm)
export const EXAM_PAGE_H = 1122; // A4 Portrait at 96 DPI (297mm)
export const EXAM_MARGIN_X = 36;
export const EXAM_MARGIN_TOP = 24;
export const EXAM_MARGIN_BOTTOM = 16;

const SCALE = 2.5; // High DPI for crisp print typography
const CONTENT_W = EXAM_PAGE_W - EXAM_MARGIN_X * 2; // 721px

const FONT_LTR = "'Times New Roman', Times, Georgia, serif";
const FONT_RTL = "'Scheherazade New', 'Cairo', 'Alexandria', sans-serif";
const FONT_RTL_BOLD = "'Scheherazade New', 'Cairo', 'Alexandria', sans-serif";

function rtlText(text: string): string {
  return `\u202B${text}\u200F\u202C`;
}

interface RichWordToken {
  text: string;
  bold: boolean;
  underline: boolean;
  color: string;
}

interface MeasuredRtlToken {
  text: string;
  bold: boolean;
  underline: boolean;
  color: string;
  width: number;
  isSpace: boolean;
}

interface WrappedRtlRichLine {
  tokens: MeasuredRtlToken[];
  width: number;
}

function tokenizeLtrRich(line: string, baseBold = false): RichWordToken[] {
  const result: RichWordToken[] = [];
  const runs = parseRichInlineRuns(line, {
    bold: baseBold,
    underline: false,
    color: '#000000',
  });

  for (const run of runs) {
    const words = run.text.match(/\S+\s*|\s+/g) || [];
    for (const w of words) {
      result.push({
        text: w,
        bold: run.bold,
        underline: run.underline,
        color: run.color,
      });
    }
  }
  return result;
}

function stripMarkdownBold(text: string): string {
  return stripRichMarkup(text);
}

function fillCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  _fontSize: number,
  _fontFamily: string,
  _bold: boolean,
  maxWidth?: number
) {
  if (maxWidth !== undefined) {
    ctx.fillText(text, x, y, maxWidth);
  } else {
    ctx.fillText(text, x, y);
  }
}

interface WrappedRichLine {
  tokens: RichWordToken[];
  width: number;
}

function wrapLtrRichLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  baseBold = false
): WrappedRichLine[] {
  const runs = parseRichInlineRuns(text.replace(/\r\n/g, '\n'), {
    bold: baseBold,
    underline: false,
    color: '#000000',
  });

  // Split runs by '\n' into explicit paragraphs while keeping styling intact across lines
  const paragraphs: Array<typeof runs> = [[]];
  for (const run of runs) {
    const parts = run.text.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) paragraphs.push([]);
      if (part) {
        paragraphs[paragraphs.length - 1].push({ ...run, text: part });
      }
    });
  }

  const measure = (tok: RichWordToken) => {
    ctx.font = `${tok.bold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
    return ctx.measureText(tok.text).width;
  };

  const lines: WrappedRichLine[] = [];

  for (const paraRuns of paragraphs) {
    const paraTokens: RichWordToken[] = [];
    for (const run of paraRuns) {
      const words = run.text.match(/\S+|[ \t]+/g) || [];
      for (const w of words) {
        paraTokens.push({
          text: w,
          bold: run.bold,
          underline: run.underline,
          color: run.color,
        });
      }
    }

    if (paraTokens.length === 0) {
      lines.push({ tokens: [], width: 0 });
      continue;
    }

    let currentTokens: RichWordToken[] = [];
    let currentWidth = 0;
    let isWrappedLine = false;

    for (const tok of paraTokens) {
      const w = measure(tok);
      const isSpaceTok = tok.text.trim() === '';
      if (currentTokens.length > 0 && currentWidth + w > maxWidth && !isSpaceTok) {
        while (currentTokens.length > 0 && currentTokens[currentTokens.length - 1].text.trim() === '') {
          const popped = currentTokens.pop()!;
          currentWidth -= measure(popped);
        }
        if (currentTokens.length > 0) {
          lines.push({ tokens: currentTokens, width: currentWidth });
        }
        currentTokens = [];
        currentWidth = 0;
        isWrappedLine = true;
      }
      if (currentTokens.length === 0 && isWrappedLine && isSpaceTok) {
        continue;
      }
      currentTokens.push(tok);
      currentWidth += w;
    }

    if (currentTokens.length > 0) {
      lines.push({ tokens: currentTokens, width: currentWidth });
    } else {
      lines.push({ tokens: [], width: 0 });
    }
  }

  if (lines.length === 0) {
    lines.push({ tokens: [], width: 0 });
  }
  return lines;
}

function wrapRtlRichLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  baseBold = false
): WrappedRtlRichLine[] {
  const runs = parseRichInlineRuns(text.replace(/\r\n/g, '\n'), {
    bold: baseBold,
    underline: false,
    color: '#000000',
  });

  const paragraphs: Array<typeof runs> = [[]];
  for (const run of runs) {
    const parts = run.text.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) paragraphs.push([]);
      if (part) {
        paragraphs[paragraphs.length - 1].push({ ...run, text: part });
      }
    });
  }

  const lines: WrappedRtlRichLine[] = [];

  for (const paraRuns of paragraphs) {
    const atoms: MeasuredRtlToken[] = [];
    for (const run of paraRuns) {
      const pieces = run.text.match(/\S+|[ \t]+/g) || [];
      for (const p of pieces) {
        const isSpace = p.trim() === '';
        const val = p;
        const tokFont =
          run.bold && fontFamily.includes('Scheherazade') ? FONT_RTL_BOLD : fontFamily;
        ctx.font = `${run.bold ? '700' : '400'} ${fontSize}px ${tokFont}`;
        atoms.push({
          text: val,
          bold: run.bold,
          underline: run.underline,
          color: run.color,
          width: ctx.measureText(val).width,
          isSpace,
        });
      }
    }

    if (atoms.length === 0) {
      lines.push({ tokens: [], width: 0 });
      continue;
    }

    let current: MeasuredRtlToken[] = [];
    let currentW = 0;
    let pushedAnyForPara = false;
    let isWrappedLine = false;

    const pushCurrent = (trimTrailingSpaces: boolean) => {
      if (trimTrailingSpaces) {
        while (current.length > 0 && current[current.length - 1].isSpace) {
          currentW -= current[current.length - 1].width;
          current.pop();
        }
      }
      if (current.length > 0) {
        const totalW = current.reduce((acc, t) => acc + t.width, 0);
        lines.push({ tokens: current, width: totalW });
        pushedAnyForPara = true;
      }
      current = [];
      currentW = 0;
    };

    for (const atom of atoms) {
      if (current.length === 0 && isWrappedLine && atom.isSpace) continue;
      if (current.length > 0 && !atom.isSpace && currentW + atom.width > maxWidth) {
        pushCurrent(true);
        isWrappedLine = true;
      }
      if (current.length === 0 && isWrappedLine && atom.isSpace) continue;
      current.push(atom);
      currentW += atom.width;
    }
    pushCurrent(false);
    if (!pushedAnyForPara) {
      lines.push({ tokens: [], width: 0 });
    }
  }

  if (lines.length === 0) {
    lines.push({ tokens: [], width: 0 });
  }
  return lines;
}

function wrapPlainRtlLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  bold = false
): string[] {
  const clean = stripMarkdownBold(text).replace(/\r\n/g, '\n');
  const f = bold && fontFamily.includes('Scheherazade') ? FONT_RTL_BOLD : fontFamily;
  ctx.font = `${bold ? '700' : '400'} ${fontSize}px ${f}`;
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const pieces = para.match(/\S+|[ \t]+/g) || [];
    if (pieces.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    let currentW = 0;
    let isWrappedLine = false;

    for (const piece of pieces) {
      const isSpace = piece.trim() === '';
      if (current === '' && isWrappedLine && isSpace) continue;
      const pw = ctx.measureText(piece).width;
      if (current !== '' && !isSpace && currentW + pw > maxWidth) {
        lines.push(current.replace(/[ \t]+$/, ''));
        current = piece;
        currentW = pw;
        isWrappedLine = true;
      } else {
        current += piece;
        currentW += pw;
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function drawHorizontalDivider(ctx: CanvasRenderingContext2D, y: number, lineWidth = 1.6) {
  ctx.save();
  ctx.beginPath();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = lineWidth;
  ctx.moveTo(EXAM_MARGIN_X, y);
  ctx.lineTo(EXAM_PAGE_W - EXAM_MARGIN_X, y);
  ctx.stroke();
  ctx.restore();
}

function drawPageBorder(ctx: CanvasRenderingContext2D, style?: ExamPageBorderStyle) {
  if (!style || style === 'none') return;
  ctx.save();
  ctx.strokeStyle = '#0F172A';

  if (style === 'single') {
    ctx.lineWidth = 1.6;
    ctx.strokeRect(9, 9, EXAM_PAGE_W - 18, EXAM_PAGE_H - 18);
  } else if (style === 'double') {
    ctx.lineWidth = 1.3;
    ctx.strokeRect(9, 9, EXAM_PAGE_W - 18, EXAM_PAGE_H - 18);
    ctx.strokeRect(13.5, 13.5, EXAM_PAGE_W - 27, EXAM_PAGE_H - 27);
  } else if (style === 'dotted') {
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.setLineDash([0.8, 5.2]);
    ctx.strokeRect(10, 10, EXAM_PAGE_W - 20, EXAM_PAGE_H - 20);
  } else if (style === 'thick_thin') {
    ctx.lineWidth = 3.2;
    ctx.strokeRect(9, 9, EXAM_PAGE_W - 18, EXAM_PAGE_H - 18);
    ctx.lineWidth = 1.0;
    ctx.strokeRect(14, 14, EXAM_PAGE_W - 28, EXAM_PAGE_H - 28);
  } else if (style === 'dashed') {
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(10, 10, EXAM_PAGE_W - 20, EXAM_PAGE_H - 20);
  }

  ctx.restore();
}

function stripHorizontalEdges(text: string): string {
  return text;
}

function hasContentOrNewline(text?: string): boolean {
  if (!text) return false;
  return text.trim() !== '' || text.includes('\n');
}

function formatBlockItemText(rawItem: string, itemIdx: number, block: ExamQuestionBlock): string {
  if (!block.numberingStyle || block.numberingStyle === 'none') return rawItem;
  const cleanBody = stripItemPrefix(rawItem);
  const prefix = formatItemPrefix(itemIdx, block.numberingStyle);
  return `${prefix}${cleanBody}`;
}

interface VisibleBlockItem {
  text: string;
  markText: string;
  origIdx: number;
}

function getVisibleBlockItems(block: ExamQuestionBlock): VisibleBlockItem[] {
  const result: VisibleBlockItem[] = [];
  block.items.forEach((raw, idx) => {
    const text = stripHorizontalEdges(raw);
    const rawMark = block.itemMarks?.[idx];
    const markText = typeof rawMark === 'string' ? rawMark.trim() : '';
    if (hasContentOrNewline(text) || markText !== '') {
      result.push({ text, markText, origIdx: idx });
    }
  });
  return result;
}

export function getWordBoxList(block: ExamQuestionBlock): string[] {
  if (typeof block.wordBoxText === 'string') {
    return block.wordBoxText
      .split(/[,،]/)
      .map((w) => w.trim())
      .filter(Boolean);
  }
  return (block.wordBoxItems || []).map((w) => w.trim()).filter(Boolean);
}

export function getWordBoxDisplayText(block: ExamQuestionBlock): string {
  if (typeof block.wordBoxText === 'string') {
    return block.wordBoxText;
  }
  return (block.wordBoxItems || [])
    .map((w) => w.trim())
    .filter(Boolean)
    .join('   ,   ');
}

export function hasWordBoxContent(block: ExamQuestionBlock): boolean {
  if (typeof block.wordBoxText === 'string') {
    return block.wordBoxText.trim().length > 0;
  }
  return Boolean(block.wordBoxItems && block.wordBoxItems.some((w) => w.trim().length > 0));
}

function wrapVerbatimBoxLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string
): string[] {
  ctx.font = `400 ${fontSize}px ${fontFamily}`;
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const parts = para.match(/[^\s]+|\s+/g) || [para];
    let current = '';

    for (const part of parts) {
      const candidate = current + part;
      if (
        current.length > 0 &&
        part.trim() !== '' &&
        ctx.measureText(candidate).width > maxWidth
      ) {
        lines.push(current.replace(/\s+$/, ''));
        current = part;
      } else {
        current = candidate;
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

export function getFloatingImageDimensions(img: ExamFloatingImage): {
  width: number;
  height: number;
} {
  const width = Math.max(48, Math.min(EXAM_PAGE_W - 16, Math.round(img.width || 240)));
  const aspect =
    img.naturalWidth > 0 && img.naturalHeight > 0
      ? img.naturalHeight / img.naturalWidth
      : 0.7;
  const height = Math.max(24, Math.round(width * aspect));
  return { width, height };
}

// --- Shared Accurate Pagination Engine for Live A4 Preview & PDF Sync ---
export interface ExamTableSlice {
  showHeaders: boolean;
  headers: string[];
  rows: string[][];
  hasBorders: boolean;
}

export interface ExamPageBlockSlice {
  block: ExamQuestionBlock;
  showHeader: boolean;
  showPassage: boolean;
  showIntro?: boolean;
  showWordBox: boolean;
  showBlankSpace?: boolean;
  tableSlice?: ExamTableSlice;
  itemStartIndex: number;
  origItemStartIndex?: number;
  items: string[];
  itemMarks?: string[];
  showDividerAfter: boolean;
}

export interface ExamPreviewPage {
  slices: ExamPageBlockSlice[];
  includeHeader: boolean;
  includeFooter: boolean;
}

let measureCtxSingleton: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D {
  if (!measureCtxSingleton) {
    const c = document.createElement('canvas');
    c.width = 10;
    c.height = 10;
    measureCtxSingleton = c.getContext('2d')!;
  }
  return measureCtxSingleton;
}

export function paginateExamPaper(paper: ExamPaper): ExamPreviewPage[] {
  const ctx = getMeasureCtx();
  const isRtl = paper.direction === 'rtl';
  const fontFamily = isRtl ? FONT_RTL : FONT_LTR;
  const defaultFontSize = paper.typography?.fontSize ?? (isRtl ? 13 : 13.5);
  const defaultLineScale = paper.typography?.lineHeight ?? (isRtl ? 1.55 : 1.42);
  const maxY = EXAM_PAGE_H - EXAM_MARGIN_BOTTOM;

  const hasHeader = !paper.header.hidden;
  const headerFontSize = paper.header.fontSize ?? defaultFontSize;
  const headerLineScale = paper.header.lineHeight ?? 1.35;
  const headerBlockHeight = hasHeader
    ? Math.round(headerFontSize * headerLineScale) * 2 + 20
    : 0;

  const pages: ExamPreviewPage[] = [
    { slices: [], includeHeader: hasHeader, includeFooter: false },
  ];
  let currentPage = pages[0];
  let cursorY = EXAM_MARGIN_TOP + headerBlockHeight;

  const pushNewPage = () => {
    currentPage = { slices: [], includeHeader: false, includeFooter: false };
    pages.push(currentPage);
    cursorY = EXAM_MARGIN_TOP;
  };

  const measureTextBlockHeight = (
    text: string,
    maxW: number,
    fontSize: number,
    lineH: number,
    bold = false
  ): number => {
    if (!hasContentOrNewline(text)) return 0;
    const cleaned = stripHorizontalEdges(text);
    const lineRtl = isRtl || hasArabicText(cleaned);
    const lineFont = lineRtl ? FONT_RTL : fontFamily;
    if (hasMathTokens(cleaned)) {
      const mLines = wrapMixedTextLines(
        ctx,
        cleaned,
        maxW,
        fontSize,
        lineFont,
        lineRtl,
        bold,
        lineH
      );
      return mLines.reduce((acc, l) => acc + l.lineHeight, 0);
    }
    const lineCount = lineRtl
      ? hasRichMarkup(cleaned)
        ? wrapRtlRichLines(ctx, cleaned, maxW, fontSize, lineFont, bold).length
        : wrapPlainRtlLines(ctx, cleaned, maxW, fontSize, lineFont, bold).length
      : wrapLtrRichLines(ctx, cleaned, maxW, fontSize, lineFont, bold).length;
    return lineCount * lineH;
  };

  paper.questions.forEach((block, blockIdx) => {
    if (
      block.pageBreakBefore &&
      blockIdx > 0 &&
      (cursorY > EXAM_MARGIN_TOP + 10 || currentPage.slices.length > 0)
    ) {
      pushNewPage();
    }

    const blockFontSize = block.fontSize ?? defaultFontSize;
    const blockLineScale = block.lineHeight ?? defaultLineScale;
    const lineH = Math.round(blockFontSize * blockLineScale);

    const hasSection = Boolean(block.sectionTitle && hasContentOrNewline(block.sectionTitle));
    const blockIsArabic = isRtl || hasArabicText(block.questionTitle || '');
    const markStr = formatExamMarkDisplay(block.markText, blockIsArabic);
    ctx.font = `700 ${blockFontSize}px ${isRtl ? FONT_RTL_BOLD : fontFamily}`;
    const markWidth = markStr ? ctx.measureText(markStr).width + 18 : 0;
    const titleMaxW = Math.max(200, CONTENT_W - markWidth);
    const rawTitleH = measureTextBlockHeight(block.questionTitle || '', titleMaxW, blockFontSize, lineH, true);
    const titleH = Math.max(markStr ? lineH : 0, rawTitleH);
    const sectionH = hasSection
      ? Math.max(
          lineH + 2,
          measureTextBlockHeight(block.sectionTitle!, CONTENT_W, blockFontSize + 0.5, lineH, true) + 2
        )
      : 0;
    const measurePromptAndMarkRowH = (rawText: string, rawMark?: string): number => {
      const cleanedText = stripHorizontalEdges(rawText || '');
      const rowIsArabic = isRtl || hasArabicText(cleanedText);
      const formattedMark = formatExamMarkDisplay(rawMark, rowIsArabic);
      if (!hasContentOrNewline(cleanedText) && !formattedMark) return 0;
      ctx.font = `700 ${blockFontSize}px ${rowIsArabic ? FONT_RTL_BOLD : fontFamily}`;
      const mW = formattedMark ? ctx.measureText(formattedMark).width + 18 : 0;
      const maxRowW = Math.max(200, CONTENT_W - mW);
      const tH = measureTextBlockHeight(cleanedText, maxRowW, blockFontSize, lineH, true);
      return Math.max(formattedMark ? lineH : 0, tH);
    };

    const branchRowH = measurePromptAndMarkRowH(block.branchText || '', block.branchMarkText);
    const branchH = branchRowH > 0 ? branchRowH + 3 : 0;
    const extraBranchesH = (block.extraBranches || []).reduce((sum, br) => {
      const rH = measurePromptAndMarkRowH(br.text || '', br.markText);
      return sum + (rH > 0 ? rH + 3 : 0);
    }, 0);

    const headerFootprint = sectionH + (titleH > 0 ? titleH + 4 : 0) + branchH + extraBranchesH;

    if (cursorY + headerFootprint + lineH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
      pushNewPage();
    }

    cursorY += headerFootprint;

    // Measure optional sections in user's chosen order (passage, intro, wordBox, table, blankSpace)
    let showPassage = false;
    let showIntro = false;
    let showWordBox = false;
    let showBlankSpace = false;
    let sliceIsFirst = true;
    const visibleItems = getVisibleBlockItems(block);
    const rawItems = visibleItems.map((it) => it.text);
    let tableEmittedInLoop = false;
    let lastTableSlice: ExamPageBlockSlice | null = null;
    let emittedBlankSlice = false;

    const extrasOrder = getQuestionExtrasOrder(block);
    for (const extraKind of extrasOrder) {
      if (extraKind === 'passage') {
        if (block.passageText && hasContentOrNewline(block.passageText)) {
          showPassage = true;
          const paras = block.passageText.split('\n');
          for (const p of paras) {
            const pH = hasContentOrNewline(p)
              ? measureTextBlockHeight(p, CONTENT_W, blockFontSize, lineH, false) + 3
              : lineH + 3;
            if (cursorY + pH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
              pushNewPage();
            }
            cursorY += pH;
          }
        }
      } else if (extraKind === 'intro') {
        if (block.passageInstruction && hasContentOrNewline(block.passageInstruction)) {
          showIntro = true;
          const instH =
            measureTextBlockHeight(block.passageInstruction, CONTENT_W, blockFontSize, lineH, false) + 3;
          if (cursorY + instH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
            pushNewPage();
          }
          cursorY += instH;
        }
      } else if (extraKind === 'wordBox') {
        if (hasWordBoxContent(block)) {
          showWordBox = true;
          const rawBoxText = getWordBoxDisplayText(block);
          const boxRtl = isRtl || hasArabicText(rawBoxText);
          const boxFont = boxRtl ? FONT_RTL : fontFamily;
          const boxContentH = hasMathTokens(rawBoxText)
            ? wrapMixedTextLines(ctx, rawBoxText, CONTENT_W - 32, blockFontSize, boxFont, boxRtl, false, lineH).reduce(
                (acc, l) => acc + l.lineHeight,
                0
              )
            : hasRichMarkup(rawBoxText)
            ? (boxRtl
                ? wrapRtlRichLines(ctx, rawBoxText, CONTENT_W - 32, blockFontSize, boxFont, false).length
                : wrapLtrRichLines(ctx, rawBoxText, CONTENT_W - 32, blockFontSize, boxFont, false).length) * lineH
            : wrapVerbatimBoxLines(
                ctx,
                rawBoxText,
                CONTENT_W - 32,
                blockFontSize,
                boxFont
              ).length * lineH;
          const boxH = Math.max(24, boxContentH + 8) + 8;
          if (cursorY + boxH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
            pushNewPage();
          }
          cursorY += boxH;
        }
      } else if (extraKind === 'table') {
        let tablePlacedHeaderConsumed = false;
        const tableHeaders = block.table?.headers || [];
        const showTableHeaderRow =
          Boolean(block.table) &&
          block.table?.showHeaders !== false &&
          tableHeaders.some((h) => h.trim() !== '');
        const tableRows = block.table?.rows || [];
        const hasTable = Boolean(block.table) && (tableRows.length > 0 || showTableHeaderRow);
        if (hasTable && block.table) {
          const numCols = Math.max(
            1,
            tableHeaders.length,
            ...tableRows.map((r) => r.length)
          );
          const cellMaxW = Math.max(60, CONTENT_W / numCols - 16);

          const measureRowH = (cells: string[], isHdr = false) => {
            let maxCellH = lineH;
            for (const cell of cells) {
              const cH = measureTextBlockHeight(cell || '', cellMaxW, blockFontSize, lineH, isHdr);
              if (cH > maxCellH) maxCellH = cH;
            }
            return maxCellH + 8;
          };

          const headerRowH = showTableHeaderRow ? measureRowH(tableHeaders, true) : 0;
          let pendingTableRows: string[][] = [];
          let pendingIncludeTableHeader = showTableHeaderRow;

          if (showTableHeaderRow && cursorY + headerRowH + 20 > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
            pushNewPage();
          }
          if (showTableHeaderRow) {
            cursorY += headerRowH;
          }

          for (let rIdx = 0; rIdx < tableRows.length; rIdx++) {
            const row = tableRows[rIdx];
            const rH = measureRowH(row, false);
            if (cursorY + rH > maxY && (pendingTableRows.length > 0 || cursorY > EXAM_MARGIN_TOP + 10)) {
              const midBlank = sliceIsFirst && showBlankSpace && !emittedBlankSlice;
              if (midBlank) emittedBlankSlice = true;
              currentPage.slices.push({
                block,
                showHeader: sliceIsFirst,
                showPassage: sliceIsFirst && showPassage,
                showIntro: sliceIsFirst && showIntro,
                showWordBox: sliceIsFirst && showWordBox,
                showBlankSpace: midBlank,
                tableSlice: {
                  showHeaders: pendingIncludeTableHeader,
                  headers: tableHeaders,
                  rows: pendingTableRows,
                  hasBorders: block.table.hasBorders !== false,
                },
                itemStartIndex: 0,
                items: [],
                showDividerAfter: false,
              });
              sliceIsFirst = false;
              tablePlacedHeaderConsumed = true;
              pendingTableRows = [];
              pendingIncludeTableHeader = false;
              pushNewPage();
            }
            pendingTableRows.push(row);
            cursorY += rH;
          }

          cursorY += 6;

          const finalBlank = sliceIsFirst && showBlankSpace && !emittedBlankSlice;
          if (finalBlank) emittedBlankSlice = true;
          const finalTableSlice: ExamPageBlockSlice = {
            block,
            showHeader: sliceIsFirst,
            showPassage: sliceIsFirst && showPassage,
            showIntro: sliceIsFirst && showIntro,
            showWordBox: sliceIsFirst && showWordBox,
            showBlankSpace: finalBlank,
            tableSlice: {
              showHeaders: pendingIncludeTableHeader && !tablePlacedHeaderConsumed,
              headers: tableHeaders,
              rows: pendingTableRows,
              hasBorders: block.table.hasBorders !== false,
            },
            itemStartIndex: 0,
            items: [],
            showDividerAfter: rawItems.length === 0 ? block.hasDividerAfter : false,
          };
          currentPage.slices.push(finalTableSlice);
          lastTableSlice = finalTableSlice;
          sliceIsFirst = false;
          tableEmittedInLoop = true;
        }
      } else if (extraKind === 'blankSpace' && block.blankSpace && block.blankSpace.placement !== 'after_items') {
        const blankLines = Math.max(1, Math.min(12, block.blankSpace.lines || 1));
        const blankH = blankLines * lineH + 6;
        let wrappedToNewPage = false;
        if (cursorY + blankH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
          pushNewPage();
          wrappedToNewPage = true;
        }
        cursorY += blankH;
        showBlankSpace = true;
        if (tableEmittedInLoop && rawItems.length === 0) {
          if (!wrappedToNewPage && lastTableSlice) {
            lastTableSlice.showBlankSpace = true;
          } else {
            if (lastTableSlice) {
              lastTableSlice.showDividerAfter = false;
            }
            currentPage.slices.push({
              block,
              showHeader: false,
              showPassage: false,
              showIntro: false,
              showWordBox: false,
              showBlankSpace: true,
              itemStartIndex: 0,
              items: [],
              showDividerAfter: block.hasDividerAfter,
            });
          }
          emittedBlankSlice = true;
        }
      }
    }

    const emitTrailingBlankIfNeeded = () => {
      if (!block.blankSpace || block.blankSpace.placement !== 'after_items') return;
      const blankLines = Math.max(1, Math.min(12, block.blankSpace.lines || 1));
      const blankH = blankLines * lineH + 6;
      const lastSlice = currentPage.slices[currentPage.slices.length - 1];
      if (cursorY + blankH > maxY && cursorY > EXAM_MARGIN_TOP + 10) {
        if (lastSlice) {
          lastSlice.showDividerAfter = false;
        }
        pushNewPage();
        currentPage.slices.push({
          block,
          showHeader: false,
          showPassage: false,
          showIntro: false,
          showWordBox: false,
          showBlankSpace: true,
          itemStartIndex: rawItems.length,
          items: [],
          showDividerAfter: block.hasDividerAfter,
        });
      } else if (lastSlice) {
        lastSlice.showBlankSpace = true;
      }
      cursorY += blankH;
    };

    if (rawItems.length === 0) {
      if (tableEmittedInLoop) {
        emitTrailingBlankIfNeeded();
        cursorY += block.hasDividerAfter ? 14 : 8;
        return;
      }
      const divH = block.hasDividerAfter ? 14 : 8;
      currentPage.slices.push({
        block,
        showHeader: sliceIsFirst,
        showPassage: sliceIsFirst && showPassage,
        showIntro: sliceIsFirst && showIntro,
        showWordBox: sliceIsFirst && showWordBox,
        showBlankSpace: sliceIsFirst && showBlankSpace && !emittedBlankSlice,
        itemStartIndex: 0,
        items: [],
        showDividerAfter: block.hasDividerAfter,
      });
      emitTrailingBlankIfNeeded();
      cursorY += divH;
      return;
    }

    let sliceStartIdx = 0;
    let sliceOrigStartIdx = visibleItems[0]?.origIdx ?? 0;
    let sliceItems: string[] = [];
    let sliceItemMarks: string[] = [];

    const flushSlice = (isFinalSlice: boolean) => {
      const shouldShowBlank =
        showBlankSpace && !emittedBlankSlice && (sliceIsFirst || tableEmittedInLoop);
      if (shouldShowBlank) emittedBlankSlice = true;
      currentPage.slices.push({
        block,
        showHeader: sliceIsFirst,
        showPassage: sliceIsFirst && showPassage,
        showIntro: sliceIsFirst && showIntro,
        showWordBox: sliceIsFirst && showWordBox,
        showBlankSpace: shouldShowBlank,
        itemStartIndex: sliceStartIdx,
        origItemStartIndex: sliceOrigStartIdx,
        items: sliceItems,
        itemMarks: sliceItemMarks,
        showDividerAfter: isFinalSlice && block.hasDividerAfter,
      });
      sliceIsFirst = false;
      sliceItems = [];
      sliceItemMarks = [];
    };

    const measureSubItemEntryH = (
      vis: VisibleBlockItem,
      displayIdx: number,
      availW: number,
      markPad: number
    ): number => {
      const formatted = formatBlockItemText(vis.text, displayIdx, block);
      const itemRtl = isRtl || hasArabicText(formatted);
      const markFormatted = vis.markText
        ? formatExamMarkDisplay(vis.markText, itemRtl || hasArabicText(vis.markText))
        : '';
      ctx.font = `700 ${blockFontSize}px ${itemRtl || hasArabicText(markFormatted) ? FONT_RTL_BOLD : fontFamily}`;
      const markW = markFormatted ? ctx.measureText(markFormatted).width + markPad : 0;
      const textMaxW = Math.max(80, availW - markW);
      const textH = measureTextBlockHeight(formatted, textMaxW, blockFontSize, lineH, false);
      return Math.max(markFormatted ? lineH : 0, textH);
    };

    if (block.itemsColumns === 2) {
      const colW = (CONTENT_W - 20) / 2;
      for (let i = 0; i < visibleItems.length; i += 2) {
        const leftVis = visibleItems[i];
        const rightVis = visibleItems[i + 1];
        const lH = measureSubItemEntryH(leftVis, i, colW, 12);
        const rH = rightVis ? measureSubItemEntryH(rightVis, i + 1, colW, 12) : 0;
        const rowH = Math.max(lH, rH) + 2;

        if (cursorY + rowH > maxY && sliceItems.length > 0) {
          flushSlice(false);
          pushNewPage();
          sliceStartIdx = i;
          sliceOrigStartIdx = leftVis.origIdx;
        }
        sliceItems.push(leftVis.text);
        sliceItemMarks.push(leftVis.markText);
        if (rightVis !== undefined) {
          sliceItems.push(rightVis.text);
          sliceItemMarks.push(rightVis.markText);
        }
        cursorY += rowH;
      }
    } else {
      for (let i = 0; i < visibleItems.length; i++) {
        const vis = visibleItems[i];
        const itemH = measureSubItemEntryH(vis, i, CONTENT_W, 16) + 2;

        if (cursorY + itemH > maxY && sliceItems.length > 0) {
          flushSlice(false);
          pushNewPage();
          sliceStartIdx = i;
          sliceOrigStartIdx = vis.origIdx;
        }
        sliceItems.push(vis.text);
        sliceItemMarks.push(vis.markText);
        cursorY += itemH;
      }
    }

    flushSlice(true);
    emitTrailingBlankIfNeeded();
    cursorY += block.hasDividerAfter ? 14 : 8;
  });

  // Ensure any floating image targeting a higher page index still has a valid page (or sits on last)
  if (!paper.footer.hidden) {
    const footerFontSize = paper.footer.fontSize ?? Math.max(11.5, defaultFontSize - 0.5);
    const footerLineScale = paper.footer.lineHeight ?? 1.45;
    const footerStep = Math.round(footerFontSize * footerLineScale);
    const teacherList = paper.footer.teacherNames.map((n) => n.trim()).filter(Boolean);
    const primaryLinesCount = Math.max(
      1,
      (paper.footer.teachersHeading.trim() ? 1 : 0) + teacherList.length
    );
    const memberHeading = (paper.footer.memberTeacherHeading || '').trim();
    const memberList = (paper.footer.memberTeacherNames || []).map((n) => n.trim()).filter(Boolean);
    const hasMemberFooter = Boolean(
      (paper.footer.showMemberTeacher || memberHeading || memberList.length > 0) &&
        (memberHeading || memberList.length > 0)
    );
    const memberLinesCount = hasMemberFooter
      ? (memberHeading ? 1 : 0) + memberList.length
      : 0;
    const footerLinesCount = Math.max(primaryLinesCount, memberLinesCount);
    const footerBlockH = Math.max(58, footerLinesCount * footerStep + 14);
    if (cursorY + footerBlockH + 8 > maxY) {
      pushNewPage();
    }
    currentPage.includeFooter = true;
  }

  return pages;
}

async function preloadFloatingImages(
  images: ExamFloatingImage[]
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const urls = Array.from(new Set(images.map((im) => im.dataUrl).filter(Boolean)));
  await Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const el = new Image();
          el.onload = () => {
            map.set(url, el);
            resolve();
          };
          el.onerror = () => resolve();
          el.src = url;
        })
    )
  );
  return map;
}

export async function exportExamPaperToPdf(options: ExportExamPdfOptions): Promise<void> {
  const { paper, fileName, onStart, onComplete, onError } = options;

  try {
    if (onStart) onStart();

    if (document.fonts) {
      await Promise.allSettled([
        document.fonts.load("400 14px 'Scheherazade New'"),
        document.fonts.load("700 14px 'Scheherazade New'"),
        document.fonts.load("400 14px 'ExamArabic'"),
        document.fonts.load("700 14px 'ExamArabic'"),
      ]);
      if (document.fonts.ready) {
        await document.fonts.ready;
      }
    }

    const floatingImages = paper.floatingImages || [];
    const loadedImages = await preloadFloatingImages(floatingImages);

    const isRtl = paper.direction === 'rtl';
    const fontFamily = isRtl ? FONT_RTL : FONT_LTR;
    const defaultFontSize = paper.typography?.fontSize ?? (isRtl ? 13 : 13.5);
    const defaultLineScale = paper.typography?.lineHeight ?? (isRtl ? 1.55 : 1.42);

    const pages: HTMLCanvasElement[] = [];

    const createNewPage = (): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(EXAM_PAGE_W * SCALE);
      canvas.height = Math.round(EXAM_PAGE_H * SCALE);
      const ctx = canvas.getContext('2d')!;
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, EXAM_PAGE_W, EXAM_PAGE_H);
      pages.push(canvas);
      return { canvas, ctx };
    };

    let { ctx } = createNewPage();
    let cursorY = EXAM_MARGIN_TOP;
    let pageHasQuestion = false;

    const forceNewPage = () => {
      const next = createNewPage();
      ctx = next.ctx;
      cursorY = EXAM_MARGIN_TOP;
      pageHasQuestion = false;
    };

    const ensureSpace = (neededHeight: number) => {
      if (cursorY + neededHeight > EXAM_PAGE_H - EXAM_MARGIN_BOTTOM) {
        forceNewPage();
      }
    };

    const drawLtrRichLine = (
      line: WrappedRichLine,
      startX: number,
      y: number,
      fontSize: number,
      italic = false
    ) => {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      let x = startX;
      for (const tok of line.tokens) {
        const col = tok.color || '#000000';
        ctx.fillStyle = col;
        ctx.font = `${italic ? 'italic ' : ''}${tok.bold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
        const w = ctx.measureText(tok.text).width;
        if (tok.text.trim() !== '') {
          ctx.fillText(tok.text, x, y);
        }
        if (tok.underline && tok.text.trim()) {
          const uy = y + fontSize * 0.96;
          ctx.beginPath();
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(0.9, fontSize * 0.065);
          ctx.moveTo(x, uy);
          ctx.lineTo(x + w, uy);
          ctx.stroke();
        }
        x += w;
      }
      ctx.restore();
    };

    const drawRtlPlainLine = (
      line: string,
      anchorX: number,
      y: number,
      fontSize: number,
      bold = false,
      align: CanvasTextAlign = 'right'
    ) => {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#000000';
      const rtlLineFont = bold ? FONT_RTL_BOLD : FONT_RTL;
      ctx.font = `${bold ? '700' : '400'} ${fontSize}px ${rtlLineFont}`;
      if (!/[ \t]{2,}|^[ \t]+|[ \t]+$/.test(line)) {
        ctx.textAlign = align;
        fillCanvasText(ctx, rtlText(line), anchorX, y, fontSize, rtlLineFont, bold);
        ctx.restore();
        return;
      }
      const chunks = line.split(/([ \t]{2,}|^[ \t]+|[ \t]+$)/).filter(Boolean);
      const totalW = chunks.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0);
      let cursorX =
        align === 'center'
          ? anchorX + totalW / 2
          : align === 'left'
          ? anchorX + totalW
          : anchorX;
      for (const chunk of chunks) {
        const cw = ctx.measureText(chunk).width;
        if (!/^[ \t]+$/.test(chunk)) {
          fillCanvasText(ctx, rtlText(chunk), cursorX, y, fontSize, rtlLineFont, bold);
        }
        cursorX -= cw;
      }
      ctx.restore();
    };

    const drawRtlRichLine = (
      line: WrappedRtlRichLine,
      anchorX: number,
      y: number,
      fontSize: number,
      align: CanvasTextAlign = 'right'
    ) => {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      let cursorX =
        align === 'center'
          ? anchorX + line.width / 2
          : align === 'left'
          ? anchorX + line.width
          : anchorX;

      for (const tok of line.tokens) {
        if (!tok.isSpace) {
          const col = tok.color || '#000000';
          ctx.fillStyle = col;
          const tokFont = tok.bold ? FONT_RTL_BOLD : FONT_RTL;
          ctx.font = `${tok.bold ? '700' : '400'} ${fontSize}px ${tokFont}`;
          fillCanvasText(ctx, rtlText(tok.text), cursorX, y, fontSize, tokFont, tok.bold);
        }
        if (tok.underline && !tok.isSpace) {
          const col = tok.color || '#000000';
          const uy = y + fontSize * 1.04;
          ctx.beginPath();
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(0.9, fontSize * 0.065);
          ctx.moveTo(cursorX - tok.width, uy);
          ctx.lineTo(cursorX, uy);
          ctx.stroke();
        }
        cursorX -= tok.width;
      }
      ctx.restore();
    };

    const drawSingleFormattedSlot = (
      rawText: string,
      colLeftX: number,
      colWidth: number,
      y: number,
      fontSize: number,
      baseBold: boolean,
      align: ExamQuestionTextAlign,
      italic = false
    ) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;
      const lineRtl = isRtl || hasArabicText(trimmed);
      const slotAnchorX =
        align === 'center'
          ? colLeftX + colWidth / 2
          : align === 'right'
          ? colLeftX + colWidth
          : colLeftX;

      if (lineRtl) {
        if (hasRichMarkup(trimmed)) {
          const wrapped = wrapRtlRichLines(
            ctx,
            trimmed,
            colWidth + 400,
            fontSize,
            FONT_RTL,
            baseBold
          );
          if (wrapped[0]) {
            drawRtlRichLine(wrapped[0], slotAnchorX, y, fontSize, align);
          }
          return;
        }
        drawRtlPlainLine(trimmed, slotAnchorX, y, fontSize, baseBold, align);
      } else {
        const wrapped = wrapLtrRichLines(
          ctx,
          trimmed,
          colWidth + 400,
          fontSize,
          fontFamily,
          baseBold
        );
        const lineObj = wrapped[0];
        if (!lineObj) return;
        const startX =
          align === 'center'
            ? colLeftX + colWidth / 2 - lineObj.width / 2
            : align === 'right'
            ? colLeftX + colWidth - lineObj.width
            : colLeftX;
        drawLtrRichLine(lineObj, startX, y, fontSize, italic);
      }
    };

    // --- 1. Draw Page 1 Header ---
    const drawHeader = () => {
      const h = paper.header;
      const headerFontSize = h.fontSize ?? defaultFontSize;
      const headerLineScale = h.lineHeight ?? 1.35;
      const headerStep = Math.round(headerFontSize * headerLineScale);
      const titleFontSize = headerFontSize + 0.5;
      const aligns = h.fieldAlignments || {};

      if (h.leftTop.trim()) {
        drawSingleFormattedSlot(
          h.leftTop,
          EXAM_MARGIN_X,
          220,
          cursorY,
          headerFontSize,
          true,
          aligns.leftTop || 'left'
        );
      }
      if (h.leftBottom.trim()) {
        drawSingleFormattedSlot(
          h.leftBottom,
          EXAM_MARGIN_X,
          220,
          cursorY + headerStep,
          headerFontSize,
          true,
          aligns.leftBottom || 'left'
        );
      }

      if (h.centerTop.trim()) {
        drawSingleFormattedSlot(
          h.centerTop,
          EXAM_PAGE_W / 2 - 135,
          270,
          cursorY,
          titleFontSize,
          true,
          aligns.centerTop || 'center'
        );
      }
      if (h.centerBottom.trim()) {
        drawSingleFormattedSlot(
          h.centerBottom,
          EXAM_PAGE_W / 2 - 125,
          250,
          cursorY + headerStep,
          headerFontSize,
          true,
          aligns.centerBottom || 'center'
        );
      }

      if (h.rightTop.trim()) {
        drawSingleFormattedSlot(
          h.rightTop,
          EXAM_PAGE_W - EXAM_MARGIN_X - 235,
          235,
          cursorY,
          headerFontSize,
          true,
          aligns.rightTop || 'right'
        );
      }
      if (h.rightBottom.trim()) {
        drawSingleFormattedSlot(
          h.rightBottom,
          EXAM_PAGE_W - EXAM_MARGIN_X - 235,
          235,
          cursorY + headerStep,
          headerFontSize,
          true,
          aligns.rightBottom || 'right'
        );
      }

      cursorY += headerStep * 2 + 5;
      drawHorizontalDivider(ctx, cursorY, 1.8);
      cursorY += 12;
    };

    if (!paper.header.hidden) {
      drawHeader();
    }

    // --- 2. Draw Each Question Block ---
    const renderQuestionBlock = (block: ExamQuestionBlock, blockIndex: number) => {
      if (
        block.pageBreakBefore &&
        blockIndex > 0 &&
        (cursorY > EXAM_MARGIN_TOP + 10 || pageHasQuestion)
      ) {
        forceNewPage();
      }
      pageHasQuestion = true;

      const blockFontSize = block.fontSize ?? defaultFontSize;
      const blockLineScale = block.lineHeight ?? defaultLineScale;
      const lineH = Math.round(blockFontSize * blockLineScale);

      const hasSection = Boolean(block.sectionTitle && hasContentOrNewline(block.sectionTitle));
      const blockIsArabic = isRtl || hasArabicText(block.questionTitle || '');
      const markStr = formatExamMarkDisplay(block.markText, blockIsArabic);

      ctx.save();
      ctx.font = `700 ${blockFontSize}px ${isRtl ? FONT_RTL_BOLD : fontFamily}`;
      const markWidth = markStr ? ctx.measureText(markStr).width + 18 : 0;
      ctx.restore();

      const titleMaxW = Math.max(200, CONTENT_W - markWidth);

      const drawParagraphLines = (
        text: string,
        maxW: number,
        _anchorX: number,
        fontSize: number,
        bold: boolean,
        alignOverride?: ExamQuestionTextAlign
      ) => {
        if (!hasContentOrNewline(text)) return;
        const cleanedText = stripHorizontalEdges(text);
        const lineRtl = isRtl || hasArabicText(cleanedText);
        const lineFont = lineRtl ? FONT_RTL : fontFamily;
        const effectiveAlign: ExamQuestionTextAlign = alignOverride ?? (lineRtl ? 'right' : 'left');

        if (hasMathTokens(cleanedText)) {
          const mLines = wrapMixedTextLines(
            ctx,
            cleanedText,
            maxW,
            fontSize,
            lineFont,
            lineRtl,
            bold,
            lineH
          );
          for (const ml of mLines) {
            ensureSpace(ml.lineHeight);
            let lineAnchorX: number;
            if (effectiveAlign === 'center') {
              lineAnchorX = lineRtl
                ? EXAM_PAGE_W / 2 + ml.totalWidth / 2
                : EXAM_PAGE_W / 2 - ml.totalWidth / 2;
            } else if (effectiveAlign === 'right') {
              lineAnchorX = lineRtl
                ? EXAM_PAGE_W - EXAM_MARGIN_X
                : EXAM_PAGE_W - EXAM_MARGIN_X - ml.totalWidth;
            } else {
              lineAnchorX = lineRtl
                ? EXAM_MARGIN_X + ml.totalWidth
                : EXAM_MARGIN_X;
            }
            drawMixedLineOnCanvas(ctx, ml, lineAnchorX, cursorY, fontSize, lineFont, lineRtl);
            cursorY += ml.lineHeight;
          }
          return;
        }
        if (lineRtl) {
          const x =
            effectiveAlign === 'center'
              ? EXAM_PAGE_W / 2
              : effectiveAlign === 'right'
              ? EXAM_PAGE_W - EXAM_MARGIN_X
              : EXAM_MARGIN_X;
          if (hasRichMarkup(cleanedText)) {
            const lines = wrapRtlRichLines(ctx, cleanedText, maxW, fontSize, lineFont, bold);
            ensureSpace(lines.length * lineH);
            for (const l of lines) {
              drawRtlRichLine(l, x, cursorY, fontSize, effectiveAlign);
              cursorY += lineH;
            }
          } else {
            const lines = wrapPlainRtlLines(ctx, cleanedText, maxW, fontSize, lineFont, bold);
            ensureSpace(lines.length * lineH);
            for (const l of lines) {
              drawRtlPlainLine(l, x, cursorY, fontSize, bold, effectiveAlign);
              cursorY += lineH;
            }
          }
        } else {
          const lines = wrapLtrRichLines(ctx, cleanedText, maxW, fontSize, lineFont, bold);
          ensureSpace(lines.length * lineH);
          for (const l of lines) {
            const x =
              effectiveAlign === 'center'
                ? EXAM_PAGE_W / 2 - l.width / 2
                : effectiveAlign === 'right'
                ? EXAM_PAGE_W - EXAM_MARGIN_X - l.width
                : EXAM_MARGIN_X;
            drawLtrRichLine(l, x, cursorY, fontSize);
            cursorY += lineH;
          }
        }
      };

      const titleRtl = isRtl || hasArabicText(block.questionTitle || '');
      const titleFont = titleRtl ? FONT_RTL : fontFamily;
      const titleH = hasMathTokens(block.questionTitle || '')
        ? wrapMixedTextLines(
            ctx,
            block.questionTitle || '',
            titleMaxW,
            blockFontSize,
            titleFont,
            titleRtl,
            true,
            lineH
          ).reduce((acc, l) => acc + l.lineHeight, 0)
        : (titleRtl
            ? hasRichMarkup(block.questionTitle || '')
              ? wrapRtlRichLines(ctx, block.questionTitle || '', titleMaxW, blockFontSize, titleFont, true).length
              : wrapPlainRtlLines(ctx, block.questionTitle || '', titleMaxW, blockFontSize, titleFont, true).length
            : wrapLtrRichLines(ctx, block.questionTitle || '', titleMaxW, blockFontSize, titleFont, true).length) *
          lineH;

      const minHeaderNeeded = (hasSection ? lineH + 2 : 0) + titleH + lineH + 4;
      ensureSpace(minHeaderNeeded);

      // A. Section Title
      if (hasSection && block.sectionTitle) {
        const secRtl = isRtl || hasArabicText(block.sectionTitle);
        const secAlign: ExamQuestionTextAlign = block.textAlign ?? (secRtl ? 'right' : 'left');
        if (
          hasMathTokens(block.sectionTitle) ||
          hasRichMarkup(block.sectionTitle) ||
          block.sectionTitle.includes('\n') ||
          /[ \t]{2,}|^[ \t]+|[ \t]+$/.test(block.sectionTitle)
        ) {
          drawParagraphLines(
            block.sectionTitle,
            CONTENT_W,
            secRtl ? EXAM_PAGE_W - EXAM_MARGIN_X : EXAM_MARGIN_X,
            blockFontSize + 0.5,
            true,
            block.textAlign
          );
          cursorY += 2;
        } else {
          ensureSpace(lineH + 2);
          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.textBaseline = 'top';
          const isItalic = !secRtl && block.sectionTitleStyle !== 'bold';
          const secFont = secRtl ? FONT_RTL_BOLD : fontFamily;
          ctx.font = `${isItalic ? 'italic ' : ''}700 ${blockFontSize + 0.5}px ${secFont}`;
          ctx.direction = secRtl ? 'rtl' : 'ltr';
          ctx.textAlign = secAlign;
          const secX =
            secAlign === 'center'
              ? EXAM_PAGE_W / 2
              : secAlign === 'right'
              ? EXAM_PAGE_W - EXAM_MARGIN_X
              : EXAM_MARGIN_X;
          fillCanvasText(
            ctx,
            secRtl ? rtlText(block.sectionTitle.trim()) : block.sectionTitle.trim(),
            secX,
            cursorY,
            blockFontSize + 0.5,
            secFont,
            true
          );
          ctx.restore();
          cursorY += lineH + 2;
        }
      }

      // B. Question Prompt Row + Mark
      const cleanedQuestionTitle = stripHorizontalEdges(block.questionTitle || '');
      const hasQuestionTitle = hasContentOrNewline(cleanedQuestionTitle);
      if (hasQuestionTitle || markStr) {
        const titleAlign: ExamQuestionTextAlign = block.textAlign ?? (titleRtl ? 'right' : 'left');
        const titleAreaLeft = titleRtl ? EXAM_MARGIN_X + markWidth : EXAM_MARGIN_X;
        const titleAreaRight = titleRtl
          ? EXAM_PAGE_W - EXAM_MARGIN_X
          : EXAM_PAGE_W - EXAM_MARGIN_X - markWidth;
        const titleAreaCenter = (titleAreaLeft + titleAreaRight) / 2;

        if (hasMathTokens(cleanedQuestionTitle)) {
          const mLines = wrapMixedTextLines(
            ctx,
            cleanedQuestionTitle,
            titleMaxW,
            blockFontSize,
            titleFont,
            titleRtl,
            true,
            lineH
          );
          const totalTitleH = mLines.reduce((acc, l) => acc + l.lineHeight, 0);
          ensureSpace(totalTitleH + 4);
          if (markStr) {
            ctx.save();
            ctx.direction = titleRtl ? 'rtl' : 'ltr';
            ctx.textAlign = titleRtl ? 'left' : 'right';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#000000';
            const markFont = titleRtl ? FONT_RTL_BOLD : fontFamily;
            ctx.font = `700 ${blockFontSize}px ${markFont}`;
            fillCanvasText(
              ctx,
              titleRtl ? rtlText(markStr) : markStr,
              titleRtl ? EXAM_MARGIN_X : EXAM_PAGE_W - EXAM_MARGIN_X,
              cursorY + 2,
              blockFontSize,
              markFont,
              true
            );
            ctx.restore();
          }
          for (const ml of mLines) {
            let titleAnchorX: number;
            if (titleAlign === 'center') {
              titleAnchorX = titleRtl
                ? titleAreaCenter + ml.totalWidth / 2
                : titleAreaCenter - ml.totalWidth / 2;
            } else if (titleAlign === 'right') {
              titleAnchorX = titleRtl ? titleAreaRight : titleAreaRight - ml.totalWidth;
            } else {
              titleAnchorX = titleRtl ? titleAreaLeft + ml.totalWidth : titleAreaLeft;
            }
            drawMixedLineOnCanvas(ctx, ml, titleAnchorX, cursorY, blockFontSize, titleFont, titleRtl);
            cursorY += ml.lineHeight;
          }
          cursorY += 4;
        } else if (titleRtl) {
          const isTitleRich = hasRichMarkup(cleanedQuestionTitle);
          const tLinesPlain = isTitleRich
            ? []
            : wrapPlainRtlLines(ctx, cleanedQuestionTitle, titleMaxW, blockFontSize, titleFont, true);
          const tLinesRich = isTitleRich
            ? wrapRtlRichLines(ctx, cleanedQuestionTitle, titleMaxW, blockFontSize, titleFont, true)
            : [];
          const rowCount = isTitleRich ? tLinesRich.length : tLinesPlain.length;
          ensureSpace(rowCount * lineH + 4);
          if (markStr) {
            drawSingleFormattedSlot(
              markStr,
              EXAM_MARGIN_X,
              Math.max(80, markWidth),
              cursorY,
              blockFontSize,
              true,
              'left'
            );
          }
          const tX =
            titleAlign === 'center'
              ? titleAreaCenter
              : titleAlign === 'right'
              ? titleAreaRight
              : titleAreaLeft;
          if (isTitleRich) {
            for (const l of tLinesRich) {
              drawRtlRichLine(l, tX, cursorY, blockFontSize, titleAlign);
              cursorY += lineH;
            }
          } else {
            for (const l of tLinesPlain) {
              drawRtlPlainLine(l, tX, cursorY, blockFontSize, true, titleAlign);
              cursorY += lineH;
            }
          }
          cursorY += 4;
        } else {
          const tLines = wrapLtrRichLines(ctx, cleanedQuestionTitle, titleMaxW, blockFontSize, titleFont, true);
          ensureSpace(tLines.length * lineH + 4);
          if (markStr) {
            drawSingleFormattedSlot(
              markStr,
              EXAM_PAGE_W - EXAM_MARGIN_X - Math.max(80, markWidth),
              Math.max(80, markWidth),
              cursorY,
              blockFontSize,
              true,
              'right'
            );
          }
          for (const l of tLines) {
            const tX =
              titleAlign === 'center'
                ? titleAreaCenter - l.width / 2
                : titleAlign === 'right'
                ? titleAreaRight - l.width
                : titleAreaLeft;
            drawLtrRichLine(l, tX, cursorY, blockFontSize);
            cursorY += lineH;
          }
          cursorY += 4;
        }
      }

      // Helper to render any heading/branch row with optional side mark
      const drawHeadingWithMarkRow = (
        rawText: string,
        rawMark: string | undefined,
        gapAfter: number
      ) => {
        const cleanedRow = stripHorizontalEdges(rawText || '');
        const hasRowContent = hasContentOrNewline(cleanedRow);
        const rowRtl = isRtl || hasArabicText(cleanedRow);
        const rowMarkStr = formatExamMarkDisplay(rawMark, rowRtl);
        if (!hasRowContent && !rowMarkStr) return;

        const rowFont = rowRtl ? FONT_RTL : fontFamily;
        ctx.save();
        ctx.font = `700 ${blockFontSize}px ${rowRtl ? FONT_RTL_BOLD : fontFamily}`;
        const rowMarkW = rowMarkStr ? ctx.measureText(rowMarkStr).width + 18 : 0;
        ctx.restore();
        const rowMaxW = Math.max(200, CONTENT_W - rowMarkW);

        const rowAlign: ExamQuestionTextAlign = block.textAlign ?? (rowRtl ? 'right' : 'left');
        const rowAreaLeft = rowRtl ? EXAM_MARGIN_X + rowMarkW : EXAM_MARGIN_X;
        const rowAreaRight = rowRtl
          ? EXAM_PAGE_W - EXAM_MARGIN_X
          : EXAM_PAGE_W - EXAM_MARGIN_X - rowMarkW;
        const rowAreaCenter = (rowAreaLeft + rowAreaRight) / 2;

        if (hasMathTokens(cleanedRow)) {
          const mLines = wrapMixedTextLines(
            ctx,
            cleanedRow,
            rowMaxW,
            blockFontSize,
            rowFont,
            rowRtl,
            true,
            lineH
          );
          const totalH = Math.max(rowMarkStr ? lineH : 0, mLines.reduce((acc, l) => acc + l.lineHeight, 0));
          ensureSpace(totalH + gapAfter);
          if (rowMarkStr) {
            ctx.save();
            ctx.direction = rowRtl ? 'rtl' : 'ltr';
            ctx.textAlign = rowRtl ? 'left' : 'right';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#000000';
            const markFont = rowRtl ? FONT_RTL_BOLD : fontFamily;
            ctx.font = `700 ${blockFontSize}px ${markFont}`;
            fillCanvasText(
              ctx,
              rowRtl ? rtlText(rowMarkStr) : rowMarkStr,
              rowRtl ? EXAM_MARGIN_X : EXAM_PAGE_W - EXAM_MARGIN_X,
              cursorY + 2,
              blockFontSize,
              markFont,
              true
            );
            ctx.restore();
          }
          if (hasRowContent) {
            for (const ml of mLines) {
              let rowAnchorX: number;
              if (rowAlign === 'center') {
                rowAnchorX = rowRtl
                  ? rowAreaCenter + ml.totalWidth / 2
                  : rowAreaCenter - ml.totalWidth / 2;
              } else if (rowAlign === 'right') {
                rowAnchorX = rowRtl ? rowAreaRight : rowAreaRight - ml.totalWidth;
              } else {
                rowAnchorX = rowRtl ? rowAreaLeft + ml.totalWidth : rowAreaLeft;
              }
              drawMixedLineOnCanvas(ctx, ml, rowAnchorX, cursorY, blockFontSize, rowFont, rowRtl);
              cursorY += ml.lineHeight;
            }
          } else {
            cursorY += lineH;
          }
          cursorY += gapAfter;
        } else if (rowRtl) {
          const isRowRich = hasRichMarkup(cleanedRow);
          const rLinesPlain = !hasRowContent
            ? []
            : isRowRich
            ? []
            : wrapPlainRtlLines(ctx, cleanedRow, rowMaxW, blockFontSize, rowFont, true);
          const rLinesRich =
            hasRowContent && isRowRich
              ? wrapRtlRichLines(ctx, cleanedRow, rowMaxW, blockFontSize, rowFont, true)
              : [];
          const rowCount = Math.max(
            rowMarkStr ? 1 : 0,
            isRowRich ? rLinesRich.length : rLinesPlain.length
          );
          ensureSpace(rowCount * lineH + gapAfter);
          if (rowMarkStr) {
            drawSingleFormattedSlot(
              rowMarkStr,
              EXAM_MARGIN_X,
              Math.max(80, rowMarkW),
              cursorY,
              blockFontSize,
              true,
              'left'
            );
          }
          const rX =
            rowAlign === 'center'
              ? rowAreaCenter
              : rowAlign === 'right'
              ? rowAreaRight
              : rowAreaLeft;
          if (!hasRowContent) {
            cursorY += lineH;
          } else if (isRowRich) {
            for (const l of rLinesRich) {
              drawRtlRichLine(l, rX, cursorY, blockFontSize, rowAlign);
              cursorY += lineH;
            }
          } else {
            for (const l of rLinesPlain) {
              drawRtlPlainLine(l, rX, cursorY, blockFontSize, true, rowAlign);
              cursorY += lineH;
            }
          }
          cursorY += gapAfter;
        } else {
          const rLines = hasRowContent
            ? wrapLtrRichLines(ctx, cleanedRow, rowMaxW, blockFontSize, rowFont, true)
            : [];
          const rowCount = Math.max(rowMarkStr ? 1 : 0, rLines.length);
          ensureSpace(rowCount * lineH + gapAfter);
          if (rowMarkStr) {
            drawSingleFormattedSlot(
              rowMarkStr,
              EXAM_PAGE_W - EXAM_MARGIN_X - Math.max(80, rowMarkW),
              Math.max(80, rowMarkW),
              cursorY,
              blockFontSize,
              true,
              'right'
            );
          }
          if (!hasRowContent) {
            cursorY += lineH;
          } else {
            for (const l of rLines) {
              const rX =
                rowAlign === 'center'
                  ? rowAreaCenter - l.width / 2
                  : rowAlign === 'right'
                  ? rowAreaRight - l.width
                  : rowAreaLeft;
              drawLtrRichLine(l, rX, cursorY, blockFontSize);
              cursorY += lineH;
            }
          }
          cursorY += gapAfter;
        }
      };

      // B2. Primary Branch Line (فرع) + Optional Branch Mark
      drawHeadingWithMarkRow(block.branchText || '', block.branchMarkText, 3);

      // B3. Extra Branches (أفرع إضافية) + Their Marks
      if (block.extraBranches && block.extraBranches.length > 0) {
        for (const br of block.extraBranches) {
          drawHeadingWithMarkRow(br.text || '', br.markText, 3);
        }
      }

      // C–F. Optional Extras (Passage, Intro Instruction, Word Box, Table) in User's Chosen Order
      for (const extraKind of getQuestionExtrasOrder(block)) {
        if (extraKind === 'passage') {
          if (block.passageText && hasContentOrNewline(block.passageText)) {
            const paragraphs = block.passageText.split('\n');
            const anchorX = isRtl ? EXAM_PAGE_W - EXAM_MARGIN_X : EXAM_MARGIN_X;
            for (const para of paragraphs) {
              if (!hasContentOrNewline(para)) {
                ensureSpace(lineH);
                cursorY += lineH + 3;
              } else {
                drawParagraphLines(para, CONTENT_W, anchorX, blockFontSize, false, block.textAlign);
                cursorY += 3;
              }
            }
          }
        } else if (extraKind === 'intro') {
          if (block.passageInstruction && hasContentOrNewline(block.passageInstruction)) {
            const anchorX = isRtl ? EXAM_PAGE_W - EXAM_MARGIN_X : EXAM_MARGIN_X;
            drawParagraphLines(
              block.passageInstruction,
              CONTENT_W,
              anchorX,
              blockFontSize,
              false,
              block.textAlign
            );
            cursorY += 3;
          }
        } else if (extraKind === 'wordBox') {
          if (hasWordBoxContent(block)) {
            const rawBoxText = getWordBoxDisplayText(block);
            const boxRtl = isRtl || hasArabicText(rawBoxText);
            const boxFont = boxRtl ? FONT_RTL : fontFamily;
            const boxPadX = 16;
            const boxW = CONTENT_W;
            if (hasMathTokens(rawBoxText)) {
              const mLines = wrapMixedTextLines(
                ctx,
                rawBoxText,
                boxW - boxPadX * 2,
                blockFontSize,
                boxFont,
                boxRtl,
                false,
                lineH
              );
              const contentH = mLines.reduce((acc, l) => acc + l.lineHeight, 0);
              const boxH = Math.max(24, contentH + 8);
              ensureSpace(boxH + 8);

              ctx.save();
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 1;
              ctx.strokeRect(EXAM_MARGIN_X, cursorY + 2, boxW, boxH);
              ctx.restore();

              let boxY = cursorY + 6;
              for (const ml of mLines) {
                const centeredAnchorX = boxRtl
                  ? EXAM_PAGE_W / 2 + ml.totalWidth / 2
                  : EXAM_PAGE_W / 2 - ml.totalWidth / 2;
                drawMixedLineOnCanvas(ctx, ml, centeredAnchorX, boxY, blockFontSize, boxFont, boxRtl);
                boxY += ml.lineHeight;
              }
              cursorY += boxH + 8;
            } else if (hasRichMarkup(rawBoxText)) {
              const richLinesRtl = boxRtl
                ? wrapRtlRichLines(ctx, rawBoxText, boxW - boxPadX * 2, blockFontSize, boxFont, false)
                : [];
              const richLinesLtr = !boxRtl
                ? wrapLtrRichLines(ctx, rawBoxText, boxW - boxPadX * 2, blockFontSize, boxFont, false)
                : [];
              const lineCount = boxRtl ? richLinesRtl.length : richLinesLtr.length;
              const boxH = Math.max(24, lineCount * lineH + 8);
              ensureSpace(boxH + 8);

              ctx.save();
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 1;
              ctx.strokeRect(EXAM_MARGIN_X, cursorY + 2, boxW, boxH);
              ctx.restore();

              const startY = cursorY + 6;
              if (boxRtl) {
                richLinesRtl.forEach((rl, idx) => {
                  drawRtlRichLine(rl, EXAM_PAGE_W / 2, startY + idx * lineH, blockFontSize, 'center');
                });
              } else {
                richLinesLtr.forEach((ll, idx) => {
                  drawLtrRichLine(ll, EXAM_PAGE_W / 2 - ll.width / 2, startY + idx * lineH, blockFontSize);
                });
              }
              cursorY += boxH + 8;
            } else {
              const wrappedBox = wrapVerbatimBoxLines(
                ctx,
                rawBoxText,
                boxW - boxPadX * 2,
                blockFontSize,
                boxFont
              );
              const boxH = Math.max(24, wrappedBox.length * lineH + 8);
              ensureSpace(boxH + 8);

              ctx.save();
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 1;
              ctx.strokeRect(EXAM_MARGIN_X, cursorY + 2, boxW, boxH);
              ctx.fillStyle = '#000000';
              ctx.font = `400 ${blockFontSize}px ${boxFont}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.direction = boxRtl ? 'rtl' : 'ltr';
              wrappedBox.forEach((bLine, idx) => {
                const cy = cursorY + 2 + (boxH / wrappedBox.length) * (idx + 0.5);
                ctx.fillText(boxRtl ? rtlText(bLine) : bLine, EXAM_PAGE_W / 2, cy);
              });
              ctx.restore();

              cursorY += boxH + 8;
            }
          }
        } else if (extraKind === 'table' && block.table) {
          const tableHeaders = block.table.headers || [];
          const showHeaders =
            block.table.showHeaders !== false && tableHeaders.some((h) => h.trim() !== '');
          const tableRows = block.table.rows || [];
          const hasBorders = block.table.hasBorders !== false;
          const numCols = Math.max(
            1,
            tableHeaders.length,
            ...tableRows.map((r) => r.length)
          );
          const colW = CONTENT_W / numCols;
          const cellPadX = 8;
          const cellMaxW = Math.max(40, colW - cellPadX * 2);

          type PreparedTableCell =
            | { kind: 'mixed'; lines: WrappedMixedLine[]; cellRtl: boolean; cellFont: string }
            | { kind: 'rtl_rich'; lines: WrappedRtlRichLine[] }
            | { kind: 'rtl'; lines: string[] }
            | { kind: 'ltr'; lines: WrappedRichLine[] };

          const drawTableRow = (cells: string[], isHdr: boolean) => {
            const preparedCells: PreparedTableCell[] = [];
            let maxCellH = lineH;
            for (let c = 0; c < numCols; c++) {
              const rawCell = stripHorizontalEdges(cells[c] || '');
              const cellRtl = isRtl || hasArabicText(rawCell);
              const cellFont = cellRtl ? FONT_RTL : fontFamily;
              if (hasMathTokens(rawCell)) {
                const mLines = wrapMixedTextLines(
                  ctx,
                  rawCell,
                  cellMaxW,
                  blockFontSize,
                  cellFont,
                  cellRtl,
                  isHdr,
                  lineH
                );
                preparedCells.push({ kind: 'mixed', lines: mLines, cellRtl, cellFont });
                const cH = mLines.reduce((acc, l) => acc + l.lineHeight, 0);
                if (cH > maxCellH) maxCellH = cH;
              } else if (cellRtl && hasRichMarkup(rawCell)) {
                const lines = wrapRtlRichLines(ctx, rawCell, cellMaxW, blockFontSize, cellFont, isHdr);
                preparedCells.push({ kind: 'rtl_rich', lines });
                if (lines.length * lineH > maxCellH) maxCellH = lines.length * lineH;
              } else if (cellRtl) {
                const lines = wrapPlainRtlLines(ctx, rawCell, cellMaxW, blockFontSize, cellFont, isHdr);
                preparedCells.push({ kind: 'rtl', lines });
                if (lines.length * lineH > maxCellH) maxCellH = lines.length * lineH;
              } else {
                const lines = wrapLtrRichLines(ctx, rawCell, cellMaxW, blockFontSize, cellFont, isHdr);
                preparedCells.push({ kind: 'ltr', lines });
                if (lines.length * lineH > maxCellH) maxCellH = lines.length * lineH;
              }
            }
            const rowH = maxCellH + 8;
            ensureSpace(rowH);

            ctx.save();
            if (isHdr) {
              ctx.fillStyle = '#F8FAFC';
              ctx.fillRect(EXAM_MARGIN_X, cursorY, CONTENT_W, rowH);
            }
            if (hasBorders) {
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 1;
              ctx.strokeRect(EXAM_MARGIN_X, cursorY, CONTENT_W, rowH);
              for (let c = 1; c < numCols; c++) {
                const vx = EXAM_MARGIN_X + colW * c;
                ctx.beginPath();
                ctx.moveTo(vx, cursorY);
                ctx.lineTo(vx, cursorY + rowH);
                ctx.stroke();
              }
            }
            ctx.restore();

            for (let c = 0; c < numCols; c++) {
              const visualCol = isRtl ? numCols - 1 - c : c;
              const cellX = EXAM_MARGIN_X + visualCol * colW;
              const textTop = cursorY + 4;
              const cellData = preparedCells[c];

              if (cellData.kind === 'mixed') {
                let localY = textTop;
                const anchorX = cellData.cellRtl ? cellX + colW - cellPadX : cellX + cellPadX;
                for (const ml of cellData.lines) {
                  drawMixedLineOnCanvas(ctx, ml, anchorX, localY, blockFontSize, cellData.cellFont, cellData.cellRtl);
                  localY += ml.lineHeight;
                }
              } else if (cellData.kind === 'rtl_rich') {
                cellData.lines.forEach((lineObj, lIdx) => {
                  drawRtlRichLine(
                    lineObj,
                    cellX + colW - cellPadX,
                    textTop + lIdx * lineH,
                    blockFontSize,
                    'right'
                  );
                });
              } else if (cellData.kind === 'rtl') {
                cellData.lines.forEach((lineStr, lIdx) => {
                  drawRtlPlainLine(
                    lineStr,
                    cellX + colW - cellPadX,
                    textTop + lIdx * lineH,
                    blockFontSize,
                    isHdr
                  );
                });
              } else {
                cellData.lines.forEach((lineObj, lIdx) => {
                  drawLtrRichLine(
                    lineObj,
                    cellX + cellPadX,
                    textTop + lIdx * lineH,
                    blockFontSize
                  );
                });
              }
            }

            cursorY += rowH;
          };

          if (showHeaders) {
            drawTableRow(tableHeaders, true);
          }
          for (const r of tableRows) {
            drawTableRow(r, false);
          }
          cursorY += 6;
        } else if (extraKind === 'blankSpace' && block.blankSpace && block.blankSpace.placement !== 'after_items') {
          const blankLines = Math.max(1, Math.min(12, block.blankSpace.lines || 1));
          const isDotted = block.blankSpace.style === 'dotted';
          for (let li = 0; li < blankLines; li++) {
            ensureSpace(lineH);
            const ly = cursorY + lineH * 0.72;
            ctx.save();
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
            ctx.lineWidth = isDotted ? 1.35 : 1.05;
            if (isDotted) {
              ctx.lineCap = 'round';
              ctx.setLineDash([1.4, 4.6]);
            }
            ctx.moveTo(EXAM_MARGIN_X + 2, ly);
            ctx.lineTo(EXAM_PAGE_W - EXAM_MARGIN_X - 2, ly);
            ctx.stroke();
            ctx.restore();
            cursorY += lineH;
          }
          cursorY += 6;
        }
      }

      // G. Question Sub-Items
      const visibleItems = getVisibleBlockItems(block);

      if (visibleItems.length > 0) {
        interface PreparedSubItemCell {
          totalH: number;
          markStr: string;
          markW: number;
          itemRtl: boolean;
          mode: 'mixed' | 'rtlRich' | 'rtlPlain' | 'ltrRich';
          mixedLines?: ReturnType<typeof wrapMixedTextLines>;
          rtlRichLines?: WrappedRtlRichLine[];
          rtlPlainLines?: string[];
          ltrRichLines?: WrappedRichLine[];
          itemFont: string;
          hasText: boolean;
        }

        const prepareSubItemCell = (
          vis: VisibleBlockItem,
          displayIdx: number,
          colWidth: number,
          markPad: number
        ): PreparedSubItemCell => {
          const formatted = formatBlockItemText(vis.text, displayIdx, block);
          const hasText = hasContentOrNewline(formatted);
          const itemRtl = isRtl || hasArabicText(formatted || vis.markText);
          const itemFont = itemRtl ? FONT_RTL : fontFamily;
          const markStr = vis.markText
            ? formatExamMarkDisplay(vis.markText, itemRtl || hasArabicText(vis.markText))
            : '';

          ctx.save();
          ctx.font = `700 ${blockFontSize}px ${itemRtl || hasArabicText(markStr) ? FONT_RTL_BOLD : fontFamily}`;
          const markW = markStr ? ctx.measureText(markStr).width + markPad : 0;
          ctx.restore();

          const textMaxW = Math.max(80, colWidth - markW);

          if (!hasText) {
            return {
              totalH: markStr ? lineH : 0,
              markStr,
              markW,
              itemRtl,
              mode: itemRtl ? 'rtlPlain' : 'ltrRich',
              rtlPlainLines: [],
              ltrRichLines: [],
              itemFont,
              hasText: false,
            };
          }

          if (hasMathTokens(formatted)) {
            const mixedLines = wrapMixedTextLines(
              ctx,
              formatted,
              textMaxW,
              blockFontSize,
              itemFont,
              itemRtl,
              false,
              lineH
            );
            const textH = mixedLines.reduce((a, l) => a + l.lineHeight, 0);
            return {
              totalH: Math.max(markStr ? lineH : 0, textH),
              markStr,
              markW,
              itemRtl,
              mode: 'mixed',
              mixedLines,
              itemFont,
              hasText: true,
            };
          }

          if (itemRtl) {
            if (hasRichMarkup(formatted)) {
              const rtlRichLines = wrapRtlRichLines(
                ctx,
                formatted,
                textMaxW,
                blockFontSize,
                itemFont,
                false
              );
              return {
                totalH: Math.max(markStr ? lineH : 0, rtlRichLines.length * lineH),
                markStr,
                markW,
                itemRtl,
                mode: 'rtlRich',
                rtlRichLines,
                itemFont,
                hasText: true,
              };
            }
            const rtlPlainLines = wrapPlainRtlLines(
              ctx,
              formatted,
              textMaxW,
              blockFontSize,
              itemFont,
              false
            );
            return {
              totalH: Math.max(markStr ? lineH : 0, rtlPlainLines.length * lineH),
              markStr,
              markW,
              itemRtl,
              mode: 'rtlPlain',
              rtlPlainLines,
              itemFont,
              hasText: true,
            };
          }

          const ltrRichLines = wrapLtrRichLines(
            ctx,
            formatted,
            textMaxW,
            blockFontSize,
            itemFont,
            false
          );
          return {
            totalH: Math.max(markStr ? lineH : 0, ltrRichLines.length * lineH),
            markStr,
            markW,
            itemRtl,
            mode: 'ltrRich',
            ltrRichLines,
            itemFont,
            hasText: true,
          };
        };

        const drawPreparedSubItemCell = (
          cell: PreparedSubItemCell,
          colLeftX: number,
          colWidth: number,
          startY: number
        ) => {
          if (cell.markStr) {
            const markSlotW = Math.max(44, cell.markW);
            const markSlotX = cell.itemRtl ? colLeftX : colLeftX + colWidth - markSlotW;
            drawSingleFormattedSlot(
              cell.markStr,
              markSlotX,
              markSlotW,
              startY,
              blockFontSize,
              true,
              cell.itemRtl ? 'left' : 'right'
            );
          }

          if (!cell.hasText) return;

          const areaLeft = cell.itemRtl ? colLeftX + cell.markW : colLeftX;
          const areaRight = cell.itemRtl ? colLeftX + colWidth : colLeftX + colWidth - cell.markW;
          const areaW = Math.max(60, areaRight - areaLeft);
          const areaCenter = (areaLeft + areaRight) / 2;
          const align = block.textAlign ?? (cell.itemRtl ? 'right' : 'left');

          if (cell.mode === 'mixed' && cell.mixedLines) {
            let y = startY;
            for (const ml of cell.mixedLines) {
              const anchor =
                align === 'center'
                  ? cell.itemRtl
                    ? areaCenter + ml.totalWidth / 2
                    : areaCenter - ml.totalWidth / 2
                  : align === 'right'
                  ? cell.itemRtl
                    ? areaRight
                    : areaRight - ml.totalWidth
                  : cell.itemRtl
                  ? areaLeft + ml.totalWidth
                  : areaLeft;
              drawMixedLineOnCanvas(ctx, ml, anchor, y, blockFontSize, cell.itemFont, cell.itemRtl);
              y += ml.lineHeight;
            }
          } else if (cell.mode === 'rtlRich' && cell.rtlRichLines) {
            const x =
              align === 'center'
                ? areaCenter
                : align === 'right'
                ? areaRight
                : areaLeft;
            cell.rtlRichLines.forEach((rl, idx) => {
              drawRtlRichLine(rl, x, startY + idx * lineH, blockFontSize, align);
            });
          } else if (cell.mode === 'rtlPlain' && cell.rtlPlainLines) {
            const x =
              align === 'center'
                ? areaCenter
                : align === 'right'
                ? areaRight
                : areaLeft;
            cell.rtlPlainLines.forEach((rl, idx) => {
              drawRtlPlainLine(rl, x, startY + idx * lineH, blockFontSize, false, align);
            });
          } else if (cell.ltrRichLines) {
            cell.ltrRichLines.forEach((ll, idx) => {
              const x =
                align === 'center'
                  ? areaLeft + areaW / 2 - ll.width / 2
                  : align === 'right'
                  ? areaRight - ll.width
                  : areaLeft;
              drawLtrRichLine(ll, x, startY + idx * lineH, blockFontSize);
            });
          }
        };

        if (block.itemsColumns === 2) {
          const colGap = 20;
          const colW = (CONTENT_W - colGap) / 2;
          const col1Base = isRtl ? EXAM_PAGE_W - EXAM_MARGIN_X - colW : EXAM_MARGIN_X;
          const col2Base = isRtl ? EXAM_MARGIN_X : EXAM_MARGIN_X + colW + colGap;

          for (let i = 0; i < visibleItems.length; i += 2) {
            const leftCell = prepareSubItemCell(visibleItems[i], i, colW, 12);
            const rightCell = visibleItems[i + 1]
              ? prepareSubItemCell(visibleItems[i + 1], i + 1, colW, 12)
              : null;
            const rowH = Math.max(leftCell.totalH, rightCell?.totalH || 0) + 2;
            ensureSpace(rowH);

            drawPreparedSubItemCell(leftCell, col1Base, colW, cursorY);
            if (rightCell) {
              drawPreparedSubItemCell(rightCell, col2Base, colW, cursorY);
            }
            cursorY += rowH;
          }
        } else {
          for (let i = 0; i < visibleItems.length; i++) {
            const cell = prepareSubItemCell(visibleItems[i], i, CONTENT_W, 16);
            const rowH = cell.totalH + 2;
            ensureSpace(rowH);
            drawPreparedSubItemCell(cell, EXAM_MARGIN_X, CONTENT_W, cursorY);
            cursorY += rowH;
          }
        }
      }

      // G2. Standalone Blank Space when moved below sub-items
      if (block.blankSpace && block.blankSpace.placement === 'after_items') {
        const blankLines = Math.max(1, Math.min(12, block.blankSpace.lines || 1));
        const isDotted = block.blankSpace.style === 'dotted';
        for (let li = 0; li < blankLines; li++) {
          ensureSpace(lineH);
          const ly = cursorY + lineH * 0.72;
          ctx.save();
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
          ctx.lineWidth = isDotted ? 1.35 : 1.05;
          if (isDotted) {
            ctx.lineCap = 'round';
            ctx.setLineDash([1.4, 4.6]);
          }
          ctx.moveTo(EXAM_MARGIN_X + 2, ly);
          ctx.lineTo(EXAM_PAGE_W - EXAM_MARGIN_X - 2, ly);
          ctx.stroke();
          ctx.restore();
          cursorY += lineH;
        }
        cursorY += 6;
      }

      // H. Divider Line After Question Block
      if (block.hasDividerAfter) {
        cursorY += 5;
        if (cursorY < EXAM_PAGE_H - EXAM_MARGIN_BOTTOM - 6) {
          drawHorizontalDivider(ctx, cursorY, 1.6);
        }
        cursorY += 9;
      } else {
        cursorY += 8;
      }
    };

    paper.questions.forEach((qBlock, idx) => {
      renderQuestionBlock(qBlock, idx);
    });

    // --- 3. Draw Footer ---
    if (!paper.footer.hidden) {
      const footerFontSize = paper.footer.fontSize ?? Math.max(11.5, defaultFontSize - 0.5);
      const footerLineScale = paper.footer.lineHeight ?? 1.45;
      const footerStep = Math.round(footerFontSize * footerLineScale);
      const teacherList = paper.footer.teacherNames.map((n) => n.trim()).filter(Boolean);
      const primaryLinesCount = Math.max(
        1,
        (paper.footer.teachersHeading.trim() ? 1 : 0) + teacherList.length
      );
      const memberHeading = (paper.footer.memberTeacherHeading || '').trim();
      const memberList = (paper.footer.memberTeacherNames || []).map((n) => n.trim()).filter(Boolean);
      const hasMemberFooter = Boolean(
        (paper.footer.showMemberTeacher || memberHeading || memberList.length > 0) &&
          (memberHeading || memberList.length > 0)
      );
      const memberLinesCount = hasMemberFooter
        ? (memberHeading ? 1 : 0) + memberList.length
        : 0;
      const footerLinesCount = Math.max(primaryLinesCount, memberLinesCount);
      const footerBlockH = Math.max(58, footerLinesCount * footerStep + 14);

      ensureSpace(footerBlockH + 8);

      const minFooterY = cursorY + 14;
      const preferredBottomY = EXAM_PAGE_H - EXAM_MARGIN_BOTTOM - footerBlockH;
      const footerStartY = preferredBottomY > minFooterY ? preferredBottomY : minFooterY;

      const fAligns = paper.footer.fieldAlignments || {};
      let tY = footerStartY;
      if (isRtl) {
        if (paper.footer.teachersHeading.trim()) {
          drawSingleFormattedSlot(
            paper.footer.teachersHeading,
            EXAM_PAGE_W - EXAM_MARGIN_X - 240,
            240,
            tY,
            footerFontSize + 0.5,
            true,
            fAligns.teachersHeading || 'right'
          );
          tY += footerStep;
        }
        for (const tName of teacherList) {
          drawSingleFormattedSlot(
            tName,
            EXAM_PAGE_W - EXAM_MARGIN_X - 240,
            240,
            tY,
            footerFontSize,
            false,
            fAligns.teacherNames || 'right'
          );
          tY += footerStep;
        }
      } else {
        if (paper.footer.teachersHeading.trim()) {
          drawSingleFormattedSlot(
            paper.footer.teachersHeading,
            EXAM_MARGIN_X,
            240,
            tY,
            footerFontSize + 0.5,
            true,
            fAligns.teachersHeading || 'left',
            true
          );
          tY += footerStep;
        }
        for (const tName of teacherList) {
          drawSingleFormattedSlot(
            tName,
            EXAM_MARGIN_X,
            240,
            tY,
            footerFontSize,
            false,
            fAligns.teacherNames || 'left',
            true
          );
          tY += footerStep;
        }
      }

      if (hasMemberFooter) {
        let mY = footerStartY;
        if (isRtl) {
          if (memberHeading) {
            drawSingleFormattedSlot(
              memberHeading,
              EXAM_MARGIN_X,
              240,
              mY,
              footerFontSize + 0.5,
              true,
              fAligns.memberTeacherHeading || 'left'
            );
            mY += footerStep;
          }
          for (const mName of memberList) {
            drawSingleFormattedSlot(
              mName,
              EXAM_MARGIN_X,
              240,
              mY,
              footerFontSize,
              false,
              fAligns.memberTeacherNames || 'left'
            );
            mY += footerStep;
          }
        } else {
          if (memberHeading) {
            drawSingleFormattedSlot(
              memberHeading,
              EXAM_PAGE_W - EXAM_MARGIN_X - 240,
              240,
              mY,
              footerFontSize + 0.5,
              true,
              fAligns.memberTeacherHeading || 'right',
              true
            );
            mY += footerStep;
          }
          for (const mName of memberList) {
            drawSingleFormattedSlot(
              mName,
              EXAM_PAGE_W - EXAM_MARGIN_X - 240,
              240,
              mY,
              footerFontSize,
              false,
              fAligns.memberTeacherNames || 'right',
              true
            );
            mY += footerStep;
          }
        }
      }

      if (paper.footer.closingPhrase.trim()) {
        const closingSize = Math.round(footerFontSize * 1.65);
        const phraseY = footerStartY + Math.max(10, (footerBlockH - 26) / 2);
        drawSingleFormattedSlot(
          paper.footer.closingPhrase,
          EXAM_PAGE_W / 2 - 130,
          260,
          phraseY,
          closingSize,
          true,
          fAligns.closingPhrase || 'center'
        );
      }
    }

    // --- 4. Draw Word-style Free-Floating Images ("In Front of Text" / أمام النص) ---
    for (const fImg of floatingImages) {
      const targetPageIdx = Math.min(pages.length - 1, Math.max(0, fImg.pageIndex || 0));
      const targetCanvas = pages[targetPageIdx];
      const pageCtx = targetCanvas?.getContext('2d');
      const htmlImg = loadedImages.get(fImg.dataUrl);
      if (!pageCtx || !htmlImg) continue;

      const { width: drawW, height: drawH } = getFloatingImageDimensions(fImg);
      const drawX = Math.max(0, Math.min(EXAM_PAGE_W - drawW, fImg.x));
      const drawY = Math.max(0, Math.min(EXAM_PAGE_H - drawH, fImg.y));

      pageCtx.drawImage(htmlImg, drawX, drawY, drawW, drawH);

      if (fImg.hasBorder) {
        pageCtx.save();
        pageCtx.strokeStyle = '#000000';
        pageCtx.lineWidth = 1.2;
        pageCtx.strokeRect(drawX, drawY, drawW, drawH);
        pageCtx.restore();
      }

      if (fImg.caption && fImg.caption.trim()) {
        const capFontSize = Math.max(10, Math.round(defaultFontSize - 1));
        pageCtx.save();
        pageCtx.fillStyle = '#000000';
        pageCtx.textBaseline = 'top';
        pageCtx.textAlign = 'center';
        pageCtx.direction = isRtl ? 'rtl' : 'ltr';
        pageCtx.font = `700 ${capFontSize}px ${isRtl ? FONT_RTL_BOLD : fontFamily}`;
        pageCtx.fillText(
          isRtl ? rtlText(fImg.caption.trim()) : fImg.caption.trim(),
          drawX + drawW / 2,
          drawY + drawH + 3,
          drawW
        );
        pageCtx.restore();
      }
    }

    // --- 4B. Draw Page Frame / Border on Every Page ---
    if (paper.pageBorder && paper.pageBorder !== 'none') {
      for (const pageCanvas of pages) {
        const pageCtx = pageCanvas.getContext('2d');
        if (pageCtx) {
          drawPageBorder(pageCtx, paper.pageBorder);
        }
      }
    }

    // --- 5. Assemble Multi-Page A4 Portrait PDF ---
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    pages.forEach((pageCanvas, idx) => {
      if (idx > 0) pdf.addPage('a4', 'portrait');
      const imgData = pageCanvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
    });

    const safeName = (fileName || paper.header.centerTop || paper.title || 'exam_questions')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim();
    pdf.save(`${safeName}.pdf`);

    if (onComplete) onComplete();
  } catch (err) {
    console.error('Exam PDF export error:', err);
    if (onError) onError(err);
  }
}
