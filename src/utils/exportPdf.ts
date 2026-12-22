import jsPDF from 'jspdf';
import {
  AcademicYear,
  GradeLevel,
  ClassSection,
  GradebookStructure,
  StudentScoreMap,
} from '../types';
import {
  calculateStudentRowScores,
  hasAnyMainHeaders,
  getMonthHeaderSegments,
  getItemMainHeaderGroup,
} from './calculations';
import { NumeralMode, formatNumeral } from './numeralUtils';

export interface ExportPdfOptions {
  containerElementId?: string;
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>;
  fileName: string;
  includeScores?: boolean;
  orientation?: 'landscape' | 'portrait';
  onStart?: () => void;
  onProgress?: (current: number, total: number) => void;
  onComplete?: () => void;
  onError?: (err: any) => void;
  numeralMode?: NumeralMode;
}

const PAGE_W = 1122; // Standard A4 Landscape width at 96 DPI (297mm)
const PAGE_H = 793;  // Standard A4 Landscape height at 96 DPI (210mm)
const SCALE = 2.5;   // High-DPI scale factor (2805 x 1982 px) for crystal-clear print quality

const FONT_AR = "'Blacker Shield', 'Fraunces', 'Scheherazade New', 'Cairo', sans-serif";
const FONT_MONO = "'Valuta Solid', 'Cinzel', 'Scheherazade New', Georgia, 'Times New Roman', serif";

/**
 * Wraps Arabic/mixed text in explicit Unicode Right-to-Left Embedding (RLE + RLM + PDF)
 * so numbers, parentheses like (أ) or (ب), colons, and trailing dots ALWAYS render in
 * 100% authentic RTL order across all mobile and desktop browsers.
 */
function rtlText(text: string): string {
  return `\u202B${text}\u200F\u202C`;
}

function drawRectFill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fillColor: string
) {
  ctx.fillStyle = fillColor;
  ctx.fillRect(x, y, w, h);
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 1
) {
  ctx.save();
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws vertically rotated (-90deg) text reading upwards inside a header cell,
 * matching the exact layout of the reference PDF.
 */
function drawVerticalHeaderCellText(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    name: string;
    scoreText?: string | number | null;
    fontSizePx: number;
    isBold?: boolean;
    color: string;
  }
) {
  const { x, y, w, h, name, scoreText, fontSizePx, isBold = true, color } = opts;
  const isAr = /[\u0600-\u06FF]/.test(name);
  const scoreStr =
    scoreText !== undefined && scoreText !== null && String(scoreText).trim() !== ''
      ? String(scoreText).trim()
      : '';

  const maxLen = Math.max(30, h - 8);

  ctx.save();
  // Clip strictly to the cell interior
  ctx.beginPath();
  ctx.rect(x + 1, y + 2, w - 2, h - 4);
  ctx.clip();

  // Translate to geometric center of the cell and rotate -90 degrees (reading upwards)
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-Math.PI / 2);

  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const weight = isBold ? '700' : '400';

  if (!scoreStr) {
    ctx.font = `${weight} ${fontSizePx}px ${FONT_AR}`;
    ctx.direction = isAr ? 'rtl' : 'ltr';
    const formatted = isAr ? rtlText(name) : name;
    ctx.fillText(formatted, 0, 0, maxLen);
  } else {
    const scoreDisplay = isAr ? `(${scoreStr})` : scoreStr;
    const formattedName = isAr ? rtlText(name) : name;

    ctx.font = `${weight} ${fontSizePx}px ${FONT_AR}`;
    const nameMetrics = ctx.measureText(formattedName);

    ctx.font = `800 ${fontSizePx}px ${FONT_MONO}`;
    const scoreMetrics = ctx.measureText(scoreDisplay);

    const gap = 5;
    const rawTotalW = nameMetrics.width + gap + scoreMetrics.width;
    const scaleFactor = rawTotalW > maxLen ? maxLen / rawTotalW : 1;

    const drawNameW = nameMetrics.width * scaleFactor;
    const drawScoreW = scoreMetrics.width * scaleFactor;
    const drawGap = gap * scaleFactor;
    const totalW = drawNameW + drawGap + drawScoreW;

    const startX = -totalW / 2;
    const nameCenterX = startX + drawNameW / 2;
    const scoreCenterX = startX + drawNameW + drawGap + drawScoreW / 2;

    // Draw Name on the left side (-x = bottom of cell after -90deg rotation)
    ctx.font = `${weight} ${fontSizePx}px ${FONT_AR}`;
    ctx.direction = isAr ? 'rtl' : 'ltr';
    if (scaleFactor < 1) {
      ctx.fillText(formattedName, nameCenterX, 0, drawNameW);
    } else {
      ctx.fillText(formattedName, nameCenterX, 0);
    }

    // Draw Score on the right side (+x = top of cell after -90deg rotation)
    ctx.font = `800 ${fontSizePx}px ${FONT_MONO}`;
    ctx.direction = 'ltr';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = 0.15;
    ctx.strokeStyle = color;
    if (scaleFactor < 1) {
      ctx.strokeText(scoreDisplay, scoreCenterX, 0, drawScoreW);
      ctx.fillText(scoreDisplay, scoreCenterX, 0, drawScoreW);
    } else {
      ctx.strokeText(scoreDisplay, scoreCenterX, 0);
      ctx.fillText(scoreDisplay, scoreCenterX, 0);
    }
  }

  ctx.restore();
}

/**
 * Draws horizontally centered text inside a cell.
 */
function drawCenteredCellText(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    font: string;
    color: string;
    dir?: CanvasDirection;
    strokeWidth?: number;
  }
) {
  const { x, y, w, h, text, font, color, dir = 'rtl', strokeWidth = 0 } = opts;
  if (!text) return;
  const isAr = /[\u0600-\u06FF]/.test(text);
  const displayStr = isAr ? rtlText(text) : text;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, w - 2, h - 2);
  ctx.clip();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.direction = dir;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (strokeWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = color;
    ctx.strokeText(displayStr, x + w / 2, y + h / 2, w - 3);
  }
  ctx.fillText(displayStr, x + w / 2, y + h / 2, w - 3);
  ctx.restore();
}

/**
 * Draws right-aligned text inside a cell (used for Student Name).
 */
function drawRightAlignedCellText(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    font: string;
    color: string;
    paddingRight?: number;
    strokeWidth?: number;
  }
) {
  const { x, y, w, h, text, font, color, paddingRight = 6, strokeWidth = 0 } = opts;
  if (!text) return;
  const isAr = /[\u0600-\u06FF]/.test(text);
  const displayStr = isAr ? rtlText(text) : text;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 1, w - 4, h - 2);
  ctx.clip();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  if (strokeWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = color;
    ctx.strokeText(displayStr, x + w - paddingRight, y + h / 2, w - paddingRight - 4);
  }
  ctx.fillText(displayStr, x + w - paddingRight, y + h / 2, w - paddingRight - 4);
  ctx.restore();
}

/**
 * Renders a single A4 Landscape page (20 students per page) directly onto an HTML5 2D Canvas.
 * Locks the header, table, and footer to fixed A4 Landscape coordinates so nothing can ever shift or wrap.
 */
