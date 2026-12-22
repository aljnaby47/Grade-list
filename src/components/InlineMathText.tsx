import React, { useMemo } from 'react';
import {
  hasBlankTokens,
  hasMathTokens,
  layoutMathBox,
  splitTextAndMath,
} from '../utils/examMath';
import { parseRichInlineRuns } from '../utils/examRichText';

interface MathExpressionSvgProps {
  expr: string;
  fontSize?: number;
  color?: string;
  className?: string;
}

export const MathExpressionSvg: React.FC<MathExpressionSvgProps> = React.memo(
  ({ expr, fontSize = 13.5, color = '#000000', className = '' }) => {
    const box = useMemo(
      () => layoutMathBox(expr, fontSize, undefined, color),
      [expr, fontSize, color]
    );
    const totalHeight = Math.max(10, box.ascent + box.descent);
    const totalWidth = Math.max(4, box.width);

    return (
      <svg
        width={totalWidth}
        height={totalHeight}
        viewBox={`0 ${-box.ascent} ${totalWidth} ${totalHeight}`}
        style={{
          display: 'inline-block',
          verticalAlign: `${-box.descent}px`,
          overflow: 'visible',
        }}
        className={`select-none ${className}`}
        aria-label={expr}
      >
        {box.ops.map((op, idx) => {
          const fillCol = op.color || color;
          if (op.kind === 'text') {
            if (op.rtl) {
              return (
                <text
                  key={idx}
                  x={op.x + (op.width ?? 0) / 2}
                  y={op.y}
                  fill={fillCol}
                  textAnchor="middle"
                  direction="rtl"
                  style={{
                    font: op.font,
                    direction: 'rtl',
                    unicodeBidi: 'plaintext',
                  }}
                >
                  {op.text}
                </text>
              );
            }
            return (
              <text
                key={idx}
                x={op.x}
                y={op.y}
                fill={fillCol}
                style={{ font: op.font }}
              >
                {op.text}
              </text>
            );
          }
          if (op.kind === 'line') {
            return (
              <line
                key={idx}
                x1={op.x1}
                y1={op.y1}
                x2={op.x2}
                y2={op.y2}
                stroke={fillCol}
                strokeWidth={op.strokeWidth}
                strokeLinecap="round"
              />
            );
          }
          return (
            <path
              key={idx}
              d={op.d}
              stroke={fillCol}
              strokeWidth={op.strokeWidth}
              fill={op.fill ? fillCol : 'none'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
    );
  }
);

MathExpressionSvg.displayName = 'MathExpressionSvg';

function renderRichPieces(
  text: string,
  stripBold: boolean,
  defaultColor = '#000000'
): React.ReactNode {
  const runs = parseRichInlineRuns(text, {
    bold: false,
    underline: false,
    color: defaultColor,
  });

  return runs.map((run, idx) => {
    const isBold = !stripBold && run.bold;
    const isUnderline = run.underline;
    const hasCustomColor = run.color && run.color !== defaultColor;

    if (!isBold && !isUnderline && !hasCustomColor) {
      return <React.Fragment key={idx}>{run.text}</React.Fragment>;
    }

    return (
      <span
        key={idx}
        className={isBold ? 'font-bold' : undefined}
        style={{
          fontSize: 'inherit',
          ...(isBold ? { fontWeight: 700 } : {}),
          ...(isUnderline
            ? {
                textDecoration: 'underline',
                textUnderlineOffset: '3px',
                textDecorationThickness: '1.25px',
              }
            : {}),
          ...(hasCustomColor ? { color: run.color } : {}),
        }}
      >
        {run.text}
      </span>
    );
  });
}

interface MixedMathTextProps {
  text: string;
  fontSize?: number;
  stripBold?: boolean;
  color?: string;
  prefix?: React.ReactNode;
}

export const MixedMathText: React.FC<MixedMathTextProps> = ({
  text,
  fontSize = 13.5,
  stripBold = false,
  color = '#000000',
  prefix,
}) => {
  if (!text && !prefix) return null;
  const endsWithNewline = text.endsWith('\n');
  if (!hasMathTokens(text)) {
    return (
      <>
        {prefix}
        {renderRichPieces(text, stripBold, color)}
        {endsWithNewline ? '\u200B' : null}
      </>
    );
  }

  const segments = splitTextAndMath(text);
  const containsBlank = hasBlankTokens(text);

  const innerContent = (
    <>
      {prefix}
      {segments.map((seg, idx) => {
        if (seg.kind === 'math') {
          return (
            <span
              key={idx}
              dir="ltr"
              className="inline-block align-baseline mx-[3px]"
            >
              <MathExpressionSvg
                expr={seg.raw}
                fontSize={fontSize}
                color={color}
              />
            </span>
          );
        }
        if (seg.kind === 'blank') {
          const prevSeg = idx > 0 ? segments[idx - 1] : null;
          const nextSeg = segments[idx + 1];
          const isEndOfLine =
            !nextSeg || (nextSeg.kind === 'text' && /^[ \t]*\n/.test(nextSeg.value));
          const hasPriorContentBeforeBlank = segments
            .slice(0, idx)
            .some((s) => s.kind !== 'text' || s.value !== '');
          const startsAtLineBegin =
            (!hasPriorContentBeforeBlank && !prefix) ||
            (prevSeg?.kind === 'text' && /\n$/.test(prevSeg.value));
          const lineCss: React.CSSProperties =
            seg.style === 'dotted'
              ? {
                  borderBottom: '1.75px dotted rgba(100, 116, 139, 0.56)',
                  height: '0.2em',
                }
              : {
                  borderBottom: '1.25px solid rgba(100, 116, 139, 0.5)',
                  height: '0.2em',
                };

          if (isEndOfLine) {
            return (
              <span
                key={idx}
                aria-hidden="true"
                className="relative inline-block w-0 h-[1em] align-baseline"
              >
                <span
                  style={{
                    position: 'absolute',
                    insetInlineStart: startsAtLineBegin ? '0px' : '6px',
                    bottom: '0.18em',
                    width: '780px',
                    ...lineCss,
                  }}
                />
              </span>
            );
          }

          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: '88px',
                verticalAlign: 'baseline',
                margin: '0 4px',
                ...lineCss,
              }}
            />
          );
        }
        let cleanVal = seg.value;
        if (
          idx > 0 &&
          segments[idx - 1].kind === 'math' &&
          /^[ \t](?![ \t])/.test(cleanVal)
        ) {
          cleanVal = cleanVal.slice(1);
        }
        if (
          idx < segments.length - 1 &&
          segments[idx + 1].kind === 'math' &&
          /(?:^|[^ \t])[ \t]$/.test(cleanVal)
        ) {
          cleanVal = cleanVal.slice(0, -1);
        }
        return (
          <React.Fragment key={idx}>
            {renderRichPieces(cleanVal, stripBold, color)}
          </React.Fragment>
        );
      })}
      {endsWithNewline ? '\u200B' : null}
    </>
  );

  if (containsBlank) {
    return (
      <span className="inline-block w-full overflow-hidden align-top pe-2 whitespace-break-spaces">
        {innerContent}
      </span>
    );
  }

  return innerContent;
};

interface FieldEquationChipsProps {
  text: string;
  onEditEquation: (equationIndex: number, rawExpr: string) => void;
}

export const FieldEquationChips: React.FC<FieldEquationChipsProps> = ({
  text,
  onEditEquation,
}) => {
  if (!hasMathTokens(text)) return null;

  const segments = splitTextAndMath(text);
  const mathItems: Array<{ eqIdx: number; raw: string }> = [];
  let eqCounter = 0;
  for (const s of segments) {
    if (s.kind === 'math') {
      mathItems.push({ eqIdx: eqCounter++, raw: s.raw });
    }
  }
  if (mathItems.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-1 px-2 py-1 rounded-lg bg-violet-50/70 border border-violet-200/80">
      <span className="text-[10px] font-bold text-violet-800 shrink-0">
        معادلات الحقل (انقر للتعديل):
      </span>
      {mathItems.map((item) => (
        <button
          key={item.eqIdx}
          type="button"
          onClick={() => onEditEquation(item.eqIdx, item.raw)}
          className="inline-flex items-center px-2 py-0.5 rounded-md bg-white hover:bg-violet-100 border border-violet-200 text-slate-900 shadow-2xs transition-colors cursor-pointer"
          title="انقر لتعديل هذه المعادلة"
        >
          <MathExpressionSvg expr={item.raw} fontSize={12.5} color="#1e1b4b" />
        </button>
      ))}
    </div>
  );
};
