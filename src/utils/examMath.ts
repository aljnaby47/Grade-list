import { parseRichInlineRuns } from './examRichText';

export const MATH_OPEN = '⟦';
export const MATH_CLOSE = '⟧';

export const MATH_FONT_SERIF =
  "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, 'Noto Sans Math', 'Segoe UI Symbol', 'Apple Symbols', serif";
export const MATH_FONT_SANS =
  "'Scheherazade New', 'Cairo', 'Alexandria', 'Noto Sans Math', 'Segoe UI Symbol', 'Apple Symbols', sans-serif";
export const MATH_FONT_SANS_BOLD =
  "'Scheherazade New', 'Cairo', 'Alexandria', 'Noto Sans Math', 'Segoe UI Symbol', 'Apple Symbols', sans-serif";

export const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function hasArabicText(text: string): boolean {
  return typeof text === 'string' && ARABIC_CHAR_REGEX.test(text);
}

export type MathNode =
  | { kind: 'row'; items: MathNode[] }
  | { kind: 'text'; value: string; italic?: boolean; upright?: boolean; bold?: boolean; bb?: boolean; rtl?: boolean }
  | { kind: 'op'; value: string }
  | { kind: 'frac'; num: MathNode; den: MathNode }
  | { kind: 'sqrt'; body: MathNode; deg?: MathNode }
  | { kind: 'scripts'; base: MathNode; sub?: MathNode; sup?: MathNode }
  | { kind: 'overline'; body: MathNode }
  | { kind: 'vec'; body: MathNode }
  | { kind: 'delim'; left: string; right: string; body: MathNode }
  | { kind: 'lim'; sub?: MathNode }
  | { kind: 'bigop'; op: 'sum' | 'int'; sub?: MathNode; sup?: MathNode };

export type MathDrawOp =
  | {
      kind: 'text';
      x: number;
      y: number;
      width?: number;
      text: string;
      font: string;
      color?: string;
      rtl?: boolean;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      strokeWidth: number;
      color?: string;
    }
  | {
      kind: 'path';
      d: string;
      strokeWidth: number;
      fill?: boolean;
      color?: string;
    };

export interface MathBox {
  width: number;
  ascent: number;
  descent: number;
  ops: MathDrawOp[];
}

export function formatMathToken(expr: string): string {
  return `${MATH_OPEN}${expr.trim()}${MATH_CLOSE}`;
}

export const BLANK_LINE_SOLID_TOKEN = '⟪blank:solid⟫';
export const BLANK_LINE_DOTTED_TOKEN = '⟪blank:dotted⟫';

export function formatBlankLineToken(style: 'solid' | 'dotted' = 'solid'): string {
  return style === 'dotted' ? BLANK_LINE_DOTTED_TOKEN : BLANK_LINE_SOLID_TOKEN;
}

export function hasBlankTokens(text: string): boolean {
  return typeof text === 'string' && text.includes('⟪blank:');
}

export function hasMathTokens(text: string): boolean {
  if (typeof text !== 'string') return false;
  return (
    (text.includes(MATH_OPEN) && text.includes(MATH_CLOSE)) ||
    hasBlankTokens(text)
  );
}

export type TextOrMathSegment =
  | { kind: 'text'; value: string }
  | { kind: 'math'; raw: string }
  | { kind: 'blank'; style: 'solid' | 'dotted' };

export function splitTextAndMath(text: string): TextOrMathSegment[] {
  if (!text) return [];
  if (!hasMathTokens(text)) {
    return [{ kind: 'text', value: text }];
  }

  const result: TextOrMathSegment[] = [];
  const regex = /⟦([^⟦⟧]*)⟧|⟪blank:(solid|dotted)⟫/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[2]) {
      result.push({
        kind: 'blank',
        style: match[2] === 'dotted' ? 'dotted' : 'solid',
      });
    } else {
      const inner = (match[1] || '').trim();
      if (inner.length > 0) {
        result.push({ kind: 'math', raw: inner });
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    result.push({ kind: 'text', value: text.slice(lastIndex) });
  }
  return result;
}

const SYMBOL_COMMANDS: Record<string, { value: string; op?: boolean; italic?: boolean; upright?: boolean }> = {
  // Arithmetic & Logic
  times: { value: '×', op: true },
  div: { value: '÷', op: true },
  pm: { value: '±', op: true },
  mp: { value: '∓', op: true },
  cdot: { value: '·', op: true },
  neq: { value: '≠', op: true },
  ne: { value: '≠', op: true },
  approx: { value: '≈', op: true },
  equiv: { value: '≡', op: true },
  propto: { value: '∝', op: true },
  therefore: { value: '∴', op: true },
  because: { value: '∵', op: true },
  ast: { value: '*', op: true },
  star: { value: '⋆', op: true },

  // Comparisons & Inequalities
  le: { value: '≤', op: true },
  leq: { value: '≤', op: true },
  ge: { value: '≥', op: true },
  geq: { value: '≥', op: true },
  ll: { value: '≪', op: true },
  gg: { value: '≫', op: true },

  // Sets, Intervals & Logic
  in: { value: '∈', op: true },
  notin: { value: '∉', op: true },
  subset: { value: '⊂', op: true },
  subseteq: { value: '⊆', op: true },
  supset: { value: '⊃', op: true },
  supseteq: { value: '⊇', op: true },
  nsubset: { value: '⊄', op: true },
  cup: { value: '∪', op: true },
  cap: { value: '∩', op: true },
  varnothing: { value: '∅', upright: true },
  emptyset: { value: '∅', upright: true },
  infty: { value: '∞', upright: true },
  forall: { value: '∀', op: true },
  exists: { value: '∃', op: true },
  land: { value: '∧', op: true },
  lor: { value: '∨', op: true },
  neg: { value: '¬', upright: true },

  // Arrows
  to: { value: '→', op: true },
  rightarrow: { value: '→', op: true },
  leftarrow: { value: '←', op: true },
  uparrow: { value: '↑', op: true },
  downarrow: { value: '↓', op: true },
  dashrightarrow: { value: '⇢', op: true },
  dashleftarrow: { value: '⇠', op: true },
  leftrightarrow: { value: '↔', op: true },
  Rightarrow: { value: '⇒', op: true },
  Leftarrow: { value: '⇐', op: true },
  Leftrightarrow: { value: '⇔', op: true },

  // Greek & Constants
  pi: { value: 'π', italic: true },
  theta: { value: 'θ', italic: true },
  alpha: { value: 'α', italic: true },
  beta: { value: 'β', italic: true },
  gamma: { value: 'γ', italic: true },
  delta: { value: 'δ', italic: true },
  Delta: { value: 'Δ', upright: true },
  lambda: { value: 'λ', italic: true },
  sigma: { value: 'σ', italic: true },
  omega: { value: 'ω', italic: true },
  Omega: { value: 'Ω', upright: true },
  mu: { value: 'μ', italic: true },
  phi: { value: 'φ', italic: true },
  Phi: { value: 'Φ', upright: true },

  // Geometry & Miscellaneous
  circ: { value: '°', upright: true },
  deg: { value: '°', upright: true },
  angle: { value: '∠', upright: true },
  triangle: { value: '△', upright: true },
  parallel: { value: '∥', op: true },
  perp: { value: '⊥', op: true },
  cong: { value: '≅', op: true },
  sim: { value: '∼', op: true },
  Box: { value: '□', upright: true },
  square: { value: '□', upright: true },
  ldots: { value: '…', upright: true },
  dots: { value: '…', upright: true },
};

const BLACKBOARD_MAP: Record<string, string> = {
  R: 'ℝ',
  Z: 'ℤ',
  N: 'ℕ',
  Q: 'ℚ',
  C: 'ℂ',
  P: 'ℙ',
};

const NAMED_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'mod',
  'max',
  'min',
]);

class MathParser {
  private src: string;
  private pos = 0;

  constructor(src: string) {
    this.src = src;
  }

  private peek(): string {
    return this.src[this.pos] || '';
  }

