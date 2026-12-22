import ExcelJS from 'exceljs';
import { AcademicYear, GradeLevel, ClassSection, GradebookStructure } from '../types';
import { calculateStudentRowScores, hasAnyMainHeaders, getMonthHeaderSegments } from './calculations';

export interface ExportExcelOptions {
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, Record<string, number | null>>;
  fileName?: string;
  onStart?: () => void;
  onComplete?: () => void;
  onError?: (err: any) => void;
}

// ARGB colors matching the app's palette
const COLORS = {
  headerBg: 'FFF1F5F9',
  titleText: 'FF0F172A',
  yearText: 'FF1E40AF',
  infoText: 'FF334155',
  
  // Term 1 (Blue)
  t1SuperBg: 'FF1E40AF',
  t1MonthBg: 'FF1E3A8A',
  t1TotalHeaderBg: 'FFDBEAFE',
  t1TotalHeaderText: 'FF172554',
  t1TotalCellBg: 'FFEFF6FF',
  t1AvgHeaderBg: 'FF1D4ED8',
  t1AvgCellBg: 'FFDBEAFE',
  t1AvgCellText: 'FF172554',

  // Midyear (Amber / Brown)
  midyearHeaderBg: 'FFB45309',
  midyearHeaderText: 'FFFFFBEB',
  midyearCellBg: 'FFFFFFBEB',
  midyearCellText: 'FF78350F',

  // Term 2 (Indigo)
  t2SuperBg: 'FF3730A3',
  t2MonthBg: 'FF312E81',
  t2TotalHeaderBg: 'FFE0E7FF',
  t2TotalHeaderText: 'FF1E1B4B',
  t2TotalCellBg: 'FFEEF2FF',
  t2AvgHeaderBg: 'FF4338CA',
  t2AvgCellBg: 'FFE0E7FF',
  t2AvgCellText: 'FF1E1B4B',

  // Annual Average (Emerald)
  annualHeaderBg: 'FF065F46',
  annualHeaderText: 'FFECFDF5',
  annualCellBg: 'FFD1FAE5',
  annualCellText: 'FF064E3B',

  // Neutrals & Grid
  white: 'FFFFFFFF',
  lightGray: 'FFF8FAFC',
  darkText: 'FF0F172A',
  subText: 'FF475569',
  gridBorder: 'FFCBD5E1',
  sectionBorder: 'FF334155',
  borderDark: 'FF1E293B',
};

// Helper to set styling on a rectangular merged cell range
function styleRange(
  worksheet: ExcelJS.Worksheet,
  top: number,
  left: number,
  bottom: number,
  right: number,
  style: {
    fill?: ExcelJS.Fill;
    font?: Partial<ExcelJS.Font>;
    alignment?: Partial<ExcelJS.Alignment>;
    border?: Partial<ExcelJS.Borders>;
  }
) {
  for (let r = top; r <= bottom; r++) {
    const row = worksheet.getRow(r);
    for (let c = left; c <= right; c++) {
      const cell = row.getCell(c);
      if (style.fill) cell.fill = style.fill;
      if (style.font) cell.font = { ...cell.font, ...style.font };
      if (style.alignment) cell.alignment = { ...cell.alignment, ...style.alignment };
      if (style.border) cell.border = { ...cell.border, ...style.border };
    }
  }
}

/**
 * Directly exports the gradebook into an Excel (.xlsx) file matching the app's design,
 * configured for A4 Landscape printing with Right-To-Left (RTL) Arabic layout.
 */
