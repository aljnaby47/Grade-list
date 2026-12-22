import {
  AlignmentType,
  BorderStyle,
  Document,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LineRuleType,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageBorderZOrder,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
  type IBorderOptions,
  type IPageBordersOptions,
  type ParagraphChild,
} from 'docx';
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
  drawMathBoxToCanvas,
  hasArabicText,
  layoutMathBox,
  splitTextAndMath,
} from './examMath';
import {
  formatExamMarkDisplay,
  normalizeHexColor,
  parseRichInlineRuns,
} from './examRichText';
import {
  EXAM_PAGE_H,
  EXAM_PAGE_W,
  getFloatingImageDimensions,
  getWordBoxDisplayText,
  hasWordBoxContent,
  paginateExamPaper,
} from './exportExamPdf';

export interface ExportExamWordOptions {
  paper: ExamPaper;
  fileName?: string;
  onStart?: () => void;
  onComplete?: () => void;
  onError?: (err: unknown) => void;
}

const A4_WIDTH_TWIPS = 11906; // 210mm
const A4_HEIGHT_TWIPS = 16838; // 297mm
const MARGIN_X_TWIPS = 540; // ~36px
const MARGIN_TOP_TWIPS = 390; // ~26px
const MARGIN_BOTTOM_TWIPS = 360; // ~24px
const CONTENT_WIDTH_TWIPS = A4_WIDTH_TWIPS - MARGIN_X_TWIPS * 2; // 10826
const PX_TO_EMU = 9525; // 914400 / 96

const WORD_FONT_RTL = 'Arial';
const WORD_FONT_LTR = 'Times New Roman';

type DocxAlignment = (typeof AlignmentType)[keyof typeof AlignmentType];

function toDocxAlign(align: ExamQuestionTextAlign): DocxAlignment {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  return AlignmentType.LEFT;
}

function pxToHalfPoints(px: number): number {
  return Math.max(12, Math.round(px * 1.5));
}

function lineScaleToTwips(scale: number): number {
  return Math.max(200, Math.round(scale * 240));
}

function colorToWordHex(hex: string | undefined): string {
  const norm = normalizeHexColor(hex);
  return norm.replace(/^#/, '').toUpperCase();
}

function hasContentOrNewline(text?: string): boolean {
  if (!text) return false;
  return text.trim() !== '' || text.includes('\n');
}

function formatBlockItemText(
  rawItem: string,
  itemIdx: number,
  block: ExamQuestionBlock
): string {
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
    const rawMark = block.itemMarks?.[idx];
    const markText = typeof rawMark === 'string' ? rawMark.trim() : '';
    if (hasContentOrNewline(raw) || markText !== '') {
      result.push({ text: raw, markText, origIdx: idx });
    }
  });
  return result;
}

const NO_BORDER: IBorderOptions = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
};

const NO_CELL_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};

const NO_TABLE_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