  private skipSpaces() {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) {
      this.pos++;
    }
  }

  parseRow(stopChars: string[] = []): MathNode {
    const items: MathNode[] = [];
    while (this.pos < this.src.length) {
      this.skipSpaces();
      if (this.pos >= this.src.length) break;
      const ch = this.peek();
      if (stopChars.includes(ch)) break;
      if (ch === '\\' && this.src.slice(this.pos, this.pos + 6) === '\\right') {
        break;
      }
      const node = this.parseScriptAtom();
      if (node) items.push(node);
    }
    return items.length === 1 ? items[0] : { kind: 'row', items };
  }

  private parseGroupOrAtom(): MathNode {
    this.skipSpaces();
    if (this.pos >= this.src.length) {
      return { kind: 'text', value: '□', upright: true };
    }
    if (this.peek() === '{') {
      this.pos++; // consume '{'
      const inner = this.parseRow(['}']);
      if (this.peek() === '}') this.pos++;
      if (inner.kind === 'row' && inner.items.length === 0) {
        return { kind: 'text', value: '□', upright: true };
      }
      return inner;
    }
    return this.parsePrimary();
  }

  private parseBracketArg(): MathNode | undefined {
    this.skipSpaces();
    if (this.peek() !== '[') return undefined;
    this.pos++;
    const inner = this.parseRow([']']);
    if (this.peek() === ']') this.pos++;
    return inner;
  }

  private parseScriptAtom(): MathNode {
    const base = this.parsePrimary();
    let sub: MathNode | undefined;
    let sup: MathNode | undefined;

    while (this.pos < this.src.length) {
      this.skipSpaces();
      const ch = this.peek();
      if (ch === '_' && !sub) {
        this.pos++;
        sub = this.parseGroupOrAtom();
      } else if (ch === '^' && !sup) {
        this.pos++;
        sup = this.parseGroupOrAtom();
      } else {
        break;
      }
    }

    if (base.kind === 'lim') {
      return { kind: 'lim', sub: sub || base.sub };
    }
    if (base.kind === 'bigop') {
      return { kind: 'bigop', op: base.op, sub: sub || base.sub, sup: sup || base.sup };
    }
    if (sub || sup) {
      return { kind: 'scripts', base, sub, sup };
    }
    return base;
  }

  private parseCommandName(): string {
    const start = this.pos;
    while (this.pos < this.src.length && /[A-Za-z]/.test(this.src[this.pos])) {
      this.pos++;
    }
    return this.src.slice(start, this.pos);
  }

  private parsePrimary(): MathNode {
    this.skipSpaces();
    const ch = this.peek();
    if (!ch) return { kind: 'text', value: '' };

    if (ch === '{') {
      this.pos++;
      const inner = this.parseRow(['}']);
      if (this.peek() === '}') this.pos++;
      return inner;
    }

    if (ch === '\\') {
      this.pos++;
      const nextCh = this.peek();
      if (nextCh === '{' || nextCh === '}' || nextCh === '|' || nextCh === '\\' || nextCh === ' ') {
        this.pos++;
        return { kind: 'text', value: nextCh === ' ' ? ' ' : nextCh, upright: true };
      }
      if (nextCh === ',' || nextCh === ';') {
        this.pos++;
        return { kind: 'text', value: ' ', upright: true };
      }

      const cmd = this.parseCommandName();
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = this.parseGroupOrAtom();
        const den = this.parseGroupOrAtom();
        return { kind: 'frac', num, den };
      }
      if (cmd === 'sqrt') {
        const deg = this.parseBracketArg();
        const body = this.parseGroupOrAtom();
        return { kind: 'sqrt', body, deg };
      }
      if (cmd === 'overline' || cmd === 'bar') {
        const body = this.parseGroupOrAtom();
        return { kind: 'overline', body };
      }
      if (cmd === 'vec') {
        const body = this.parseGroupOrAtom();
        return { kind: 'vec', body };
      }
      if (cmd === 'mathbb') {
        this.skipSpaces();
        let letter = 'R';
        if (this.peek() === '{') {
          this.pos++;
          this.skipSpaces();
          letter = this.peek() || 'R';
          while (this.pos < this.src.length && this.src[this.pos] !== '}') this.pos++;
          if (this.peek() === '}') this.pos++;
        } else if (/[A-Za-z]/.test(this.peek())) {
          letter = this.peek();
          this.pos++;
        }
        return { kind: 'text', value: BLACKBOARD_MAP[letter.toUpperCase()] || letter, bb: true, upright: true };
      }
      if (cmd === 'text' || cmd === 'mathrm') {
        this.skipSpaces();
        let content = '';
        if (this.peek() === '{') {
          this.pos++;
          const start = this.pos;
          let depth = 1;
          while (this.pos < this.src.length && depth > 0) {
            if (this.src[this.pos] === '{') depth++;
            else if (this.src[this.pos] === '}') depth--;
            if (depth > 0) this.pos++;
          }
          content = this.src.slice(start, this.pos);
          if (this.peek() === '}') this.pos++;
        }
        return {
          kind: 'text',
          value: content,
          upright: true,
          rtl: hasArabicText(content),
        };
      }
      if (cmd === 'lim') {
        return { kind: 'lim' };
      }
      if (cmd === 'sum') {
        return { kind: 'bigop', op: 'sum' };
      }
      if (cmd === 'int') {
        return { kind: 'bigop', op: 'int' };
      }
      if (cmd === 'left') {
        this.skipSpaces();
        let leftDel = this.peek() || '(';
        if (leftDel === '\\') {
          this.pos++;
          leftDel = this.peek() || '{';
        }
        if (leftDel) this.pos++;
        if (leftDel === '.') leftDel = '';
        const body = this.parseRow();
        let rightDel = ')';
        if (this.src.slice(this.pos, this.pos + 6) === '\\right') {
          this.pos += 6;
          this.skipSpaces();
          let rd = this.peek();
          if (rd === '\\') {
            this.pos++;
            rd = this.peek();
          }
          if (rd) {
            rightDel = rd === '.' ? '' : rd;
            this.pos++;
          }
        }
        return { kind: 'delim', left: leftDel, right: rightDel, body };
      }
      if (cmd === 'not') {
        this.skipSpaces();
        if (this.src.slice(this.pos, this.pos + 7) === '\\subset') {
          this.pos += 7;
          return { kind: 'op', value: '⊄' };
        }
        if (this.src.slice(this.pos, this.pos + 3) === '\\in') {
          this.pos += 3;
          return { kind: 'op', value: '∉' };
        }
        if (this.peek() === '=') {
          this.pos++;
          return { kind: 'op', value: '≠' };
        }
      }
      if (NAMED_FUNCTIONS.has(cmd)) {
        return { kind: 'text', value: `${cmd} `, upright: true };
      }
      const sym = SYMBOL_COMMANDS[cmd];
      if (sym) {
        if (sym.op) return { kind: 'op', value: sym.value };
        return { kind: 'text', value: sym.value, italic: sym.italic, upright: sym.upright };
      }
      return { kind: 'text', value: cmd || '\\', upright: true };
    }

    // Unicode superscript / direct math character conveniences
    if (ch === '²') {
      this.pos++;
      return { kind: 'scripts', base: { kind: 'text', value: '' }, sup: { kind: 'text', value: '2', upright: true } };
    }
    if (ch === '³') {
      this.pos++;
      return { kind: 'scripts', base: { kind: 'text', value: '' }, sup: { kind: 'text', value: '3', upright: true } };
    }
    if (ch === '√') {
      this.pos++;
      const body = this.parseGroupOrAtom();
      return { kind: 'sqrt', body };
    }

    // Operators
    if ('+-=<>'.includes(ch) || '*×÷±≠≈≡∝∴∵≤≥≪≫∈∉⊂⊆⊄∪∩→←↑↓⇢⇠↔⇒⇔∥⊥≅∼'.includes(ch)) {
      this.pos++;
      const displayChar = ch === '-' ? '−' : ch;
      return { kind: 'op', value: displayChar };
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      const start = this.pos;
      while (this.pos < this.src.length && /[0-9.]/.test(this.src[this.pos])) {
        this.pos++;
      }
      return { kind: 'text', value: this.src.slice(start, this.pos), upright: true };
    }

    // Letters (check if named function like sin/cos/tan/log/ln without backslash)
    if (/[A-Za-z]/.test(ch)) {
      const restWordMatch = this.src.slice(this.pos).match(/^[A-Za-z]+/);
      const word = restWordMatch ? restWordMatch[0] : ch;
      if (word === 'lim') {
        this.pos += word.length;
        return { kind: 'lim' };
      }
      if (NAMED_FUNCTIONS.has(word)) {
        this.pos += word.length;
        return { kind: 'text', value: `${word} `, upright: true };
      }
      this.pos++;
      return { kind: 'text', value: ch, italic: true };
    }

    // Connected Arabic phrases (keep letters joined and RTL word order intact!)
    if (ARABIC_CHAR_REGEX.test(ch)) {
      const start = this.pos;
      while (this.pos < this.src.length) {
        const cur = this.src[this.pos];
        if (ARABIC_CHAR_REGEX.test(cur) || cur === 'ـ' || cur === '،' || cur === '؟' || cur === '؛') {
          this.pos++;
        } else if (cur === ' ') {
          // Include internal spaces between Arabic words inside the same RTL phrase
          let look = this.pos;
          while (look < this.src.length && this.src[look] === ' ') look++;
          if (look < this.src.length && ARABIC_CHAR_REGEX.test(this.src[look])) {
            this.pos = look;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      return {
        kind: 'text',
        value: this.src.slice(start, this.pos),
        upright: true,
        rtl: true,
      };
    }

    // Delimiters & Punctuation
    this.pos++;
    return { kind: 'text', value: ch, upright: true };
  }
}

export function parseMathExpression(expr: string): MathNode {
  const parser = new MathParser(expr.trim());
  return parser.parseRow();
}

let mathMeasureCtx: CanvasRenderingContext2D | null = null;
function getMathMeasureCtx(): CanvasRenderingContext2D {
  if (!mathMeasureCtx) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    mathMeasureCtx = c.getContext('2d')!;
  }
  return mathMeasureCtx;
}

