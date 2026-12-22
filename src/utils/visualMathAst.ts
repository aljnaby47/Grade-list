import { MathNode, parseMathExpression } from './examMath';

export interface VMathRow {
  id: string;
  items: VMathItem[];
}

export type VMathItem =
  | {
      id: string;
      kind: 'sym';
      text: string;
      latex?: string;
      italic?: boolean;
      rtl?: boolean;
    }
  | { id: string; kind: 'frac'; num: VMathRow; den: VMathRow }
  | { id: string; kind: 'sqrt'; deg?: VMathRow; body: VMathRow }
  | { id: string; kind: 'scripts'; base: VMathRow; sub?: VMathRow; sup?: VMathRow }
  | {
      id: string;
      kind: 'bigop';
      op: 'sum' | 'int';
      hasLimits: boolean;
      sub: VMathRow;
      sup: VMathRow;
    }
  | { id: string; kind: 'lim'; sub: VMathRow }
  | { id: string; kind: 'delim'; left: string; right: string; body: VMathRow }
  | { id: string; kind: 'overline'; body: VMathRow }
  | { id: string; kind: 'vec'; body: VMathRow };

export interface VMathCursor {
  rowId: string;
  index: number;
}

let idCounter = 1;
function uid(prefix = 'vm'): string {
  return `${prefix}_${idCounter++}_${Math.random().toString(36).slice(2, 6)}`;
}

const ARABIC_CH_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u064B-\u065F\u0670]/;

export function createEmptyVRow(items: VMathItem[] = []): VMathRow {
  return { id: uid('row'), items };
}

export function makeVSym(text: string, latex?: string): VMathItem {
  const isItalic = /^[A-Za-z]$/.test(text);
  const rtl = ARABIC_CH_RE.test(text);
  return {
    id: uid('sym'),
    kind: 'sym',
    text,
    latex,
    italic: isItalic,
    rtl,
  };
}

// Ordered list of child rows inside any VMathItem (for linear navigation & Tab jumping)
function getChildRows(item: VMathItem): VMathRow[] {
  switch (item.kind) {
    case 'sym':
      return [];
    case 'frac':
      return [item.num, item.den];
    case 'sqrt':
      return item.deg ? [item.deg, item.body] : [item.body];
    case 'scripts': {
      const out: VMathRow[] = [item.base];
      if (item.sub) out.push(item.sub);
      if (item.sup) out.push(item.sup);
      return out;
    }
    case 'bigop':
      return item.hasLimits ? [item.sub, item.sup] : [];
    case 'lim':
      return [item.sub];
    case 'delim':
    case 'overline':
    case 'vec':
      return [item.body];
  }
}

function mapChildRows(item: VMathItem, fn: (row: VMathRow) => VMathRow): VMathItem {
  switch (item.kind) {
    case 'sym':
      return item;
    case 'frac':
      return { ...item, num: fn(item.num), den: fn(item.den) };
    case 'sqrt':
      return {
        ...item,
        deg: item.deg ? fn(item.deg) : undefined,
        body: fn(item.body),
      };
    case 'scripts':
      return {
        ...item,
        base: fn(item.base),
        sub: item.sub ? fn(item.sub) : undefined,
        sup: item.sup ? fn(item.sup) : undefined,
      };
    case 'bigop':
      return item.hasLimits
        ? { ...item, sub: fn(item.sub), sup: fn(item.sup) }
        : item;
    case 'lim':
      return { ...item, sub: fn(item.sub) };
    case 'delim':
    case 'overline':
    case 'vec':
      return { ...item, body: fn(item.body) };
  }
}

export function findRowById(root: VMathRow, rowId: string): VMathRow | null {
  if (root.id === rowId) return root;
  for (const item of root.items) {
    for (const child of getChildRows(item)) {
      const found = findRowById(child, rowId);
      if (found) return found;
    }
  }
  return null;
}

