import { ExamItem, GradebookStructure, MonthConfig, MonthHeaderGroup, StudentScoreValue } from '../types';

export const ABSENT_SCORE = 'غ' as const;

export function isAbsentScore(value: unknown): boolean {
  return value === ABSENT_SCORE;
}

export function getNumericScoreValue(value: unknown): number | null {
  if (value === ABSENT_SCORE) return 0;
  if (value !== undefined && value !== null && value !== '' && !isNaN(Number(value))) {
    return Number(value);
  }
  return null;
}

/**
 * تقريب الدرجات حسب القاعدة المعتمدة في النظام المدرسي:
 * - من 0.5 فما فوق (0.5، 0.6، 0.7، 0.8، 0.9) يتم زيادة رقم وتقريبه للأعلى (مثلاً: 16.7 -> 17، 16.5 -> 17)
 * - من 0.1 إلى 0.4 (0.1، 0.2، 0.3، 0.4) يتم إلغاء الرقم العشري والتقريب للأدنى (مثلاً: 16.4 -> 16، 16.2 -> 16)
 */
export function roundScore(value: number): number {
  // المعالجة لتفادي أخطاء الفاصلة العائمة (Floating-point precision)
  const normalized = Math.round(value * 10000) / 10000;
  return Math.round(normalized);
}

/**
 * Calculates computed scores for a single student in a given gradebook structure.
 * Returns a map of all scores (both raw entered scores and computed totals/averages).
 */
export function calculateStudentRowScores(
  studentRawScores: Record<string, StudentScoreValue>,
  structure: GradebookStructure
): Record<string, StudentScoreValue> {
  const result: Record<string, StudentScoreValue> = {};

  // ضمان تقريب أي درجة مدخلة في حال كانت تحتوي على كسور عشرية مع الحفاظ على علامة الغياب (غ)
  for (const [key, val] of Object.entries(studentRawScores)) {
    if (val === ABSENT_SCORE) {
      result[key] = ABSENT_SCORE;
    } else if (val !== undefined && val !== null && !isNaN(Number(val))) {
      result[key] = roundScore(Number(val));
    } else {
      result[key] = val;
    }
  }

  // Helper to calculate a month's totals and sum-and-divide formulas
  const computeMonthTotals = (month: MonthConfig) => {
    // 3 passes to correctly resolve any dependent totals/formulas within the same month
    for (let pass = 0; pass < 3; pass++) {
      for (const item of month.items) {
        if (item.isTotal && item.formulaSourceIds && item.formulaSourceIds.length > 0) {
          let sum = 0;
          let hasAnyValue = false;
          for (const srcId of item.formulaSourceIds) {
            const numVal = getNumericScoreValue(result[srcId]);
            if (numVal !== null) {
              sum += numVal;
              hasAnyValue = true;
            }
          }
          const divisor =
            item.divisor !== undefined && item.divisor !== null && Number(item.divisor) > 0
              ? Number(item.divisor)
              : 1;
          result[item.id] = hasAnyValue ? roundScore(sum / divisor) : null;
        }
      }
    }
  };

  // Compute Term 1 months
  if (structure.term1 && structure.term1.months) {
    for (const month of structure.term1.months) {
      computeMonthTotals(month);
    }
    // Term 1 Average
    const t1Formula = structure.term1.averageFormula;
    if (t1Formula && t1Formula.sourceItemIds && t1Formula.sourceItemIds.length > 0) {
      let sum = 0;
      let hasAny = false;
      for (const srcId of t1Formula.sourceItemIds) {
        const numVal = getNumericScoreValue(result[srcId]);
        if (numVal !== null) {
          sum += numVal;
          hasAny = true;
        }
      }
      const divisor = t1Formula.divisor || 1;
      result['term1_avg'] = hasAny ? roundScore(sum / divisor) : null;
    }
  }

  // Term 2 months
  if (structure.term2 && structure.term2.months) {
    for (const month of structure.term2.months) {
      computeMonthTotals(month);
    }
    // Term 2 Average
    const t2Formula = structure.term2.averageFormula;
    if (t2Formula && t2Formula.sourceItemIds && t2Formula.sourceItemIds.length > 0) {
      let sum = 0;
      let hasAny = false;
      for (const srcId of t2Formula.sourceItemIds) {
        const numVal = getNumericScoreValue(result[srcId]);
        if (numVal !== null) {
          sum += numVal;
          hasAny = true;
        }
      }
      const divisor = t2Formula.divisor || 1;
      result['term2_avg'] = hasAny ? roundScore(sum / divisor) : null;
    }
  }

  // Annual Average (معدل السعي السنوي)
  const annualFormula = structure.annualAverage;
  if (annualFormula && annualFormula.sourceItemIds && annualFormula.sourceItemIds.length > 0) {
    let sum = 0;
    let hasAny = false;
    for (const srcId of annualFormula.sourceItemIds) {
      const numVal = getNumericScoreValue(result[srcId]);
      if (numVal !== null) {
        sum += numVal;
        hasAny = true;
      }
    }
    const divisor = annualFormula.divisor || 1;
    result['annual_avg'] = hasAny ? roundScore(sum / divisor) : null;
  }

  return result;
}