function renderGradebookPageToCanvas(params: {
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>;
  pageStudents: ClassSection['students'];
  startSeq: number;
  includeScores?: boolean;
  numeralMode?: NumeralMode;
}): HTMLCanvasElement {
  const {
    currentYear,
    currentGrade,
    currentSection,
    structure,
    scores,
    pageStudents,
    startSeq,
    includeScores = true,
    numeralMode = 'western',
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE_W * SCALE);
  canvas.height = Math.round(PAGE_H * SCALE);
  canvas.setAttribute('dir', 'rtl');
  canvas.style.cssText =
    "position:fixed;left:-10000px;top:0;width:1122px;height:793px;direction:rtl;font-family:'Scheherazade New',Cairo,sans-serif;visibility:hidden;pointer-events:none;z-index:-9999;";

  // Mount canvas briefly in DOM so browser font & RTL bidi shaping engine has full document context
  document.body.appendChild(canvas);

  try {
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // 1. Page White Background
    drawRectFill(ctx, 0, 0, PAGE_W, PAGE_H, '#ffffff');

    const padX = 20;
    const leftX = padX;                // 20
    const rightX = PAGE_W - padX;      // 1102
    const tableWidth = rightX - leftX; // 1082
    const centerX = PAGE_W / 2;        // 561

    // 2. Top Official Header (3 Fixed Borderless Columns Matching Reference Image 100%)
    ctx.save();
    ctx.beginPath();
    ctx.rect(leftX, 10, tableWidth, 58);
    ctx.clip();

    // Right Column: Ministry, School, Teacher (Right-aligned at rightX = 1102)
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    ctx.font = `700 12px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.fillText(rtlText('جمهورية العراق - وزارة التربية'), rightX, 24, 340);

    ctx.font = `600 11px ${FONT_AR}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(
      rtlText(`مدرسة: ${currentYear.schoolName || 'التعليمية العامة'}`),
      rightX,
      41,
      340
    );
    if (currentYear.teacherName?.trim()) {
      ctx.fillText(
        rtlText(currentYear.teacherName.trim()),
        rightX,
        57,
        340
      );
    }

    // Center Column: Main Title & Academic Year (Centered at centerX = 561)
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = `800 16px ${FONT_AR}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(rtlText('سجل درجات الطلاب والسعي السنوي'), centerX, 33, 380);

    ctx.font = `700 12px ${FONT_AR}`;
    ctx.fillStyle = '#1e40af';
    ctx.fillText(rtlText(`العام الدراسي: ${currentYear.yearName}`), centerX, 54, 380);

    // Left Column: Subject & Grade/Section (Left-aligned at leftX = 20)
    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    ctx.font = `700 12px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.fillText(rtlText(`المادة: ${currentYear.subjectName || 'عام'}`), leftX, 34, 340);

    ctx.font = `600 11px ${FONT_AR}`;
    ctx.fillStyle = '#334155';
    ctx.fillText(
      rtlText(`الصف: ${currentGrade.name} / الشعبة: (${currentSection.name})`),
      leftX,
      52,
      340
    );
    ctx.restore();

    // Header Bottom Divider Line (2px solid #000000 across exact table width)
    drawLine(ctx, leftX, 68, rightX, 68, '#000000', 2);

    // 3. Calculate Exact Column Widths (Right-to-Left, always summing to 1082px)
    const term1Items = structure.term1.months.flatMap((m) => m.items);
    const term2Items = structure.term2.months.flatMap((m) => m.items);
    const term1Count = term1Items.length;
    const term2Count = term2Items.length;
    const regularCount = term1Count + term2Count;

    const seqWidth = 28;
    const nameWidth = 134;
    const availableScoreWidth = tableWidth - seqWidth - nameWidth; // 920px

    const targetSpecialW =
      regularCount > 0
        ? Math.max(32, Math.min(62, Math.floor(availableScoreWidth / (regularCount * 0.72 + 4))))
        : 54;
    const initialSpecialTotal = targetSpecialW * 4;
    const remainingForRegular = availableScoreWidth - initialSpecialTotal;
    const regularColWidth =
      regularCount > 0 ? Math.max(18, Math.floor(remainingForRegular / regularCount)) : 50;

    const totalRegularUsed = regularCount * regularColWidth;
    const exactSpecialTotal = availableScoreWidth - totalRegularUsed;
    const baseSpecialW = Math.floor(exactSpecialTotal / 4);
    const extraPixels = exactSpecialTotal - baseSpecialW * 4;

    const t1AvgWidth = baseSpecialW;
    const midyearWidth = baseSpecialW + (extraPixels > 0 ? 1 : 0);
    const t2AvgWidth = baseSpecialW + (extraPixels > 1 ? 1 : 0);
    const annualAvgWidth = baseSpecialW + (extraPixels > 2 ? 1 : 0);

    const isDense = regularCount > 14;
    const scoreFontSizePx = isDense ? 10.5 : 11.5;
    const summaryScoreFontSizePx = scoreFontSizePx + 0.8;
    const itemHeaderFontSizePx = isDense ? 10.5 : 11.5;
    const summaryHeaderFontSizePx = isDense ? 11 : 12;

    // Compute X coordinates for each column from Right (1102) to Left (20)
    let cursorX = rightX;

    const seqX = cursorX - seqWidth;
    cursorX = seqX;

    const nameX = cursorX - nameWidth;
    cursorX = nameX;

    const term1ItemCols: {
      x: number;
      w: number;
      item: (typeof term1Items)[number];
      hasMainHeader: boolean;
    }[] = [];
    for (const m of structure.term1.months) {
      for (const it of m.items) {
        const colX = cursorX - regularColWidth;
        term1ItemCols.push({
          x: colX,
          w: regularColWidth,
          item: it,
          hasMainHeader: Boolean(getItemMainHeaderGroup(m, it.id)),
        });
        cursorX = colX;
      }
    }

    const t1AvgX = cursorX - t1AvgWidth;
    cursorX = t1AvgX;

    const midyearX = cursorX - midyearWidth;
    cursorX = midyearX;

    const term2ItemCols: {
      x: number;
      w: number;
      item: (typeof term2Items)[number];
      hasMainHeader: boolean;
    }[] = [];
    for (const m of structure.term2.months) {
      for (const it of m.items) {
        const colX = cursorX - regularColWidth;
        term2ItemCols.push({
          x: colX,
          w: regularColWidth,
          item: it,
          hasMainHeader: Boolean(getItemMainHeaderGroup(m, it.id)),
        });
        cursorX = colX;
      }
    }

    const t2AvgX = cursorX - t2AvgWidth;
    cursorX = t2AvgX;

    const annualAvgX = leftX; // Exact left boundary (20)

    const showMainHeadersRow = hasAnyMainHeaders(structure);

    // Fixed Vertical Y coordinates for Table (expanded vertically to fill page neatly)
    const tableTop = 76;
    const tier1H = showMainHeadersRow ? 22 : 24;
    const tier2H = showMainHeadersRow ? 20 : 22;
    const tierSubH = showMainHeadersRow ? 18 : 0;
    const tier3H = showMainHeadersRow ? 66 : 80;
    const headerH = tier1H + tier2H + tierSubH + tier3H; // 126px

    const tier1Y = tableTop;               // 76
    const tier2Y = tier1Y + tier1H;        // 98 or 100
    const tierSubY = tier2Y + tier2H;      // 118 or 122
    const tier3Y = tierSubY + tierSubH;    // 136 or 122
    const bodyStartY = tableTop + headerH; // 202
    const rowH = 26.5;
    const totalRows = 20;
    const tableBottom = bodyStartY + totalRows * rowH; // 732 (neatly ending 14px above footer at 746)

    // 4. Draw Table Header Backgrounds & Labels

    // 4a. Sequence Header (rowSpan 3)
    drawRectFill(ctx, seqX, tier1Y, seqWidth, headerH, '#f1f5f9');
    drawCenteredCellText(ctx, {
      x: seqX,
      y: tier1Y,
      w: seqWidth,
      h: headerH,
      text: 'ت',
      font: `700 11px ${FONT_AR}`,
      color: '#334155',
    });

    // 4b. Student Name Header (rowSpan 3)
    drawRectFill(ctx, nameX, tier1Y, nameWidth, headerH, '#f1f5f9');
    drawRightAlignedCellText(ctx, {
      x: nameX,
      y: tier1Y,
      w: nameWidth,
      h: headerH,
      text: 'اسم الطالب',
      font: `700 11px ${FONT_AR}`,
      color: '#1e293b',
      paddingRight: 6,
    });

    // 4c. Term 1 Super Header (Tier 1: spans Term 1 items + Term 1 Avg)
    const term1SuperW = nameX - t1AvgX;
    drawRectFill(ctx, t1AvgX, tier1Y, term1SuperW, tier1H, '#1e40af');
    drawCenteredCellText(ctx, {
      x: t1AvgX,
      y: tier1Y,
      w: term1SuperW,
      h: tier1H,
      text: structure.term1.name,
      font: `800 12px ${FONT_AR}`,
      color: '#eff6ff',
    });

    // 4d. Term 1 Months (Tier 2)
    let m1CursorRight = nameX;
    for (const m of structure.term1.months) {
      const mW = m.items.length * regularColWidth;
      const mX = m1CursorRight - mW;
      if (mW > 0) {
        drawRectFill(ctx, mX, tier2Y, mW, tier2H, '#1e3a8a');
        drawCenteredCellText(ctx, {
          x: mX,
          y: tier2Y,
          w: mW,
          h: tier2H,
          text: m.name,
          font: `700 10px ${FONT_AR}`,
          color: '#ffffff',
        });
      }
      m1CursorRight = mX;
    }

    // 4d-sub. Term 1 Main Headers (Tier 2.5)
    if (showMainHeadersRow) {
      let hg1CursorRight = nameX;
      for (const m of structure.term1.months) {
        const segs = getMonthHeaderSegments(m);
        for (const seg of segs) {
          const segW = seg.colSpan * regularColWidth;
          const segX = hg1CursorRight - segW;
          if (segW > 0 && seg.name) {
            drawRectFill(ctx, segX, tierSubY, segW, tierSubH, '#0f2c64');
            drawCenteredCellText(ctx, {
              x: segX,
              y: tierSubY,
              w: segW,
              h: tierSubH,
              text: seg.name,
              font: `700 9.5px ${FONT_AR}`,
              color: '#ffffff',
            });
          }
          hg1CursorRight = segX;
        }
      }
    }

    // 4e. Term 1 Items (Tier 3, or Tier 2.5 + Tier 3 if ungrouped)
    for (const col of term1ItemCols) {
      const bg = col.item.isTotal ? '#dbeafe' : '#f8fafc';
      const fg = col.item.isTotal ? '#172554' : '#000000';
      const itemY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      const itemH = showMainHeadersRow && !col.hasMainHeader ? tierSubH + tier3H : tier3H;
      drawRectFill(ctx, col.x, itemY, col.w, itemH, bg);
      drawVerticalHeaderCellText(ctx, {
        x: col.x,
        y: itemY,
        w: col.w,
        h: itemH,
        name: col.item.name,
        scoreText: formatNumeral(col.item.maxScore, numeralMode),
        fontSizePx: itemHeaderFontSizePx,
        isBold: true,
        color: fg,
      });
    }

    // 4f. Term 1 Average Header (Tier 2 + Tier 2.5 + Tier 3, height = 104 or 102px)
    drawRectFill(ctx, t1AvgX, tier2Y, t1AvgWidth, tier2H + tierSubH + tier3H, '#1d4ed8');
    drawVerticalHeaderCellText(ctx, {
      x: t1AvgX,
      y: tier2Y,
      w: t1AvgWidth,
      h: tier2H + tierSubH + tier3H,
      name: 'معدل الفصل الأول',
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: '#ffffff',
    });

    // 4g. Midyear Header (Tier 1 + Tier 2 + Tier 3, height = 124px)
    drawRectFill(ctx, midyearX, tier1Y, midyearWidth, headerH, '#b45309');
    drawVerticalHeaderCellText(ctx, {
      x: midyearX,
      y: tier1Y,
      w: midyearWidth,
      h: headerH,
      name: 'نصف السنة',
      scoreText: formatNumeral(structure.midyear.maxScore, numeralMode),
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: '#fffbeb',
    });

    // 4h. Term 2 Super Header (Tier 1: spans Term 2 items + Term 2 Avg)
    const term2SuperW = midyearX - t2AvgX;
    drawRectFill(ctx, t2AvgX, tier1Y, term2SuperW, tier1H, '#3730a3');
    drawCenteredCellText(ctx, {
      x: t2AvgX,
      y: tier1Y,
      w: term2SuperW,
      h: tier1H,
      text: structure.term2.name,
      font: `800 12px ${FONT_AR}`,
      color: '#eef2ff',
    });

    // 4i. Term 2 Months (Tier 2)
    let m2CursorRight = midyearX;
    for (const m of structure.term2.months) {
      const mW = m.items.length * regularColWidth;
      const mX = m2CursorRight - mW;
      if (mW > 0) {
        drawRectFill(ctx, mX, tier2Y, mW, tier2H, '#312e81');
        drawCenteredCellText(ctx, {
          x: mX,
          y: tier2Y,
          w: mW,
          h: tier2H,
          text: m.name,
          font: `700 10px ${FONT_AR}`,
          color: '#ffffff',
        });
      }
      m2CursorRight = mX;
    }

    // 4i-sub. Term 2 Main Headers (Tier 2.5)
    if (showMainHeadersRow) {
      let hg2CursorRight = midyearX;
      for (const m of structure.term2.months) {
        const segs = getMonthHeaderSegments(m);
        for (const seg of segs) {
          const segW = seg.colSpan * regularColWidth;
          const segX = hg2CursorRight - segW;
          if (segW > 0 && seg.name) {
            drawRectFill(ctx, segX, tierSubY, segW, tierSubH, '#1f1e59');
            drawCenteredCellText(ctx, {
              x: segX,
              y: tierSubY,
              w: segW,
              h: tierSubH,
              text: seg.name,
              font: `700 9.5px ${FONT_AR}`,
              color: '#ffffff',
            });
          }
          hg2CursorRight = segX;
        }
      }
    }

    // 4j. Term 2 Items (Tier 3, or Tier 2.5 + Tier 3 if ungrouped)
    for (const col of term2ItemCols) {
      const bg = col.item.isTotal ? '#e0e7ff' : '#f8fafc';
      const fg = col.item.isTotal ? '#1e1b4b' : '#000000';
      const itemY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      const itemH = showMainHeadersRow && !col.hasMainHeader ? tierSubH + tier3H : tier3H;
      drawRectFill(ctx, col.x, itemY, col.w, itemH, bg);
      drawVerticalHeaderCellText(ctx, {
        x: col.x,
        y: itemY,
        w: col.w,
        h: itemH,
        name: col.item.name,
        scoreText: formatNumeral(col.item.maxScore, numeralMode),
        fontSizePx: itemHeaderFontSizePx,
        isBold: true,
        color: fg,
      });
    }

    // 4k. Term 2 Average Header (Tier 2 + Tier 2.5 + Tier 3, height = 104 or 102px)
    drawRectFill(ctx, t2AvgX, tier2Y, t2AvgWidth, tier2H + tierSubH + tier3H, '#4338ca');
    drawVerticalHeaderCellText(ctx, {
      x: t2AvgX,
      y: tier2Y,
      w: t2AvgWidth,
      h: tier2H + tierSubH + tier3H,
      name: 'معدل الفصل الثاني',
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: '#ffffff',
    });

    // 4l. Annual Average Header (Tier 1 + Tier 2 + Tier 3, height = 124px)
    drawRectFill(ctx, annualAvgX, tier1Y, annualAvgWidth, headerH, '#065f46');
    drawVerticalHeaderCellText(ctx, {
      x: annualAvgX,
      y: tier1Y,
      w: annualAvgWidth,
      h: headerH,
      name: 'معدل السعي السنوي',
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: '#ecfdf5',
    });

    // 5. Draw 20 Student Rows (Backgrounds + Data)
    for (let r = 0; r < totalRows; r++) {
      const rowY = bodyStartY + r * rowH;
      const st = pageStudents[r];
      const isEven = r % 2 === 0;
      const baseRowBg = isEven ? '#ffffff' : '#f8fafc';

      // Fill base row background
      drawRectFill(ctx, leftX, rowY, tableWidth, rowH, baseRowBg);

      // Fill special column backgrounds for this row
      for (const col of term1ItemCols) {
        if (col.item.isTotal) {
          drawRectFill(ctx, col.x, rowY, col.w, rowH, '#eff6ff');
        }
      }
      drawRectFill(ctx, t1AvgX, rowY, t1AvgWidth, rowH, '#dbeafe');
      drawRectFill(ctx, midyearX, rowY, midyearWidth, rowH, '#fffbeb');

      for (const col of term2ItemCols) {
        if (col.item.isTotal) {
          drawRectFill(ctx, col.x, rowY, col.w, rowH, '#eef2ff');
        }
      }
      drawRectFill(ctx, t2AvgX, rowY, t2AvgWidth, rowH, '#e0e7ff');
      drawRectFill(ctx, annualAvgX, rowY, annualAvgWidth, rowH, '#d1fae5');

      // Sequence Number
      drawCenteredCellText(ctx, {
        x: seqX,
        y: rowY,
        w: seqWidth,
        h: rowH,
        text: formatNumeral(startSeq + r + 1, numeralMode),
        font: `${st ? '700' : '500'} 11px ${FONT_MONO}`,
        color: st ? '#1e293b' : '#64748b',
        dir: 'ltr',
        strokeWidth: st ? 0.12 : 0,
      });

      if (st) {
        // Student Name (regular weight 400 with 20% darkening and 3% reduced size to fit cleanly inside cell)
        drawRightAlignedCellText(ctx, {
          x: nameX,
          y: rowY,
          w: nameWidth,
          h: rowH,
          text: st.name,
          font: `400 12.1px ${FONT_AR}`,
          color: '#1e293b',
          paddingRight: 5,
          strokeWidth: 0.07,
        });

        if (includeScores) {
          const rawMap = scores[st.id] || {};
          const rowCalculated = calculateStudentRowScores(rawMap, structure);

          // Term 1 Item Scores
          for (const col of term1ItemCols) {
            const val = rowCalculated[col.item.id];
            if (val !== undefined && val !== null) {
              const isAbsent = val === 'غ';
              drawCenteredCellText(ctx, {
                x: col.x,
                y: rowY,
                w: col.w,
                h: rowH,
                text: isAbsent ? 'غ' : formatNumeral(val, numeralMode),
                font: `${col.item.isTotal || isAbsent ? '700' : '600'} ${scoreFontSizePx}px ${isAbsent ? FONT_AR : FONT_MONO}`,
                color: isAbsent ? '#b45309' : col.item.isTotal ? '#1e3a8a' : '#000000',
                dir: isAbsent ? 'rtl' : 'ltr',
                strokeWidth: col.item.isTotal ? 0.2 : 0.12,
              });
            }
          }

          // Term 1 Average
          const t1AvgVal = rowCalculated['term1_avg'];
          if (t1AvgVal !== undefined && t1AvgVal !== null) {
            drawCenteredCellText(ctx, {
              x: t1AvgX,
              y: rowY,
              w: t1AvgWidth,
              h: rowH,
              text: formatNumeral(t1AvgVal, numeralMode),
              font: `700 ${summaryScoreFontSizePx}px ${FONT_MONO}`,
              color: '#172554',
              dir: 'ltr',
              strokeWidth: 0.22,
            });
          }

          // Midyear Score
          const midVal = rowCalculated[structure.midyear.id];
          if (midVal !== undefined && midVal !== null) {
            const isMidAbsent = midVal === 'غ';
            drawCenteredCellText(ctx, {
              x: midyearX,
              y: rowY,
              w: midyearWidth,
              h: rowH,
              text: isMidAbsent ? 'غ' : formatNumeral(midVal, numeralMode),
              font: `700 ${summaryScoreFontSizePx}px ${isMidAbsent ? FONT_AR : FONT_MONO}`,
              color: isMidAbsent ? '#b45309' : '#78350f',
              dir: isMidAbsent ? 'rtl' : 'ltr',
              strokeWidth: 0.22,
            });
          }

          // Term 2 Item Scores
          for (const col of term2ItemCols) {
            const val = rowCalculated[col.item.id];
            if (val !== undefined && val !== null) {
              const isAbsent = val === 'غ';
              drawCenteredCellText(ctx, {
                x: col.x,
                y: rowY,
                w: col.w,
                h: rowH,
                text: isAbsent ? 'غ' : formatNumeral(val, numeralMode),
                font: `${col.item.isTotal || isAbsent ? '700' : '600'} ${scoreFontSizePx}px ${isAbsent ? FONT_AR : FONT_MONO}`,
                color: isAbsent ? '#b45309' : col.item.isTotal ? '#312e81' : '#000000',
                dir: isAbsent ? 'rtl' : 'ltr',
                strokeWidth: col.item.isTotal ? 0.2 : 0.12,
              });
            }
          }

          // Term 2 Average
          const t2AvgVal = rowCalculated['term2_avg'];
          if (t2AvgVal !== undefined && t2AvgVal !== null) {
            drawCenteredCellText(ctx, {
              x: t2AvgX,
              y: rowY,
              w: t2AvgWidth,
              h: rowH,
              text: formatNumeral(t2AvgVal, numeralMode),
              font: `700 ${summaryScoreFontSizePx}px ${FONT_MONO}`,
              color: '#1e1b4b',
              dir: 'ltr',
              strokeWidth: 0.22,
            });
          }

          // Annual Average
          const annualVal = rowCalculated['annual_avg'];
          if (annualVal !== undefined && annualVal !== null) {
            drawCenteredCellText(ctx, {
              x: annualAvgX,
              y: rowY,
              w: annualAvgWidth,
              h: rowH,
              text: formatNumeral(annualVal, numeralMode),
              font: `800 ${summaryScoreFontSizePx}px ${FONT_MONO}`,
              color: '#064e3b',
              dir: 'ltr',
              strokeWidth: 0.24,
            });
          }
        }
      }
    }

    // 6. Draw Crisp Grid Lines (Horizontal & Vertical) in Dark Solid Black for maximum print contrast

    // 6a. Horizontal lines for the 20 body rows
    for (let r = 1; r <= totalRows; r++) {
      const y = bodyStartY + r * rowH;
      drawLine(ctx, leftX, y, rightX, y, '#000000', 1);
    }

    // 6b. Horizontal lines in Header
    drawLine(ctx, t1AvgX, tier2Y, nameX, tier2Y, '#000000', 1.5);
    drawLine(ctx, t2AvgX, tier2Y, midyearX, tier2Y, '#000000', 1.5);

    if (showMainHeadersRow) {
      drawLine(ctx, t1AvgX + t1AvgWidth, tierSubY, nameX, tierSubY, '#000000', 1.5);
      drawLine(ctx, t2AvgX + t2AvgWidth, tierSubY, midyearX, tierSubY, '#000000', 1.5);

      let h1X = nameX;
      for (const m of structure.term1.months) {
        for (const seg of getMonthHeaderSegments(m)) {
          const segW = seg.colSpan * regularColWidth;
          if (seg.name && segW > 0) {
            drawLine(ctx, h1X - segW, tier3Y, h1X, tier3Y, '#000000', 1.5);
          }
          h1X -= segW;
        }
      }
      let h2X = midyearX;
      for (const m of structure.term2.months) {
        for (const seg of getMonthHeaderSegments(m)) {
          const segW = seg.colSpan * regularColWidth;
          if (seg.name && segW > 0) {
            drawLine(ctx, h2X - segW, tier3Y, h2X, tier3Y, '#000000', 1.5);
          }
          h2X -= segW;
        }
      }
    } else {
      drawLine(ctx, t1AvgX + t1AvgWidth, tier3Y, nameX, tier3Y, '#000000', 1.5);
      drawLine(ctx, t2AvgX + t2AvgWidth, tier3Y, midyearX, tier3Y, '#000000', 1.5);
    }

    drawLine(ctx, leftX, bodyStartY, rightX, bodyStartY, '#000000', 2);

    // 6c. Vertical lines for regular items (Tier 3 or Tier 2.5 if ungrouped down to tableBottom)
    for (const col of term1ItemCols) {
      const width = col.item.isTotal ? 1.5 : 1;
      const topY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      drawLine(ctx, col.x, topY, col.x, tableBottom, '#000000', width);
      if (col.item.isTotal) {
        drawLine(ctx, col.x + col.w, topY, col.x + col.w, tableBottom, '#000000', 1.5);
      }
    }

    for (const col of term2ItemCols) {
      const width = col.item.isTotal ? 1.5 : 1;
      const topY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      drawLine(ctx, col.x, topY, col.x, tableBottom, '#000000', width);
      if (col.item.isTotal) {
        drawLine(ctx, col.x + col.w, topY, col.x + col.w, tableBottom, '#000000', 1.5);
      }
    }

    // Main Header segment dividers in Tier 2.5
    if (showMainHeadersRow) {
      let s1DivX = nameX;
      for (const m of structure.term1.months) {
        for (const seg of getMonthHeaderSegments(m)) {
          s1DivX -= seg.colSpan * regularColWidth;
          drawLine(ctx, s1DivX, tierSubY, s1DivX, tier3Y, '#000000', 1.2);
        }
      }
      let s2DivX = midyearX;
      for (const m of structure.term2.months) {
        for (const seg of getMonthHeaderSegments(m)) {
          s2DivX -= seg.colSpan * regularColWidth;
          drawLine(ctx, s2DivX, tierSubY, s2DivX, tier3Y, '#000000', 1.2);
        }
      }
    }

    // Month dividers in Tier 2
    let m1DivX = nameX;
    for (const m of structure.term1.months) {
      m1DivX -= m.items.length * regularColWidth;
      drawLine(ctx, m1DivX, tier2Y, m1DivX, tier3Y, '#000000', 1.5);
    }
    let m2DivX = midyearX;
    for (const m of structure.term2.months) {
      m2DivX -= m.items.length * regularColWidth;
      drawLine(ctx, m2DivX, tier2Y, m2DivX, tier3Y, '#000000', 1.5);
    }

    // 6d. Major Vertical Column Dividers (2px Solid Black)
    drawLine(ctx, seqX, tier1Y, seqX, tableBottom, '#000000', 1);
    drawLine(ctx, nameX, tier1Y, nameX, tableBottom, '#000000', 2);
    drawLine(ctx, t1AvgX + t1AvgWidth, tier2Y, t1AvgX + t1AvgWidth, tableBottom, '#000000', 2);
    drawLine(ctx, t1AvgX, tier1Y, t1AvgX, tableBottom, '#000000', 2);
    drawLine(ctx, midyearX, tier1Y, midyearX, tableBottom, '#000000', 2);
    drawLine(ctx, t2AvgX + t2AvgWidth, tier2Y, t2AvgX + t2AvgWidth, tableBottom, '#000000', 2);
    drawLine(ctx, t2AvgX, tier1Y, t2AvgX, tableBottom, '#000000', 2);

    // Outer Table Border Frame
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(leftX, tableTop, tableWidth, tableBottom - tableTop);
    ctx.restore();

    // 7. Official Footer Signatures at Bottom of Page
    const footerLineY = 746;
    const footerTextY = 764;
    drawLine(ctx, leftX, footerLineY, rightX, footerLineY, '#000000', 2);

    ctx.save();
    ctx.font = `700 12px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'right';
    ctx.fillText(
      rtlText('توقيع مدرس المادة: .......................................'),
      rightX,
      footerTextY
    );

    ctx.textAlign = 'center';
    ctx.fillText(
      rtlText('ختم إدارة المدرسة: .......................................'),
      centerX,
      footerTextY
    );

    ctx.textAlign = 'left';
    ctx.fillText(
      rtlText('توقيع مدير المدرسة: .......................................'),
      leftX,
      footerTextY
    );
    ctx.restore();

    return canvas;
  } finally {
    if (canvas.parentElement) {
      canvas.parentElement.removeChild(canvas);
    }
  }
}

/**
 * Renders a single A4 Portrait page (40 students per page) directly onto an HTML5 2D Canvas.
 * - variant 'term1_midyear': Student Names (1..40) + Term 1 columns + Term 1 Avg + Midyear
 * - variant 'term2_annual': Student Names (1..40) + Term 2 columns + Term 2 Avg + Annual Average
 */
function renderPortraitGradebookPageToCanvas(params: {
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>;
  pageStudents: ClassSection['students'];
  startSeq: number;
  includeScores?: boolean;
  variant: 'term1_midyear' | 'term2_annual';
  numeralMode?: NumeralMode;
}): HTMLCanvasElement {
  const {
    currentYear,
    currentGrade,
    currentSection,
    structure,
    scores,
    pageStudents,
    startSeq,
    includeScores = true,
    variant,
    numeralMode = 'western',
  } = params;

  const PORTRAIT_W = 793; // Standard A4 Portrait width at 96 DPI (210mm)
  const PORTRAIT_H = 1122; // Standard A4 Portrait height at 96 DPI (297mm)

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PORTRAIT_W * SCALE);
  canvas.height = Math.round(PORTRAIT_H * SCALE);
  canvas.setAttribute('dir', 'rtl');
  canvas.style.cssText =
    "position:fixed;left:-10000px;top:0;width:793px;height:1122px;direction:rtl;font-family:'Scheherazade New',Cairo,sans-serif;visibility:hidden;pointer-events:none;z-index:-9999;";

  document.body.appendChild(canvas);

  try {
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // 1. Page White Background
    drawRectFill(ctx, 0, 0, PORTRAIT_W, PORTRAIT_H, '#ffffff');

    const padX = 20;
    const leftX = padX; // 20
    const rightX = PORTRAIT_W - padX; // 773
    const tableWidth = rightX - leftX; // 753
    const centerX = PORTRAIT_W / 2; // 396.5

    // 2. Top Official Header (3 Fixed Borderless Columns)
    ctx.save();
    ctx.beginPath();
    ctx.rect(leftX, 10, tableWidth, 58);
    ctx.clip();

    // Right Column: Ministry, School, Teacher
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    ctx.font = `700 11.5px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.fillText(rtlText('جمهورية العراق - وزارة التربية'), rightX, 24, 235);

    ctx.font = `600 10.5px ${FONT_AR}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(
      rtlText(`مدرسة: ${currentYear.schoolName || 'التعليمية العامة'}`),
      rightX,
      41,
      235
    );
    if (currentYear.teacherName?.trim()) {
      ctx.fillText(
        rtlText(currentYear.teacherName.trim()),
        rightX,
        57,
        235
      );
    }

    // Center Column: Main Title & Academic Year
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = `800 15px ${FONT_AR}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(rtlText('سجل درجات الطلاب والسعي السنوي'), centerX, 33, 270);

    ctx.font = `700 11.5px ${FONT_AR}`;
    ctx.fillStyle = '#1e40af';
    ctx.fillText(rtlText(`العام الدراسي: ${currentYear.yearName}`), centerX, 54, 270);

    // Left Column: Subject & Grade/Section
    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    ctx.font = `700 11.5px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.fillText(rtlText(`المادة: ${currentYear.subjectName || 'عام'}`), leftX, 34, 235);

    ctx.font = `600 10.5px ${FONT_AR}`;
    ctx.fillStyle = '#334155';
    ctx.fillText(
      rtlText(`الصف: ${currentGrade.name} / الشعبة: (${currentSection.name})`),
      leftX,
      52,
      235
    );
    ctx.restore();

    // Header Bottom Divider Line
    drawLine(ctx, leftX, 68, rightX, 68, '#000000', 2);

    // 3. Variant-specific configuration
    const isTerm1 = variant === 'term1_midyear';
    const months = isTerm1 ? structure.term1.months : structure.term2.months;
    const termItems = months.flatMap((m) => m.items);
    const termName = isTerm1 ? structure.term1.name : structure.term2.name;

    const termSuperBg = isTerm1 ? '#1e40af' : '#3730a3';
    const termSuperFg = isTerm1 ? '#eff6ff' : '#eef2ff';
    const monthBg = isTerm1 ? '#1e3a8a' : '#312e81';
    const itemTotalHeaderBg = isTerm1 ? '#dbeafe' : '#e0e7ff';
    const itemTotalHeaderFg = isTerm1 ? '#172554' : '#1e1b4b';
    const itemTotalRowBg = isTerm1 ? '#eff6ff' : '#eef2ff';
    const itemTotalScoreColor = isTerm1 ? '#1e3a8a' : '#312e81';

    const termAvgLabel = isTerm1 ? 'معدل الفصل الأول' : 'معدل الفصل الثاني';
    const termAvgHeaderBg = isTerm1 ? '#1d4ed8' : '#4338ca';
    const termAvgRowBg = isTerm1 ? '#dbeafe' : '#e0e7ff';
    const termAvgScoreColor = isTerm1 ? '#172554' : '#1e1b4b';
    const termAvgKey = isTerm1 ? 'term1_avg' : 'term2_avg';

    const endLabel = isTerm1 ? 'نصف السنة' : 'معدل السعي السنوي';
    const endScoreText = isTerm1 ? structure.midyear.maxScore : undefined;
    const endHeaderBg = isTerm1 ? '#b45309' : '#065f46';
    const endHeaderFg = isTerm1 ? '#fffbeb' : '#ecfdf5';
    const endRowBg = isTerm1 ? '#fffbeb' : '#d1fae5';
    const endScoreColor = isTerm1 ? '#78350f' : '#064e3b';
    const endKey = isTerm1 ? structure.midyear.id : 'annual_avg';

    // 4. Column Widths (Right-to-Left, summing strictly to 753px)
    const seqWidth = 28;
    const nameWidth = 155;
    const availableScoreWidth = tableWidth - seqWidth - nameWidth; // 570px
    const regularCount = termItems.length;

    const targetSpecialW =
      regularCount > 0
        ? Math.max(44, Math.min(72, Math.floor(availableScoreWidth / (regularCount * 0.78 + 2))))
        : 80;
    const remainingForRegular = availableScoreWidth - targetSpecialW * 2;
    const regularColWidth =
      regularCount > 0 ? Math.max(22, Math.floor(remainingForRegular / regularCount)) : 50;

    const totalRegularUsed = regularCount * regularColWidth;
    const exactSpecialTotal = availableScoreWidth - totalRegularUsed;
    const termAvgWidth = Math.floor(exactSpecialTotal / 2);
    const endColWidth = exactSpecialTotal - termAvgWidth;

    const isDense = regularCount > 11;
    const scoreFontSizePx = isDense ? 10 : 11;
    const summaryScoreFontSizePx = scoreFontSizePx + 0.8;
    const itemHeaderFontSizePx = isDense ? 10.5 : 11.5;
    const summaryHeaderFontSizePx = isDense ? 11 : 12;

    let cursorX = rightX;

    const seqX = cursorX - seqWidth;
    cursorX = seqX;

    const nameX = cursorX - nameWidth;
    cursorX = nameX;

    const termItemCols: {
      x: number;
      w: number;
      item: (typeof termItems)[number];
      hasMainHeader: boolean;
    }[] = [];
    for (const m of months) {
      for (const it of m.items) {
        const colX = cursorX - regularColWidth;
        termItemCols.push({
          x: colX,
          w: regularColWidth,
          item: it,
          hasMainHeader: Boolean(getItemMainHeaderGroup(m, it.id)),
        });
        cursorX = colX;
      }
    }

    const termAvgX = cursorX - termAvgWidth;
    cursorX = termAvgX;

    const endColX = leftX; // Exact left boundary (20)

    const showMainHeadersRow = hasAnyMainHeaders(structure);

    // Fixed Vertical Y coordinates for 40 Student Rows on A4 Portrait
    const tableTop = 74;
    const tier1H = showMainHeadersRow ? 20 : 22;
    const tier2H = showMainHeadersRow ? 18 : 20;
    const tierSubH = showMainHeadersRow ? 18 : 0;
    const tier3H = showMainHeadersRow ? 60 : 74;
    const headerH = tier1H + tier2H + tierSubH + tier3H; // 116px

    const tier1Y = tableTop; // 74
    const tier2Y = tier1Y + tier1H; // 94 or 96
    const tierSubY = tier2Y + tier2H; // 112 or 116
    const tier3Y = tierSubY + tierSubH; // 130 or 116
    const bodyStartY = tableTop + headerH; // 190
    const rowH = 22;
    const totalRows = 40;
    const tableBottom = bodyStartY + totalRows * rowH; // 1070

    // 5. Draw Table Header Backgrounds & Labels

    // Sequence Header
    drawRectFill(ctx, seqX, tier1Y, seqWidth, headerH, '#f1f5f9');
    drawCenteredCellText(ctx, {
      x: seqX,
      y: tier1Y,
      w: seqWidth,
      h: headerH,
      text: 'ت',
      font: `700 11px ${FONT_AR}`,
      color: '#334155',
    });

    // Student Name Header
    drawRectFill(ctx, nameX, tier1Y, nameWidth, headerH, '#f1f5f9');
    drawRightAlignedCellText(ctx, {
      x: nameX,
      y: tier1Y,
      w: nameWidth,
      h: headerH,
      text: 'اسم الطالب',
      font: `700 11px ${FONT_AR}`,
      color: '#1e293b',
      paddingRight: 6,
    });

    // Term Super Header (Tier 1: spans Term items + Term Avg)
    const termSuperW = nameX - termAvgX;
    drawRectFill(ctx, termAvgX, tier1Y, termSuperW, tier1H, termSuperBg);
    drawCenteredCellText(ctx, {
      x: termAvgX,
      y: tier1Y,
      w: termSuperW,
      h: tier1H,
      text: termName,
      font: `800 11.5px ${FONT_AR}`,
      color: termSuperFg,
    });

    // Months (Tier 2)
    let monthCursorRight = nameX;
    for (const m of months) {
      const mW = m.items.length * regularColWidth;
      const mX = monthCursorRight - mW;
      if (mW > 0) {
        drawRectFill(ctx, mX, tier2Y, mW, tier2H, monthBg);
        drawCenteredCellText(ctx, {
          x: mX,
          y: tier2Y,
          w: mW,
          h: tier2H,
          text: m.name,
          font: `700 10px ${FONT_AR}`,
          color: '#ffffff',
        });
      }
      monthCursorRight = mX;
    }

    // Main Headers (Tier 2.5)
    if (showMainHeadersRow) {
      let hgCursorRight = nameX;
      const segBg = isTerm1 ? '#0f2c64' : '#1f1e59';
      for (const m of months) {
        const segs = getMonthHeaderSegments(m);
        for (const seg of segs) {
          const segW = seg.colSpan * regularColWidth;
          const segX = hgCursorRight - segW;
          if (segW > 0 && seg.name) {
            drawRectFill(ctx, segX, tierSubY, segW, tierSubH, segBg);
            drawCenteredCellText(ctx, {
              x: segX,
              y: tierSubY,
              w: segW,
              h: tierSubH,
              text: seg.name,
              font: `700 9.5px ${FONT_AR}`,
              color: '#ffffff',
            });
          }
          hgCursorRight = segX;
        }
      }
    }

    // Items (Tier 3, or Tier 2.5 + Tier 3 if ungrouped)
    for (const col of termItemCols) {
      const bg = col.item.isTotal ? itemTotalHeaderBg : '#f8fafc';
      const fg = col.item.isTotal ? itemTotalHeaderFg : '#000000';
      const itemY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      const itemH = showMainHeadersRow && !col.hasMainHeader ? tierSubH + tier3H : tier3H;
      drawRectFill(ctx, col.x, itemY, col.w, itemH, bg);
      drawVerticalHeaderCellText(ctx, {
        x: col.x,
        y: itemY,
        w: col.w,
        h: itemH,
        name: col.item.name,
        scoreText: formatNumeral(col.item.maxScore, numeralMode),
        fontSizePx: itemHeaderFontSizePx,
        isBold: true,
        color: fg,
      });
    }

    // Term Average Header (Tier 2 + Tier 2.5 + Tier 3)
    drawRectFill(ctx, termAvgX, tier2Y, termAvgWidth, tier2H + tierSubH + tier3H, termAvgHeaderBg);
    drawVerticalHeaderCellText(ctx, {
      x: termAvgX,
      y: tier2Y,
      w: termAvgWidth,
      h: tier2H + tierSubH + tier3H,
      name: termAvgLabel,
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: '#ffffff',
    });

    // End Column Header (Midyear on Page 1, Annual Average on Page 2 - Tier 1 + 2 + 3)
    drawRectFill(ctx, endColX, tier1Y, endColWidth, headerH, endHeaderBg);
    drawVerticalHeaderCellText(ctx, {
      x: endColX,
      y: tier1Y,
      w: endColWidth,
      h: headerH,
      name: endLabel,
      scoreText: endScoreText !== undefined && endScoreText !== null ? formatNumeral(endScoreText, numeralMode) : undefined,
      fontSizePx: summaryHeaderFontSizePx,
      isBold: true,
      color: endHeaderFg,
    });

    // 6. Draw 40 Student Rows (Backgrounds + Data)
    for (let r = 0; r < totalRows; r++) {
      const rowY = bodyStartY + r * rowH;
      const st = pageStudents[r];
      const isEven = r % 2 === 0;
      const baseRowBg = isEven ? '#ffffff' : '#f8fafc';

      // Fill base row background
      drawRectFill(ctx, leftX, rowY, tableWidth, rowH, baseRowBg);

      // Fill special column backgrounds
      for (const col of termItemCols) {
        if (col.item.isTotal) {
          drawRectFill(ctx, col.x, rowY, col.w, rowH, itemTotalRowBg);
        }
      }
      drawRectFill(ctx, termAvgX, rowY, termAvgWidth, rowH, termAvgRowBg);
      drawRectFill(ctx, endColX, rowY, endColWidth, rowH, endRowBg);

      // Sequence Number (1..40, etc.)
      drawCenteredCellText(ctx, {
        x: seqX,
        y: rowY,
        w: seqWidth,
        h: rowH,
        text: formatNumeral(startSeq + r + 1, numeralMode),
        font: `${st ? '700' : '500'} 10.5px ${FONT_MONO}`,
        color: st ? '#1e293b' : '#64748b',
        dir: 'ltr',
        strokeWidth: st ? 0.1 : 0,
      });

      if (st) {
        // Student Name (regular weight 400 with 20% darkening and 3% reduced size to fit cleanly inside cell)
        drawRightAlignedCellText(ctx, {
          x: nameX,
          y: rowY,
          w: nameWidth,
          h: rowH,
          text: st.name,
          font: `400 11.6px ${FONT_AR}`,
          color: '#1e293b',
          paddingRight: 5,
          strokeWidth: 0.07,
        });

        if (includeScores) {
          const rawMap = scores[st.id] || {};
          const rowCalculated = calculateStudentRowScores(rawMap, structure);

          // Term Item Scores
          for (const col of termItemCols) {
            const val = rowCalculated[col.item.id];
            if (val !== undefined && val !== null) {
              const isAbsent = val === 'غ';
              drawCenteredCellText(ctx, {
                x: col.x,
                y: rowY,
                w: col.w,
                h: rowH,
                text: isAbsent ? 'غ' : formatNumeral(val, numeralMode),
                font: `${col.item.isTotal || isAbsent ? '700' : '600'} ${scoreFontSizePx}px ${isAbsent ? FONT_AR : FONT_MONO}`,
                color: isAbsent ? '#b45309' : col.item.isTotal ? itemTotalScoreColor : '#000000',
                dir: isAbsent ? 'rtl' : 'ltr',
                strokeWidth: col.item.isTotal ? 0.2 : 0.12,
              });
            }
          }

          // Term Average
          const termAvgVal = rowCalculated[termAvgKey];
          if (termAvgVal !== undefined && termAvgVal !== null) {
            drawCenteredCellText(ctx, {
              x: termAvgX,
              y: rowY,
              w: termAvgWidth,
              h: rowH,
              text: formatNumeral(termAvgVal, numeralMode),
              font: `700 ${summaryScoreFontSizePx}px ${FONT_MONO}`,
              color: termAvgScoreColor,
              dir: 'ltr',
              strokeWidth: 0.22,
            });
          }

          // End Column Score (Midyear or Annual Average)
          const endVal = rowCalculated[endKey];
          if (endVal !== undefined && endVal !== null) {
            const isEndAbsent = endVal === 'غ';
            drawCenteredCellText(ctx, {
              x: endColX,
              y: rowY,
              w: endColWidth,
              h: rowH,
              text: isEndAbsent ? 'غ' : formatNumeral(endVal, numeralMode),
              font: `${isTerm1 ? '700' : '800'} ${summaryScoreFontSizePx}px ${isEndAbsent ? FONT_AR : FONT_MONO}`,
              color: isEndAbsent ? '#b45309' : endScoreColor,
              dir: isEndAbsent ? 'rtl' : 'ltr',
              strokeWidth: isTerm1 ? 0.22 : 0.24,
            });
          }
        }
      }
    }

    // 7. Draw Crisp Grid Lines (Horizontal & Vertical) in Dark Solid Black

    // Horizontal lines for the 40 body rows
    for (let r = 1; r <= totalRows; r++) {
      const y = bodyStartY + r * rowH;
      drawLine(ctx, leftX, y, rightX, y, '#000000', 1);
    }

    // Horizontal lines in Header
    drawLine(ctx, termAvgX, tier2Y, nameX, tier2Y, '#000000', 1.5);
    if (showMainHeadersRow) {
      drawLine(ctx, termAvgX + termAvgWidth, tierSubY, nameX, tierSubY, '#000000', 1.5);
      let hX = nameX;
      for (const m of months) {
        for (const seg of getMonthHeaderSegments(m)) {
          const segW = seg.colSpan * regularColWidth;
          if (seg.name && segW > 0) {
            drawLine(ctx, hX - segW, tier3Y, hX, tier3Y, '#000000', 1.5);
          }
          hX -= segW;
        }
      }
    } else {
      drawLine(ctx, termAvgX + termAvgWidth, tier3Y, nameX, tier3Y, '#000000', 1.5);
    }
    drawLine(ctx, leftX, bodyStartY, rightX, bodyStartY, '#000000', 2);

    // Vertical lines for regular items (Tier 3 or Tier 2.5 if ungrouped down to tableBottom)
    for (const col of termItemCols) {
      const width = col.item.isTotal ? 1.5 : 1;
      const topY = showMainHeadersRow && !col.hasMainHeader ? tierSubY : tier3Y;
      drawLine(ctx, col.x, topY, col.x, tableBottom, '#000000', width);
      if (col.item.isTotal) {
        drawLine(ctx, col.x + col.w, topY, col.x + col.w, tableBottom, '#000000', 1.5);
      }
    }

    // Main Header segment dividers in Tier 2.5
    if (showMainHeadersRow) {
      let sDivX = nameX;
      for (const m of months) {
        for (const seg of getMonthHeaderSegments(m)) {
          sDivX -= seg.colSpan * regularColWidth;
          drawLine(ctx, sDivX, tierSubY, sDivX, tier3Y, '#000000', 1.2);
        }
      }
    }

    // Month dividers in Tier 2
    let mDivX = nameX;
    for (const m of months) {
      mDivX -= m.items.length * regularColWidth;
      drawLine(ctx, mDivX, tier2Y, mDivX, tier3Y, '#000000', 1.5);
    }

    // Major Vertical Column Dividers
    drawLine(ctx, seqX, tier1Y, seqX, tableBottom, '#000000', 1);
    drawLine(ctx, nameX, tier1Y, nameX, tableBottom, '#000000', 2);
    drawLine(ctx, termAvgX + termAvgWidth, tier2Y, termAvgX + termAvgWidth, tableBottom, '#000000', 2);
    drawLine(ctx, termAvgX, tier1Y, termAvgX, tableBottom, '#000000', 2);

    // Outer Table Border Frame
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(leftX, tableTop, tableWidth, tableBottom - tableTop);
    ctx.restore();

    // 8. Official Footer Signatures at Bottom of Page
    const footerLineY = 1082;
    const footerTextY = 1100;
    drawLine(ctx, leftX, footerLineY, rightX, footerLineY, '#000000', 2);

    ctx.save();
    ctx.font = `700 11.5px ${FONT_AR}`;
    ctx.fillStyle = '#1e293b';
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'right';
    ctx.fillText(
      rtlText('توقيع مدرس المادة: ......................'),
      rightX,
      footerTextY
    );

    ctx.textAlign = 'center';
    ctx.fillText(
      rtlText('ختم إدارة المدرسة: ......................'),
      centerX,
      footerTextY
    );

    ctx.textAlign = 'left';
    ctx.fillText(
      rtlText('توقيع مدير المدرسة: ......................'),
      leftX,
      footerTextY
    );
    ctx.restore();

    return canvas;
  } finally {
    if (canvas.parentElement) {
      canvas.parentElement.removeChild(canvas);
    }
  }
}

/**
 * Exports the gradebook into a single A4 PDF (Landscape or Portrait) using direct Canvas 2D rendering.
 * Guarantees identical, pixel-accurate output on all mobile phones, tablets, and desktops.
 */
export async function exportGradebookToPdf({
  currentYear,
  currentGrade,
  currentSection,
  structure,
  scores,
  fileName,
  includeScores = true,
  orientation = 'landscape',
  onStart,
  onProgress,
  onComplete,
  onError,
  numeralMode = 'western',
}: ExportPdfOptions): Promise<void> {
  try {
    if (onStart) onStart();

    // Ensure Arabic, English (Blacker Shield / Fraunces), and numeric fonts (Valuta Solid / Cinzel) are loaded before drawing onto canvas
    if (document.fonts) {
      await Promise.allSettled([
        document.fonts.load("400 14px 'Scheherazade New'"),
        document.fonts.load("700 14px 'Scheherazade New'"),
        document.fonts.load("600 14px 'Blacker Shield'"),
        document.fonts.load("700 14px 'Blacker Shield'"),
        document.fonts.load("400 14px 'Fraunces'"),
        document.fonts.load("600 14px 'Fraunces'"),
        document.fonts.load("700 14px 'Fraunces'"),
        document.fonts.load("600 14px 'Valuta Solid'"),
        document.fonts.load("700 14px 'Valuta Solid'"),
        document.fonts.load("500 14px 'Cinzel'"),
        document.fonts.load("600 14px 'Cinzel'"),
        document.fonts.load("700 14px 'Cinzel'"),
        document.fonts.load("800 14px 'Cinzel'"),
      ]);
      if (document.fonts.ready) {
        await document.fonts.ready;
      }
    }

    const students = currentSection.students || [];

    if (orientation === 'portrait') {
      const STUDENTS_PER_PORTRAIT_PAGE = 40;
      const batches: (typeof students)[] = [];

      if (students.length === 0) {
        batches.push([]);
      } else {
        for (let i = 0; i < students.length; i += STUDENTS_PER_PORTRAIT_PAGE) {
          batches.push(students.slice(i, i + STUDENTS_PER_PORTRAIT_PAGE));
        }
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const totalPages = batches.length * 2;
      let pageCounter = 0;

      for (let b = 0; b < batches.length; b++) {
        const batchStudents = batches[b];
        const startSeq = b * STUDENTS_PER_PORTRAIT_PAGE;

        // Page 1: Student names (1..40) + Term 1 + Midyear
        pageCounter += 1;
        if (onProgress) onProgress(pageCounter, totalPages);
        await new Promise((resolve) => setTimeout(resolve, 10));

        const canvasPage1 = renderPortraitGradebookPageToCanvas({
          currentYear,
          currentGrade,
          currentSection,
          structure,
          scores,
          pageStudents: batchStudents,
          startSeq,
          includeScores,
          variant: 'term1_midyear',
          numeralMode,
        });

        const imgData1 = canvasPage1.toDataURL('image/jpeg', 0.96);
        if (pageCounter > 1) {
          pdf.addPage('a4', 'portrait');
        }
        pdf.addImage(imgData1, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');

        // Page 2: Student names (1..40) + Term 2 + Annual Average
        pageCounter += 1;
        if (onProgress) onProgress(pageCounter, totalPages);
        await new Promise((resolve) => setTimeout(resolve, 10));

        const canvasPage2 = renderPortraitGradebookPageToCanvas({
          currentYear,
          currentGrade,
          currentSection,
          structure,
          scores,
          pageStudents: batchStudents,
          startSeq,
          includeScores,
          variant: 'term2_annual',
          numeralMode,
        });

        const imgData2 = canvasPage2.toDataURL('image/jpeg', 0.96);
        pdf.addPage('a4', 'portrait');
        pdf.addImage(imgData2, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }

      pdf.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
      if (onComplete) onComplete();
      return;
    }

    // Default Landscape A4 (20 students per page)
    const STUDENTS_PER_PAGE = 20;
    const pages: typeof students[] = [];

    if (students.length === 0) {
      pages.push([]);
    } else {
      for (let i = 0; i < students.length; i += STUDENTS_PER_PAGE) {
        pages.push(students.slice(i, i + STUDENTS_PER_PAGE));
      }
    }

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const totalPages = pages.length;

    for (let i = 0; i < totalPages; i++) {
      if (onProgress) onProgress(i + 1, totalPages);

      // Yield briefly so UI progress text can repaint smoothly
      await new Promise((resolve) => setTimeout(resolve, 10));

      const canvas = renderGradebookPageToCanvas({
        currentYear,
        currentGrade,
        currentSection,
        structure,
        scores,
        pageStudents: pages[i],
        startSeq: i * STUDENTS_PER_PAGE,
        includeScores,
        numeralMode,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.96);

      if (i > 0) {
        pdf.addPage('a4', 'landscape');
      }

      pdf.addImage(imgData, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
    }

    pdf.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);

    if (onComplete) onComplete();
  } catch (err) {
    console.error('PDF export error:', err);
    if (onError) onError(err);
  }
}