function measureGlyphMetrics(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  fontSize: number
): { width: number; ascent: number; descent: number } {
  ctx.font = font;
  const m = ctx.measureText(text);
  const width = m.width;
  const ascent = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : fontSize * 0.78;
  const descent = m.actualBoundingBoxDescent >= 0 ? m.actualBoundingBoxDescent : fontSize * 0.2;
  return { width, ascent, descent };
}

function offsetOps(ops: MathDrawOp[], dx: number, dy: number): MathDrawOp[] {
  return ops.map((op) => {
    if (op.kind === 'text') {
      return { ...op, x: op.x + dx, y: op.y + dy };
    }
    if (op.kind === 'line') {
      return {
        ...op,
        x1: op.x1 + dx,
        y1: op.y1 + dy,
        x2: op.x2 + dx,
        y2: op.y2 + dy,
      };
    }
    // Path offset: prepend translation or transform cleanly — for paths we wrap in a helper below
    return {
      ...op,
      d: translateSvgPath(op.d, dx, dy),
    };
  });
}

function translateSvgPath(d: string, dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return d;
  // Tokens in our internally constructed paths are simple "M x y L x y C x1 y1 x2 y2 x y" numbers
  const tokens = d.trim().split(/\s+/);
  const out: string[] = [];
  let expectCoordPair = false;
  let pairParity = 0;

  for (const tok of tokens) {
    if (/^[A-Za-z]$/.test(tok)) {
      out.push(tok);
      expectCoordPair = true;
      pairParity = 0;
    } else {
      const val = Number(tok);
      if (expectCoordPair && !Number.isNaN(val)) {
        const shifted = pairParity % 2 === 0 ? val + dx : val + dy;
        out.push(shifted.toFixed(2));
        pairParity++;
      } else {
        out.push(tok);
      }
    }
  }
  return out.join(' ');
}

function nodeContainsRtl(node: MathNode): boolean {
  switch (node.kind) {
    case 'text':
      return Boolean(node.rtl);
    case 'row':
      return node.items.some(nodeContainsRtl);
    default:
      return false;
  }
}