function updateRowInTree(
  root: VMathRow,
  targetRowId: string,
  updater: (row: VMathRow) => VMathRow
): VMathRow {
  if (root.id === targetRowId) {
    return updater(root);
  }
  let changed = false;
  const nextItems = root.items.map((item) => {
    const children = getChildRows(item);
    if (children.length === 0) return item;
    const updatedItem = mapChildRows(item, (cRow) => {
      const nextChild = updateRowInTree(cRow, targetRowId, updater);
      if (nextChild !== cRow) changed = true;
      return nextChild;
    });
    return updatedItem;
  });
  return changed ? { ...root, items: nextItems } : root;
}

// Collect all linear cursor stops in visual Left-to-Right traversal order
function collectLinearStops(row: VMathRow): VMathCursor[] {
  const stops: VMathCursor[] = [{ rowId: row.id, index: 0 }];
  for (let i = 0; i < row.items.length; i++) {
    const item = row.items[i];
    const children = getChildRows(item);
    for (const child of children) {
      stops.push(...collectLinearStops(child));
    }
    stops.push({ rowId: row.id, index: i + 1 });
  }
  return stops;
}

function collectAllRows(row: VMathRow): VMathRow[] {
  const rows: VMathRow[] = [row];
  for (const item of row.items) {
    for (const c of getChildRows(item)) {
      rows.push(...collectAllRows(c));
    }
  }
  return rows;
}

export function getFirstCursor(root: VMathRow): VMathCursor {
  return { rowId: root.id, index: 0 };
}

export function getLastCursor(root: VMathRow): VMathCursor {
  return { rowId: root.id, index: root.items.length };
}

export function moveCursorHorizontal(
  root: VMathRow,
  cursor: VMathCursor,
  dir: -1 | 1
): VMathCursor {
  const stops = collectLinearStops(root);
  const curIdx = stops.findIndex(
    (s) => s.rowId === cursor.rowId && s.index === cursor.index
  );
  if (curIdx === -1) return getLastCursor(root);
  const nextIdx = Math.max(0, Math.min(stops.length - 1, curIdx + dir));
  return stops[nextIdx];
}

export function jumpToNextEmptyOrSlot(
  root: VMathRow,
  cursor: VMathCursor
): VMathCursor {
  const rows = collectAllRows(root);
  const curRowIdx = rows.findIndex((r) => r.id === cursor.rowId);

  // First prefer the next empty slot after current row
  for (let offset = 1; offset <= rows.length; offset++) {
    const candidate = rows[(Math.max(0, curRowIdx) + offset) % rows.length];
    if (candidate.id !== cursor.rowId && candidate.items.length === 0) {
      return { rowId: candidate.id, index: 0 };
    }
  }

  // Next move to the next child row, or end of root
  if (curRowIdx !== -1 && curRowIdx + 1 < rows.length) {
    const nextRow = rows[curRowIdx + 1];
    return { rowId: nextRow.id, index: nextRow.items.length };
  }
  return { rowId: root.id, index: root.items.length };
}

export function insertItemsAtCursor(
  root: VMathRow,
  cursor: VMathCursor,
  newItems: VMathItem[],
  targetCursorAfter?: VMathCursor
): { root: VMathRow; cursor: VMathCursor } {
  const nextRoot = updateRowInTree(root, cursor.rowId, (row) => {
    const idx = Math.max(0, Math.min(row.items.length, cursor.index));
    const items = [
      ...row.items.slice(0, idx),
      ...newItems,
      ...row.items.slice(idx),
    ];
    return { ...row, items };
  });

  if (targetCursorAfter) {
    return { root: nextRoot, cursor: targetCursorAfter };
  }
  return {
    root: nextRoot,
    cursor: { rowId: cursor.rowId, index: cursor.index + newItems.length },
  };
}

export function insertSymbolAtCursor(
  root: VMathRow,
  cursor: VMathCursor,
  text: string,
  latex?: string
): { root: VMathRow; cursor: VMathCursor } {
  const item = makeVSym(text, latex);
  return insertItemsAtCursor(root, cursor, [item]);
}