function getPageBordersConfig(
  style?: ExamPageBorderStyle
): IPageBordersOptions | undefined {
  if (!style || style === 'none') return undefined;

  let borderDef: IBorderOptions;
  if (style === 'double') {
    borderDef = { style: BorderStyle.DOUBLE, size: 8, color: '0F172A', space: 18 };
  } else if (style === 'dotted') {
    borderDef = { style: BorderStyle.DOTTED, size: 14, color: '0F172A', space: 18 };
  } else if (style === 'thick_thin') {
    borderDef = {
      style: BorderStyle.THICK_THIN_MEDIUM_GAP,
      size: 16,
      color: '0F172A',
      space: 18,
    };
  } else if (style === 'dashed') {
    borderDef = { style: BorderStyle.DASHED, size: 12, color: '0F172A', space: 18 };
  } else {
    borderDef = { style: BorderStyle.SINGLE, size: 12, color: '0F172A', space: 18 };
  }

  return {
    pageBorders: {
      display: PageBorderDisplay.ALL_PAGES,
      offsetFrom: PageBorderOffsetFrom.PAGE,
      zOrder: PageBorderZOrder.FRONT,
    },
    pageBorderTop: borderDef,
    pageBorderRight: borderDef,
    pageBorderBottom: borderDef,
    pageBorderLeft: borderDef,
  };
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Uint8Array {
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface RenderedMathPng {
  data: Uint8Array;
  widthPx: number;
  heightPx: number;
  descentPx: number;
}

function createMathPngRenderer() {
  const cache = new Map<string, RenderedMathPng | null>();
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const measureCtx = measureCanvas.getContext('2d')!;

  return (expr: string, fontSizePx: number, colorHex = '#000000'): RenderedMathPng | null => {
    const key = `${expr}::${fontSizePx.toFixed(1)}::${colorHex}`;
    if (cache.has(key)) return cache.get(key) || null;

    const box = layoutMathBox(expr, fontSizePx, measureCtx, colorHex);
    const widthPx = Math.ceil(box.width);
    const heightPx = Math.ceil(box.ascent + box.descent);
    if (widthPx <= 0 || heightPx <= 0) {
      cache.set(key, null);
      return null;
    }

    const scale = 3;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((widthPx + 2) * scale));
    c.height = Math.max(1, Math.ceil((heightPx + 2) * scale));
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    drawMathBoxToCanvas(ctx, box, 1, box.ascent + 1);

    const rendered: RenderedMathPng = {
      data: canvasToPngBytes(c),
      widthPx: widthPx + 2,
      heightPx: heightPx + 2,
      descentPx: Math.ceil(box.descent + 1),
    };
    cache.set(key, rendered);
    return rendered;
  };
}

async function prepareFloatingImagePng(
  fImg: ExamFloatingImage,
  isRtl: boolean,
  defaultFontSize: number
): Promise<{
  data: Uint8Array;
  widthPx: number;
  heightPx: number;
  drawX: number;
  drawY: number;
} | null> {
  if (!fImg.dataUrl) return null;

  const htmlImg = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = fImg.dataUrl;
  });
  if (!htmlImg) return null;

  const { width: drawW, height: drawH } = getFloatingImageDimensions(fImg);
  const drawX = Math.max(0, Math.min(EXAM_PAGE_W - drawW, fImg.x));
  const drawY = Math.max(0, Math.min(EXAM_PAGE_H - drawH, fImg.y));
  const caption = fImg.caption?.trim() || '';
  const capFontSize = Math.max(10, Math.round(defaultFontSize - 1));
  const capExtraH = caption ? capFontSize + 8 : 0;

  const totalW = drawW;
  const totalH = drawH + capExtraH;
  const scale = 2.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(totalW * scale));
  canvas.height = Math.max(1, Math.round(totalH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.drawImage(htmlImg, 0, 0, drawW, drawH);

  if (fImg.hasBorder) {
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(0.6, 0.6, drawW - 1.2, drawH - 1.2);
    ctx.restore();
  }

  if (caption) {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = `700 ${capFontSize}px ${isRtl ? 'Arial, sans-serif' : "'Times New Roman', serif"}`;
    ctx.fillText(
      isRtl ? `\u202B${caption}\u200F\u202C` : caption,
      drawW / 2,
      drawH + 3,
      drawW
    );
    ctx.restore();
  }

  return {
    data: canvasToPngBytes(canvas),
    widthPx: totalW,
    heightPx: totalH,
    drawX,
    drawY,
  };
}

interface InlineBuildOptions {
  paperIsRtl: boolean;
  fontSizePx: number;
  baseBold: boolean;
  baseItalic?: boolean;
  renderMathPng: (expr: string, fsPx: number, colorHex?: string) => RenderedMathPng | null;
}

function buildInlineChildrenForSingleLine(
  lineText: string,
  opts: InlineBuildOptions
): ParagraphChild[] {
  const { paperIsRtl, fontSizePx, baseBold, baseItalic = false, renderMathPng } = opts;
  const sizeHalfPt = pxToHalfPoints(fontSizePx);
  const children: ParagraphChild[] = [];

  if (!lineText) {
    return children;
  }

  const segments = splitTextAndMath(lineText);
  for (const seg of segments) {
    if (seg.kind === 'blank') {
      children.push(
        new TextRun({
          text: '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0',
          size: sizeHalfPt,
          color: '475569',
          underline: {
            type: seg.style === 'dotted' ? UnderlineType.DOTTED : UnderlineType.SINGLE,
            color: '475569',
          },
          font: {
            name: paperIsRtl ? WORD_FONT_RTL : WORD_FONT_LTR,
            ascii: paperIsRtl ? WORD_FONT_RTL : WORD_FONT_LTR,
            hAnsi: paperIsRtl ? WORD_FONT_RTL : WORD_FONT_LTR,
            cs: WORD_FONT_RTL,
          },
        })
      );
    } else if (seg.kind === 'math') {
      const png = renderMathPng(seg.raw, fontSizePx, '#000000');
      if (png) {
        children.push(
          new ImageRun({
            type: 'png',
            data: png.data,
            transformation: {
              width: png.widthPx,
              height: png.heightPx,
            },
            run: {
              position: `-${Math.max(1, Math.round(png.descentPx * 0.75))}pt`,
            },
          })
        );
      }
    } else {
      const runs = parseRichInlineRuns(seg.value, {
        bold: baseBold,
        underline: false,
        color: '#000000',
      });
      for (const run of runs) {
        if (!run.text) continue;
        const runRtl = paperIsRtl || hasArabicText(run.text);
        const wordHex = colorToWordHex(run.color);
        const fontName = runRtl ? WORD_FONT_RTL : WORD_FONT_LTR;
        children.push(
          new TextRun({
            text: run.text,
            bold: run.bold,
            italics: baseItalic && !runRtl,
            color: wordHex,
            size: sizeHalfPt,
            rightToLeft: runRtl,
            underline: run.underline
              ? { type: UnderlineType.SINGLE, color: wordHex }
              : undefined,
            font: {
              name: fontName,
              ascii: fontName,
              hAnsi: fontName,
              cs: WORD_FONT_RTL,
            },
          })
        );
      }
    }
  }

  return children;
}

interface ParagraphSpecOptions extends InlineBuildOptions {
  alignOverride?: ExamQuestionTextAlign;
  lineScale: number;
  spaceBeforeTwips?: number;
  spaceAfterTwips?: number;
  pageBreakBefore?: boolean;
  extraRunsFirstLine?: ParagraphChild[];
}

function buildParagraphsForMultilineText(
  rawText: string,
  opts: ParagraphSpecOptions
): Paragraph[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const lineTwips = lineScaleToTwips(opts.lineScale);

  return lines.map((lineStr, idx) => {
    const lineRtl = opts.paperIsRtl || hasArabicText(lineStr);
    const effectiveAlign = opts.alignOverride ?? (lineRtl ? 'right' : 'left');
    const inlineChildren = buildInlineChildrenForSingleLine(lineStr, opts);
    const extraPrefix = idx === 0 && opts.extraRunsFirstLine ? opts.extraRunsFirstLine : [];

    return new Paragraph({
      bidirectional: lineRtl,
      alignment: toDocxAlign(effectiveAlign),
      pageBreakBefore: idx === 0 ? opts.pageBreakBefore : undefined,
      spacing: {
        line: lineTwips,
        lineRule: LineRuleType.AUTO,
        before: idx === 0 ? (opts.spaceBeforeTwips ?? 0) : 0,
        after: idx === lines.length - 1 ? (opts.spaceAfterTwips ?? 0) : 0,
      },
      children: [...extraPrefix, ...inlineChildren],
    });
  });
}

function makeMarkParagraph(
  markStr: string,
  fontSizePx: number,
  lineScale: number,
  rowRtl: boolean,
  renderMathPng: (expr: string, fsPx: number, colorHex?: string) => RenderedMathPng | null
): Paragraph {
  const markRtl = rowRtl || hasArabicText(markStr);
  const children = buildInlineChildrenForSingleLine(markStr, {
    paperIsRtl: markRtl,
    fontSizePx,
    baseBold: true,
    renderMathPng,
  });

  return new Paragraph({
    bidirectional: markRtl,
    alignment: rowRtl ? AlignmentType.LEFT : AlignmentType.RIGHT,
    spacing: {
      line: lineScaleToTwips(lineScale),
      lineRule: LineRuleType.AUTO,
      before: 0,
      after: 0,
    },
    children,
  });
}

function makePromptAndMarkTable(params: {
  text: string;
  markStr: string;
  paperIsRtl: boolean;
  rowRtl: boolean;
  fontSizePx: number;
  lineScale: number;
  baseBold: boolean;
  alignOverride?: ExamQuestionTextAlign;
  spaceAfterTwips?: number;
  totalWidthTwips?: number;
  pageBreakBeforeFirstCell?: boolean;
  extraFloatingRuns?: ParagraphChild[];
  renderMathPng: (expr: string, fsPx: number, colorHex?: string) => RenderedMathPng | null;
}): Table {
  const totalW = params.totalWidthTwips ?? CONTENT_WIDTH_TWIPS;
  const markW = Math.min(2200, Math.max(1250, Math.round(totalW * 0.16)));
  const promptW = totalW - markW;

  const promptParagraphs = buildParagraphsForMultilineText(params.text, {
    paperIsRtl: params.paperIsRtl,
    fontSizePx: params.fontSizePx,
    baseBold: params.baseBold,
    lineScale: params.lineScale,
    alignOverride: params.alignOverride,
    spaceAfterTwips: params.spaceAfterTwips,
    pageBreakBefore: params.pageBreakBeforeFirstCell,
    extraRunsFirstLine: params.extraFloatingRuns,
    renderMathPng: params.renderMathPng,
  });

  const markParagraph = makeMarkParagraph(
    params.markStr,
    params.fontSizePx,
    params.lineScale,
    params.rowRtl,
    params.renderMathPng
  );

  return new Table({
    width: { size: totalW, type: WidthType.DXA },
    columnWidths: [promptW, markW],
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: params.rowRtl,
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: promptW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            children: promptParagraphs,
          }),
          new TableCell({
            width: { size: markW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            children: [markParagraph],
          }),
        ],
      }),
    ],
  });
}