export async function exportGradebookToExcel({
  currentYear,
  currentGrade,
  currentSection,
  structure,
  scores,
  fileName,
  onStart,
  onComplete,
  onError,
}: ExportExcelOptions): Promise<void> {
  try {
    if (onStart) onStart();

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'نظام سجل درجات المدرس';
    workbook.lastModifiedBy = currentYear.teacherName || 'الأستاذ';
    workbook.created = new Date();

    const sheetName = `شعبة ${currentSection.name}`.substring(0, 31);
    const worksheet = workbook.addWorksheet(sheetName, {
      views: [{ rightToLeft: true }],
      pageSetup: {
        orientation: 'landscape',
        paperSize: 9, // A4
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: {
          left: 0.3,
          right: 0.3,
          top: 0.4,
          bottom: 0.4,
          header: 0.2,
          footer: 0.2,
        },
      },
    });

    // Flatten items
    const term1Items = structure.term1.months.flatMap((m) => m.items);
    const term2Items = structure.term2.months.flatMap((m) => m.items);
    const term1Count = term1Items.length;
    const term2Count = term2Items.length;

    // Column mapping (1-based)
    const colSeq = 1;
    const colName = 2;
    const colT1Start = 3;
    const colT1End = 2 + term1Count;
    const colT1Avg = 3 + term1Count;
    const colMidyear = 4 + term1Count;
    const colT2Start = 5 + term1Count;
    const colT2End = 4 + term1Count + term2Count;
    const colT2Avg = 5 + term1Count + term2Count;
    const colAnnualAvg = 6 + term1Count + term2Count;
    const totalCols = colAnnualAvg;

    // Set Column Widths
    worksheet.getColumn(colSeq).width = 5;
    worksheet.getColumn(colName).width = 26;

    let cIdx = colT1Start;
    term1Items.forEach((it) => {
      worksheet.getColumn(cIdx).width = it.isTotal ? 11 : 9.5;
      cIdx++;
    });
    worksheet.getColumn(colT1Avg).width = 13;
    worksheet.getColumn(colMidyear).width = 13;

    cIdx = colT2Start;
    term2Items.forEach((it) => {
      worksheet.getColumn(cIdx).width = it.isTotal ? 11 : 9.5;
      cIdx++;
    });
    worksheet.getColumn(colT2Avg).width = 13;
    worksheet.getColumn(colAnnualAvg).width = 15;

    // Standard cell border definitions
    const thinBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: COLORS.gridBorder } },
      left: { style: 'thin', color: { argb: COLORS.gridBorder } },
      bottom: { style: 'thin', color: { argb: COLORS.gridBorder } },
      right: { style: 'thin', color: { argb: COLORS.gridBorder } },
    };

    const sectionBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'medium', color: { argb: COLORS.sectionBorder } },
      left: { style: 'medium', color: { argb: COLORS.sectionBorder } },
      bottom: { style: 'medium', color: { argb: COLORS.sectionBorder } },
      right: { style: 'medium', color: { argb: COLORS.sectionBorder } },
    };

    // ----------------------------------------------------
    // Row 1: Main Title
    // ----------------------------------------------------
    const row1 = worksheet.getRow(1);
    row1.height = 28;
    worksheet.mergeCells(1, 1, 1, totalCols);
    row1.getCell(1).value = 'سجل درجات الطلاب والسعي السنوي';
    styleRange(worksheet, 1, 1, 1, totalCols, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } },
      font: { name: 'Arial', size: 15, bold: true, color: { argb: COLORS.titleText } },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: {
        top: { style: 'medium', color: { argb: COLORS.borderDark } },
        bottom: { style: 'thin', color: { argb: COLORS.gridBorder } },
      },
    });

    // ----------------------------------------------------
    // Row 2: Academic Year
    // ----------------------------------------------------
    const row2 = worksheet.getRow(2);
    row2.height = 20;
    worksheet.mergeCells(2, 1, 2, totalCols);
    row2.getCell(1).value = `العام الدراسي: ${currentYear.yearName}`;
    styleRange(worksheet, 2, 1, 2, totalCols, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } },
      font: { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.yearText } },
      alignment: { horizontal: 'center', vertical: 'middle' },
    });

    // ----------------------------------------------------
    // Row 3: School Info, Teacher, Subject, Class
    // ----------------------------------------------------
    const row3 = worksheet.getRow(3);
    row3.height = 22;

    // Right: Ministry & School
    const rightSpanEnd = Math.max(2, Math.floor(totalCols * 0.35));
    worksheet.mergeCells(3, 1, 3, rightSpanEnd);
    const teacherPart = currentYear.teacherName?.trim() ? ` | ${currentYear.teacherName.trim()}` : '';
    row3.getCell(1).value = `وزارة التربية | مدرسة: ${currentYear.schoolName || 'التعليمية العامة'}${teacherPart}`;
    styleRange(worksheet, 3, 1, 3, rightSpanEnd, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.lightGray } },
      font: { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.infoText } },
      alignment: { horizontal: 'right', vertical: 'middle' },
      border: { bottom: { style: 'medium', color: { argb: COLORS.borderDark } } },
    });

    // Left: Subject & Section
    worksheet.mergeCells(3, rightSpanEnd + 1, 3, totalCols);
    row3.getCell(rightSpanEnd + 1).value = `المادة: ${currentYear.subjectName || 'عام'} | الصف: ${currentGrade.name} | الشعبة: (${currentSection.name})`;
    styleRange(worksheet, 3, rightSpanEnd + 1, 3, totalCols, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.lightGray } },
      font: { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.infoText } },
      alignment: { horizontal: 'left', vertical: 'middle' },
      border: { bottom: { style: 'medium', color: { argb: COLORS.borderDark } } },
    });

    // ----------------------------------------------------
    // Row 4: Blank spacer
    // ----------------------------------------------------
    worksheet.getRow(4).height = 6;

    // ----------------------------------------------------
    // Table Headers: Rows 5, 6, (7 if Main Headers), and Items Row
    // ----------------------------------------------------
    const showMainHeadersRow = hasAnyMainHeaders(structure);
    const itemsRowIdx = showMainHeadersRow ? 8 : 7;
    const dataStartRowIdx = itemsRowIdx + 1;

    worksheet.getRow(5).height = 24;
    worksheet.getRow(6).height = 22;
    if (showMainHeadersRow) {
      worksheet.getRow(7).height = 20;
    }
    worksheet.getRow(itemsRowIdx).height = 26;

    // 1. Sequence (ت) - Rows 5 to itemsRowIdx
    worksheet.mergeCells(5, colSeq, itemsRowIdx, colSeq);
    worksheet.getRow(5).getCell(colSeq).value = 'ت';
    styleRange(worksheet, 5, colSeq, itemsRowIdx, colSeq, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } },
      font: { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.infoText } },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: sectionBorder,
    });

    // 2. Student Name (اسم الطالب) - Rows 5 to itemsRowIdx
    worksheet.mergeCells(5, colName, itemsRowIdx, colName);
    worksheet.getRow(5).getCell(colName).value = 'اسم الطالب';
    styleRange(worksheet, 5, colName, itemsRowIdx, colName, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } },
      font: { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.darkText } },
      alignment: { horizontal: 'right', vertical: 'middle' },
      border: sectionBorder,
    });

    // 3. Term 1 Super Header (الفصل الأول) - Row 5
    worksheet.mergeCells(5, colT1Start, 5, colT1Avg);
    worksheet.getRow(5).getCell(colT1Start).value = structure.term1.name;
    styleRange(worksheet, 5, colT1Start, 5, colT1Avg, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t1SuperBg } },
      font: { name: 'Arial', size: 12, bold: true, color: { argb: 'FFFFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: sectionBorder,
    });

    // 4. Midyear Header (نصف السنة) - Rows 5 to itemsRowIdx
    worksheet.mergeCells(5, colMidyear, itemsRowIdx, colMidyear);
    worksheet.getRow(5).getCell(colMidyear).value = `نصف السنة\n(${structure.midyear.maxScore})`;
    styleRange(worksheet, 5, colMidyear, itemsRowIdx, colMidyear, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.midyearHeaderBg } },
      font: { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.midyearHeaderText } },
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      border: sectionBorder,
    });

    // 5. Term 2 Super Header (الفصل الثاني) - Row 5
    worksheet.mergeCells(5, colT2Start, 5, colT2Avg);
    worksheet.getRow(5).getCell(colT2Start).value = structure.term2.name;
    styleRange(worksheet, 5, colT2Start, 5, colT2Avg, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t2SuperBg } },
      font: { name: 'Arial', size: 12, bold: true, color: { argb: 'FFFFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: sectionBorder,
    });

    // 6. Annual Average Super Header (معدل السعي السنوي) - Rows 5 to itemsRowIdx
    worksheet.mergeCells(5, colAnnualAvg, itemsRowIdx, colAnnualAvg);
    worksheet.getRow(5).getCell(colAnnualAvg).value = 'معدل السعي\nالسنوي';
    styleRange(worksheet, 5, colAnnualAvg, itemsRowIdx, colAnnualAvg, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.annualHeaderBg } },
      font: { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.annualHeaderText } },
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      border: sectionBorder,
    });

    // ----------------------------------------------------
    // Row 6: Tier 2 (Months & Term Averages)
    // ----------------------------------------------------
    // Term 1 Months
    let currentT1Col = colT1Start;
    structure.term1.months.forEach((m) => {
      const startCol = currentT1Col;
      const endCol = currentT1Col + m.items.length - 1;
      worksheet.mergeCells(6, startCol, 6, endCol);
      worksheet.getRow(6).getCell(startCol).value = m.name;
      styleRange(worksheet, 6, startCol, 6, endCol, {
        fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t1MonthBg } },
        font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'middle' },
        border: thinBorder,
      });
      currentT1Col = endCol + 1;
    });

    // Term 1 Average Header (معدل الفصل الأول) - Rows 6 to itemsRowIdx
    worksheet.mergeCells(6, colT1Avg, itemsRowIdx, colT1Avg);
    worksheet.getRow(6).getCell(colT1Avg).value = 'معدل\nالفصل الأول';
    styleRange(worksheet, 6, colT1Avg, itemsRowIdx, colT1Avg, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t1AvgHeaderBg } },
      font: { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      border: sectionBorder,
    });

    // Term 2 Months
    let currentT2Col = colT2Start;
    structure.term2.months.forEach((m) => {
      const startCol = currentT2Col;
      const endCol = currentT2Col + m.items.length - 1;
      worksheet.mergeCells(6, startCol, 6, endCol);
      worksheet.getRow(6).getCell(startCol).value = m.name;
      styleRange(worksheet, 6, startCol, 6, endCol, {
        fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t2MonthBg } },
        font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'middle' },
        border: thinBorder,
      });
      currentT2Col = endCol + 1;
    });

    // Term 2 Average Header (معدل الفصل الثاني) - Rows 6 to itemsRowIdx
    worksheet.mergeCells(6, colT2Avg, itemsRowIdx, colT2Avg);
    worksheet.getRow(6).getCell(colT2Avg).value = 'معدل\nالفصل الثاني';
    styleRange(worksheet, 6, colT2Avg, itemsRowIdx, colT2Avg, {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t2AvgHeaderBg } },
      font: { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      border: sectionBorder,
    });

    // ----------------------------------------------------
    // Row 7 & Row 8: Tier 2.5 (Horizontal Main Headers) + Tier 3 (Exam Categories & Max Scores)
    // ----------------------------------------------------
    if (showMainHeadersRow) {
      let hgT1Col = colT1Start;
      structure.term1.months.forEach((m) => {
        getMonthHeaderSegments(m).forEach((seg) => {
          const startCol = hgT1Col;
          const endCol = hgT1Col + seg.colSpan - 1;
          if (seg.name) {
            if (seg.colSpan > 1) {
              worksheet.mergeCells(7, startCol, 7, endCol);
            }
            worksheet.getRow(7).getCell(startCol).value = seg.name;
            styleRange(worksheet, 7, startCol, 7, endCol, {
              fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2C64' } },
              font: { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } },
              alignment: { horizontal: 'center', vertical: 'middle' },
              border: thinBorder,
            });
            seg.items.forEach((it, idx) => {
              const colIdx = startCol + idx;
              const cell = worksheet.getRow(itemsRowIdx).getCell(colIdx);
              cell.value = `${it.name}\n(${it.maxScore})`;
              styleRange(worksheet, itemsRowIdx, colIdx, itemsRowIdx, colIdx, {
                fill: {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: it.isTotal ? COLORS.t1TotalHeaderBg : COLORS.lightGray },
                },
                font: {
                  name: 'Arial',
                  size: 8.5,
                  bold: it.isTotal,
                  color: { argb: it.isTotal ? COLORS.t1TotalHeaderText : COLORS.darkText },
                },
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
                border: thinBorder,
              });
            });
          } else {
            seg.items.forEach((it, idx) => {
              const colIdx = startCol + idx;
              worksheet.mergeCells(7, colIdx, itemsRowIdx, colIdx);
              worksheet.getRow(7).getCell(colIdx).value = `${it.name}\n(${it.maxScore})`;
              styleRange(worksheet, 7, colIdx, itemsRowIdx, colIdx, {
                fill: {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: it.isTotal ? COLORS.t1TotalHeaderBg : COLORS.lightGray },
                },
                font: {
                  name: 'Arial',
                  size: 8.5,
                  bold: it.isTotal,
                  color: { argb: it.isTotal ? COLORS.t1TotalHeaderText : COLORS.darkText },
                },
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
                border: thinBorder,
              });
            });
          }
          hgT1Col = endCol + 1;
        });
      });

      let hgT2Col = colT2Start;
      structure.term2.months.forEach((m) => {
        getMonthHeaderSegments(m).forEach((seg) => {
          const startCol = hgT2Col;
          const endCol = hgT2Col + seg.colSpan - 1;
          if (seg.name) {
            if (seg.colSpan > 1) {
              worksheet.mergeCells(7, startCol, 7, endCol);
            }
            worksheet.getRow(7).getCell(startCol).value = seg.name;
            styleRange(worksheet, 7, startCol, 7, endCol, {
              fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F1E59' } },
              font: { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } },
              alignment: { horizontal: 'center', vertical: 'middle' },
              border: thinBorder,
            });
            seg.items.forEach((it, idx) => {
              const colIdx = startCol + idx;
              const cell = worksheet.getRow(itemsRowIdx).getCell(colIdx);
              cell.value = `${it.name}\n(${it.maxScore})`;
              styleRange(worksheet, itemsRowIdx, colIdx, itemsRowIdx, colIdx, {
                fill: {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: it.isTotal ? COLORS.t2TotalHeaderBg : COLORS.lightGray },
                },
                font: {
                  name: 'Arial',
                  size: 8.5,
                  bold: it.isTotal,
                  color: { argb: it.isTotal ? COLORS.t2TotalHeaderText : COLORS.darkText },
                },
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
                border: thinBorder,
              });
            });
          } else {
            seg.items.forEach((it, idx) => {
              const colIdx = startCol + idx;
              worksheet.mergeCells(7, colIdx, itemsRowIdx, colIdx);
              worksheet.getRow(7).getCell(colIdx).value = `${it.name}\n(${it.maxScore})`;
              styleRange(worksheet, 7, colIdx, itemsRowIdx, colIdx, {
                fill: {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: it.isTotal ? COLORS.t2TotalHeaderBg : COLORS.lightGray },
                },
                font: {
                  name: 'Arial',
                  size: 8.5,
                  bold: it.isTotal,
                  color: { argb: it.isTotal ? COLORS.t2TotalHeaderText : COLORS.darkText },
                },
                alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
                border: thinBorder,
              });
            });
          }
          hgT2Col = endCol + 1;
        });
      });
    } else {
      // Term 1 Items
      let itemColT1 = colT1Start;
      term1Items.forEach((it) => {
        const cell = worksheet.getRow(itemsRowIdx).getCell(itemColT1);
        cell.value = `${it.name}\n(${it.maxScore})`;
        styleRange(worksheet, itemsRowIdx, itemColT1, itemsRowIdx, itemColT1, {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: it.isTotal ? COLORS.t1TotalHeaderBg : COLORS.lightGray },
          },
          font: {
            name: 'Arial',
            size: 8.5,
            bold: it.isTotal,
            color: { argb: it.isTotal ? COLORS.t1TotalHeaderText : COLORS.darkText },
          },
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
          border: thinBorder,
        });
        itemColT1++;
      });

      // Term 2 Items
      let itemColT2 = colT2Start;
      term2Items.forEach((it) => {
        const cell = worksheet.getRow(itemsRowIdx).getCell(itemColT2);
        cell.value = `${it.name}\n(${it.maxScore})`;
        styleRange(worksheet, itemsRowIdx, itemColT2, itemsRowIdx, itemColT2, {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: it.isTotal ? COLORS.t2TotalHeaderBg : COLORS.lightGray },
          },
          font: {
            name: 'Arial',
            size: 8.5,
            bold: it.isTotal,
            color: { argb: it.isTotal ? COLORS.t2TotalHeaderText : COLORS.darkText },
          },
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
          border: thinBorder,
        });
        itemColT2++;
      });
    }

    // ----------------------------------------------------
    // Data Rows: Students (starting at dataStartRowIdx)
    // ----------------------------------------------------
    const students = currentSection.students || [];
    let currentRowIdx = dataStartRowIdx;

    students.forEach((student, sIdx) => {
      const studentRow = worksheet.getRow(currentRowIdx);
      studentRow.height = 21;

      const isEven = sIdx % 2 === 0;
      const rowBg = isEven ? COLORS.white : COLORS.lightGray;

      const rawMap = scores[student.id] || {};
      const rowCalculated = calculateStudentRowScores(rawMap, structure);

      // 1. Seq
      const seqCell = studentRow.getCell(colSeq);
      seqCell.value = sIdx + 1;
      seqCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      seqCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: COLORS.subText } };
      seqCell.alignment = { horizontal: 'center', vertical: 'middle' };
      seqCell.border = thinBorder;

      // 2. Student Name
      const nameCell = studentRow.getCell(colName);
      nameCell.value = student.name;
      nameCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      nameCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
      nameCell.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
      nameCell.border = thinBorder;

      // 3. Term 1 Items
      let colP = colT1Start;
      term1Items.forEach((it) => {
        const cell = studentRow.getCell(colP);
        const val = rowCalculated[it.id];
        cell.value = val !== undefined && val !== null ? val : '-';
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: it.isTotal ? COLORS.t1TotalCellBg : rowBg },
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: it.isTotal,
          color: { argb: it.isTotal ? COLORS.t1SuperBg : COLORS.darkText },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
        colP++;
      });

      // 4. Term 1 Average
      const t1AvgCell = studentRow.getCell(colT1Avg);
      const t1AvgVal = rowCalculated['term1_avg'];
      t1AvgCell.value = t1AvgVal !== undefined && t1AvgVal !== null ? t1AvgVal : '-';
      t1AvgCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t1AvgCellBg } };
      t1AvgCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.t1AvgCellText } };
      t1AvgCell.alignment = { horizontal: 'center', vertical: 'middle' };
      t1AvgCell.border = sectionBorder;

      // 5. Midyear
      const midCell = studentRow.getCell(colMidyear);
      const midVal = rowCalculated[structure.midyear.id];
      midCell.value = midVal !== undefined && midVal !== null ? midVal : '-';
      midCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.midyearCellBg } };
      midCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.midyearCellText } };
      midCell.alignment = { horizontal: 'center', vertical: 'middle' };
      midCell.border = sectionBorder;

      // 6. Term 2 Items
      colP = colT2Start;
      term2Items.forEach((it) => {
        const cell = studentRow.getCell(colP);
        const val = rowCalculated[it.id];
        cell.value = val !== undefined && val !== null ? val : '-';
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: it.isTotal ? COLORS.t2TotalCellBg : rowBg },
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: it.isTotal,
          color: { argb: it.isTotal ? COLORS.t2MonthBg : COLORS.darkText },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
        colP++;
      });

      // 7. Term 2 Average
      const t2AvgCell = studentRow.getCell(colT2Avg);
      const t2AvgVal = rowCalculated['term2_avg'];
      t2AvgCell.value = t2AvgVal !== undefined && t2AvgVal !== null ? t2AvgVal : '-';
      t2AvgCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.t2AvgCellBg } };
      t2AvgCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.t2AvgCellText } };
      t2AvgCell.alignment = { horizontal: 'center', vertical: 'middle' };
      t2AvgCell.border = sectionBorder;

      // 8. Annual Average
      const annualCell = studentRow.getCell(colAnnualAvg);
      const annualVal = rowCalculated['annual_avg'];
      annualCell.value = annualVal !== undefined && annualVal !== null ? annualVal : '-';
      annualCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.annualCellBg } };
      annualCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.annualCellText } };
      annualCell.alignment = { horizontal: 'center', vertical: 'middle' };
      annualCell.border = sectionBorder;

      currentRowIdx++;
    });

    // Fill at least a couple of empty rows if list is short to maintain standard look
    const minRows = 15;
    if (students.length < minRows) {
      const emptyCount = minRows - students.length;
      for (let eIdx = 0; eIdx < emptyCount; eIdx++) {
        const emptyRow = worksheet.getRow(currentRowIdx);
        emptyRow.height = 21;
        const rowBg = (students.length + eIdx) % 2 === 0 ? COLORS.white : COLORS.lightGray;

        for (let c = 1; c <= totalCols; c++) {
          const cell = emptyRow.getCell(c);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
          cell.border = thinBorder;
          if (c === colSeq) {
            cell.value = students.length + eIdx + 1;
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF94A3B8' } };
          }
        }
        currentRowIdx++;
      }
    }

    // ----------------------------------------------------
    // Footer Signatures
    // ----------------------------------------------------
    // Spacer row
    worksheet.getRow(currentRowIdx).height = 14;
    currentRowIdx++;

    const sigRow = worksheet.getRow(currentRowIdx);
    sigRow.height = 26;

    // Right signature: Subject teacher
    const sigPart1End = Math.max(3, Math.floor(totalCols * 0.33));
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, sigPart1End);
    sigRow.getCell(1).value = 'توقيع مدرس المادة: .......................................';
    styleRange(worksheet, currentRowIdx, 1, currentRowIdx, sigPart1End, {
      font: { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } },
      alignment: { horizontal: 'right', vertical: 'middle' },
      border: { top: { style: 'medium', color: { argb: COLORS.borderDark } } },
    });

    // Center signature: School Stamp
    const sigPart2End = Math.max(sigPart1End + 2, Math.floor(totalCols * 0.66));
    worksheet.mergeCells(currentRowIdx, sigPart1End + 1, currentRowIdx, sigPart2End);
    sigRow.getCell(sigPart1End + 1).value = 'ختم إدارة المدرسة: .......................................';
    styleRange(worksheet, currentRowIdx, sigPart1End + 1, currentRowIdx, sigPart2End, {
      font: { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: { top: { style: 'medium', color: { argb: COLORS.borderDark } } },
    });

    // Left signature: Principal
    worksheet.mergeCells(currentRowIdx, sigPart2End + 1, currentRowIdx, totalCols);
    sigRow.getCell(sigPart2End + 1).value = 'توقيع مدير المدرسة: .......................................';
    styleRange(worksheet, currentRowIdx, sigPart2End + 1, currentRowIdx, totalCols, {
      font: { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } },
      alignment: { horizontal: 'left', vertical: 'middle' },
      border: { top: { style: 'medium', color: { argb: COLORS.borderDark } } },
    });

    // Write buffer and trigger browser download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const defaultFileName = `سجل_درجات_${currentGrade.name.replace(/\s+/g, '_')}_شعبة_${currentSection.name}_${currentYear.yearName.replace(/\s+/g, '_')}`;
    const finalName = fileName || defaultFileName;
    const downloadName = finalName.endsWith('.xlsx') ? finalName : `${finalName}.xlsx`;

    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = url;
    downloadAnchor.download = downloadName;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);
    URL.revokeObjectURL(url);

    if (onComplete) onComplete();
  } catch (err) {
    console.error('Excel export error:', err);
    if (onError) onError(err);
  }
}
