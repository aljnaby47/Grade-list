import React from 'react';

interface VerticalHeaderProps {
  name: string;
  scoreText?: string | number | null;
  cellHeight: number;
  fontSize?: string;
  isTotal?: boolean;
  color?: string;
}

/**
 * Renders table header text rotated vertically (-90deg) reading upwards,
 * preserving 100% connected, unscattered Arabic cursive script and clean English layout.
 * Name sits at the bottom (near student rows), and MaxScore/Label sits at the top.
 */
export const renderVerticalHeaderContent = ({
  name,
  scoreText,
  cellHeight,
  fontSize = '10px',
  isTotal = false,
  color,
}: VerticalHeaderProps) => {
  const isAr = /[\u0600-\u06FF]/.test(name);
  const scoreStr =
    scoreText !== undefined && scoreText !== null && String(scoreText).trim() !== ''
      ? String(scoreText).trim()
      : '';

  // Limit width of rotated text to cellHeight - 6 to guarantee zero overflow
  const availableLength = Math.max(36, cellHeight - 6);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: `${cellHeight}px`,
        minHeight: `${cellHeight}px`,
        maxHeight: `${cellHeight}px`,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        margin: 0,
        padding: 0,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%) rotate(-90deg)',
          transformOrigin: 'center center',
          width: `${availableLength}px`,
          whiteSpace: 'nowrap',
          textAlign: 'center',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '4px',
          direction: 'ltr', // LTR ensures: Name is on the left (becomes bottom after -90deg rotation), Score is on the right (becomes top)
          fontSize,
          fontWeight: isTotal ? '800' : 'bold',
          color: color || 'inherit',
          lineHeight: 1.1,
          padding: '0 2px',
          margin: 0,
          boxSizing: 'border-box',
          WebkitTextSizeAdjust: '100%',
          textSizeAdjust: '100%',
        }}
        title={scoreStr ? `${name} (${scoreStr})` : name}
      >
        <span
          style={{
            fontFamily: "'Blacker Shield', 'Fraunces', 'Scheherazade New', 'Cairo', sans-serif",
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            direction: isAr ? 'rtl' : 'ltr',
          }}
        >
          {name}
        </span>
        {scoreStr && (
          <span
            style={{
              fontFamily: "'Valuta Solid', 'Cinzel', 'Scheherazade New', Georgia, 'Times New Roman', serif",
              fontVariantNumeric: 'tabular-nums lining-nums',
              fontWeight: '800',
              opacity: 0.95,
              direction: 'ltr',
              flexShrink: 0,
            }}
          >
            {isAr ? `(${scoreStr})` : scoreStr}
          </span>
        )}
      </div>
    </div>
  );
};