function makeDividerParagraph(spaceBefore = 60, spaceAfter = 120): Paragraph {
  return new Paragraph({
    spacing: {
      before: spaceBefore,
      after: spaceAfter,
      line: 120,
      lineRule: LineRuleType.EXACT,
    },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 12,
        color: '000000',
        space: 1,
      },
    },
    children: [],
  });
}

function makeBlankLineParagraphs(
  linesCount: number,
  style: 'solid' | 'dotted',
  lineScale: number,
  fontSizePx: number
): Paragraph[] {
  const count = Math.max(1, Math.min(12, linesCount || 1));
  const borderStyle = style === 'dotted' ? BorderStyle.DOTTED : BorderStyle.SINGLE;
  const out: Paragraph[] = [];

  for (let i = 0; i < count; i++) {
    out.push(
      new Paragraph({
        spacing: {
          line: lineScaleToTwips(lineScale),
          lineRule: LineRuleType.AUTO,
          before: 0,
          after: i === count - 1 ? 80 : 30,
        },
        border: {
          bottom: {
            style: borderStyle,
            size: style === 'dotted' ? 8 : 6,
            color: '64748B',
            space: 1,
          },
        },
        children: [
          new TextRun({
            text: '\u00A0',
            size: pxToHalfPoints(fontSizePx),
          }),
        ],
      })
    );
  }
  return out;
}

function buildHeaderTable(
  paper: ExamPaper,
  defaultFontSize: number,
  renderMathPng: (expr: string, fsPx: number, colorHex?: string) => RenderedMathPng | null
): Table {
  const h = paper.header;
  const isRtl = paper.direction === 'rtl';
  const headerFontSize = h.fontSize ?? defaultFontSize;
  const headerLineScale = h.lineHeight ?? 1.35;
  const titleFontSize = headerFontSize + 0.5;
  const aligns = h.fieldAlignments || {};

  const leftColW = 3300;
  const centerColW = 4226;
  const rightColW = 3300;

  const makeSlotParagraphs = (
    topText: string,
    bottomText: string,
    topSize: number,
    topAlign: ExamQuestionTextAlign,
    bottomAlign: ExamQuestionTextAlign
  ): Paragraph[] => {
    const list: Paragraph[] = [];
    if (topText.trim()) {
      list.push(
        ...buildParagraphsForMultilineText(topText.trim(), {
          paperIsRtl: isRtl,
          fontSizePx: topSize,
          baseBold: true,
          lineScale: headerLineScale,
          alignOverride: topAlign,
          spaceAfterTwips: 25,
          renderMathPng,
        })
      );
    }
    if (bottomText.trim()) {
      list.push(
        ...buildParagraphsForMultilineText(bottomText.trim(), {
          paperIsRtl: isRtl,
          fontSizePx: headerFontSize,
          baseBold: true,
          lineScale: headerLineScale,
          alignOverride: bottomAlign,
          spaceAfterTwips: 0,
          renderMathPng,
        })
      );
    }
    if (list.length === 0) {
      list.push(
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [],
        })
      );
    }
    return list;
  };

  const bottomRuleBorder: IBorderOptions = {
    style: BorderStyle.SINGLE,
    size: 14,
    color: '000000',
  };

  const cellBordersWithBottom = {
    top: NO_BORDER,
    left: NO_BORDER,
    right: NO_BORDER,
    bottom: bottomRuleBorder,
  };

  return new Table({
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: [leftColW, centerColW, rightColW],
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: false,
    borders: {
      ...NO_TABLE_BORDERS,
      bottom: bottomRuleBorder,
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftColW, type: WidthType.DXA },
            borders: cellBordersWithBottom,
            margins: { top: 0, bottom: 90, left: 0, right: 60 },
            children: makeSlotParagraphs(
              h.leftTop,
              h.leftBottom,
              headerFontSize,
              aligns.leftTop || 'left',
              aligns.leftBottom || 'left'
            ),
          }),
          new TableCell({
            width: { size: centerColW, type: WidthType.DXA },
            borders: cellBordersWithBottom,
            margins: { top: 0, bottom: 90, left: 60, right: 60 },
            children: makeSlotParagraphs(
              h.centerTop,
              h.centerBottom,
              titleFontSize,
              aligns.centerTop || 'center',
              aligns.centerBottom || 'center'
            ),
          }),
          new TableCell({
            width: { size: rightColW, type: WidthType.DXA },
            borders: cellBordersWithBottom,
            margins: { top: 0, bottom: 90, left: 60, right: 0 },
            children: makeSlotParagraphs(
              h.rightTop,
              h.rightBottom,
              headerFontSize,
              aligns.rightTop || 'right',
              aligns.rightBottom || 'right'
            ),
          }),
        ],
      }),
    ],
  });
}

