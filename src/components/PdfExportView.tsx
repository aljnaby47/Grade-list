import React from 'react';
import { AcademicYear, GradeLevel, ClassSection, GradebookStructure, StudentScoreMap } from '../types';
import {
  calculateStudentRowScores,
  hasAnyMainHeaders,
  getMonthHeaderSegments,
  getItemMainHeaderGroup,
} from '../utils/calculations';
import { renderVerticalHeaderContent } from '../utils/tableFormatters';
import { NumeralMode, formatNumeral } from '../utils/numeralUtils';

interface PdfExportViewProps {
  currentYear: AcademicYear;
  currentGrade: GradeLevel;
  currentSection: ClassSection;
  structure: GradebookStructure;
  scores: Record<string, StudentScoreMap>;
  containerId: string;
  numeralMode?: NumeralMode;
}

export const PdfExportView: React.FC<PdfExportViewProps> = ({
  currentYear,
  currentGrade,
  currentSection,
  structure,
  scores,
  containerId,
  numeralMode = 'western' as NumeralMode,
}) => {
  const STUDENTS_PER_PAGE = 20;
  const students = currentSection.students || [];

  // Chunk students into groups of 20
  const pages: typeof students[] = [];
  if (students.length === 0) {
    pages.push([]);
  } else {
    for (let i = 0; i < students.length; i += STUDENTS_PER_PAGE) {
      pages.push(students.slice(i, i + STUDENTS_PER_PAGE));
    }
  }

  // Count items
  const term1Items = structure.term1.months.flatMap((m) => m.items);
  const term2Items = structure.term2.months.flatMap((m) => m.items);
  const term1Count = term1Items.length;
  const term2Count = term2Items.length;
  const regularCount = term1Count + term2Count;

  // Inner table width inside 1122px page with 20px padding on each side (1082px) minus 4px outer border = 1078px
  const tableWidth = 1078;
  const seqWidth = 28;
  const nameWidth = 142;
  const availableScoreWidth = tableWidth - seqWidth - nameWidth; // 908px

  // Proportional allocation so all columns ALWAYS sum to exactly 1078px without overflow
  const targetSpecialW =
    regularCount > 0
      ? Math.max(32, Math.min(52, Math.floor(availableScoreWidth / (regularCount * 0.72 + 4))))
      : 52;
  const initialSpecialTotal = targetSpecialW * 4;
  const remainingForRegular = availableScoreWidth - initialSpecialTotal;
  const regularColWidth =
    regularCount > 0 ? Math.max(18, Math.floor(remainingForRegular / regularCount)) : 50;

  // Exact remaining pixels for the 4 summary columns so total table width is always 100% exact
  const totalRegularUsed = regularCount * regularColWidth;
  const exactSpecialTotal = Math.max(120, availableScoreWidth - totalRegularUsed);
  const baseSpecialW = Math.floor(exactSpecialTotal / 4);
  const extraPixels = exactSpecialTotal - baseSpecialW * 4;

  const t1AvgWidth = baseSpecialW;
  const midyearWidth = baseSpecialW + (extraPixels > 0 ? 1 : 0);
  const t2AvgWidth = baseSpecialW + (extraPixels > 1 ? 1 : 0);
  const annualAvgWidth = baseSpecialW + (extraPixels > 2 ? 1 : 0);

  const showMainHeadersRow = hasAnyMainHeaders(structure);
  const itemsTierHeight = showMainHeadersRow ? 68 : 78;
  const mainHeadersRowHeight = 20;
  const termAvgHeight = showMainHeadersRow ? 22 + mainHeadersRowHeight + itemsTierHeight : 100;
  const fullHeaderHeight = 24 + termAvgHeight;

  // Font sizing based on density and column width
  const isDense = regularCount > 14;
  const scoreTextSize = isDense ? '10.5px' : '11.5px';
  const itemHeaderFontSize = isDense ? '8.5px' : '9.5px';
  const summaryHeaderFontSize = isDense ? '9.5px' : '10.5px';
  const rowHeight = showMainHeadersRow ? 26 : 26.5;

  return (
    <div
      id={containerId}
      dir="rtl"
      style={{
        position: 'fixed',
        left: '-10000px',
        top: '0px',
        width: '1122px',
        margin: 0,
        padding: 0,
        opacity: 1,
        pointerEvents: 'none',
        zIndex: -50,
        direction: 'rtl',
        WebkitTextSizeAdjust: '100%',
        textSizeAdjust: '100%',
      }}
    >
      {pages.map((pageStudents, pageIndex) => {
        const startSeq = pageIndex * STUDENTS_PER_PAGE;

        return (
          <div
            key={`page_${pageIndex}`}
            className="pdf-page-sheet"
            dir="rtl"
            style={{
              width: '1122px', // Standard A4 Landscape 297mm in pixels at 96 DPI
              height: '793px', // Standard A4 Landscape 210mm in pixels at 96 DPI
              minWidth: '1122px',
              maxWidth: '1122px',
              minHeight: '793px',
              maxHeight: '793px',
              padding: '16px 20px',
              margin: 0,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              fontFamily: "'Scheherazade New', 'Cairo', sans-serif",
              letterSpacing: '0px',
              backgroundColor: '#ffffff',
              color: '#0f172a',
              direction: 'rtl',
              overflow: 'hidden',
              WebkitTextSizeAdjust: '100%',
              textSizeAdjust: '100%',
            }}
          >
            {/* Top Content Wrapper (Header + Table) */}
            <div style={{ width: '100%', margin: 0, padding: 0, boxSizing: 'border-box' }}>
              {/* Top Official Header - Borderless 3-Cell Table */}
              <table
                dir="rtl"
                style={{
                  width: '1082px',
                  minWidth: '1082px',
                  maxWidth: '1082px',
                  height: '52px',
                  tableLayout: 'fixed',
                  borderCollapse: 'collapse',
                  borderSpacing: '0px',
                  border: 'none',
                  borderBottom: '2px solid #000000',
                  margin: '0 0 6px 0',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  boxSizing: 'border-box',
                }}
              >
                <tbody>
                  <tr style={{ border: 'none', height: '50px', margin: 0, padding: 0 }}>
                    {/* Right Cell: Ministry & School Info */}
                    <td
                      style={{
                        width: '350px',
                        border: 'none',
                        textAlign: 'right',
                        verticalAlign: 'middle',
                        padding: '0 0 6px 0',
                        margin: 0,
                        letterSpacing: '0px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          margin: '0 0 2px 0',
                          padding: 0,
                          fontSize: '12px',
                          fontWeight: 700,
                          lineHeight: '1.3',
                          color: '#1e293b',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        جمهورية العراق - وزارة التربية
                      </div>
                      <div
                        style={{
                          margin: '0 0 2px 0',
                          padding: 0,
                          fontSize: '11px',
                          fontWeight: 600,
                          lineHeight: '1.3',
                          color: '#475569',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        مدرسة: {currentYear.schoolName || 'التعليمية العامة'}
                      </div>
                      {currentYear.teacherName?.trim() && (
                        <div
                          style={{
                            margin: 0,
                            padding: 0,
                            fontSize: '11px',
                            fontWeight: 600,
                            lineHeight: '1.3',
                            color: '#475569',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {currentYear.teacherName.trim()}
                        </div>
                      )}
                    </td>

                    {/* Center Cell: Title & Year */}
                    <td
                      style={{
                        width: '382px',
                        border: 'none',
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '0 0 6px 0',
                        margin: 0,
                        letterSpacing: '0px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          margin: '0 0 3px 0',
                          padding: 0,
                          fontSize: '16px',
                          fontWeight: 800,
                          lineHeight: '1.3',
                          color: '#0f172a',
                          whiteSpace: 'nowrap',
                          fontFamily: "'Scheherazade New', 'Cairo', sans-serif",
                        }}
                      >
                        سجل درجات الطلاب والسعي السنوي
                      </div>
                      <div
                        style={{
                          margin: 0,
                          padding: 0,
                          fontSize: '12px',
                          fontWeight: 700,
                          lineHeight: '1.3',
                          color: '#1e40af',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        العام الدراسي: {currentYear.yearName}
                      </div>
                    </td>

                    {/* Left Cell: Subject & Class Info */}
                    <td
                      style={{
                        width: '350px',
                        border: 'none',
                        textAlign: 'left',
                        verticalAlign: 'middle',
                        padding: '0 0 6px 0',
                        margin: 0,
                        letterSpacing: '0px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          margin: '0 0 3px 0',
                          padding: 0,
                          fontSize: '12px',
                          fontWeight: 700,
                          lineHeight: '1.3',
                          color: '#1e293b',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        المادة: {currentYear.subjectName || 'عام'}
                      </div>
                      <div
                        style={{
                          margin: 0,
                          padding: 0,
                          fontSize: '11px',
                          fontWeight: 600,
                          lineHeight: '1.3',
                          color: '#334155',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        الصف: {currentGrade.name} / الشعبة: ({currentSection.name})
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Main Gradebook Table */}
              <div
                style={{
                  width: '1082px',
                  maxWidth: '1082px',
                  overflow: 'hidden',
                  border: '2px solid #000000',
                  backgroundColor: '#ffffff',
                  boxSizing: 'border-box',
                  margin: 0,
                  padding: 0,
                }}
              >
                <table
                  style={{
                    tableLayout: 'fixed',
                    width: `${tableWidth}px`,
                    minWidth: `${tableWidth}px`,
                    maxWidth: `${tableWidth}px`,
                    borderCollapse: 'collapse',
                    borderSpacing: '0px',
                    textAlign: 'center',
                    letterSpacing: '0px',
                    margin: 0,
                    padding: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  {/* Column widths specification */}
                  <colgroup>
                    <col style={{ width: `${seqWidth}px` }} />
                    <col style={{ width: `${nameWidth}px` }} />
                    {term1Items.map((it) => (
                      <col key={it.id} style={{ width: `${regularColWidth}px` }} />
                    ))}
                    <col style={{ width: `${t1AvgWidth}px` }} />
                    <col style={{ width: `${midyearWidth}px` }} />
                    {term2Items.map((it) => (
                      <col key={it.id} style={{ width: `${regularColWidth}px` }} />
                    ))}
                    <col style={{ width: `${t2AvgWidth}px` }} />
                    <col style={{ width: `${annualAvgWidth}px` }} />
                  </colgroup>

                  <thead>
                    {/* Header Tier 1: Super Headers */}
                    <tr style={{ height: '24px', margin: 0, padding: 0 }}>
                      {/* Sequence */}
                      <th
                        rowSpan={showMainHeadersRow ? 4 : 3}
                        style={{
                          borderLeft: '1px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#f1f5f9',
                          color: '#000000',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 1px',
                          margin: 0,
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          boxSizing: 'border-box',
                        }}
                      >
                        ت
                      </th>

                      {/* Student Name */}
                      <th
                        rowSpan={showMainHeadersRow ? 4 : 3}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '1px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#f1f5f9',
                          color: '#000000',
                          fontSize: '11px',
                          fontWeight: 700,
                          textAlign: 'right',
                          padding: '2px 6px',
                          margin: 0,
                          verticalAlign: 'middle',
                          boxSizing: 'border-box',
                        }}
                      >
                        اسم الطالب
                      </th>

                      {/* Term 1 Super Header */}
                      <th
                        colSpan={term1Count + 1}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#1e40af',
                          color: '#eff6ff',
                          fontSize: '12px',
                          fontWeight: 800,
                          padding: '2px 4px',
                          margin: 0,
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          boxSizing: 'border-box',
                        }}
                      >
                        {structure.term1.name}
                      </th>

                      {/* Midyear Header: spans Tier 1, 2, (2.5), and 3 */}
                      <th
                        rowSpan={showMainHeadersRow ? 4 : 3}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#b45309',
                          color: '#fffbeb',
                          padding: 0,
                          margin: 0,
                          position: 'relative',
                          overflow: 'hidden',
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          height: `${fullHeaderHeight}px`,
                          boxSizing: 'border-box',
                        }}
                      >
                        {renderVerticalHeaderContent({
                          name: 'نصف السنة',
                          scoreText: structure.midyear.maxScore,
                          cellHeight: fullHeaderHeight,
                          fontSize: summaryHeaderFontSize,
                          color: '#fffbeb',
                        })}
                      </th>

                      {/* Term 2 Super Header */}
                      <th
                        colSpan={term2Count + 1}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#3730a3',
                          color: '#eef2ff',
                          fontSize: '12px',
                          fontWeight: 800,
                          padding: '2px 4px',
                          margin: 0,
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          boxSizing: 'border-box',
                        }}
                      >
                        {structure.term2.name}
                      </th>

                      {/* Annual Average Super Header: spans Tier 1, 2, (2.5), and 3 */}
                      <th
                        rowSpan={showMainHeadersRow ? 4 : 3}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#065f46',
                          color: '#ecfdf5',
                          padding: 0,
                          margin: 0,
                          position: 'relative',
                          overflow: 'hidden',
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          height: `${fullHeaderHeight}px`,
                          boxSizing: 'border-box',
                        }}
                      >
                        {renderVerticalHeaderContent({
                          name: 'معدل السعي السنوي',
                          cellHeight: fullHeaderHeight,
                          fontSize: summaryHeaderFontSize,
                          color: '#ecfdf5',
                        })}
                      </th>
                    </tr>

                    {/* Header Tier 2: Months & Term Averages */}
                    <tr style={{ height: '22px', margin: 0, padding: 0 }}>
                      {/* Term 1 Months */}
                      {structure.term1.months.map((m) => (
                        <th
                          key={m.id}
                          colSpan={m.items.length}
                          style={{
                            borderLeft: '1.5px solid #000000',
                            borderRight: '1.5px solid #000000',
                            borderBottom: '1.5px solid #000000',
                            backgroundColor: '#1e3a8a',
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '1px 2px',
                            margin: 0,
                            verticalAlign: 'middle',
                            textAlign: 'center',
                            boxSizing: 'border-box',
                          }}
                        >
                          {m.name}
                        </th>
                      ))}

                      {/* Term 1 Average: spans Tier 2, (2.5), and Tier 3 */}
                      <th
                        rowSpan={showMainHeadersRow ? 3 : 2}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#1d4ed8',
                          color: '#ffffff',
                          padding: 0,
                          margin: 0,
                          position: 'relative',
                          overflow: 'hidden',
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          height: `${termAvgHeight}px`,
                          boxSizing: 'border-box',
                        }}
                      >
                        {renderVerticalHeaderContent({
                          name: 'معدل الفصل الأول',
                          cellHeight: termAvgHeight,
                          fontSize: summaryHeaderFontSize,
                          color: '#ffffff',
                        })}
                      </th>

                      {/* Term 2 Months */}
                      {structure.term2.months.map((m) => (
                        <th
                          key={m.id}
                          colSpan={m.items.length}
                          style={{
                            borderLeft: '1.5px solid #000000',
                            borderRight: '1.5px solid #000000',
                            borderBottom: '1.5px solid #000000',
                            backgroundColor: '#312e81',
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '1px 2px',
                            margin: 0,
                            verticalAlign: 'middle',
                            textAlign: 'center',
                            boxSizing: 'border-box',
                          }}
                        >
                          {m.name}
                        </th>
                      ))}

                      {/* Term 2 Average: spans Tier 2, (2.5), and Tier 3 */}
                      <th
                        rowSpan={showMainHeadersRow ? 3 : 2}
                        style={{
                          borderLeft: '2px solid #000000',
                          borderRight: '2px solid #000000',
                          borderBottom: '2px solid #000000',
                          backgroundColor: '#4338ca',
                          color: '#ffffff',
                          padding: 0,
                          margin: 0,
                          position: 'relative',
                          overflow: 'hidden',
                          verticalAlign: 'middle',
                          textAlign: 'center',
                          height: `${termAvgHeight}px`,
                          boxSizing: 'border-box',
                        }}
                      >
                        {renderVerticalHeaderContent({
                          name: 'معدل الفصل الثاني',
                          cellHeight: termAvgHeight,
                          fontSize: summaryHeaderFontSize,
                          color: '#ffffff',
                        })}
                      </th>
                    </tr>

                    {/* Header Tier 2.5 (Optional): Horizontal Main Headers */}
                    {showMainHeadersRow && (
                      <tr style={{ height: `${mainHeadersRowHeight}px`, margin: 0, padding: 0 }}>
                        {structure.term1.months.flatMap((m) =>
                          getMonthHeaderSegments(m).flatMap((seg) => {
                            if (seg.name) {
                              return (
                                <th
                                  key={seg.key}
                                  colSpan={seg.colSpan}
                                  style={{
                                    borderLeft: '1.5px solid #000000',
                                    borderRight: '1.5px solid #000000',
                                    borderBottom: '1.5px solid #000000',
                                    backgroundColor: '#0f2c64',
                                    color: '#ffffff',
                                    fontSize: '9.5px',
                                    fontWeight: 700,
                                    padding: '1px 2px',
                                    margin: 0,
                                    verticalAlign: 'middle',
                                    textAlign: 'center',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  {seg.name}
                                </th>
                              );
                            }
                            const ungroupedHeight = mainHeadersRowHeight + itemsTierHeight;
                            return seg.items.map((it) => (
                              <th
                                key={it.id}
                                rowSpan={2}
                                style={{
                                  borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderBottom: '2px solid #000000',
                                  backgroundColor: it.isTotal ? '#dbeafe' : '#f8fafc',
                                  color: '#000000',
                                  padding: 0,
                                  margin: 0,
                                  position: 'relative',
                                  overflow: 'hidden',
                                  height: `${ungroupedHeight}px`,
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  boxSizing: 'border-box',
                                }}
                              >
                                {renderVerticalHeaderContent({
                                  name: it.name,
                                  scoreText: it.maxScore,
                                  cellHeight: ungroupedHeight,
                                  fontSize: itemHeaderFontSize,
                                  isTotal: it.isTotal,
                                  color: '#000000',
                                })}
                              </th>
                            ));
                          })
                        )}
                        {structure.term2.months.flatMap((m) =>
                          getMonthHeaderSegments(m).flatMap((seg) => {
                            if (seg.name) {
                              return (
                                <th
                                  key={seg.key}
                                  colSpan={seg.colSpan}
                                  style={{
                                    borderLeft: '1.5px solid #000000',
                                    borderRight: '1.5px solid #000000',
                                    borderBottom: '1.5px solid #000000',
                                    backgroundColor: '#1f1e59',
                                    color: '#ffffff',
                                    fontSize: '9.5px',
                                    fontWeight: 700,
                                    padding: '1px 2px',
                                    margin: 0,
                                    verticalAlign: 'middle',
                                    textAlign: 'center',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  {seg.name}
                                </th>
                              );
                            }
                            const ungroupedHeight = mainHeadersRowHeight + itemsTierHeight;
                            return seg.items.map((it) => (
                              <th
                                key={it.id}
                                rowSpan={2}
                                style={{
                                  borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderBottom: '2px solid #000000',
                                  backgroundColor: it.isTotal ? '#e0e7ff' : '#f8fafc',
                                  color: '#000000',
                                  padding: 0,
                                  margin: 0,
                                  position: 'relative',
                                  overflow: 'hidden',
                                  height: `${ungroupedHeight}px`,
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  boxSizing: 'border-box',
                                }}
                              >
                                {renderVerticalHeaderContent({
                                  name: it.name,
                                  scoreText: it.maxScore,
                                  cellHeight: ungroupedHeight,
                                  fontSize: itemHeaderFontSize,
                                  isTotal: it.isTotal,
                                  color: '#000000',
                                })}
                              </th>
                            ));
                          })
                        )}
                      </tr>
                    )}

                    {/* Header Tier 3: Exam Categories & Max Scores (Solid Black Borders) */}
                    <tr style={{ height: `${itemsTierHeight}px`, borderBottom: '2px solid #000000', margin: 0, padding: 0 }}>
                      {/* Term 1 Items */}
                      {structure.term1.months.flatMap((m) =>
                        m.items
                          .filter((it) => !showMainHeadersRow || getItemMainHeaderGroup(m, it.id) !== null)
                          .map((it) => (
                            <th
                              key={it.id}
                              style={{
                                borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderBottom: '2px solid #000000',
                                backgroundColor: it.isTotal ? '#dbeafe' : '#f8fafc',
                                color: '#000000',
                                padding: 0,
                                margin: 0,
                                position: 'relative',
                                overflow: 'hidden',
                                height: `${itemsTierHeight}px`,
                                verticalAlign: 'middle',
                                textAlign: 'center',
                                boxSizing: 'border-box',
                              }}
                            >
                              {renderVerticalHeaderContent({
                                name: it.name,
                                scoreText: it.maxScore,
                                cellHeight: itemsTierHeight,
                                fontSize: itemHeaderFontSize,
                                isTotal: it.isTotal,
                                color: '#000000',
                              })}
                            </th>
                          ))
                      )}

                      {/* Term 2 Items */}
                      {structure.term2.months.flatMap((m) =>
                        m.items
                          .filter((it) => !showMainHeadersRow || getItemMainHeaderGroup(m, it.id) !== null)
                          .map((it) => (
                            <th
                              key={it.id}
                              style={{
                                borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderBottom: '2px solid #000000',
                                backgroundColor: it.isTotal ? '#e0e7ff' : '#f8fafc',
                                color: '#000000',
                                padding: 0,
                                margin: 0,
                                position: 'relative',
                                overflow: 'hidden',
                                height: `${itemsTierHeight}px`,
                                verticalAlign: 'middle',
                                textAlign: 'center',
                                boxSizing: 'border-box',
                              }}
                            >
                              {renderVerticalHeaderContent({
                                name: it.name,
                                scoreText: it.maxScore,
                                cellHeight: itemsTierHeight,
                                fontSize: itemHeaderFontSize,
                                isTotal: it.isTotal,
                                color: '#000000',
                              })}
                            </th>
                          ))
                      )}
                    </tr>
                  </thead>

                  <tbody>
                    {pageStudents.map((st, sIdx) => {
                      const rawMap = scores[st.id] || {};
                      const rowCalculated = calculateStudentRowScores(rawMap, structure);
                      const isEven = sIdx % 2 === 0;
                      const rowBg = isEven ? '#ffffff' : '#f8fafc';

                      return (
                        <tr
                          key={st.id}
                          style={{
                            height: `${rowHeight}px`,
                            maxHeight: `${rowHeight}px`,
                            backgroundColor: rowBg,
                            borderBottom: '1px solid #000000',
                            margin: 0,
                            padding: 0,
                          }}
                        >
                          {/* Sequence */}
                          <td
                            style={{
                              borderLeft: '1px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              fontWeight: 700,
                              fontSize: '10px',
                              color: '#000000',
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(startSeq + sIdx + 1, numeralMode)}
                          </td>

                          {/* Student Name */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '1px solid #000000',
                              borderBottom: '1px solid #000000',
                              textAlign: 'right',
                              verticalAlign: 'middle',
                              paddingRight: '6px',
                              paddingLeft: '3px',
                              paddingTop: 0,
                              paddingBottom: 0,
                              margin: 0,
                              height: `${rowHeight}px`,
                              fontSize: '11.5px',
                              fontWeight: 400,
                              color: '#000000',
                              WebkitTextStroke: '0.25px #000000',
                              paintOrder: 'stroke fill',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              boxSizing: 'border-box',
                            }}
                            title={st.name}
                          >
                            {st.name}
                          </td>

                          {/* Term 1 Items */}
                          {term1Items.map((it) => {
                            const val = rowCalculated[it.id];
                            return (
                              <td
                                key={it.id}
                                style={{
                                  borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderBottom: '1px solid #000000',
                                  backgroundColor: it.isTotal ? '#eff6ff' : undefined,
                                  color: it.isTotal ? '#1e3a8a' : '#000000',
                                  fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                                  fontWeight: it.isTotal ? 700 : 600,
                                  fontSize: scoreTextSize,
                                  padding: '0 1px',
                                  margin: 0,
                                  height: `${rowHeight}px`,
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  boxSizing: 'border-box',
                                }}
                              >
                                {val !== undefined && val !== null ? formatNumeral(val, numeralMode) : ''}
                              </td>
                            );
                          })}

                          {/* Term 1 Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#dbeafe',
                              color: '#172554',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              fontWeight: 700,
                              fontSize: scoreTextSize,
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(rowCalculated['term1_avg'], numeralMode)}
                          </td>

                          {/* Midyear */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#fffbeb',
                              color: '#78350f',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              fontWeight: 700,
                              fontSize: scoreTextSize,
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(rowCalculated[structure.midyear.id], numeralMode)}
                          </td>

                          {/* Term 2 Items */}
                          {term2Items.map((it) => {
                            const val = rowCalculated[it.id];
                            return (
                              <td
                                key={it.id}
                                style={{
                                  borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                  borderBottom: '1px solid #000000',
                                  backgroundColor: it.isTotal ? '#eef2ff' : undefined,
                                  color: it.isTotal ? '#312e81' : '#000000',
                                  fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                                  fontWeight: it.isTotal ? 700 : 600,
                                  fontSize: scoreTextSize,
                                  padding: '0 1px',
                                  margin: 0,
                                  height: `${rowHeight}px`,
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  boxSizing: 'border-box',
                                }}
                              >
                                {val !== undefined && val !== null ? formatNumeral(val, numeralMode) : ''}
                              </td>
                            );
                          })}

                          {/* Term 2 Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#e0e7ff',
                              color: '#1e1b4b',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              fontWeight: 700,
                              fontSize: scoreTextSize,
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(rowCalculated['term2_avg'], numeralMode)}
                          </td>

                          {/* Annual Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#d1fae5',
                              color: '#064e3b',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              fontWeight: 800,
                              fontSize: scoreTextSize,
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(rowCalculated['annual_avg'], numeralMode)}
                          </td>
                        </tr>
                      );
                    })}

                    {/* Fill remaining empty rows to keep uniform height with full grid lines */}
                    {Array.from({ length: Math.max(0, 20 - pageStudents.length) }).map((_, emptyIdx) => {
                      const rowIdx = pageStudents.length + emptyIdx;
                      return (
                        <tr
                          key={`empty_${emptyIdx}`}
                          style={{
                            height: `${rowHeight}px`,
                            maxHeight: `${rowHeight}px`,
                            borderBottom: '1px solid #000000',
                            backgroundColor: rowIdx % 2 === 0 ? '#ffffff' : '#f8fafc',
                            margin: 0,
                            padding: 0,
                          }}
                        >
                          <td
                            style={{
                              borderLeft: '1px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              fontFamily: "'Valuta Solid', 'Cinzel', Georgia, 'Times New Roman', serif",
                              fontVariantNumeric: 'tabular-nums lining-nums',
                              color: '#475569',
                              fontSize: '10px',
                              padding: '0 1px',
                              margin: 0,
                              height: `${rowHeight}px`,
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              boxSizing: 'border-box',
                            }}
                          >
                            {formatNumeral(startSeq + rowIdx + 1, numeralMode)}
                          </td>
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '1px solid #000000',
                              borderBottom: '1px solid #000000',
                              height: `${rowHeight}px`,
                              boxSizing: 'border-box',
                            }}
                          />
                          {/* Term 1 Items */}
                          {term1Items.map((it) => (
                            <td
                              key={it.id}
                              style={{
                                borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderBottom: '1px solid #000000',
                                backgroundColor: it.isTotal ? '#eff6ff' : undefined,
                                height: `${rowHeight}px`,
                                boxSizing: 'border-box',
                              }}
                            />
                          ))}
                          {/* Term 1 Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#dbeafe',
                              height: `${rowHeight}px`,
                              boxSizing: 'border-box',
                            }}
                          />
                          {/* Midyear */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#fffbeb',
                              height: `${rowHeight}px`,
                              boxSizing: 'border-box',
                            }}
                          />
                          {/* Term 2 Items */}
                          {term2Items.map((it) => (
                            <td
                              key={it.id}
                              style={{
                                borderLeft: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderRight: it.isTotal ? '1.5px solid #000000' : '1px solid #000000',
                                borderBottom: '1px solid #000000',
                                backgroundColor: it.isTotal ? '#eef2ff' : undefined,
                                height: `${rowHeight}px`,
                                boxSizing: 'border-box',
                              }}
                            />
                          ))}
                          {/* Term 2 Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#e0e7ff',
                              height: `${rowHeight}px`,
                              boxSizing: 'border-box',
                            }}
                          />
                          {/* Annual Average */}
                          <td
                            style={{
                              borderLeft: '2px solid #000000',
                              borderRight: '2px solid #000000',
                              borderBottom: '1px solid #000000',
                              backgroundColor: '#d1fae5',
                              height: `${rowHeight}px`,
                              boxSizing: 'border-box',
                            }}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Official Footer Signatures - Borderless 3-Cell Table */}
            <table
              dir="rtl"
              style={{
                width: '1082px',
                minWidth: '1082px',
                maxWidth: '1082px',
                tableLayout: 'fixed',
                borderCollapse: 'collapse',
                borderSpacing: '0px',
                border: 'none',
                borderTop: '2px solid #000000',
                margin: '4px 0 0 0',
                padding: 0,
                backgroundColor: '#ffffff',
                boxSizing: 'border-box',
              }}
            >
              <tbody>
                <tr style={{ border: 'none', height: '24px' }}>
                  <td
                    style={{
                      width: '350px',
                      border: 'none',
                      textAlign: 'right',
                      verticalAlign: 'middle',
                      paddingTop: '6px',
                      color: '#1e293b',
                      fontSize: '12px',
                      fontWeight: 700,
                      lineHeight: '1.3',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    توقيع مدرس المادة: .......................................
                  </td>
                  <td
                    style={{
                      width: '382px',
                      border: 'none',
                      textAlign: 'center',
                      verticalAlign: 'middle',
                      paddingTop: '6px',
                      color: '#1e293b',
                      fontSize: '12px',
                      fontWeight: 700,
                      lineHeight: '1.3',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ختم إدارة المدرسة: .......................................
                  </td>
                  <td
                    style={{
                      width: '350px',
                      border: 'none',
                      textAlign: 'left',
                      verticalAlign: 'middle',
                      paddingTop: '6px',
                      color: '#1e293b',
                      fontSize: '12px',
                      fontWeight: 700,
                      lineHeight: '1.3',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    توقيع مدير المدرسة: .......................................
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
};