export function insertTextAtCursor(
  root: VMathRow,
  cursor: VMathCursor,
  str: string
): { root: VMathRow; cursor: VMathCursor } {
  const cleaned = str.replace(/\u200B/g, '');
  if (!cleaned) return { root, cursor };
  const chars = Array.from(cleaned);
  const items = chars.map((ch) => makeVSym(ch));
  return insertItemsAtCursor(root, cursor, items);
}

export function replaceComposingRange(
  root: VMathRow,
  anchor: VMathCursor,
  removeCount: number,
  nextText: string
): { root: VMathRow; cursor: VMathCursor; insertedCount: number } {
  const cleaned = nextText.replace(/\u200B/g, '');
  const newItems = Array.from(cleaned).map((ch) => makeVSym(ch));
  const row = findRowById(root, anchor.rowId);
  if (!row) {
    const fallbackAnchor = getLastCursor(root);
    const nextRoot = updateRowInTree(root, fallbackAnchor.rowId, (r) => ({
      ...r,
      items: [...r.items, ...newItems],
    }));
    return {
      root: nextRoot,
      cursor: {
        rowId: fallbackAnchor.rowId,
        index: fallbackAnchor.index + newItems.length,
      },
      insertedCount: newItems.length,
    };
  }
  const safeStart = Math.max(0, Math.min(row.items.length, anchor.index));
  const safeRemove = Math.max(
    0,
    Math.min(removeCount, row.items.length - safeStart)
  );
  const nextRoot = updateRowInTree(root, anchor.rowId, (r) => ({
    ...r,
    items: [
      ...r.items.slice(0, safeStart),
      ...newItems,
      ...r.items.slice(safeStart + safeRemove),
    ],
  }));
  return {
    root: nextRoot,
    cursor: { rowId: anchor.rowId, index: safeStart + newItems.length },
    insertedCount: newItems.length,
  };
}

export type VMathToolKey =
  | 'frac'
  | 'sqrt'
  | 'cbrt'
  | 'nroot'
  | 'sq'
  | 'cube'
  | 'pow'
  | 'sub'
  | 'abs'
  | 'parens'
  | 'sum'
  | 'int'
  | 'int_def'
  | 'lim'
  | 'overline'
  | 'vec'
  | 'ddx'
  | 'dydx'
  | 'x1'
  | 'x2';