function buildFooterTable(
  paper: ExamPaper,
  defaultFontSize: number,
  renderMathPng: (expr: string, fsPx: number, colorHex?: string) => RenderedMathPng | null
): Table {
  const f = paper.footer;
  const isRtl = paper.direction === 'rtl';
  const footerFontSize = f.fontSize ?? Math.max(11.5, defaultFontSize - 0.5);
  const footerLineScale = f.lineHeight ?? 1.45;
  const aligns = f.fieldAlignments || {};

  const teacherList = f.teacherNames.map((n) => n.trim()).filter(Boolean);
  const memberHeading = (f.memberTeacherHeading || '').trim();
  const memberList = (f.memberTeacherNames || []).map((n) => n.trim()).filter(Boolean);
  const hasMemberFooter = Boolean(
    (f.showMemberTeacher || memberHeading || memberList.length > 0) &&
      (memberHeading || memberList.length > 0)
  );

  const primaryParas: Paragraph[] = [];
  if (f.teachersHeading.trim()) {
    primaryParas.push(
      ...buildParagraphsForMultilineText(f.teachersHeading.trim(), {
        paperIsRtl: isRtl,
        fontSizePx: footerFontSize + 0.5,
        baseBold: true,
        baseItalic: !isRtl,
        lineScale: footerLineScale,
        alignOverride: aligns.teachersHeading || (isRtl ? 'right' : 'left'),
        spaceAfterTwips: 20,
        renderMathPng,
      })
    );
  }
  for (const tName of teacherList) {
    primaryParas.push(
      ...buildParagraphsForMultilineText(tName, {
        paperIsRtl: isRtl,
        fontSizePx: footerFontSize,
        baseBold: false,
        baseItalic: !isRtl,
        lineScale: footerLineScale,
        alignOverride: aligns.teacherNames || (isRtl ? 'right' : 'left'),
        spaceAfterTwips: 15,
        renderMathPng,
      })
    );
  }

  const memberParas: Paragraph[] = [];
  if (hasMemberFooter) {
    if (memberHeading) {
      memberParas.push(
        ...buildParagraphsForMultilineText(memberHeading, {
          paperIsRtl: isRtl,
          fontSizePx: footerFontSize + 0.5,
          baseBold: true,
          baseItalic: !isRtl,
          lineScale: footerLineScale,
          alignOverride: aligns.memberTeacherHeading || (isRtl ? 'left' : 'right'),
          spaceAfterTwips: 20,
          renderMathPng,
        })
      );
    }
    for (const mName of memberList) {
      memberParas.push(
        ...buildParagraphsForMultilineText(mName, {
          paperIsRtl: isRtl,
          fontSizePx: footerFontSize,
          baseBold: false,
          baseItalic: !isRtl,
          lineScale: footerLineScale,
          alignOverride: aligns.memberTeacherNames || (isRtl ? 'left' : 'right'),
          spaceAfterTwips: 15,
          renderMathPng,
        })
      );
    }
  }

  const closingParas: Paragraph[] = f.closingPhrase.trim()
    ? buildParagraphsForMultilineText(f.closingPhrase.trim(), {
        paperIsRtl: isRtl,
        fontSizePx: Math.round(footerFontSize * 1.55),
        baseBold: true,
        lineScale: footerLineScale,
        alignOverride: aligns.closingPhrase || 'center',
        spaceAfterTwips: 0,
        renderMathPng,
      })
    : [new Paragraph({ children: [] })];

  const emptyPara = [new Paragraph({ children: [] })];
  const leftParas = isRtl
    ? memberParas.length > 0
      ? memberParas
      : emptyPara
    : primaryParas.length > 0
    ? primaryParas
    : emptyPara;
  const rightParas = isRtl
    ? primaryParas.length > 0
      ? primaryParas
      : emptyPara
    : memberParas.length > 0
    ? memberParas
    : emptyPara;

  const sideW = 3500;
  const centerW = CONTENT_WIDTH_TWIPS - sideW * 2; // 3826

  return new Table({
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: [sideW, centerW, sideW],
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: false,
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: sideW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 60, bottom: 0, left: 0, right: 60 },
            children: leftParas,
          }),
          new TableCell({
            width: { size: centerW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 0, left: 60, right: 60 },
            children: closingParas,
          }),
          new TableCell({
            width: { size: sideW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 60, bottom: 0, left: 60, right: 0 },
            children: rightParas,
          }),
        ],
      }),
    ],
  });
}