/**
 * Checks whether an ExamItem is a pure-sum Total field (دالة مجموع بدون قسمة)
 * whose entered grade can be reverse-distributed across its source items.
 */
export function isPureSumTotalItem(item: ExamItem): boolean {
  const isDivide =
    item.formulaType === 'sum_divide' ||
    (item.divisor !== undefined && item.divisor !== null && Number(item.divisor) > 1);
  return (
    Boolean(item.isTotal) &&
    !isDivide &&
    Array.isArray(item.formulaSourceIds) &&
    item.formulaSourceIds.length > 0
  );
}

/**
 * Recursively computes the effective writable max score capacity for a pure-sum Total item
 * within a month's items (preventing cycles). Non-total items return their own maxScore.
 */
export function getEffectiveMaxScoreForTotal(
  itemId: string,
  monthItems: ExamItem[],
  visited: Set<string> = new Set()
): number {
  const item = monthItems.find((it) => it.id === itemId);
  if (!item || visited.has(itemId)) return 0;

  if (!item.isTotal) {
    return Math.max(0, Math.round(Number(item.maxScore) || 0));
  }

  if (!isPureSumTotalItem(item) || !item.formulaSourceIds) {
    return 0;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(itemId);

  let sum = 0;
  const seenSources = new Set<string>();
  for (const srcId of item.formulaSourceIds) {
    if (seenSources.has(srcId)) continue;
    seenSources.add(srcId);
    sum += getEffectiveMaxScoreForTotal(srcId, monthItems, nextVisited);
  }
  return sum;
}

/**
 * Collects all directly writable leaf (non-total) item IDs contributing to a pure-sum Total item.
 */
function collectWritableLeafIds(
  itemId: string,
  monthItems: ExamItem[],
  visited: Set<string> = new Set()
): string[] {
  const item = monthItems.find((it) => it.id === itemId);
  if (!item || visited.has(itemId)) return [];

  if (!item.isTotal) {
    return [item.id];
  }

  if (!isPureSumTotalItem(item) || !item.formulaSourceIds) {
    return [];
  }

  const nextVisited = new Set(visited);
  nextVisited.add(itemId);

  const ids: string[] = [];
  const seenSources = new Set<string>();
  for (const srcId of item.formulaSourceIds) {
    if (seenSources.has(srcId)) continue;
    seenSources.add(srcId);
    ids.push(...collectWritableLeafIds(srcId, monthItems, nextVisited));
  }
  return ids;
}

/**
 * Distributes a score entered directly into a pure-sum Total cell across all its source
 * sub-fields in a balanced, proportional manner (Largest Remainder / Hamilton method).
 * - Preserves exact sum whenever 0 <= targetScore <= effectiveMaxScore
 * - Never exceeds any child's maxScore
 * - Supports nested pure-sum Totals (e.g., Total 100 summing Total 30 + Monthly 70)
 * - Passing null clears all underlying leaf fields to null
 */
export function distributeTotalScore(
  totalItemId: string,
  targetScore: StudentScoreValue,
  monthItems: ExamItem[]
): Record<string, StudentScoreValue> {
  const updates: Record<string, StudentScoreValue> = {};

  if (targetScore === null || targetScore === ABSENT_SCORE) {
    const leafIds = collectWritableLeafIds(totalItemId, monthItems);
    for (const id of leafIds) {
      updates[id] = targetScore;
    }
    return updates;
  }

  const distributeRecursive = (
    itemId: string,
    amount: number,
    visited: Set<string>
  ) => {
    const item = monthItems.find((it) => it.id === itemId);
    if (!item || visited.has(itemId)) return;

    if (!item.isTotal) {
      const cap = Math.max(0, Math.round(Number(item.maxScore) || 0));
      updates[item.id] = Math.max(0, Math.min(cap, Math.round(amount)));
      return;
    }

    if (!isPureSumTotalItem(item) || !item.formulaSourceIds) return;

    const nextVisited = new Set(visited);
    nextVisited.add(itemId);

    const children: { id: string; capacity: number; index: number }[] = [];
    const seenSources = new Set<string>();
    item.formulaSourceIds.forEach((srcId, idx) => {
      if (seenSources.has(srcId)) return;
      seenSources.add(srcId);
      const cap = getEffectiveMaxScoreForTotal(srcId, monthItems, nextVisited);
      if (cap > 0) {
        children.push({ id: srcId, capacity: cap, index: idx });
      }
    });

    if (children.length === 0) return;

    const totalCapacity = children.reduce((acc, c) => acc + c.capacity, 0);
    if (totalCapacity <= 0) return;

    const clamped = Math.max(0, Math.min(totalCapacity, roundScore(amount)));

    const allocations = children.map((child) => {
      const exact = (clamped * child.capacity) / totalCapacity;
      const base = Math.min(child.capacity, Math.floor(exact));
      const frac = exact - base;
      return { ...child, base, frac };
    });

    let remaining = clamped - allocations.reduce((acc, a) => acc + a.base, 0);
    if (remaining > 0) {
      const candidates = [...allocations]
        .filter((a) => a.base < a.capacity)
        .sort((a, b) => {
          if (Math.abs(b.frac - a.frac) > 1e-9) {
            return b.frac - a.frac;
          }
          return a.index - b.index;
        });

      for (let i = 0; i < candidates.length && remaining > 0; i++) {
        candidates[i].base += 1;
        remaining -= 1;
      }
    }

    for (const alloc of allocations) {
      distributeRecursive(alloc.id, alloc.base, nextVisited);
    }
  };

  distributeRecursive(totalItemId, targetScore, new Set());
  return updates;
}

/**
 * Returns a list of all potential source items for formulas with user-friendly labels.
 */
export function getAllAvailableFormulaColumns(structure: GradebookStructure): { id: string; label: string }[] {
  const list: { id: string; label: string }[] = [];

  // Term 1 items
  structure.term1.months.forEach((m) => {
    m.items.forEach((item) => {
      list.push({
        id: item.id,
        label: `${structure.term1.name} - ${m.name} - ${item.name} (${item.maxScore})`,
      });
    });
  });

  list.push({
    id: 'term1_avg',
    label: `معدل ${structure.term1.name}`,
  });

  // Midyear
  list.push({
    id: structure.midyear.id,
    label: `${structure.midyear.name} (${structure.midyear.maxScore})`,
  });

  // Term 2 items
  structure.term2.months.forEach((m) => {
    m.items.forEach((item) => {
      list.push({
        id: item.id,
        label: `${structure.term2.name} - ${m.name} - ${item.name} (${item.maxScore})`,
      });
    });
  });

  list.push({
    id: 'term2_avg',
    label: `معدل ${structure.term2.name}`,
  });

  return list;
}

export interface MonthHeaderSegment {
  key: string;
  name: string;
  colSpan: number;
  headerGroupId: string | null;
  items: ExamItem[];
}

/**
 * Finds the named main header group (if any) containing a given exam item inside a month.
 */
export function getItemMainHeaderGroup(month: MonthConfig, itemId: string): MonthHeaderGroup | null {
  if (!month || !Array.isArray(month.headerGroups)) return null;
  return (
    month.headerGroups.find(
      (g) => (g.name || '').trim() !== '' && Array.isArray(g.itemIds) && g.itemIds.includes(itemId)
    ) || null
  );
}

/**
 * Checks whether the gradebook structure has any main horizontal headers configured in any month.
 */
export function hasAnyMainHeaders(structure: GradebookStructure): boolean {
  if (!structure) return false;
  const monthHasActiveGroup = (m: MonthConfig) =>
    Array.isArray(m.headerGroups) &&
    Array.isArray(m.items) &&
    m.headerGroups.some(
      (g) =>
        (g.name || '').trim() !== '' &&
        Array.isArray(g.itemIds) &&
        g.itemIds.some((id) => m.items.some((it) => it.id === id))
    );
  const t1Has = structure.term1?.months?.some(monthHasActiveGroup);
  if (t1Has) return true;
  const t2Has = structure.term2?.months?.some(monthHasActiveGroup);
  return Boolean(t2Has);
}

/**
 * Computes contiguous horizontal segments for a month's main headers row.
 * Sum of colSpans will always equal month.items.length.
 */
export function getMonthHeaderSegments(month: MonthConfig): MonthHeaderSegment[] {
  if (!month || !Array.isArray(month.items) || month.items.length === 0) return [];

  const segments: MonthHeaderSegment[] = [];
  let currentGroup: MonthHeaderGroup | null = null;
  let currentItems: ExamItem[] = [];

  for (let i = 0; i < month.items.length; i++) {
    const item = month.items[i];
    const itemGroup = getItemMainHeaderGroup(month, item.id);

    if (i === 0) {
      currentGroup = itemGroup;
      currentItems = [item];
    } else {
      const sameGroup =
        (currentGroup === null && itemGroup === null) ||
        (currentGroup !== null && itemGroup !== null && currentGroup.id === itemGroup.id);

      if (sameGroup) {
        currentItems.push(item);
      } else {
        segments.push({
          key: `${month.id}_seg_${segments.length}_${currentGroup ? currentGroup.id : 'none'}`,
          name: currentGroup ? currentGroup.name.trim() : '',
          colSpan: currentItems.length,
          headerGroupId: currentGroup ? currentGroup.id : null,
          items: currentItems,
        });
        currentGroup = itemGroup;
        currentItems = [item];
      }
    }
  }

  if (currentItems.length > 0) {
    segments.push({
      key: `${month.id}_seg_${segments.length}_${currentGroup ? currentGroup.id : 'none'}`,
      name: currentGroup ? currentGroup.name.trim() : '',
      colSpan: currentItems.length,
      headerGroupId: currentGroup ? currentGroup.id : null,
      items: currentItems,
    });
  }

  return segments;
}