export function insertStructureAtCursor(
  root: VMathRow,
  cursor: VMathCursor,
  tool: VMathToolKey
): { root: VMathRow; cursor: VMathCursor } {
  const activeRow = findRowById(root, cursor.rowId);
  const idx = activeRow
    ? Math.max(0, Math.min(activeRow.items.length, cursor.index))
    : 0;

  if (tool === 'frac') {
    const num = createEmptyVRow();
    const den = createEmptyVRow();
    const node: VMathItem = { id: uid('frac'), kind: 'frac', num, den };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: num.id,
      index: 0,
    });
  }

  if (tool === 'ddx' || tool === 'dydx') {
    const topSym = tool === 'ddx' ? [makeVSym('d')] : [makeVSym('d'), makeVSym('y')];
    const num = createEmptyVRow(topSym);
    const den = createEmptyVRow([makeVSym('d'), makeVSym('x')]);
    const node: VMathItem = { id: uid('frac'), kind: 'frac', num, den };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: cursor.rowId,
      index: idx + 1,
    });
  }

  if (tool === 'sqrt') {
    const body = createEmptyVRow();
    const node: VMathItem = { id: uid('sqrt'), kind: 'sqrt', body };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: body.id,
      index: 0,
    });
  }

  if (tool === 'cbrt') {
    const deg = createEmptyVRow([makeVSym('3')]);
    const body = createEmptyVRow();
    const node: VMathItem = { id: uid('sqrt'), kind: 'sqrt', deg, body };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: body.id,
      index: 0,
    });
  }

  if (tool === 'nroot') {
    const deg = createEmptyVRow();
    const body = createEmptyVRow();
    const node: VMathItem = { id: uid('sqrt'), kind: 'sqrt', deg, body };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: deg.id,
      index: 0,
    });
  }

  if (tool === 'abs' || tool === 'parens') {
    const body = createEmptyVRow();
    const node: VMathItem = {
      id: uid('delim'),
      kind: 'delim',
      left: tool === 'abs' ? '|' : '(',
      right: tool === 'abs' ? '|' : ')',
      body,
    };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: body.id,
      index: 0,
    });
  }

  if (tool === 'overline') {
    const body = createEmptyVRow([makeVSym('A'), makeVSym('B')]);
    const node: VMathItem = { id: uid('ol'), kind: 'overline', body };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: body.id,
      index: body.items.length,
    });
  }

  if (tool === 'vec') {
    const body = createEmptyVRow([makeVSym('v')]);
    const node: VMathItem = { id: uid('vec'), kind: 'vec', body };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: body.id,
      index: body.items.length,
    });
  }

  if (tool === 'sum') {
    const sub = createEmptyVRow([makeVSym('i'), makeVSym('='), makeVSym('1')]);
    const sup = createEmptyVRow([makeVSym('n')]);
    const node: VMathItem = {
      id: uid('sum'),
      kind: 'bigop',
      op: 'sum',
      hasLimits: true,
      sub,
      sup,
    };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: cursor.rowId,
      index: idx + 1,
    });
  }

  if (tool === 'int') {
    const node: VMathItem = {
      id: uid('int'),
      kind: 'bigop',
      op: 'int',
      hasLimits: false,
      sub: createEmptyVRow(),
      sup: createEmptyVRow(),
    };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: cursor.rowId,
      index: idx + 1,
    });
  }

  if (tool === 'int_def') {
    const sub = createEmptyVRow([makeVSym('a')]);
    const sup = createEmptyVRow([makeVSym('b')]);
    const node: VMathItem = {
      id: uid('int'),
      kind: 'bigop',
      op: 'int',
      hasLimits: true,
      sub,
      sup,
    };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: sub.id,
      index: sub.items.length,
    });
  }

  if (tool === 'lim') {
    const sub = createEmptyVRow([
      makeVSym('x'),
      makeVSym('→', '\\to'),
      makeVSym('0'),
    ]);
    const node: VMathItem = { id: uid('lim'), kind: 'lim', sub };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: sub.id,
      index: sub.items.length,
    });
  }

  if (tool === 'x1' || tool === 'x2') {
    const base = createEmptyVRow([makeVSym('x')]);
    const sub = createEmptyVRow([makeVSym(tool === 'x1' ? '1' : '2')]);
    const node: VMathItem = { id: uid('scr'), kind: 'scripts', base, sub };
    return insertItemsAtCursor(root, cursor, [node], {
      rowId: cursor.rowId,
      index: idx + 1,
    });
  }

  // Superscripts & Subscripts: auto-attach to immediate preceding atom when sensible
  if (tool === 'sq' || tool === 'cube' || tool === 'pow' || tool === 'sub') {
    const prevItem = activeRow && idx > 0 ? activeRow.items[idx - 1] : null;
    const isOperatorSym =
      prevItem?.kind === 'sym' &&
      '+-−=<>*×÷±≠≈≤≥∈∉⊂⊆∪∩→←↑↓⇢⇠⇒⇔()'.includes(prevItem.text.trim());

    const canPullPrev = prevItem !== null && !isOperatorSym;

    // If previous item is already scripts and just needs the other slot
    if (prevItem && prevItem.kind === 'scripts') {
      if ((tool === 'pow' || tool === 'sq' || tool === 'cube') && !prevItem.sup) {
        const supRow =
          tool === 'sq'
            ? createEmptyVRow([makeVSym('2')])
            : tool === 'cube'
            ? createEmptyVRow([makeVSym('3')])
            : createEmptyVRow();
        const nextRoot = updateRowInTree(root, cursor.rowId, (row) => {
          const items = [...row.items];
          items[idx - 1] = { ...prevItem, sup: supRow };
          return { ...row, items };
        });
        return {
          root: nextRoot,
          cursor:
            tool === 'pow'
              ? { rowId: supRow.id, index: 0 }
              : { rowId: cursor.rowId, index: idx },
        };
      }
      if (tool === 'sub' && !prevItem.sub) {
        const subRow = createEmptyVRow();
        const nextRoot = updateRowInTree(root, cursor.rowId, (row) => {
          const items = [...row.items];
          items[idx - 1] = { ...prevItem, sub: subRow };
          return { ...row, items };
        });
        return { root: nextRoot, cursor: { rowId: subRow.id, index: 0 } };
      }
    }

    const baseRow = canPullPrev ? createEmptyVRow([prevItem!]) : createEmptyVRow();
    const isSup = tool === 'sq' || tool === 'cube' || tool === 'pow';
    const supRow = isSup
      ? tool === 'sq'
        ? createEmptyVRow([makeVSym('2')])
        : tool === 'cube'
        ? createEmptyVRow([makeVSym('3')])
        : createEmptyVRow()
      : undefined;
    const subRow = tool === 'sub' ? createEmptyVRow() : undefined;

    const scrNode: VMathItem = {
      id: uid('scr'),
      kind: 'scripts',
      base: baseRow,
      sup: supRow,
      sub: subRow,
    };

    const nextRoot = updateRowInTree(root, cursor.rowId, (row) => {
      const sliceBefore = canPullPrev ? row.items.slice(0, idx - 1) : row.items.slice(0, idx);
      const sliceAfter = row.items.slice(idx);
      return { ...row, items: [...sliceBefore, scrNode, ...sliceAfter] };
    });

    const newCursorIdx = canPullPrev ? idx : idx + 1;
    if (!canPullPrev) {
      return { root: nextRoot, cursor: { rowId: baseRow.id, index: 0 } };
    }
    if (tool === 'pow' && supRow) {
      return { root: nextRoot, cursor: { rowId: supRow.id, index: 0 } };
    }
    if (tool === 'sub' && subRow) {
      return { root: nextRoot, cursor: { rowId: subRow.id, index: 0 } };
    }
    return { root: nextRoot, cursor: { rowId: cursor.rowId, index: newCursorIdx } };
  }

  return { root, cursor };
}