export async function exportExamPaperToWord(
  options: ExportExamWordOptions
): Promise<void> {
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

    const isRtl = paper.direction === 'rtl';
    const defaultFontSize = paper.typography?.fontSize ?? (isRtl ? 13 : 13.5);
    const defaultLineScale = paper.typography?.lineHeight ?? (isRtl ? 1.55 : 1.42);
    const renderMathPng = createMathPngRenderer();

    // Pre-compute page index mapping and prepare Word floating images
    const paginatedPages = paginateExamPaper(paper);
    const totalPaginatedPages = Math.max(1, paginatedPages.length);
    const blockFirstPageMap = new Map<string, number>();
    paginatedPages.forEach((pg, pIdx) => {
      pg.slices.forEach((sl) => {
        if (!blockFirstPageMap.has(sl.block.id)) {
          blockFirstPageMap.set(sl.block.id, pIdx);
        }
      });
    });

    const floatingRunsByPage = new Map<number, ImageRun[]>();
    const floatingImages = paper.floatingImages || [];
    for (let i = 0; i < floatingImages.length; i++) {
      const fImg = floatingImages[i];
      const prep = await prepareFloatingImagePng(fImg, isRtl, defaultFontSize);
      if (!prep) continue;

      const targetPage = Math.min(
        totalPaginatedPages - 1,
        Math.max(0, fImg.pageIndex || 0)
      );

      const run = new ImageRun({
        type: 'png',
        data: prep.data,
        transformation: {
          width: prep.widthPx,
          height: prep.heightPx,
        },
        floating: {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.PAGE,
            offset: Math.round(prep.drawX * PX_TO_EMU),
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PAGE,
            offset: Math.round(prep.drawY * PX_TO_EMU),
          },
          wrap: { type: TextWrappingType.NONE },
          behindDocument: false,
          allowOverlap: true,
          lockAnchor: true,
          zIndex: 100 + i,
        },
      });

      const list = floatingRunsByPage.get(targetPage) || [];
      list.push(run);
      floatingRunsByPage.set(targetPage, list);
    }

    const takeFloatingRunsForPage = (pIdx: number): ParagraphChild[] => {
      const runs = floatingRunsByPage.get(pIdx);
      if (!runs || runs.length === 0) return [];
      floatingRunsByPage.delete(pIdx);
      return runs;
    };

    const docChildren: Array<Paragraph | Table> = [];

    // 1. Header (Page 1 only, matching Live Preview & PDF)
    if (!paper.header.hidden) {
      docChildren.push(buildHeaderTable(paper, defaultFontSize, renderMathPng));
      docChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 140, line: 20, lineRule: LineRuleType.EXACT },
          children: takeFloatingRunsForPage(0),
        })
      );
    } else if ((floatingRunsByPage.get(0)?.length || 0) > 0) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: takeFloatingRunsForPage(0),
        })
      );
    }

    // 2. Question Blocks in exact order
    paper.questions.forEach((block, blockIndex) => {
      const blockFontSize = block.fontSize ?? defaultFontSize;
      const blockLineScale = block.lineHeight ?? defaultLineScale;
      const needPageBreak = Boolean(block.pageBreakBefore && blockIndex > 0);
      const blockPageIdx = blockFirstPageMap.get(block.id) ?? 0;
      const pageFloatingRuns = takeFloatingRunsForPage(blockPageIdx);

      let pageBreakPending = needPageBreak;
      let floatingRunsPending = pageFloatingRuns;

      const consumeBreakAndFloating = (): {
        pageBreakBefore: boolean;
        extraRuns: ParagraphChild[];
      } => {
        const pb = pageBreakPending;
        const fl = floatingRunsPending;
        pageBreakPending = false;
        floatingRunsPending = [];
        return { pageBreakBefore: pb, extraRuns: fl };
      };

      // A. Section Title
      if (block.sectionTitle && hasContentOrNewline(block.sectionTitle)) {
        const secRtl = isRtl || hasArabicText(block.sectionTitle);
        const isItalic = !secRtl && block.sectionTitleStyle !== 'bold';
        const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
        docChildren.push(
          ...buildParagraphsForMultilineText(block.sectionTitle, {
            paperIsRtl: isRtl,
            fontSizePx: blockFontSize + 0.5,
            baseBold: true,
            baseItalic: isItalic,
            lineScale: blockLineScale,
            alignOverride: block.textAlign ?? (secRtl ? 'right' : 'left'),
            spaceAfterTwips: 40,
            pageBreakBefore,
            extraRunsFirstLine: extraRuns,
            renderMathPng,
          })
        );
      }

      // Helper for Heading / Prompt / Branch row with opposite-side Mark
      const appendHeadingWithMark = (
        rawText: string,
        rawMark: string | undefined,
        spaceAfterTwips: number
      ) => {
        const hasText = hasContentOrNewline(rawText);
        const rowRtl = isRtl || hasArabicText(rawText || '');
        const formattedMark = formatExamMarkDisplay(rawMark, rowRtl);
        if (!hasText && !formattedMark) return;

        const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();

        if (formattedMark) {
          docChildren.push(
            makePromptAndMarkTable({
              text: rawText || '',
              markStr: formattedMark,
              paperIsRtl: isRtl,
              rowRtl,
              fontSizePx: blockFontSize,
              lineScale: blockLineScale,
              baseBold: true,
              alignOverride: block.textAlign ?? (rowRtl ? 'right' : 'left'),
              spaceAfterTwips,
              pageBreakBeforeFirstCell: pageBreakBefore,
              extraFloatingRuns: extraRuns,
              renderMathPng,
            })
          );
          if (spaceAfterTwips > 0) {
            docChildren.push(
              new Paragraph({
                spacing: {
                  before: 0,
                  after: spaceAfterTwips,
                  line: 20,
                  lineRule: LineRuleType.EXACT,
                },
                children: [],
              })
            );
          }
        } else {
          docChildren.push(
            ...buildParagraphsForMultilineText(rawText, {
              paperIsRtl: isRtl,
              fontSizePx: blockFontSize,
              baseBold: true,
              lineScale: blockLineScale,
              alignOverride: block.textAlign ?? (rowRtl ? 'right' : 'left'),
              spaceAfterTwips,
              pageBreakBefore,
              extraRunsFirstLine: extraRuns,
              renderMathPng,
            })
          );
        }
      };

      // B. Question Title + Mark
      appendHeadingWithMark(block.questionTitle || '', block.markText, 50);

      // B2. Primary Branch + Mark
      appendHeadingWithMark(block.branchText || '', block.branchMarkText, 40);

      // B3. Extra Branches + Marks
      if (block.extraBranches && block.extraBranches.length > 0) {
        for (const br of block.extraBranches) {
          appendHeadingWithMark(br.text || '', br.markText, 40);
        }
      }

      // C–F. Optional Extras in user's chosen order
      for (const extraKind of getQuestionExtrasOrder(block)) {
        if (extraKind === 'passage') {
          if (block.passageText && hasContentOrNewline(block.passageText)) {
            const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
            const pRtl = isRtl || hasArabicText(block.passageText);
            docChildren.push(
              ...buildParagraphsForMultilineText(block.passageText, {
                paperIsRtl: isRtl,
                fontSizePx: blockFontSize,
                baseBold: false,
                lineScale: blockLineScale,
                alignOverride: block.textAlign ?? (pRtl ? 'right' : 'left'),
                spaceAfterTwips: 50,
                pageBreakBefore,
                extraRunsFirstLine: extraRuns,
                renderMathPng,
              })
            );
          }
        } else if (extraKind === 'intro') {
          if (block.passageInstruction && hasContentOrNewline(block.passageInstruction)) {
            const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
            const iRtl = isRtl || hasArabicText(block.passageInstruction);
            docChildren.push(
              ...buildParagraphsForMultilineText(block.passageInstruction, {
                paperIsRtl: isRtl,
                fontSizePx: blockFontSize,
                baseBold: false,
                lineScale: blockLineScale,
                alignOverride: block.textAlign ?? (iRtl ? 'right' : 'left'),
                spaceAfterTwips: 50,
                pageBreakBefore,
                extraRunsFirstLine: extraRuns,
                renderMathPng,
              })
            );
          }
        } else if (extraKind === 'wordBox') {
          if (hasWordBoxContent(block)) {
            const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
            const rawBoxText = getWordBoxDisplayText(block);
            const boxParas = buildParagraphsForMultilineText(rawBoxText, {
              paperIsRtl: isRtl,
              fontSizePx: blockFontSize,
              baseBold: false,
              lineScale: blockLineScale,
              alignOverride: 'center',
              spaceAfterTwips: 0,
              pageBreakBefore,
              extraRunsFirstLine: extraRuns,
              renderMathPng,
            });
            const boxBorder: IBorderOptions = {
              style: BorderStyle.SINGLE,
              size: 8,
              color: '000000',
            };
            docChildren.push(
              new Table({
                width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
                columnWidths: [CONTENT_WIDTH_TWIPS],
                layout: TableLayoutType.FIXED,
                borders: {
                  top: boxBorder,
                  bottom: boxBorder,
                  left: boxBorder,
                  right: boxBorder,
                  insideHorizontal: NO_BORDER,
                  insideVertical: NO_BORDER,
                },
                rows: [
                  new TableRow({
                    cantSplit: true,
                    children: [
                      new TableCell({
                        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
                        borders: {
                          top: boxBorder,
                          bottom: boxBorder,
                          left: boxBorder,
                          right: boxBorder,
                        },
                        margins: { top: 75, bottom: 75, left: 160, right: 160 },
                        children: boxParas,
                      }),
                    ],
                  }),
                ],
              })
            );
            docChildren.push(
              new Paragraph({
                spacing: { before: 0, after: 80, line: 20, lineRule: LineRuleType.EXACT },
                children: [],
              })
            );
          }
        } else if (extraKind === 'table' && block.table) {
          const tableHeaders = block.table.headers || [];
          const showHeaders =
            block.table.showHeaders !== false &&
            tableHeaders.some((h) => h.trim() !== '');
          const tableRows = block.table.rows || [];
          const hasTable = tableRows.length > 0 || showHeaders;

          if (hasTable) {
            const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
            const hasBorders = block.table.hasBorders !== false;
            const numCols = Math.max(
              1,
              tableHeaders.length,
              ...tableRows.map((r) => r.length)
            );
            const colWidthTwips = Math.floor(CONTENT_WIDTH_TWIPS / numCols);
            const colWidths = Array.from({ length: numCols }, (_, ci) =>
              ci === numCols - 1
                ? CONTENT_WIDTH_TWIPS - colWidthTwips * (numCols - 1)
                : colWidthTwips
            );

            const gridBorder: IBorderOptions = hasBorders
              ? { style: BorderStyle.SINGLE, size: 8, color: '000000' }
              : NO_BORDER;

            const cellBorders = {
              top: gridBorder,
              bottom: gridBorder,
              left: gridBorder,
              right: gridBorder,
            };

            let attachedFirstCellExtras = false;
            const makeDataRow = (cells: string[], isHdr: boolean): TableRow => {
              return new TableRow({
                cantSplit: true,
                tableHeader: isHdr ? true : undefined,
                children: Array.from({ length: numCols }, (_, cIdx) => {
                  const rawCell = cells[cIdx] || '';
                  const cellRtl = isRtl || hasArabicText(rawCell);
                  const isFirstCell = !attachedFirstCellExtras && cIdx === 0;
                  if (isFirstCell) attachedFirstCellExtras = true;

                  const cellParas = buildParagraphsForMultilineText(rawCell, {
                    paperIsRtl: isRtl,
                    fontSizePx: blockFontSize,
                    baseBold: isHdr,
                    lineScale: blockLineScale,
                    alignOverride: cellRtl ? 'right' : 'left',
                    spaceAfterTwips: 0,
                    pageBreakBefore: isFirstCell ? pageBreakBefore : undefined,
                    extraRunsFirstLine: isFirstCell ? extraRuns : undefined,
                    renderMathPng,
                  });

                  return new TableCell({
                    width: { size: colWidths[cIdx], type: WidthType.DXA },
                    borders: cellBorders,
                    shading: isHdr ? { fill: 'F8FAFC' } : undefined,
                    margins: { top: 65, bottom: 65, left: 110, right: 110 },
                    children: cellParas,
                  });
                }),
              });
            };

            const builtRows: TableRow[] = [];
            if (showHeaders) builtRows.push(makeDataRow(tableHeaders, true));
            for (const row of tableRows) {
              builtRows.push(makeDataRow(row, false));
            }

            docChildren.push(
              new Table({
                width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
                columnWidths: colWidths,
                layout: TableLayoutType.FIXED,
                visuallyRightToLeft: isRtl,
                borders: hasBorders
                  ? {
                      top: gridBorder,
                      bottom: gridBorder,
                      left: gridBorder,
                      right: gridBorder,
                      insideHorizontal: gridBorder,
                      insideVertical: gridBorder,
                    }
                  : NO_TABLE_BORDERS,
                rows: builtRows,
              })
            );
            docChildren.push(
              new Paragraph({
                spacing: { before: 0, after: 80, line: 20, lineRule: LineRuleType.EXACT },
                children: [],
              })
            );
          }
        } else if (
          extraKind === 'blankSpace' &&
          block.blankSpace &&
          block.blankSpace.placement !== 'after_items'
        ) {
          const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
          const blankParas = makeBlankLineParagraphs(
            block.blankSpace.lines || 1,
            block.blankSpace.style || 'solid',
            blockLineScale,
            blockFontSize
          );
          if (blankParas[0] && (pageBreakBefore || extraRuns.length > 0)) {
            blankParas[0] = new Paragraph({
              pageBreakBefore: pageBreakBefore || undefined,
              spacing: {
                line: lineScaleToTwips(blockLineScale),
                lineRule: LineRuleType.AUTO,
                before: 0,
                after: blankParas.length === 1 ? 80 : 30,
              },
              border: {
                bottom: {
                  style:
                    block.blankSpace.style === 'dotted'
                      ? BorderStyle.DOTTED
                      : BorderStyle.SINGLE,
                  size: block.blankSpace.style === 'dotted' ? 8 : 6,
                  color: '64748B',
                  space: 1,
                },
              },
              children: [
                ...extraRuns,
                new TextRun({ text: '\u00A0', size: pxToHalfPoints(blockFontSize) }),
              ],
            });
          }
          docChildren.push(...blankParas);
        }
      }

      // G. Question Sub-Items
      const visibleItems = getVisibleBlockItems(block);
      if (visibleItems.length > 0) {
        if (block.itemsColumns === 2) {
          const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
          const gapW = 306; // ~20px center gutter
          const sideTotalW = (CONTENT_WIDTH_TWIPS - gapW) / 2; // 5260 twips per side
          const sideMarkW = 1150;
          const sideTextW = sideTotalW - sideMarkW; // 4110 twips

          const rows: TableRow[] = [];
          for (let i = 0; i < visibleItems.length; i += 2) {
            const firstVis = visibleItems[i];
            const secondVis = visibleItems[i + 1];
            const isFirstRow = i === 0;

            const buildSubCellPair = (
              vis: VisibleBlockItem | undefined,
              displayIdx: number,
              attachRowExtras: boolean
            ): TableCell[] => {
              if (!vis) {
                return [
                  new TableCell({
                    width: { size: sideTotalW, type: WidthType.DXA },
                    columnSpan: 2,
                    borders: NO_CELL_BORDERS,
                    margins: { top: 20, bottom: 20, left: 0, right: 0 },
                    children: [new Paragraph({ children: [] })],
                  }),
                ];
              }

              const formatted = formatBlockItemText(vis.text, displayIdx, block);
              const itemRtl = isRtl || hasArabicText(formatted || vis.markText);
              const markFormatted = vis.markText
                ? formatExamMarkDisplay(
                    vis.markText,
                    itemRtl || hasArabicText(vis.markText)
                  )
                : '';

              if (!markFormatted) {
                const textParas = buildParagraphsForMultilineText(formatted, {
                  paperIsRtl: isRtl,
                  fontSizePx: blockFontSize,
                  baseBold: false,
                  lineScale: blockLineScale,
                  alignOverride: block.textAlign ?? (itemRtl ? 'right' : 'left'),
                  spaceAfterTwips: 0,
                  pageBreakBefore: attachRowExtras ? pageBreakBefore : undefined,
                  extraRunsFirstLine: attachRowExtras ? extraRuns : undefined,
                  renderMathPng,
                });
                return [
                  new TableCell({
                    width: { size: sideTotalW, type: WidthType.DXA },
                    columnSpan: 2,
                    borders: NO_CELL_BORDERS,
                    margins: { top: 20, bottom: 20, left: 0, right: 0 },
                    children: textParas,
                  }),
                ];
              }

              const textParas = buildParagraphsForMultilineText(formatted, {
                paperIsRtl: isRtl,
                fontSizePx: blockFontSize,
                baseBold: false,
                lineScale: blockLineScale,
                alignOverride: block.textAlign ?? (itemRtl ? 'right' : 'left'),
                spaceAfterTwips: 0,
                pageBreakBefore: attachRowExtras ? pageBreakBefore : undefined,
                extraRunsFirstLine: attachRowExtras ? extraRuns : undefined,
                renderMathPng,
              });
              const markPara = makeMarkParagraph(
                markFormatted,
                blockFontSize,
                blockLineScale,
                itemRtl,
                renderMathPng
              );

              const textCell = new TableCell({
                width: { size: sideTextW, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                margins: { top: 20, bottom: 20, left: 0, right: 0 },
                children: textParas,
              });
              const markCell = new TableCell({
                width: { size: sideMarkW, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                margins: { top: 20, bottom: 20, left: 0, right: 0 },
                children: [markPara],
              });

              // Order textCell / markCell visually inside this 2-col half respecting RTL/LTR table flow
              return isRtl === itemRtl
                ? [textCell, markCell]
                : isRtl
                ? [markCell, textCell]
                : [textCell, markCell];
            };

            const pair1Cells = buildSubCellPair(firstVis, i, isFirstRow);
            const gapCell = new TableCell({
              width: { size: gapW, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              children: [new Paragraph({ children: [] })],
            });
            const pair2Cells = buildSubCellPair(secondVis, i + 1, false);

            rows.push(
              new TableRow({
                cantSplit: true,
                children: [...pair1Cells, gapCell, ...pair2Cells],
              })
            );
          }

          docChildren.push(
            new Table({
              width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
              columnWidths: [sideTextW, sideMarkW, gapW, sideTextW, sideMarkW],
              layout: TableLayoutType.FIXED,
              visuallyRightToLeft: isRtl,
              borders: NO_TABLE_BORDERS,
              rows,
            })
          );
        } else {
          visibleItems.forEach((vis, i) => {
            const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
            const formatted = formatBlockItemText(vis.text, i, block);
            const itemRtl = isRtl || hasArabicText(formatted || vis.markText);
            const markFormatted = vis.markText
              ? formatExamMarkDisplay(
                  vis.markText,
                  itemRtl || hasArabicText(vis.markText)
                )
              : '';

            if (markFormatted) {
              docChildren.push(
                makePromptAndMarkTable({
                  text: formatted,
                  markStr: markFormatted,
                  paperIsRtl: isRtl,
                  rowRtl: itemRtl,
                  fontSizePx: blockFontSize,
                  lineScale: blockLineScale,
                  baseBold: false,
                  alignOverride: block.textAlign ?? (itemRtl ? 'right' : 'left'),
                  spaceAfterTwips: 25,
                  pageBreakBeforeFirstCell: pageBreakBefore,
                  extraFloatingRuns: extraRuns,
                  renderMathPng,
                })
              );
            } else {
              docChildren.push(
                ...buildParagraphsForMultilineText(formatted, {
                  paperIsRtl: isRtl,
                  fontSizePx: blockFontSize,
                  baseBold: false,
                  lineScale: blockLineScale,
                  alignOverride: block.textAlign ?? (itemRtl ? 'right' : 'left'),
                  spaceAfterTwips: 25,
                  pageBreakBefore,
                  extraRunsFirstLine: extraRuns,
                  renderMathPng,
                })
              );
            }
          });
        }
      }

      // G2. Standalone Blank Space after items
      if (block.blankSpace && block.blankSpace.placement === 'after_items') {
        const { pageBreakBefore, extraRuns } = consumeBreakAndFloating();
        const blankParas = makeBlankLineParagraphs(
          block.blankSpace.lines || 1,
          block.blankSpace.style || 'solid',
          blockLineScale,
          blockFontSize
        );
        if (blankParas[0] && (pageBreakBefore || extraRuns.length > 0)) {
          blankParas[0] = new Paragraph({
            pageBreakBefore: pageBreakBefore || undefined,
            spacing: {
              line: lineScaleToTwips(blockLineScale),
              lineRule: LineRuleType.AUTO,
              before: 0,
              after: blankParas.length === 1 ? 80 : 30,
            },
            border: {
              bottom: {
                style:
                  block.blankSpace.style === 'dotted'
                    ? BorderStyle.DOTTED
                    : BorderStyle.SINGLE,
                size: block.blankSpace.style === 'dotted' ? 8 : 6,
                color: '64748B',
                space: 1,
              },
            },
            children: [
              ...extraRuns,
              new TextRun({ text: '\u00A0', size: pxToHalfPoints(blockFontSize) }),
            ],
          });
        }
        docChildren.push(...blankParas);
      }

      // Flush any leftover page break or floating images if the block was empty
      if (pageBreakPending || floatingRunsPending.length > 0) {
        docChildren.push(
          new Paragraph({
            pageBreakBefore: pageBreakPending || undefined,
            spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
            children: floatingRunsPending,
          })
        );
      }

      // H. Divider after question block
      if (block.hasDividerAfter) {
        docChildren.push(makeDividerParagraph(50, 120));
      } else {
        docChildren.push(
          new Paragraph({
            spacing: { before: 0, after: 90, line: 20, lineRule: LineRuleType.EXACT },
            children: [],
          })
        );
      }
    });

    // Flush any remaining floating images targeted at pages beyond blocks onto the last paragraph
    const remainingFloatingRuns: ParagraphChild[] = [];
    Array.from(floatingRunsByPage.keys())
      .sort((a, b) => a - b)
      .forEach((pKey) => {
        remainingFloatingRuns.push(...takeFloatingRunsForPage(pKey));
      });
    if (remainingFloatingRuns.length > 0) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: remainingFloatingRuns,
        })
      );
    }

    // 3. Footer (matching Live Preview & PDF)
    if (!paper.footer.hidden) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 120, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: [],
        })
      );
      docChildren.push(buildFooterTable(paper, defaultFontSize, renderMathPng));
    }

    if (docChildren.length === 0) {
      docChildren.push(new Paragraph({ children: [] }));
    }

    const pageBorders = getPageBordersConfig(paper.pageBorder);

    const doc = new Document({
      title: paper.header.centerTop || paper.title || 'Exam Questions',
      sections: [
        {
          properties: {
            page: {
              size: {
                width: A4_WIDTH_TWIPS,
                height: A4_HEIGHT_TWIPS,
              },
              margin: {
                top: MARGIN_TOP_TWIPS,
                bottom: MARGIN_BOTTOM_TWIPS,
                left: MARGIN_X_TWIPS,
                right: MARGIN_X_TWIPS,
              },
              borders: pageBorders,
            },
          },
          children: docChildren,
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const safeName = (fileName || paper.header.centerTop || paper.title || 'exam_questions')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim();

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${safeName}.docx`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);

    if (onComplete) onComplete();
  } catch (err) {
    console.error('Exam Word export error:', err);
    if (onError) onError(err);
  }
}