function layoutNode(
  ctx: CanvasRenderingContext2D,
  node: MathNode,
  fontSize: number,
  color = '#000000'
): MathBox {
  const axisY = -fontSize * 0.3;

  switch (node.kind) {
    case 'text': {
      if (!node.value) {
        return { width: 0, ascent: fontSize * 0.72, descent: fontSize * 0.16, ops: [] };
      }
      if (node.rtl) {
        const rtlFontFamily = node.bold ? MATH_FONT_SANS_BOLD : MATH_FONT_SANS;
        const font = `${node.bold ? '700 ' : '400 '}${fontSize.toFixed(1)}px ${rtlFontFamily}`;
        ctx.save();
        ctx.direction = 'rtl';
        const metrics = measureGlyphMetrics(ctx, node.value, font, fontSize);
        ctx.restore();
        const padSide = Math.max(2, fontSize * 0.18);
        return {
          width: metrics.width + padSide * 2,
          ascent: Math.max(metrics.ascent, fontSize * 0.78),
          descent: Math.max(metrics.descent, fontSize * 0.24),
          ops: [
            {
              kind: 'text',
              x: padSide,
              y: 0,
              width: metrics.width,
              text: node.value,
              font,
              color,
              rtl: true,
            },
          ],
        };
      }
      const isItalic = Boolean(node.italic && !node.upright && !node.bb);
      const fontFamily = node.bb ? MATH_FONT_SANS : MATH_FONT_SERIF;
      const font = `${isItalic ? 'italic ' : ''}${node.bold ? '700 ' : '400 '}${fontSize.toFixed(1)}px ${fontFamily}`;
      const metrics = measureGlyphMetrics(ctx, node.value, font, fontSize);
      const extraRight = isItalic ? Math.max(0.8, fontSize * 0.06) : 0;
      return {
        width: metrics.width + extraRight,
        ascent: Math.max(metrics.ascent, fontSize * 0.65),
        descent: Math.max(metrics.descent, fontSize * 0.14),
        ops: [
          {
            kind: 'text',
            x: 0,
            y: 0,
            text: node.value,
            font,
            color,
          },
        ],
      };
    }

    case 'op': {
      const font = `400 ${fontSize.toFixed(1)}px ${MATH_FONT_SERIF}`;
      const pad = Math.max(2.2, fontSize * 0.19);
      const metrics = measureGlyphMetrics(ctx, node.value, font, fontSize);
      return {
        width: metrics.width + pad * 2,
        ascent: Math.max(metrics.ascent, fontSize * 0.68),
        descent: Math.max(metrics.descent, fontSize * 0.16),
        ops: [
          {
            kind: 'text',
            x: pad,
            y: 0,
            text: node.value,
            font,
            color,
          },
        ],
      };
    }

    case 'row': {
      if (node.items.length === 0) {
        return { width: 0, ascent: fontSize * 0.72, descent: fontSize * 0.16, ops: [] };
      }

      // If any Arabic/RTL phrase appears inside this row, keep contiguous math items LTR
      // while ordering Arabic & math runs from Right-to-Left (proper Unicode BiDi visual order).
      const hasRtl = node.items.some(nodeContainsRtl);
      let visualBoxes: MathBox[] = [];

      if (hasRtl) {
        const runs: Array<{ rtl: boolean; items: MathNode[] }> = [];
        for (const item of node.items) {
          const itemIsRtl = nodeContainsRtl(item);
          const prev = runs[runs.length - 1];
          if (prev && prev.rtl === itemIsRtl) {
            prev.items.push(item);
          } else {
            runs.push({ rtl: itemIsRtl, items: [item] });
          }
        }
        // Order runs Right-to-Left visuals (first logical run goes rightmost, last logical run goes leftmost)
        const rtlVisualRuns = [...runs].reverse();
        for (const r of rtlVisualRuns) {
          if (r.rtl) {
            for (let i = r.items.length - 1; i >= 0; i--) {
              visualBoxes.push(layoutNode(ctx, r.items[i], fontSize, color));
            }
          } else {
            // Contiguous math chunk stays strictly Left-to-Right
            for (const mItem of r.items) {
              visualBoxes.push(layoutNode(ctx, mItem, fontSize, color));
            }
          }
        }
      } else {
        visualBoxes = node.items.map((item) => layoutNode(ctx, item, fontSize, color));
      }

      let cursorX = 0;
      let maxAscent = fontSize * 0.72;
      let maxDescent = fontSize * 0.16;
      const ops: MathDrawOp[] = [];

      for (const child of visualBoxes) {
        ops.push(...offsetOps(child.ops, cursorX, 0));
        cursorX += child.width;
        if (child.ascent > maxAscent) maxAscent = child.ascent;
        if (child.descent > maxDescent) maxDescent = child.descent;
      }

      return {
        width: cursorX,
        ascent: maxAscent,
        descent: maxDescent,
        ops,
      };
    }

    case 'frac': {
      const childSize = Math.max(8, fontSize * 0.82);
      const numBox = layoutNode(ctx, node.num, childSize, color);
      const denBox = layoutNode(ctx, node.den, childSize, color);

      const padX = Math.max(3, fontSize * 0.24);
      const gapTop = Math.max(2.2, fontSize * 0.17);
      const gapBot = Math.max(2.4, fontSize * 0.2);
      const barW = Math.max(numBox.width, denBox.width) + padX * 2;
      const strokeW = Math.max(0.95, fontSize * 0.075);

      const numX = (barW - numBox.width) / 2;
      const numY = axisY - gapTop - numBox.descent;
      const denX = (barW - denBox.width) / 2;
      const denY = axisY + gapBot + denBox.ascent;

      const ops: MathDrawOp[] = [
        ...offsetOps(numBox.ops, numX, numY),
        {
          kind: 'line',
          x1: 1,
          y1: axisY,
          x2: barW - 1,
          y2: axisY,
          strokeWidth: strokeW,
          color,
        },
        ...offsetOps(denBox.ops, denX, denY),
      ];

      return {
        width: barW + 2,
        ascent: Math.max(fontSize * 0.9, -numY + numBox.ascent + 1),
        descent: Math.max(fontSize * 0.35, denY + denBox.descent + 1),
        ops,
      };
    }

    case 'sqrt': {
      const bodyBox = layoutNode(ctx, node.body, fontSize, color);
      const degSize = Math.max(7.2, fontSize * 0.62);
      const degBox = node.deg ? layoutNode(ctx, node.deg, degSize, color) : null;

      const topY = -bodyBox.ascent - Math.max(2.6, fontSize * 0.22);
      const botY = Math.max(bodyBox.descent, fontSize * 0.16);
      const strokeW = Math.max(1.0, fontSize * 0.075);

      const degShift = degBox ? Math.max(0, degBox.width - fontSize * 0.22) : 0;
      const radStartX = 1.5 + degShift;
      const hookW = Math.max(2.5, fontSize * 0.2);
      const downW = Math.max(3.5, fontSize * 0.26);
      const upW = Math.max(4.5, fontSize * 0.32);
      const radEndX = radStartX + hookW + downW + upW;
      const padRight = 2.5;
      const totalW = radEndX + bodyBox.width + padRight;
      const midY = (topY + botY) * 0.56;

      const d = `M ${radStartX.toFixed(2)} ${(midY + 1.5).toFixed(2)} L ${(radStartX + hookW).toFixed(2)} ${midY.toFixed(2)} L ${(radStartX + hookW + downW).toFixed(2)} ${botY.toFixed(2)} L ${radEndX.toFixed(2)} ${topY.toFixed(2)} L ${(totalW - 0.5).toFixed(2)} ${topY.toFixed(2)}`;

      const ops: MathDrawOp[] = [
        { kind: 'path', d, strokeWidth: strokeW, color },
        ...offsetOps(bodyBox.ops, radEndX + 1.5, 0),
      ];

      let extraAscent = -topY + 1.5;
      if (degBox) {
        const degX = Math.max(0.5, radStartX + hookW - degBox.width + 1);
        const degY = midY - degBox.descent - 1.5;
        ops.push(...offsetOps(degBox.ops, degX, degY));
        extraAscent = Math.max(extraAscent, -degY + degBox.ascent + 1);
      }

      return {
        width: totalW,
        ascent: extraAscent,
        descent: Math.max(botY + 1, bodyBox.descent),
        ops,
      };
    }

    case 'scripts': {
      const baseBox = layoutNode(ctx, node.base, fontSize, color);
      const scriptSize = Math.max(7.5, fontSize * 0.68);
      const supBox = node.sup ? layoutNode(ctx, node.sup, scriptSize, color) : null;
      const subBox = node.sub ? layoutNode(ctx, node.sub, scriptSize, color) : null;

      const supY = supBox
        ? -Math.max(fontSize * 0.44, baseBox.ascent - supBox.ascent * 0.32)
        : 0;
      const subY = subBox
        ? Math.max(fontSize * 0.26, baseBox.descent + subBox.ascent * 0.32)
        : 0;

      const ops: MathDrawOp[] = [...baseBox.ops];
      let maxRight = baseBox.width;
      let ascent = baseBox.ascent;
      let descent = baseBox.descent;

      if (supBox) {
        ops.push(...offsetOps(supBox.ops, baseBox.width, supY));
        maxRight = Math.max(maxRight, baseBox.width + supBox.width);
        ascent = Math.max(ascent, -supY + supBox.ascent + 0.5);
      }
      if (subBox) {
        ops.push(...offsetOps(subBox.ops, baseBox.width, subY));
        maxRight = Math.max(maxRight, baseBox.width + subBox.width);
        descent = Math.max(descent, subY + subBox.descent + 0.5);
      }

      return {
        width: maxRight + 0.5,
        ascent,
        descent,
        ops,
      };
    }

    case 'overline': {
      const bodyBox = layoutNode(ctx, node.body, fontSize, color);
      const barY = -bodyBox.ascent - Math.max(2, fontSize * 0.16);
      const strokeW = Math.max(1.0, fontSize * 0.075);
      return {
        width: bodyBox.width + 2,
        ascent: -barY + 1.5,
        descent: bodyBox.descent,
        ops: [
          ...offsetOps(bodyBox.ops, 1, 0),
          {
            kind: 'line',
            x1: 0.5,
            y1: barY,
            x2: bodyBox.width + 1.5,
            y2: barY,
            strokeWidth: strokeW,
            color,
          },
        ],
      };
    }

    case 'vec': {
      const bodyBox = layoutNode(ctx, node.body, fontSize, color);
      const arrowY = -bodyBox.ascent - Math.max(2.6, fontSize * 0.22);
      const strokeW = Math.max(0.95, fontSize * 0.07);
      const endX = bodyBox.width + 2;
      const head = Math.max(2.5, fontSize * 0.18);
      const d = `M 1.0 ${arrowY.toFixed(2)} L ${endX.toFixed(2)} ${arrowY.toFixed(2)} M ${(endX - head).toFixed(2)} ${(arrowY - head * 0.7).toFixed(2)} L ${endX.toFixed(2)} ${arrowY.toFixed(2)} L ${(endX - head).toFixed(2)} ${(arrowY + head * 0.7).toFixed(2)}`;
      return {
        width: endX + 1,
        ascent: -arrowY + head + 0.5,
        descent: bodyBox.descent,
        ops: [
          ...offsetOps(bodyBox.ops, 1.5, 0),
          { kind: 'path', d, strokeWidth: strokeW, color },
        ],
      };
    }

    case 'delim': {
      const bodyBox = layoutNode(ctx, node.body, fontSize, color);
      const topY = -bodyBox.ascent - 1;
      const botY = bodyBox.descent + 1;
      const totalH = botY - topY;
      const strokeW = Math.max(1.0, fontSize * 0.075);
      const delW = Math.max(5.5, Math.min(10, totalH * 0.24));

      const drawDelimBracket = (char: string, xOffset: number): { w: number; ops: MathDrawOp[] } => {
        if (!char) return { w: 0, ops: [] };
        if (totalH <= fontSize * 1.25 && char !== '|') {
          const font = `400 ${fontSize.toFixed(1)}px ${MATH_FONT_SERIF}`;
          const m = measureGlyphMetrics(ctx, char, font, fontSize);
          return {
            w: m.width,
            ops: [{ kind: 'text', x: xOffset, y: 0, text: char, font, color }],
          };
        }
        if (char === '|') {
          return {
            w: 5,
            ops: [
              {
                kind: 'line',
                x1: xOffset + 2.5,
                y1: topY,
                x2: xOffset + 2.5,
                y2: botY,
                strokeWidth: strokeW,
                color,
              },
            ],
          };
        }
        if (char === '[') {
          const d = `M ${(xOffset + delW - 1).toFixed(2)} ${topY.toFixed(2)} L ${(xOffset + 1.5).toFixed(2)} ${topY.toFixed(2)} L ${(xOffset + 1.5).toFixed(2)} ${botY.toFixed(2)} L ${(xOffset + delW - 1).toFixed(2)} ${botY.toFixed(2)}`;
          return { w: delW, ops: [{ kind: 'path', d, strokeWidth: strokeW, color }] };
        }
        if (char === ']') {
          const d = `M ${(xOffset + 1).toFixed(2)} ${topY.toFixed(2)} L ${(xOffset + delW - 1.5).toFixed(2)} ${topY.toFixed(2)} L ${(xOffset + delW - 1.5).toFixed(2)} ${botY.toFixed(2)} L ${(xOffset + 1).toFixed(2)} ${botY.toFixed(2)}`;
          return { w: delW, ops: [{ kind: 'path', d, strokeWidth: strokeW, color }] };
        }
        if (char === '(') {
          const d = `M ${(xOffset + delW - 0.5).toFixed(2)} ${topY.toFixed(2)} C ${(xOffset + 0.5).toFixed(2)} ${(topY + totalH * 0.25).toFixed(2)} ${(xOffset + 0.5).toFixed(2)} ${(botY - totalH * 0.25).toFixed(2)} ${(xOffset + delW - 0.5).toFixed(2)} ${botY.toFixed(2)}`;
          return { w: delW, ops: [{ kind: 'path', d, strokeWidth: strokeW, color }] };
        }
        if (char === ')') {
          const d = `M ${(xOffset + 0.5).toFixed(2)} ${topY.toFixed(2)} C ${(xOffset + delW - 0.5).toFixed(2)} ${(topY + totalH * 0.25).toFixed(2)} ${(xOffset + delW - 0.5).toFixed(2)} ${(botY - totalH * 0.25).toFixed(2)} ${(xOffset + 0.5).toFixed(2)} ${botY.toFixed(2)}`;
          return { w: delW, ops: [{ kind: 'path', d, strokeWidth: strokeW, color }] };
        }
        // Fallback curly braces scaled cleanly
        const scaledFs = Math.max(fontSize, totalH * 0.78);
        const font = `400 ${scaledFs.toFixed(1)}px ${MATH_FONT_SERIF}`;
        const m = measureGlyphMetrics(ctx, char, font, scaledFs);
        return {
          w: m.width,
          ops: [{ kind: 'text', x: xOffset, y: (topY + botY) * 0.12, text: char, font, color }],
        };
      };

      const leftRes = drawDelimBracket(node.left, 0);
      const rightRes = drawDelimBracket(node.right, leftRes.w + bodyBox.width);

      return {
        width: leftRes.w + bodyBox.width + rightRes.w,
        ascent: Math.max(bodyBox.ascent, -topY + 0.5),
        descent: Math.max(bodyBox.descent, botY + 0.5),
        ops: [
          ...leftRes.ops,
          ...offsetOps(bodyBox.ops, leftRes.w, 0),
          ...rightRes.ops,
        ],
      };
    }

    case 'lim': {
      const font = `400 ${fontSize.toFixed(1)}px ${MATH_FONT_SERIF}`;
      const limM = measureGlyphMetrics(ctx, 'lim', font, fontSize);
      const subSize = Math.max(7.2, fontSize * 0.65);
      const subBox = node.sub ? layoutNode(ctx, node.sub, subSize, color) : null;

      if (!subBox) {
        return {
          width: limM.width + 3,
          ascent: limM.ascent,
          descent: limM.descent,
          ops: [{ kind: 'text', x: 0, y: 0, text: 'lim', font, color }],
        };
      }

      const totalW = Math.max(limM.width, subBox.width) + 4;
      const limX = (totalW - limM.width) / 2;
      const subX = (totalW - subBox.width) / 2;
      const subY = limM.descent + subBox.ascent + 1.5;

      return {
        width: totalW,
        ascent: limM.ascent,
        descent: subY + subBox.descent + 1,
        ops: [
          { kind: 'text', x: limX, y: 0, text: 'lim', font, color },
          ...offsetOps(subBox.ops, subX, subY),
        ],
      };
    }

    case 'bigop': {
      const isInt = node.op === 'int';
      const limitSize = Math.max(7.2, fontSize * 0.65);
      const supBox = node.sup ? layoutNode(ctx, node.sup, limitSize, color) : null;
      const subBox = node.sub ? layoutNode(ctx, node.sub, limitSize, color) : null;

      if (isInt) {
        // Vector integral S-curve centered around math axis
        const h = fontSize * 1.55;
        const w = Math.max(8, fontSize * 0.58);
        const topY = axisY - h / 2;
        const botY = axisY + h / 2;
        const strokeW = Math.max(1.25, fontSize * 0.09);
        const cx = w * 0.52;
        const d = `M ${(w - 1).toFixed(2)} ${(topY + 1.5).toFixed(2)} C ${(cx - 0.5).toFixed(2)} ${(topY - 1).toFixed(2)} ${(cx + 1).toFixed(2)} ${axisY.toFixed(2)} ${cx.toFixed(2)} ${axisY.toFixed(2)} C ${(cx - 1).toFixed(2)} ${axisY.toFixed(2)} ${(cx + 0.5).toFixed(2)} ${(botY + 1).toFixed(2)} 1.0 ${(botY - 1.5).toFixed(2)}`;

        const ops: MathDrawOp[] = [{ kind: 'path', d, strokeWidth: strokeW, color }];
        let rightEdge = w + 2;
        let ascent = -topY + 1;
        let descent = botY + 1;

        if (supBox) {
          const sx = w + 1;
          const sy = topY + supBox.ascent * 0.72;
          ops.push(...offsetOps(supBox.ops, sx, sy));
          rightEdge = Math.max(rightEdge, sx + supBox.width + 2);
          ascent = Math.max(ascent, -sy + supBox.ascent + 1);
        }
        if (subBox) {
          const bx = w - 0.5;
          const by = botY - subBox.descent * 0.35;
          ops.push(...offsetOps(subBox.ops, bx, by));
          rightEdge = Math.max(rightEdge, bx + subBox.width + 2);
          descent = Math.max(descent, by + subBox.descent + 1);
        }
        return { width: rightEdge, ascent, descent, ops };
      } else {
        // Sigma summation symbol
        const symSize = fontSize * 1.38;
        const symFont = `400 ${symSize.toFixed(1)}px ${MATH_FONT_SERIF}`;
        const symM = measureGlyphMetrics(ctx, '∑', symFont, symSize);
        const symBaseline = symSize * 0.14;
        const symTop = symBaseline - symM.ascent;
        const symBot = symBaseline + symM.descent;

        const totalW = Math.max(symM.width, supBox?.width || 0, subBox?.width || 0) + 4;
        const symX = (totalW - symM.width) / 2;
        const ops: MathDrawOp[] = [
          { kind: 'text', x: symX, y: symBaseline, text: '∑', font: symFont, color },
        ];
        let ascent = -symTop + 1;
        let descent = symBot + 1;

        if (supBox) {
          const sx = (totalW - supBox.width) / 2;
          const sy = symTop - supBox.descent - 1.5;
          ops.push(...offsetOps(supBox.ops, sx, sy));
          ascent = Math.max(ascent, -sy + supBox.ascent + 1);
        }
        if (subBox) {
          const bx = (totalW - subBox.width) / 2;
          const by = symBot + subBox.ascent + 1.5;
          ops.push(...offsetOps(subBox.ops, bx, by));
          descent = Math.max(descent, by + subBox.descent + 1);
        }

        return { width: totalW, ascent, descent, ops };
      }
    }
  }
}