export function backspaceAtCursor(
  root: VMathRow,
  cursor: VMathCursor
): { root: VMathRow; cursor: VMathCursor } {
  const row = findRowById(root, cursor.rowId);
  if (!row) return { root, cursor };

  if (cursor.index > 0) {
    const nextRoot = updateRowInTree(root, cursor.rowId, (r) => ({
      ...r,
      items: [
        ...r.items.slice(0, cursor.index - 1),
        ...r.items.slice(cursor.index),
      ],
    }));
    return {
      root: nextRoot,
      cursor: { rowId: cursor.rowId, index: cursor.index - 1 },
    };
  }

  // At index 0 of a nested slot: step backward to the previous stop so user can backspace cleanly
  const prev = moveCursorHorizontal(root, cursor, -1);
  if (prev.rowId !== cursor.rowId || prev.index !== cursor.index) {
    return { root, cursor: prev };
  }
  return { root, cursor };
}

// --- Serialization: Visual AST -> Hidden LaTeX Engine Format ---

const SYMBOL_TO_LATEX: Record<string, string> = {
  '×': '\\times',
  '÷': '\\div',
  '±': '\\pm',
  '≠': '\\neq',
  '≈': '\\approx',
  '≡': '\\equiv',
  '∝': '\\propto',
  '∴': '\\therefore',
  '∵': '\\because',
  '≤': '\\le',
  '≥': '\\ge',
  '≪': '\\ll',
  '≫': '\\gg',
  '∈': '\\in',
  '∉': '\\notin',
  '⊂': '\\subset',
  '⊆': '\\subseteq',
  '∪': '\\cup',
  '∩': '\\cap',
  '∅': '\\varnothing',
  'ℝ': '\\mathbb{R}',
  'ℤ': '\\mathbb{Z}',
  'ℕ': '\\mathbb{N}',
  'ℚ': '\\mathbb{Q}',
  'ℂ': '\\mathbb{C}',
  '∞': '\\infty',
  '°': '^\\circ',
  '∠': '\\angle',
  '△': '\\triangle',
  '∥': '\\parallel',
  '⊥': '\\perp',
  'π': '\\pi',
  'θ': '\\theta',
  'α': '\\alpha',
  'β': '\\beta',
  'Δ': '\\Delta',
  '→': '\\to',
  '←': '\\leftarrow',
  '↑': '\\uparrow',
  '↓': '\\downarrow',
  '⇢': '\\dashrightarrow',
  '⇠': '\\dashleftarrow',
  '⇒': '\\Rightarrow',
  '⇔': '\\Leftrightarrow',
};

const FUNCTIONS_WITH_SPACE = new Set([
  'sin',
  'cos',
  'tan',
  'log',
  'ln',
]);

export function vmathToLatex(row: VMathRow): string {
  if (!row.items.length) return '';
  const parts: string[] = [];

  for (let i = 0; i < row.items.length; i++) {
    const item = row.items[i];

    // Coalesce consecutive Arabic characters into one unbroken Arabic phrase!
    if (item.kind === 'sym' && (item.rtl || item.text === ' ')) {
      let arabicBuf = '';
      let j = i;
      let sawArabic = Boolean(item.rtl);
      while (j < row.items.length) {
        const cur = row.items[j];
        if (cur.kind === 'sym' && (cur.rtl || cur.text === ' ')) {
          if (cur.rtl) sawArabic = true;
          arabicBuf += cur.text;
          j++;
        } else {
          break;
        }
      }
      if (sawArabic) {
        parts.push(arabicBuf);
        i = j - 1;
        continue;
      }
    }

    switch (item.kind) {
      case 'sym': {
        const raw = item.latex ?? SYMBOL_TO_LATEX[item.text] ?? item.text;
        const clean = raw.trim();
        if (FUNCTIONS_WITH_SPACE.has(clean)) {
          parts.push(`\\${clean} `);
        } else if (raw.startsWith('\\')) {
          parts.push(` ${raw} `);
        } else if ('+-−=<>'.includes(raw)) {
          parts.push(` ${raw === '−' ? '-' : raw} `);
        } else {
          parts.push(raw);
        }
        break;
      }
      case 'frac': {
        const numStr = vmathToLatex(item.num).trim() || '\\Box';
        const denStr = vmathToLatex(item.den).trim() || '\\Box';
        parts.push(`\\frac{${numStr}}{${denStr}}`);
        break;
      }
      case 'sqrt': {
        const bodyStr = vmathToLatex(item.body).trim() || '\\Box';
        if (item.deg) {
          const degStr = vmathToLatex(item.deg).trim() || 'n';
          parts.push(`\\sqrt[${degStr}]{${bodyStr}}`);
        } else {
          parts.push(`\\sqrt{${bodyStr}}`);
        }
        break;
      }
      case 'scripts': {
        const baseStr = vmathToLatex(item.base).trim() || '\\Box';
        const needsGroup =
          item.base.items.length > 1 ||
          (item.base.items[0]?.kind === 'frac');
        let out = needsGroup ? `{${baseStr}}` : baseStr;
        if (item.sub) {
          out += `_{${vmathToLatex(item.sub).trim() || '\\Box'}}`;
        }
        if (item.sup) {
          out += `^{${vmathToLatex(item.sup).trim() || '\\Box'}}`;
        }
        parts.push(out);
        break;
      }
      case 'bigop': {
        if (item.hasLimits) {
          const subStr = vmathToLatex(item.sub).trim() || '\\Box';
          const supStr = vmathToLatex(item.sup).trim() || '\\Box';
          parts.push(`\\${item.op}_{${subStr}}^{${supStr}} `);
        } else {
          parts.push(`\\${item.op} `);
        }
        break;
      }
      case 'lim': {
        const subStr = vmathToLatex(item.sub).trim() || 'x \\to 0';
        parts.push(`\\lim_{${subStr}} `);
        break;
      }
      case 'delim': {
        const l = item.left || '.';
        const r = item.right || '.';
        const bodyStr = vmathToLatex(item.body).trim() || '\\Box';
        parts.push(`\\left${l} ${bodyStr} \\right${r}`);
        break;
      }
      case 'overline': {
        parts.push(`\\overline{${vmathToLatex(item.body).trim() || '\\Box'}}`);
        break;
      }
      case 'vec': {
        parts.push(`\\vec{${vmathToLatex(item.body).trim() || '\\Box'}}`);
        break;
      }
    }
  }

  return parts.join('').replace(/\s+/g, ' ').trim();
}