export function layoutMathBox(
  expr: string,
  fontSize: number,
  measureCtx?: CanvasRenderingContext2D,
  color = '#000000'
): MathBox {
  const ctx = measureCtx || getMathMeasureCtx();
  const ast = parseMathExpression(expr);
  return layoutNode(ctx, ast, fontSize, color);
}

export function drawMathBoxToCanvas(
  ctx: CanvasRenderingContext2D,
  box: MathBox,
  leftX: number,
  baselineY: number
): void {
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const op of box.ops) {
    const col = op.color || '#000000';
    if (op.kind === 'text') {
      if (op.rtl) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = col;
        ctx.font = op.font;
        ctx.fillText(
          `\u202B${op.text}\u200F\u202C`,
          leftX + op.x + (op.width ?? 0),
          baselineY + op.y
        );
        ctx.restore();
      } else {
        ctx.fillStyle = col;
        ctx.font = op.font;
        ctx.fillText(op.text, leftX + op.x, baselineY + op.y);
      }
    } else if (op.kind === 'line') {
      ctx.strokeStyle = col;
      ctx.lineWidth = op.strokeWidth;
      ctx.beginPath();
      ctx.moveTo(leftX + op.x1, baselineY + op.y1);
      ctx.lineTo(leftX + op.x2, baselineY + op.y2);
      ctx.stroke();
    } else if (op.kind === 'path') {
      ctx.save();
      ctx.translate(leftX, baselineY);
      ctx.strokeStyle = col;
      ctx.lineWidth = op.strokeWidth;
      const p2d = new Path2D(op.d);
      if (op.fill) {
        ctx.fillStyle = col;
        ctx.fill(p2d);
      } else {
        ctx.stroke(p2d);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

// --- Equation Builder Catalog (Covering Image 1 + Missing Tools + Ready Templates) ---
export interface MathToolItem {
  label: string;
  previewExpr: string;
  insert: string;
  cursorOffsetBack?: number; // how many chars back from end of `insert` to place cursor
  wrapsSelection?: 'frac_num' | 'brace_body' | 'abs_body' | 'paren_body';
  title: string;
}

export interface MathToolGroup {
  id: 'structures' | 'ops_cmp' | 'sets_geo' | 'calc_trig';
  title: string;
  items: MathToolItem[];
}

export const MATH_TOOL_GROUPS: MathToolGroup[] = [
  {
    id: 'structures',
    title: 'الكسور والجذور والأسس والأقواس',
    items: [
      {
        label: 'كسر',
        previewExpr: '\\frac{\\Box}{\\Box}',
        insert: '\\frac{}{}',
        cursorOffsetBack: 3,
        wrapsSelection: 'frac_num',
        title: 'إدراج كسر اعتيادي (بسط ومقام)',
      },
      {
        label: 'جذر تربيعي',
        previewExpr: '\\sqrt{\\Box}',
        insert: '\\sqrt{}',
        cursorOffsetBack: 1,
        wrapsSelection: 'brace_body',
        title: 'جذر تربيعي',
      },
      {
        label: 'جذر تكعيبي',
        previewExpr: '\\sqrt[3]{\\Box}',
        insert: '\\sqrt[3]{}',
        cursorOffsetBack: 1,
        wrapsSelection: 'brace_body',
        title: 'جذر تكعيبي',
      },
      {
        label: 'جذر نوني',
        previewExpr: '\\sqrt[n]{\\Box}',
        insert: '\\sqrt[n]{}',
        cursorOffsetBack: 1,
        wrapsSelection: 'brace_body',
        title: 'جذر نوني',
      },
      {
        label: 'تربيع',
        previewExpr: '\\Box^2',
        insert: '^2',
        title: 'أس تربيعي',
      },
      {
        label: 'تكعيب',
        previewExpr: '\\Box^3',
        insert: '^3',
        title: 'أس تكعيبي',
      },
      {
        label: 'أس نوني',
        previewExpr: '\\Box^n',
        insert: '^{}',
        cursorOffsetBack: 1,
        wrapsSelection: 'brace_body',
        title: 'أس مرفوع لقوة',
      },
      {
        label: 'دليل سفلي',
        previewExpr: '\\Box_n',
        insert: '_{}',
        cursorOffsetBack: 1,
        wrapsSelection: 'brace_body',
        title: 'دليل سفلي مثل x₁ أو xₙ',
      },
      {
        label: 'قيمة مطلقة',
        previewExpr: '\\left|\\Box\\right|',
        insert: '\\left|  \\right|',
        cursorOffsetBack: 8,
        wrapsSelection: 'abs_body',
        title: 'قيمة مطلقة متمددة',
      },
      {
        label: 'أقواس كبيرة',
        previewExpr: '\\left(\\Box\\right)',
        insert: '\\left(  \\right)',
        cursorOffsetBack: 8,
        wrapsSelection: 'paren_body',
        title: 'أقواس تتمدد تلقائياً مع الكسور',
      },
      {
        label: 'x₁',
        previewExpr: 'x_1',
        insert: 'x_1',
        title: 'متغير بدليل 1',
      },
      {
        label: 'x₂',
        previewExpr: 'x_2',
        insert: 'x_2',
        title: 'متغير بدليل 2',
      },
    ],
  },
  {
    id: 'ops_cmp',
    title: 'العمليات والمنطق والمقارنة والمتباينات',
    items: [
      { label: '×', previewExpr: '\\times', insert: ' \\times ', title: 'ضرب' },
      { label: '÷', previewExpr: '\\div', insert: ' \\div ', title: 'قسمة' },
      { label: '±', previewExpr: '\\pm', insert: ' \\pm ', title: 'موجب أو سالب' },
      { label: '≠', previewExpr: '\\neq', insert: ' \\neq ', title: 'لا يساوي' },
      { label: '≈', previewExpr: '\\approx', insert: ' \\approx ', title: 'يساوي تقريباً' },
      { label: '≡', previewExpr: '\\equiv', insert: ' \\equiv ', title: 'يطابق / يكافئ' },
      { label: '∝', previewExpr: '\\propto', insert: ' \\propto ', title: 'يتناسب طردياً' },
      { label: '∴', previewExpr: '\\therefore', insert: ' \\therefore ', title: 'إذن' },
      { label: '∵', previewExpr: '\\because', insert: ' \\because ', title: 'بما أن' },
      { label: '≤', previewExpr: '\\le', insert: ' \\le ', title: 'أصغر أو يساوي' },
      { label: '≥', previewExpr: '\\ge', insert: ' \\ge ', title: 'أكبر أو يساوي' },
      { label: '≪', previewExpr: '\\ll', insert: ' \\ll ', title: 'أصغر بكثير' },
      { label: '≫', previewExpr: '\\gg', insert: ' \\gg ', title: 'أكبر بكثير' },
    ],
  },
  {
    id: 'sets_geo',
    title: 'المجموعات والفترات والهندسة',
    items: [
      { label: '∈', previewExpr: '\\in', insert: ' \\in ', title: 'ينتمي إلى' },
      { label: '∉', previewExpr: '\\notin', insert: ' \\notin ', title: 'لا ينتمي إلى' },
      { label: '⊂', previewExpr: '\\subset', insert: ' \\subset ', title: 'مجموعة جزئية' },
      { label: '⊆', previewExpr: '\\subseteq', insert: ' \\subseteq ', title: 'جزئية أو تساوي' },
      { label: '∪', previewExpr: '\\cup', insert: ' \\cup ', title: 'اتحاد' },
      { label: '∩', previewExpr: '\\cap', insert: ' \\cap ', title: 'تقاطع' },
      { label: '∅', previewExpr: '\\varnothing', insert: '\\varnothing', title: 'المجموعة الخالية (فاي)' },
      { label: 'ℝ', previewExpr: '\\mathbb{R}', insert: '\\mathbb{R}', title: 'مجموعة الأعداد الحقيقية' },
      { label: 'ℤ', previewExpr: '\\mathbb{Z}', insert: '\\mathbb{Z}', title: 'الأعداد الصحيحة' },
      { label: 'ℕ', previewExpr: '\\mathbb{N}', insert: '\\mathbb{N}', title: 'الأعداد الطبيعية' },
      { label: '∞', previewExpr: '\\infty', insert: '\\infty', title: 'ما لا نهاية' },
      { label: '°', previewExpr: '90^\\circ', insert: '^\\circ', title: 'درجة زاوية' },
      { label: '∠', previewExpr: '\\angle', insert: '\\angle ', title: 'زاوية' },
      { label: '△', previewExpr: '\\triangle', insert: '\\triangle ', title: 'مثلث' },
      { label: '∥', previewExpr: '\\parallel', insert: ' \\parallel ', title: 'يوازي' },
      { label: '⊥', previewExpr: '\\perp', insert: ' \\perp ', title: 'عمودي على' },
      { label: 'قطعة AB', previewExpr: '\\overline{AB}', insert: '\\overline{AB}', title: 'قطعة مستقيمة' },
      { label: 'متجه v', previewExpr: '\\vec{v}', insert: '\\vec{v}', title: 'متجه' },
    ],
  },
  {
    id: 'calc_trig',
    title: 'المثلثات والتفاضل والتكامل',
    items: [
      { label: 'sin', previewExpr: '\\sin \\theta', insert: '\\sin ', title: 'جيب الزاوية' },
      { label: 'cos', previewExpr: '\\cos \\theta', insert: '\\cos ', title: 'جيب تمام الزاوية' },
      { label: 'tan', previewExpr: '\\tan \\theta', insert: '\\tan ', title: 'ظل الزاوية' },
      { label: 'log', previewExpr: '\\log x', insert: '\\log ', title: 'لوغاريتم' },
      { label: 'ln', previewExpr: '\\ln x', insert: '\\ln ', title: 'لوغاريتم طبيعي' },
      { label: 'π', previewExpr: '\\pi', insert: '\\pi', title: 'باي (النسبة التقريبية)' },
      { label: 'θ', previewExpr: '\\theta', insert: '\\theta', title: 'ثيتا (زاوية)' },
      { label: 'Δ', previewExpr: '\\Delta', insert: '\\Delta ', title: 'دلتا (المميز / التغير)' },
      { label: '∑', previewExpr: '\\sum_{i=1}^{n}', insert: '\\sum_{i=1}^{n} ', title: 'مجموع' },
      { label: '∫', previewExpr: '\\int', insert: '\\int ', title: 'تكامل غير محدد' },
      { label: '∫ᵃᵇ', previewExpr: '\\int_{a}^{b}', insert: '\\int_{a}^{b} ', title: 'تكامل محدد' },
      { label: 'lim', previewExpr: '\\lim_{x \\to 0}', insert: '\\lim_{x \\to 0} ', title: 'نهاية (غاية)' },
      { label: 'd/dx', previewExpr: '\\frac{d}{dx}', insert: '\\frac{d}{dx} ', title: 'مشتقة بالنسبة إلى x' },
      { label: 'dy/dx', previewExpr: '\\frac{dy}{dx}', insert: '\\frac{dy}{dx}', title: 'مشتقة y بالنسبة إلى x' },
      { label: '→', previewExpr: '\\to', insert: ' \\to ', title: 'يقترب من / يؤدي إلى' },
    ],
  },
];

export interface MathTemplatePreset {
  label: string;
  expr: string;
}

export const MATH_QUICK_TEMPLATES: MathTemplatePreset[] = [
  { label: 'دالة تربيعية', expr: 'f(x) = 2x^2 - 5x + 3' },
  { label: 'مقدار كسري', expr: '\\frac{x_1 + x_2}{2}' },
  { label: 'القانون العام (الدستور)', expr: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'انتماء للمجموعة الحقيقية', expr: 'x \\in \\mathbb{R}' },
  { label: 'معادلة الدائرة / فيثاغورس', expr: 'c^2 = a^2 + b^2' },
  { label: 'ميل المستقيم', expr: 'm = \\frac{y_2 - y_1}{x_2 - x_1}' },
  { label: 'متباينة', expr: '-3 \\le 2x + 1 < 7' },
  { label: 'نهاية مثلثية', expr: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1' },
  { label: 'تكامل محدد', expr: '\\int_{0}^{2} (3x^2 + 1) dx' },
];

// --- Mixed Text + Inline Math Line Wrapping & Canvas Rendering ---
export interface MixedLineTextRun {
  kind: 'text';
  text: string;
  bold: boolean;
  underline: boolean;
  color: string;
  width: number;
}

export interface MixedLineMathRun {
  kind: 'math';
  raw: string;
  box: MathBox;
  width: number; // includes 4px padding on left and right (box.width + 8)
}

export interface MixedLineBlankRun {
  kind: 'blank';
  style: 'solid' | 'dotted';
  width: number;
}

export type MixedLineRun =
  | MixedLineTextRun
  | MixedLineMathRun
  | MixedLineBlankRun;

export interface WrappedMixedLine {
  runs: MixedLineRun[];
  totalWidth: number;
  ascent: number;
  descent: number;
  lineHeight: number;
}

type MixedAtom =
  | {
      kind: 'text';
      text: string;
      bold: boolean;
      underline: boolean;
      color: string;
      width: number;
      isSpace: boolean;
    }
  | { kind: 'math'; raw: string; box: MathBox; width: number; isSpace: false }
  | { kind: 'blank'; style: 'solid' | 'dotted'; width: number; isSpace: false };

export function wrapMixedTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  fontSize: number,
  textFontFamily: string,
  isRtl: boolean,
  baseBold: boolean,
  baseLineHeight: number
): WrappedMixedLine[] {
  const effectiveRtl = isRtl || hasArabicText(rawText);
  const isArabicPaperFont =
    effectiveRtl ||
    textFontFamily.includes('Scheherazade') ||
    textFontFamily.includes('Lateef') ||
    textFontFamily.includes('ExamArabic');
  const effectiveFont =
    effectiveRtl &&
    !textFontFamily.includes('Scheherazade') &&
    !textFontFamily.includes('ExamArabic') &&
    !textFontFamily.includes('Cairo')
      ? MATH_FONT_SANS
      : textFontFamily;

  // Preserve explicit '\n' paragraph breaks cleanly
  const paragraphs = rawText.replace(/\r\n/g, '\n').split('\n');
  const allWrappedLines: WrappedMixedLine[] = [];

  for (const para of paragraphs) {
    if (para === '') {
      allWrappedLines.push({
        runs: [],
        totalWidth: 0,
        ascent: fontSize * 0.8,
        descent: fontSize * 0.24,
        lineHeight: baseLineHeight,
      });
      continue;
    }

    const segments = splitTextAndMath(para);
    const atoms: MixedAtom[] = [];
    const weightDefault = '400';

    const measureText = (t: string, bold: boolean) => {
      const f = isArabicPaperFont ? (bold ? MATH_FONT_SANS_BOLD : effectiveFont) : effectiveFont;
      ctx.font = `${bold ? '700' : weightDefault} ${fontSize}px ${f}`;
      return ctx.measureText(t).width;
    };

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      if (seg.kind === 'math') {
        const box = layoutMathBox(seg.raw, fontSize, ctx, '#000000');
        atoms.push({
          kind: 'math',
          raw: seg.raw,
          box,
          width: box.width + 8,
          isSpace: false,
        });
      } else if (seg.kind === 'blank') {
        atoms.push({
          kind: 'blank',
          style: seg.style,
          width: 90,
          isSpace: false,
        });
      } else {
        let cleanSeg = seg.value;
        // Avoid double spaces around math boxes only for single auto-spaces; preserve intentional 2+ spaces
        if (sIdx > 0 && segments[sIdx - 1].kind === 'math' && /^[ \t](?![ \t])/.test(cleanSeg)) {
          cleanSeg = cleanSeg.slice(1);
        }
        if (sIdx < segments.length - 1 && segments[sIdx + 1].kind === 'math' && /(?:^|[^ \t])[ \t]$/.test(cleanSeg)) {
          cleanSeg = cleanSeg.slice(0, -1);
        }
        if (!cleanSeg) continue;

        const richRuns = parseRichInlineRuns(cleanSeg, {
          bold: baseBold,
          underline: false,
          color: '#000000',
        });
        for (const rRun of richRuns) {
          const parts = rRun.text.match(/\S+|[ \t]+/g) || [];
          for (const p of parts) {
            const isSpace = p.trim() === '';
            atoms.push({
              kind: 'text',
              text: p,
              bold: rRun.bold,
              underline: rRun.underline,
              color: rRun.color,
              width: measureText(p, rRun.bold),
              isSpace,
            });
          }
        }
      }
    }

    const rawLines: MixedAtom[][] = [];
    let curLine: MixedAtom[] = [];
    let curW = 0;
    let isWrappedLine = false;

    for (let aIdx = 0; aIdx < atoms.length; aIdx++) {
      const atom = atoms[aIdx];
      if (curLine.length === 0 && isWrappedLine && atom.isSpace) continue;

      if (atom.kind === 'blank') {
        const isTrailingBlank = !atoms.slice(aIdx + 1).some((a) => !a.isSpace);
        if (isTrailingBlank) {
          const remainingW = maxWidth - curW;
          if (curLine.length > 0 && remainingW < 60) {
            while (curLine.length > 0 && curLine[curLine.length - 1].isSpace) {
              curLine.pop();
            }
            if (curLine.length > 0) rawLines.push(curLine);
            curLine = [{ ...atom, width: Math.max(60, maxWidth) }];
            curW = curLine[0].width;
            isWrappedLine = true;
          } else {
            const stretchedW = Math.max(60, remainingW);
            curLine.push({ ...atom, width: stretchedW });
            curW += stretchedW;
          }
          continue;
        }
      }

      if (curLine.length > 0 && !atom.isSpace && curW + atom.width > maxWidth) {
        while (curLine.length > 0 && curLine[curLine.length - 1].isSpace) {
          curLine.pop();
        }
        if (curLine.length > 0) {
          rawLines.push(curLine);
        }
        curLine = [atom];
        curW = atom.width;
        isWrappedLine = true;
      } else {
        curLine.push(atom);
        curW += atom.width;
      }
    }

    if (curLine.length > 0) {
      rawLines.push(curLine);
    }
    if (rawLines.length === 0) {
      rawLines.push([]);
    }

    for (const lineAtoms of rawLines) {
      const runs: MixedLineRun[] = [];
      for (const atom of lineAtoms) {
        if (atom.kind === 'math') {
          runs.push({ kind: 'math', raw: atom.raw, box: atom.box, width: atom.width });
        } else if (atom.kind === 'blank') {
          runs.push({ kind: 'blank', style: atom.style, width: atom.width });
        } else {
          const prev = runs[runs.length - 1];
          if (
            prev &&
            prev.kind === 'text' &&
            prev.bold === atom.bold &&
            prev.underline === atom.underline &&
            prev.color === atom.color
          ) {
            prev.text += atom.text;
            prev.width = measureText(prev.text, prev.bold);
          } else {
            runs.push({
              kind: 'text',
              text: atom.text,
              bold: atom.bold,
              underline: atom.underline,
              color: atom.color,
              width: atom.width,
            });
          }
        }
      }

      // Trim single auto-space only where RTL text runs touch math boxes (keep intentional 2+ spaces!)
      if (effectiveRtl) {
        for (let rIdx = 0; rIdx < runs.length; rIdx++) {
          const run = runs[rIdx];
          if (run.kind === 'text') {
            let nextTxt = run.text;
            if (rIdx > 0 && runs[rIdx - 1].kind === 'math' && /^[ \t](?![ \t])/.test(nextTxt)) {
              nextTxt = nextTxt.slice(1);
            }
            if (rIdx < runs.length - 1 && runs[rIdx + 1].kind === 'math' && /(?:^|[^ \t])[ \t]$/.test(nextTxt)) {
              nextTxt = nextTxt.slice(0, -1);
            }
            if (nextTxt !== run.text) {
              run.text = nextTxt;
              run.width = measureText(nextTxt, run.bold);
            }
          }
        }
      }

      let totalWidth = 0;
      let maxAscent = fontSize * 0.8;
      let maxDescent = fontSize * 0.24;

      for (const run of runs) {
        totalWidth += run.width;
        if (run.kind === 'math') {
          if (run.box.ascent > maxAscent) maxAscent = run.box.ascent;
          if (run.box.descent > maxDescent) maxDescent = run.box.descent;
        }
      }

      const lineHeight = Math.max(baseLineHeight, Math.ceil(maxAscent + maxDescent + 4));
      allWrappedLines.push({
        runs,
        totalWidth,
        ascent: maxAscent,
        descent: maxDescent,
        lineHeight,
      });
    }
  }

  return allWrappedLines.length > 0
    ? allWrappedLines
    : [
        {
          runs: [],
          totalWidth: 0,
          ascent: fontSize * 0.8,
          descent: fontSize * 0.24,
          lineHeight: baseLineHeight,
        },
      ];
}

export function drawMixedLineOnCanvas(
  ctx: CanvasRenderingContext2D,
  line: WrappedMixedLine,
  anchorX: number,
  topY: number,
  fontSize: number,
  textFontFamily: string,
  isRtl: boolean
): void {
  const lineHasArabic = line.runs.some(
    (r) => r.kind === 'text' && hasArabicText(r.text)
  );
  const effectiveRtl = isRtl || lineHasArabic;
  const isArabicPaperFont =
    effectiveRtl ||
    textFontFamily.includes('Scheherazade') ||
    textFontFamily.includes('Lateef') ||
    textFontFamily.includes('ExamArabic');
  const effectiveFont =
    effectiveRtl &&
    !textFontFamily.includes('Scheherazade') &&
    !textFontFamily.includes('ExamArabic') &&
    !textFontFamily.includes('Cairo')
      ? MATH_FONT_SANS
      : textFontFamily;

  const baselineY =
    topY +
    line.ascent +
    Math.max(1, (line.lineHeight - (line.ascent + line.descent)) / 2);
  const weightDefault = '400';

  if (effectiveRtl) {
    let cursorX = anchorX;
    for (const run of line.runs) {
      if (run.kind === 'text') {
        if (run.text) {
          ctx.save();
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'alphabetic';
          const runCol = run.color || '#000000';
          ctx.fillStyle = runCol;
          const runFont = isArabicPaperFont && run.bold ? MATH_FONT_SANS_BOLD : effectiveFont;
          ctx.font = `${run.bold ? '700' : weightDefault} ${fontSize}px ${runFont}`;
          const chunks = run.text.split(/([ \t]{2,}|^[ \t]+|[ \t]+$)/).filter(Boolean);
          let localX = cursorX;
          for (const chunk of chunks) {
            const cw = ctx.measureText(chunk).width;
            if (!/^[ \t]+$/.test(chunk)) {
              const rtlRun = `\u202B${chunk}\u200F\u202C`;
              ctx.fillText(rtlRun, localX, baselineY);
            }
            localX -= cw;
          }
          if (run.underline && run.text.trim()) {
            const uy = baselineY + Math.max(2.5, fontSize * 0.24);
            ctx.beginPath();
            ctx.strokeStyle = runCol;
            ctx.lineWidth = Math.max(0.9, fontSize * 0.065);
            ctx.moveTo(cursorX - run.width, uy);
            ctx.lineTo(cursorX, uy);
            ctx.stroke();
          }
          ctx.restore();
        }
        cursorX -= run.width;
      } else if (run.kind === 'blank') {
        ctx.save();
        const lineY = baselineY + 1;
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
        if (run.style === 'dotted') {
          ctx.lineWidth = 1.65;
          ctx.lineCap = 'round';
          ctx.setLineDash([1.4, 4.6]);
        } else {
          ctx.lineWidth = 1.25;
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(cursorX - 6, lineY);
        ctx.lineTo(Math.min(cursorX - 10, cursorX - run.width + 8), lineY);
        ctx.stroke();
        ctx.restore();
        cursorX -= run.width;
      } else {
        drawMathBoxToCanvas(ctx, run.box, cursorX - run.box.width - 4, baselineY);
        cursorX -= run.width;
      }
    }
  } else {
    let cursorX = anchorX;
    for (const run of line.runs) {
      if (run.kind === 'text') {
        if (run.text) {
          ctx.save();
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          const runCol = run.color || '#000000';
          ctx.fillStyle = runCol;
          const runFont = isArabicPaperFont && run.bold ? MATH_FONT_SANS_BOLD : effectiveFont;
          ctx.font = `${run.bold ? '700' : weightDefault} ${fontSize}px ${runFont}`;
          const chunks = run.text.split(/([ \t]{2,}|^[ \t]+|[ \t]+$)/).filter(Boolean);
          let localX = cursorX;
          for (const chunk of chunks) {
            const cw = ctx.measureText(chunk).width;
            if (!/^[ \t]+$/.test(chunk)) {
              ctx.fillText(chunk, localX, baselineY);
            }
            localX += cw;
          }
          if (run.underline && run.text.trim()) {
            const uy = baselineY + Math.max(2, fontSize * 0.16);
            ctx.beginPath();
            ctx.strokeStyle = runCol;
            ctx.lineWidth = Math.max(0.9, fontSize * 0.065);
            ctx.moveTo(cursorX, uy);
            ctx.lineTo(cursorX + run.width, uy);
            ctx.stroke();
          }
          ctx.restore();
        }
        cursorX += run.width;
      } else if (run.kind === 'blank') {
        ctx.save();
        const lineY = baselineY + 1;
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
        if (run.style === 'dotted') {
          ctx.lineWidth = 1.65;
          ctx.lineCap = 'round';
          ctx.setLineDash([1.4, 4.6]);
        } else {
          ctx.lineWidth = 1.25;
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(cursorX + 6, lineY);
        ctx.lineTo(Math.max(cursorX + 10, cursorX + run.width - 8), lineY);
        ctx.stroke();
        ctx.restore();
        cursorX += run.width;
      } else {
        drawMathBoxToCanvas(ctx, run.box, cursorX + 4, baselineY);
        cursorX += run.width;
      }
    }
  }
}