// --- Deserialization: Hidden LaTeX String -> Editable Visual Math AST ---

function mathNodeToVItems(node: MathNode): VMathItem[] {
  switch (node.kind) {
    case 'row':
      return node.items.flatMap(mathNodeToVItems);

    case 'text': {
      const val = node.value;
      if (!val || val === '□') return [];
      const trimmed = val.trim();
      if (trimmed && FUNCTIONS_WITH_SPACE.has(trimmed)) {
        return [makeVSym(`${trimmed} `, `\\${trimmed} `)];
      }
      if (node.rtl || ARABIC_CH_RE.test(val)) {
        return Array.from(val).map((ch) => makeVSym(ch));
      }
      // Split multi-digit number or plain text into editable individual symbols
      return Array.from(val).map((ch) => makeVSym(ch));
    }

    case 'op': {
      const ch = node.value;
      if (ch === '−') return [makeVSym('-')];
      return [makeVSym(ch, SYMBOL_TO_LATEX[ch])];
    }

    case 'frac':
      return [
        {
          id: uid('frac'),
          kind: 'frac',
          num: createEmptyVRow(mathNodeToVItems(node.num)),
          den: createEmptyVRow(mathNodeToVItems(node.den)),
        },
      ];

    case 'sqrt':
      return [
        {
          id: uid('sqrt'),
          kind: 'sqrt',
          deg: node.deg ? createEmptyVRow(mathNodeToVItems(node.deg)) : undefined,
          body: createEmptyVRow(mathNodeToVItems(node.body)),
        },
      ];

    case 'scripts':
      return [
        {
          id: uid('scr'),
          kind: 'scripts',
          base: createEmptyVRow(mathNodeToVItems(node.base)),
          sub: node.sub ? createEmptyVRow(mathNodeToVItems(node.sub)) : undefined,
          sup: node.sup ? createEmptyVRow(mathNodeToVItems(node.sup)) : undefined,
        },
      ];

    case 'bigop':
      return [
        {
          id: uid(node.op),
          kind: 'bigop',
          op: node.op,
          hasLimits: Boolean(node.sub || node.sup),
          sub: createEmptyVRow(node.sub ? mathNodeToVItems(node.sub) : []),
          sup: createEmptyVRow(node.sup ? mathNodeToVItems(node.sup) : []),
        },
      ];

    case 'lim':
      return [
        {
          id: uid('lim'),
          kind: 'lim',
          sub: createEmptyVRow(node.sub ? mathNodeToVItems(node.sub) : []),
        },
      ];

    case 'delim':
      return [
        {
          id: uid('delim'),
          kind: 'delim',
          left: node.left,
          right: node.right,
          body: createEmptyVRow(mathNodeToVItems(node.body)),
        },
      ];

    case 'overline':
      return [
        {
          id: uid('ol'),
          kind: 'overline',
          body: createEmptyVRow(mathNodeToVItems(node.body)),
        },
      ];

    case 'vec':
      return [
        {
          id: uid('vec'),
          kind: 'vec',
          body: createEmptyVRow(mathNodeToVItems(node.body)),
        },
      ];
  }
}

export function latexToVMath(latex: string): VMathRow {
  const clean = latex.trim();
  if (!clean) return createEmptyVRow();
  const ast = parseMathExpression(clean);
  return createEmptyVRow(mathNodeToVItems(ast));
}
