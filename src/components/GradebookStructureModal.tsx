import React, { useEffect, useState } from 'react';
import { GradebookStructure, ExamItem, MonthConfig, MonthHeaderGroup, AcademicYear } from '../types';
import { Settings, Plus, Trash2, Check, X, Calculator, HelpCircle, Copy, Divide, Layers, Sliders } from 'lucide-react';

interface GradebookStructureModalProps {
  isOpen: boolean;
  onClose: () => void;
  structure: GradebookStructure;
  onSaveStructure: (newStructure: GradebookStructure | null, targetSectionKey?: string | null) => void;
  academicYears: AcademicYear[];
  currentYearId: string;
  currentGradeId: string;
  currentSectionId: string;
  sectionStructures: Record<string, GradebookStructure>;
}

export const GradebookStructureModal: React.FC<GradebookStructureModalProps> = ({
  isOpen,
  onClose,
  structure,
  onSaveStructure,
  academicYears = [],
  currentYearId = '',
  currentGradeId = '',
  currentSectionId = '',
  sectionStructures = {},
}) => {
  const [localStructure, setLocalStructure] = useState<GradebookStructure>(() =>
    JSON.parse(JSON.stringify(structure))
  );
  const [editingTotalItem, setEditingTotalItem] = useState<{
    termKey: 'term1' | 'term2';
    monthIndex: number;
    itemIndex: number;
  } | null>(null);

  // Modal for Annual Average configuration
  const [isEditingAnnualAverage, setIsEditingAnnualAverage] = useState(false);
  // Modal for Term Average configuration
  const [editingTermAverageKey, setEditingTermAverageKey] = useState<'term1' | 'term2' | null>(null);

  const [isCustomizingSection, setIsCustomizingSection] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [targetYearId, setTargetYearId] = useState(currentYearId);
  const [targetGradeId, setTargetGradeId] = useState(currentGradeId);
  const [targetSectionId, setTargetSectionId] = useState(currentSectionId);

  useEffect(() => {
    if (isOpen) {
      setTargetYearId(currentYearId);
      setTargetGradeId(currentGradeId);
      setTargetSectionId(currentSectionId);
      setIsCustomizingSection(false);
      setConfirmingReset(false);
      setLocalStructure(JSON.parse(JSON.stringify(structure)));
      setEditingTotalItem(null);
      setIsEditingAnnualAverage(false);
      setEditingTermAverageKey(null);
    }
  }, [isOpen, structure, currentYearId, currentGradeId, currentSectionId]);

  const targetYear = academicYears.find((y) => y.id === targetYearId) || academicYears[0];
  const targetGrade = targetYear?.grades.find((g) => g.id === targetGradeId) || targetYear?.grades[0];
  const targetSection = targetGrade?.sections.find((s) => s.id === targetSectionId) || targetGrade?.sections[0];
  const resolvedYearId = targetYear?.id || targetYearId;
  const resolvedGradeId = targetGrade?.id || targetGradeId;
  const resolvedSectionId = targetSection?.id || targetSectionId;
  const targetKey = `${resolvedYearId}_${resolvedGradeId}_${resolvedSectionId}`;
  const hasCustomStructure = Boolean(resolvedYearId && resolvedGradeId && resolvedSectionId && sectionStructures[targetKey]);

  if (!isOpen) return null;

  // Add exam item to a month (manual, total sum, or sum_divide)
  const handleAddItemToMonth = (
    termKey: 'term1' | 'term2',
    monthIndex: number,
    mode: 'manual' | 'total' | 'sum_divide' = 'manual'
  ) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const isTotal = mode !== 'manual';
    const isDivide = mode === 'sum_divide';
    const newId = `${termKey}_m${monthIndex + 1}_${isDivide ? 'div' : isTotal ? 'total' : 'item'}_${Date.now()}`;
    const previousItems = month.items.filter((i) => !i.isTotal).map((i) => i.id);

    const newItem: ExamItem = {
      id: newId,
      name: isDivide ? 'معدل (جمع وقسمة)' : isTotal ? 'Total' : 'امتحان جديد',
      maxScore: isTotal ? 100 : 10,
      isTotal,
      formulaType: isDivide ? 'sum_divide' : isTotal ? 'sum' : 'manual',
      divisor: isDivide ? 2 : 1,
      formulaSourceIds: isTotal ? previousItems : undefined,
    };

    const newMonths = [...term.months];
    newMonths[monthIndex] = {
      ...month,
      items: [...month.items, newItem],
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Remove exam item from month
  const handleRemoveItem = (termKey: 'term1' | 'term2', monthIndex: number, itemIndex: number) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const removedId = month.items[itemIndex].id;

    const newItems = month.items.filter((_, idx) => idx !== itemIndex);
    // Clean references in other totals
    const cleanedItems = newItems.map((it) => {
      if (it.isTotal && it.formulaSourceIds) {
        return {
          ...it,
          formulaSourceIds: it.formulaSourceIds.filter((id) => id !== removedId),
        };
      }
      return it;
    });

    // Clean references in headerGroups
    const cleanedHeaderGroups = (month.headerGroups || []).map((hg) => ({
      ...hg,
      itemIds: (hg.itemIds || []).filter((id) => id !== removedId),
    }));

    const newMonths = [...term.months];
    newMonths[monthIndex] = { ...month, items: cleanedItems, headerGroups: cleanedHeaderGroups };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Add a main horizontal header group to a month
  const handleAddHeaderGroup = (termKey: 'term1' | 'term2', monthIndex: number) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const existingGroups = month.headerGroups || [];
    const defaultName =
      existingGroups.length === 0
        ? 'الشفهي'
        : existingGroups.length === 1
        ? 'التحريري'
        : 'عنوان رئيسي جديد';

    const newGroup: MonthHeaderGroup = {
      id: `${termKey}_m${monthIndex + 1}_hg_${Date.now()}`,
      name: defaultName,
      itemIds: [],
    };

    const newMonths = [...term.months];
    newMonths[monthIndex] = {
      ...month,
      headerGroups: [...existingGroups, newGroup],
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Remove a main header group
  const handleRemoveHeaderGroup = (
    termKey: 'term1' | 'term2',
    monthIndex: number,
    groupId: string
  ) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const newGroups = (month.headerGroups || []).filter((g) => g.id !== groupId);

    const newMonths = [...term.months];
    newMonths[monthIndex] = {
      ...month,
      headerGroups: newGroups,
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Update main header group name
  const handleUpdateHeaderGroupName = (
    termKey: 'term1' | 'term2',
    monthIndex: number,
    groupId: string,
    name: string
  ) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const newGroups = (month.headerGroups || []).map((g) =>
      g.id === groupId ? { ...g, name } : g
    );

    const newMonths = [...term.months];
    newMonths[monthIndex] = {
      ...month,
      headerGroups: newGroups,
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Toggle assignment of an item to a main header group (each item belongs to at most 1 group)
  const handleToggleItemInHeaderGroup = (
    termKey: 'term1' | 'term2',
    monthIndex: number,
    groupId: string,
    itemId: string
  ) => {
    const term = localStructure[termKey];
    const month = term.months[monthIndex];
    const existingGroups = month.headerGroups || [];
    const targetGroup = existingGroups.find((g) => g.id === groupId);
    const alreadyInTarget = targetGroup?.itemIds?.includes(itemId) || false;

    const newGroups = existingGroups.map((g) => {
      const filteredIds = (g.itemIds || []).filter((id) => id !== itemId);
      if (g.id === groupId && !alreadyInTarget) {
        return { ...g, itemIds: [...filteredIds, itemId] };
      }
      return { ...g, itemIds: filteredIds };
    });

    const newMonths = [...term.months];
    newMonths[monthIndex] = {
      ...month,
      headerGroups: newGroups,
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Add a 3rd month (e.g. الشهر الثالث) or clone Month 1
  const handleAddMonth = (termKey: 'term1' | 'term2') => {
    const term = localStructure[termKey];
    const nextNum = term.months.length + 1;
    const baseMonth = term.months[0] || { items: [], headerGroups: [] };

    // Clone items with unique IDs
    const clonedItems: ExamItem[] = baseMonth.items.map((item, idx) => {
      const newId = `${termKey}_m${nextNum}_${item.isTotal ? 'total' : 'cat'}_${idx}_${Date.now()}`;
      return {
        ...item,
        id: newId,
        formulaSourceIds: item.formulaSourceIds ? [] : undefined,
      };
    });

    // Re-link cloned totals
    baseMonth.items.forEach((origItem, origIdx) => {
      if (origItem.isTotal && origItem.formulaSourceIds) {
        const correspondingSources = origItem.formulaSourceIds
          .map((srcId) => {
            const srcIdx = baseMonth.items.findIndex((x) => x.id === srcId);
            return srcIdx !== -1 ? clonedItems[srcIdx].id : null;
          })
          .filter(Boolean) as string[];
        clonedItems[origIdx].formulaSourceIds = correspondingSources;
      }
    });

    // Clone headerGroups and remap itemIds
    const clonedHeaderGroups: MonthHeaderGroup[] = (baseMonth.headerGroups || []).map((hg, hgIdx) => ({
      id: `${termKey}_m${nextNum}_hg_${hgIdx}_${Date.now()}`,
      name: hg.name,
      itemIds: (hg.itemIds || [])
        .map((srcId) => {
          const srcIdx = baseMonth.items.findIndex((x) => x.id === srcId);
          return srcIdx !== -1 ? clonedItems[srcIdx].id : null;
        })
        .filter(Boolean) as string[],
    }));

    const newMonth: MonthConfig = {
      id: `${termKey}_m${nextNum}`,
      name: `الشهر ${nextNum === 3 ? 'الثالث' : nextNum === 2 ? 'الثاني' : nextNum}`,
      items: clonedItems,
      headerGroups: clonedHeaderGroups.length > 0 ? clonedHeaderGroups : undefined,
    };

    setLocalStructure({
      ...localStructure,
      [termKey]: {
        ...term,
        months: [...term.months, newMonth],
      },
    });
  };

  // Remove a month (if more than 1)
  const handleRemoveMonth = (termKey: 'term1' | 'term2', monthIndex: number) => {
    const term = localStructure[termKey];
    if (term.months.length <= 1) return;
    const newMonths = term.months.filter((_, idx) => idx !== monthIndex);
    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Copy Month 1 items to Month 2 and all other months
  const handleSyncMonths = (termKey: 'term1' | 'term2') => {
    const term = localStructure[termKey];
    if (term.months.length < 2) return;
    const templateMonth = term.months[0];

    const newMonths = term.months.map((m, mIdx) => {
      if (mIdx === 0) return m;
      const clonedItems: ExamItem[] = templateMonth.items.map((item, idx) => {
        const newId = `${termKey}_m${mIdx + 1}_${item.isTotal ? 'total' : 'cat'}_${idx}_${Date.now()}`;
        return {
          ...item,
          id: newId,
        };
      });

      // Link formula sources
      templateMonth.items.forEach((origItem, origIdx) => {
        if (origItem.isTotal && origItem.formulaSourceIds) {
          const sources = origItem.formulaSourceIds
            .map((srcId) => {
              const srcIdx = templateMonth.items.findIndex((x) => x.id === srcId);
              return srcIdx !== -1 ? clonedItems[srcIdx].id : null;
            })
            .filter(Boolean) as string[];
          clonedItems[origIdx].formulaSourceIds = sources;
        }
      });

      const clonedHeaderGroups: MonthHeaderGroup[] = (templateMonth.headerGroups || []).map((hg, hgIdx) => ({
        id: `${termKey}_m${mIdx + 1}_hg_${hgIdx}_${Date.now()}`,
        name: hg.name,
        itemIds: (hg.itemIds || [])
          .map((srcId) => {
            const srcIdx = templateMonth.items.findIndex((x) => x.id === srcId);
            return srcIdx !== -1 ? clonedItems[srcIdx].id : null;
          })
          .filter(Boolean) as string[],
      }));

      return {
        ...m,
        items: clonedItems,
        headerGroups: clonedHeaderGroups.length > 0 ? clonedHeaderGroups : undefined,
      };
    });

    setLocalStructure({
      ...localStructure,
      [termKey]: { ...term, months: newMonths },
    });
  };

  // Copy Term 1 settings to Term 2
  const handleCopyTerm1ToTerm2 = () => {
    const term1 = localStructure.term1;
    const newMonths = term1.months.map((m, mIdx) => ({
      ...m,
      id: `t2_m${mIdx + 1}`,
      items: m.items.map((item, iIdx) => ({
        ...item,
        id: `t2_m${mIdx + 1}_item_${iIdx}_${Date.now()}`,
      })),
    }));

    // Fix total source references and headerGroups inside term 2
    term1.months.forEach((origMonth, mIdx) => {
      origMonth.items.forEach((origItem, iIdx) => {
        if (origItem.isTotal && origItem.formulaSourceIds) {
          const newSources = origItem.formulaSourceIds
            .map((srcId) => {
              const sIdx = origMonth.items.findIndex((x) => x.id === srcId);
              return sIdx !== -1 ? newMonths[mIdx].items[sIdx].id : null;
            })
            .filter(Boolean) as string[];
          newMonths[mIdx].items[iIdx].formulaSourceIds = newSources;
        }
      });

      if (origMonth.headerGroups && origMonth.headerGroups.length > 0) {
        newMonths[mIdx].headerGroups = origMonth.headerGroups.map((hg, hgIdx) => ({
          id: `t2_m${mIdx + 1}_hg_${hgIdx}_${Date.now()}`,
          name: hg.name,
          itemIds: (hg.itemIds || [])
            .map((srcId) => {
              const sIdx = origMonth.items.findIndex((x) => x.id === srcId);
              return sIdx !== -1 ? newMonths[mIdx].items[sIdx].id : null;
            })
            .filter(Boolean) as string[],
        }));
      }
    });

    // Fix term 2 average formula
    const newT2Sources = term1.averageFormula.sourceItemIds
      .map((t1SrcId) => {
        for (let m = 0; m < term1.months.length; m++) {
          const itemIdx = term1.months[m].items.findIndex((i) => i.id === t1SrcId);
          if (itemIdx !== -1) {
            return newMonths[m].items[itemIdx].id;
          }
        }
        return null;
      })
      .filter(Boolean) as string[];

    setLocalStructure({
      ...localStructure,
      term2: {
        id: 'term2',
        name: 'الفصل الثاني',
        months: newMonths,
        averageFormula: {
          sourceItemIds: newT2Sources.length > 0 ? newT2Sources : ['t2_m1_total100', 't2_m2_total100'],
          divisor: term1.averageFormula.divisor,
        },
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-700 to-teal-800 text-white px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-lg shrink-0">
              <Settings className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-xl font-bold tracking-tight">إدارة السجل وتقسيم الدرجات والمعدلات</h2>
            </div>
          </div>
          <button
            id="close_structure_modal_btn"
            onClick={onClose}
            className="p-1.5 text-emerald-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-3 sm:p-6 overflow-y-auto space-y-4 sm:space-y-6 flex-1 text-slate-800">
          {/* Section Customization Toggle Panel */}
          <div className="bg-gradient-to-r from-indigo-50 to-blue-50 border border-indigo-200 rounded-xl p-3 sm:p-4 shadow-2xs flex flex-col gap-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-indigo-600 shrink-0" />
                <h4 className="font-bold text-sm sm:text-base text-indigo-950">تخصيص السجلات (لكل صف أو شعبة أو مادة)</h4>
              </div>
              <button
                type="button"
                id="toggle_section_customization_btn"
                onClick={() => {
                  const nextOpen = !isCustomizingSection;
                  setIsCustomizingSection(nextOpen);
                  setConfirmingReset(false);
                  if (nextOpen) {
                    const custom = sectionStructures[targetKey] || structure;
                    setLocalStructure(JSON.parse(JSON.stringify(custom)));
                  } else {
                    setLocalStructure(JSON.parse(JSON.stringify(structure)));
                  }
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs ${
                  isCustomizingSection
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-100'
                }`}
              >
                {isCustomizingSection ? 'إخفاء خيارات التخصيص' : 'تخصيص السجلات'}
              </button>
            </div>

            {isCustomizingSection && (
              <div className="bg-white border border-indigo-100 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">السنة الدراسية</label>
                  <select
                    value={resolvedYearId}
                    onChange={(e) => {
                      const nextYearId = e.target.value;
                      setTargetYearId(nextYearId);
                      setConfirmingReset(false);
                      const y = academicYears.find((yr) => yr.id === nextYearId);
                      const nextGradeId = y?.grades[0]?.id || '';
                      const nextSectionId = y?.grades[0]?.sections[0]?.id || '';
                      setTargetGradeId(nextGradeId);
                      setTargetSectionId(nextSectionId);
                      const nextKey = `${nextYearId}_${nextGradeId}_${nextSectionId}`;
                      setLocalStructure(JSON.parse(JSON.stringify(sectionStructures[nextKey] || structure)));
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>{y.yearName}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">الصف</label>
                  <select
                    value={resolvedGradeId}
                    onChange={(e) => {
                      const nextGradeId = e.target.value;
                      setTargetGradeId(nextGradeId);
                      setConfirmingReset(false);
                      const g = targetYear?.grades.find((gr) => gr.id === nextGradeId);
                      const nextSectionId = g?.sections[0]?.id || '';
                      setTargetSectionId(nextSectionId);
                      const nextKey = `${resolvedYearId}_${nextGradeId}_${nextSectionId}`;
                      setLocalStructure(JSON.parse(JSON.stringify(sectionStructures[nextKey] || structure)));
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    {targetYear?.grades.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">الشعبة</label>
                  <select
                    value={resolvedSectionId}
                    onChange={(e) => {
                      const nextSectionId = e.target.value;
                      setTargetSectionId(nextSectionId);
                      setConfirmingReset(false);
                      const nextKey = `${resolvedYearId}_${resolvedGradeId}_${nextSectionId}`;
                      setLocalStructure(JSON.parse(JSON.stringify(sectionStructures[nextKey] || structure)));
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    {targetGrade?.sections.map((s) => (
                      <option key={s.id} value={s.id}>شعبة {s.name}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3 flex items-center justify-between pt-2 border-t border-slate-100 flex-wrap gap-2">
                  <span className="text-[11px] text-slate-600 font-medium">
                    {hasCustomStructure ? (
                      <span className="text-emerald-700 font-bold">✨ هذه الشعبة لها هيكلية وسجل مخصص مستقل</span>
                    ) : (
                      <span className="text-slate-500">📌 تستخدم حالياً الهيكلية العامة الافتراضية</span>
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    {hasCustomStructure && !confirmingReset && (
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(true)}
                        className="text-rose-600 hover:text-rose-700 text-xs font-bold px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 cursor-pointer"
                      >
                        إلغاء التخصيص والعودة للعام
                      </button>
                    )}
                    {hasCustomStructure && confirmingReset && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSaveStructure(null, targetKey);
                            setLocalStructure(JSON.parse(JSON.stringify(structure)));
                            setConfirmingReset(false);
                          }}
                          className="text-white bg-rose-600 hover:bg-rose-700 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          تأكيد الإلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingReset(false)}
                          className="text-slate-600 bg-slate-100 hover:bg-slate-200 text-xs font-bold px-2.5 py-1.5 rounded-lg cursor-pointer"
                        >
                          تراجع
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const custom = sectionStructures[targetKey] || structure;
                        setLocalStructure(JSON.parse(JSON.stringify(custom)));
                      }}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-2xs cursor-pointer"
                    >
                      إعادة تحميل هيكلية الشعبة
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 1: الفصل الأول */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50">
            <div className="bg-slate-100 px-3 py-2.5 sm:px-5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-blue-600"></span>
                <h3 className="font-bold text-sm sm:text-base text-slate-800">1 - {localStructure.term1.name}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  id="add_t1_month_btn"
                  onClick={() => handleAddMonth('term1')}
                  className="flex items-center gap-1 text-[11px] sm:text-xs bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة شهر ثالث</span>
                </button>
                <button
                  id="sync_t1_months_btn"
                  onClick={() => handleSyncMonths('term1')}
                  className="flex items-center gap-1 text-[11px] sm:text-xs bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  title="نسخ أصناف وامتحانات الشهر الأول لباقي الأشهر"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>مزامنة الأشهر بالشهر الأول</span>
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-5 space-y-4 sm:space-y-6">
              {/* Months in Term 1 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {localStructure.term1.months.map((month, mIdx) => (
                  <div key={month.id} className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-2xs">
                    <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={month.name}
                          onChange={(e) => {
                            const newMonths = [...localStructure.term1.months];
                            newMonths[mIdx].name = e.target.value;
                            setLocalStructure({
                              ...localStructure,
                              term1: { ...localStructure.term1, months: newMonths },
                            });
                          }}
                          className="font-bold text-sm text-slate-800 border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none px-1"
                        />
                      </div>
                      {localStructure.term1.months.length > 1 && (
                        <button
                          onClick={() => handleRemoveMonth('term1', mIdx)}
                          className="text-slate-400 hover:text-red-600 p-1 text-xs transition-colors"
                          title="حذف هذا الشهر"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Month Items Table */}
                    <div className="space-y-2 mb-3">
                      {month.items.map((item, itemIdx) => {
                        if (item.isTotal) {
                          const isDivide =
                            item.formulaType === 'sum_divide' ||
                            (Boolean(item.divisor) && item.divisor! > 1);

                          return (
                            <div
                              key={item.id}
                              className={`${
                                isDivide
                                  ? 'bg-purple-50/90 border-purple-200'
                                  : 'bg-blue-50/90 border-blue-200'
                              } border rounded-xl p-3 space-y-2.5 text-xs shadow-2xs transition-colors`}
                            >
                              {/* Row 1: Badge + Name Input + Delete Button */}
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[10px] font-bold px-2 py-1 rounded-md shrink-0 flex items-center gap-1 select-none ${
                                    isDivide
                                      ? 'bg-purple-200/90 text-purple-900'
                                      : 'bg-blue-200/80 text-blue-800'
                                  }`}
                                >
                                  {isDivide ? (
                                    <>
                                      <Divide className="w-3.5 h-3.5" />
                                      جمع وتقسيم
                                    </>
                                  ) : (
                                    <>
                                      <Calculator className="w-3.5 h-3.5" />
                                      Total
                                    </>
                                  )}
                                </span>
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={(e) => {
                                    const newMonths = [...localStructure.term1.months];
                                    newMonths[mIdx].items[itemIdx].name = e.target.value;
                                    setLocalStructure({
                                      ...localStructure,
                                      term1: { ...localStructure.term1, months: newMonths },
                                    });
                                  }}
                                  placeholder={
                                    isDivide
                                      ? 'اسم حقل الدالة (مثلاً: معدل الشهر)...'
                                      : 'اسم حقل المجموع...'
                                  }
                                  className={`px-2.5 py-1.5 bg-white border rounded-lg flex-1 min-w-0 text-xs font-bold focus:ring-1 focus:outline-none ${
                                    isDivide
                                      ? 'border-purple-300 text-purple-950 focus:ring-purple-500'
                                      : 'border-blue-300 text-blue-950 focus:ring-blue-500'
                                  }`}
                                />
                                <button
                                  onClick={() => handleRemoveItem('term1', mIdx, itemIdx)}
                                  className="text-slate-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                  title="حذف هذا الحقل"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>

                              {/* Row 2: Controls Toolbar (Degree & Divisor) */}
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-white/70 px-2.5 py-1.5 rounded-lg border border-slate-200/80">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-slate-600 text-[11px] font-semibold whitespace-nowrap">
                                    الدرجة:
                                  </span>
                                  <input
                                    type="number"
                                    value={item.maxScore === 0 ? '' : (item.maxScore ?? '')}
                                    placeholder="100"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const newMonths = [...localStructure.term1.months];
                                      newMonths[mIdx].items[itemIdx].maxScore =
                                        val === '' ? ('' as any) : Number(val);
                                      setLocalStructure({
                                        ...localStructure,
                                        term1: { ...localStructure.term1, months: newMonths },
                                      });
                                    }}
                                    onBlur={() => {
                                      if (
                                        item.maxScore === '' ||
                                        item.maxScore === undefined ||
                                        isNaN(Number(item.maxScore))
                                      ) {
                                        const newMonths = [...localStructure.term1.months];
                                        newMonths[mIdx].items[itemIdx].maxScore = 100;
                                        setLocalStructure({
                                          ...localStructure,
                                          term1: { ...localStructure.term1, months: newMonths },
                                        });
                                      }
                                    }}
                                    className={`px-2 py-1 bg-white border rounded-lg w-16 text-center focus:ring-1 focus:outline-none text-xs font-mono font-bold ${
                                      isDivide
                                        ? 'border-purple-300 text-purple-950 focus:ring-purple-500'
                                        : 'border-blue-300 text-blue-950 focus:ring-blue-500'
                                    }`}
                                  />
                                </div>

                                {isDivide && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-purple-900 text-[11px] font-semibold whitespace-nowrap">
                                      المقسوم عليه:
                                    </span>
                                    <div
                                      className="flex items-center gap-1 bg-purple-100/90 border border-purple-300 px-2 py-0.5 rounded-lg text-purple-900 font-bold"
                                      title="العدد المقسوم عليه"
                                    >
                                      <span className="text-xs">÷</span>
                                      <input
                                        type="number"
                                        min="1"
                                        step="any"
                                        value={
                                          item.divisor === undefined ||
                                          item.divisor === null ||
                                          (item.divisor as any) === ''
                                            ? ''
                                            : item.divisor
                                        }
                                        placeholder="2"
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          const newMonths = [...localStructure.term1.months];
                                          newMonths[mIdx].items[itemIdx].divisor =
                                            val === '' ? ('' as any) : Number(val);
                                          setLocalStructure({
                                            ...localStructure,
                                            term1: { ...localStructure.term1, months: newMonths },
                                          });
                                        }}
                                        onBlur={() => {
                                          if (
                                            !item.divisor ||
                                            (item.divisor as any) === '' ||
                                            isNaN(Number(item.divisor))
                                          ) {
                                            const newMonths = [...localStructure.term1.months];
                                            newMonths[mIdx].items[itemIdx].divisor = 2;
                                            setLocalStructure({
                                              ...localStructure,
                                              term1: { ...localStructure.term1, months: newMonths },
                                            });
                                          }
                                        }}
                                        className="w-12 text-center bg-white rounded border border-purple-300 px-1 py-0.5 text-xs font-mono font-bold text-purple-950 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Dedicated full-width button to configure what it sums and divides */}
                              <button
                                id={`edit_total_${item.id}`}
                                onClick={() =>
                                  setEditingTotalItem({
                                    termKey: 'term1',
                                    monthIndex: mIdx,
                                    itemIndex: itemIdx,
                                  })
                                }
                                className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer text-white ${
                                  isDivide
                                    ? 'bg-purple-600 hover:bg-purple-700 active:bg-purple-800'
                                    : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800'
                                }`}
                                title={
                                  isDivide
                                    ? 'تحديد الامتحانات للجمع والقسمة'
                                    : 'تحديد الحقول التي يجمعها هذا المجموع'
                                }
                              >
                                {isDivide ? (
                                  <>
                                    <Divide className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      تحديد الامتحانات للجمع والقسمة (
                                      {item.formulaSourceIds?.length || 0} أصناف مختارة ÷{' '}
                                      {item.divisor || 2})
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Calculator className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      تحديد الحقول التي يجمعها (
                                      {item.formulaSourceIds?.length || 0} أصناف مختارة)
                                    </span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs transition-colors"
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => {
                                  const newMonths = [...localStructure.term1.months];
                                  newMonths[mIdx].items[itemIdx].name = e.target.value;
                                  setLocalStructure({
                                    ...localStructure,
                                    term1: { ...localStructure.term1, months: newMonths },
                                  });
                                }}
                                placeholder="اسم الصنف (مثلاً: امتحان يومي)..."
                                className="px-2 py-1 bg-white border border-slate-300 rounded-lg flex-1 min-w-0 focus:ring-1 focus:ring-blue-500 focus:outline-none text-xs font-medium"
                              />
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-slate-500 text-[11px] whitespace-nowrap">
                                الدرجة:
                              </span>
                              <input
                                type="number"
                                value={item.maxScore === 0 ? '' : (item.maxScore ?? '')}
                                placeholder="10"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const newMonths = [...localStructure.term1.months];
                                  newMonths[mIdx].items[itemIdx].maxScore =
                                    val === '' ? ('' as any) : Number(val);
                                  setLocalStructure({
                                    ...localStructure,
                                    term1: { ...localStructure.term1, months: newMonths },
                                  });
                                }}
                                onBlur={() => {
                                  if (
                                    item.maxScore === '' ||
                                    item.maxScore === undefined ||
                                    isNaN(Number(item.maxScore))
                                  ) {
                                    const newMonths = [...localStructure.term1.months];
                                    newMonths[mIdx].items[itemIdx].maxScore = 10;
                                    setLocalStructure({
                                      ...localStructure,
                                      term1: { ...localStructure.term1, months: newMonths },
                                    });
                                  }
                                }}
                                className="px-1.5 py-1 bg-white border border-slate-300 rounded-lg w-14 text-center focus:ring-1 focus:ring-blue-500 focus:outline-none text-xs font-mono font-bold"
                              />

                              <span className="text-[10px] text-slate-500 bg-slate-200/80 px-1.5 py-0.5 rounded font-medium whitespace-nowrap">
                                يدوي
                              </span>

                              <button
                                onClick={() => handleRemoveItem('term1', mIdx, itemIdx)}
                                className="text-slate-400 hover:text-red-600 p-1 rounded-lg hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                title="حذف هذا الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Main Headers (Horizontal Grouping without Grades) for Term 1 Month */}
                    {month.headerGroups && month.headerGroups.length > 0 && (
                      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-teal-700" />
                            العناوين الرئيسية (أفقي - بدون درجة):
                          </span>
                          <span className="text-[10px] text-teal-700">
                            اختر الحقول التابعة لكل عنوان رئيسي
                          </span>
                        </div>
                        <div className="space-y-2">
                          {month.headerGroups.map((hg) => (
                            <div
                              key={hg.id}
                              className="bg-white border border-teal-200 rounded-lg p-2 space-y-2 shadow-2xs"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={hg.name}
                                  onChange={(e) =>
                                    handleUpdateHeaderGroupName('term1', mIdx, hg.id, e.target.value)
                                  }
                                  placeholder="اسم العنوان الرئيسي (مثلاً: الشفهي أو English skills)..."
                                  className="px-2 py-1 bg-teal-50/40 border border-teal-300 rounded-md flex-1 min-w-0 text-xs font-bold text-teal-950 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                                />
                                <button
                                  onClick={() => handleRemoveHeaderGroup('term1', mIdx, hg.id)}
                                  className="text-slate-400 hover:text-red-600 p-1 rounded-md hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                  title="حذف هذا العنوان الرئيسي"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {month.items.map((it) => {
                                  const isSelected = hg.itemIds.includes(it.id);
                                  const otherGroup = month.headerGroups?.find(
                                    (other) => other.id !== hg.id && other.itemIds.includes(it.id)
                                  );
                                  return (
                                    <button
                                      key={it.id}
                                      type="button"
                                      onClick={() =>
                                        handleToggleItemInHeaderGroup('term1', mIdx, hg.id, it.id)
                                      }
                                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                                        isSelected
                                          ? 'bg-teal-600 text-white border-teal-700 shadow-2xs'
                                          : otherGroup
                                          ? 'bg-slate-100 text-slate-500 border-slate-200 hover:border-teal-300'
                                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                                      }`}
                                      title={
                                        otherGroup
                                          ? `مرتبط حالياً بـ "${otherGroup.name}" - انقر لنقله هنا`
                                          : 'انقر لإضافة أو إزالة هذا الحقل من العنوان الرئيسي'
                                      }
                                    >
                                      <span>{it.name}</span>
                                      <span className="opacity-75 font-mono">({it.maxScore})</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Add Buttons for Month */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <button
                        id={`add_item_t1_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term1', mIdx, 'manual')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        إضافة صنف امتحان
                      </button>
                      <button
                        id={`add_total_t1_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term1', mIdx, 'total')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        إضافة Total (مجموع)
                      </button>
                      <button
                        id={`add_divide_t1_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term1', mIdx, 'sum_divide')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-lg text-xs font-bold transition-colors cursor-pointer border border-purple-200 shadow-2xs"
                      >
                        <Divide className="w-3.5 h-3.5" />
                        إضافة دالة جمع وتقسيم
                      </button>
                      <button
                        id={`add_header_group_t1_m${mIdx}`}
                        onClick={() => handleAddHeaderGroup('term1', mIdx)}
                        className="flex items-center justify-center gap-1 py-1.5 bg-teal-100 hover:bg-teal-200 text-teal-900 rounded-lg text-xs font-bold transition-colors cursor-pointer border border-teal-200 shadow-2xs"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        إضافة عنوان رئيسي
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Term 1 Average Formula */}
              <div className="bg-white border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Calculator className="w-4 h-4 text-blue-600" />
                    د - معدل الفصل الأول (حساب تلقائي):
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    حقل يجمع درجات الأشهر السابقة في الفصل الأول ويقسمها على رقم محدد (افتراضياً: مجموع درجات Total للشهرين ÷ 2)
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <span>يقسم المجموع على:</span>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={
                        localStructure.term1.averageFormula.divisor === 0 ||
                        (localStructure.term1.averageFormula.divisor as any) === ''
                          ? ''
                          : localStructure.term1.averageFormula.divisor ?? ''
                      }
                      placeholder="2"
                      onChange={(e) => {
                        const val = e.target.value;
                        setLocalStructure({
                          ...localStructure,
                          term1: {
                            ...localStructure.term1,
                            averageFormula: {
                              ...localStructure.term1.averageFormula,
                              divisor: val === '' ? ('' as any) : Number(val),
                            },
                          },
                        });
                      }}
                      onBlur={() => {
                        if (
                          !localStructure.term1.averageFormula.divisor ||
                          (localStructure.term1.averageFormula.divisor as any) === '' ||
                          isNaN(Number(localStructure.term1.averageFormula.divisor))
                        ) {
                          setLocalStructure({
                            ...localStructure,
                            term1: {
                              ...localStructure.term1,
                              averageFormula: {
                                ...localStructure.term1.averageFormula,
                                divisor: 2,
                              },
                            },
                          });
                        }
                      }}
                      className="w-14 px-2 py-1 text-center font-bold border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <button
                    id="edit_t1_avg_formula_btn"
                    onClick={() => setEditingTermAverageKey('term1')}
                    className="text-xs bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold border border-blue-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    تخصيص الحقول المحسوبة ({localStructure.term1.averageFormula.sourceItemIds.length})
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: نصف السنة */}
          <div className="border border-slate-200 rounded-xl p-3 sm:p-5 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0"></span>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-800">2 - {localStructure.midyear.name}</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">امتحان منتصف السنة لتقييم أداء الطالب الدراسي</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-bold text-slate-700 whitespace-nowrap">العنوان:</label>
                  <input
                    type="text"
                    value={localStructure.midyear.name}
                    onChange={(e) => {
                      setLocalStructure({
                        ...localStructure,
                        midyear: { ...localStructure.midyear, name: e.target.value },
                      });
                    }}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg w-32 sm:w-40"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-bold text-slate-700 whitespace-nowrap">الدرجة:</label>
                  <input
                    type="number"
                    value={
                      localStructure.midyear.maxScore === 0 ||
                      (localStructure.midyear.maxScore as any) === ''
                        ? ''
                        : localStructure.midyear.maxScore ?? ''
                    }
                    placeholder="100"
                    onChange={(e) => {
                      const val = e.target.value;
                      setLocalStructure({
                        ...localStructure,
                        midyear: {
                          ...localStructure.midyear,
                          maxScore: val === '' ? ('' as any) : Number(val),
                        },
                      });
                    }}
                    onBlur={() => {
                      if (
                        localStructure.midyear.maxScore === '' ||
                        localStructure.midyear.maxScore === undefined ||
                        isNaN(Number(localStructure.midyear.maxScore))
                      ) {
                        setLocalStructure({
                          ...localStructure,
                          midyear: { ...localStructure.midyear, maxScore: 100 },
                        });
                      }
                    }}
                    className="px-2 py-1.5 text-xs text-center font-bold border border-slate-300 rounded-lg w-16 sm:w-20 font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: الفصل الثاني */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50">
            <div className="bg-slate-100 px-3 py-2.5 sm:px-5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-indigo-600"></span>
                <h3 className="font-bold text-sm sm:text-base text-slate-800">3 - {localStructure.term2.name}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  id="copy_t1_to_t2_btn"
                  onClick={handleCopyTerm1ToTerm2}
                  className="flex items-center gap-1 text-[11px] sm:text-xs bg-white hover:bg-slate-50 text-indigo-700 border border-indigo-200 font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  title="نسخ نفس تقسيم درجات وأشهر الفصل الأول للفصل الثاني"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ ترتيب ف1</span>
                </button>
                <button
                  id="add_t2_month_btn"
                  onClick={() => handleAddMonth('term2')}
                  className="flex items-center gap-1 text-[11px] sm:text-xs bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة شهر</span>
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-5 space-y-4 sm:space-y-6">
              {/* Months in Term 2 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {localStructure.term2.months.map((month, mIdx) => (
                  <div key={month.id} className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-2xs">
                    <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
                      <input
                        type="text"
                        value={month.name}
                        onChange={(e) => {
                          const newMonths = [...localStructure.term2.months];
                          newMonths[mIdx].name = e.target.value;
                          setLocalStructure({
                            ...localStructure,
                            term2: { ...localStructure.term2, months: newMonths },
                          });
                        }}
                        className="font-bold text-sm text-slate-800 border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none px-1"
                      />
                      {localStructure.term2.months.length > 1 && (
                        <button
                          onClick={() => handleRemoveMonth('term2', mIdx)}
                          className="text-slate-400 hover:text-red-600 p-1 text-xs transition-colors"
                          title="حذف هذا الشهر"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Month Items Table */}
                    <div className="space-y-2 mb-3">
                      {month.items.map((item, itemIdx) => {
                        if (item.isTotal) {
                          const isDivide =
                            item.formulaType === 'sum_divide' ||
                            (item.divisor !== undefined && item.divisor > 1);

                          return (
                            <div
                              key={item.id}
                              className={`border rounded-xl p-3 space-y-2.5 text-xs shadow-2xs transition-colors ${
                                isDivide
                                  ? 'bg-purple-50/90 border-purple-200'
                                  : 'bg-indigo-50/90 border-indigo-200'
                              }`}
                            >
                              {/* Row 1: Badge + Name Input + Delete Button */}
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[10px] font-bold px-2 py-1 rounded-md shrink-0 flex items-center gap-1 select-none ${
                                    isDivide
                                      ? 'bg-purple-200/90 text-purple-900'
                                      : 'bg-indigo-200/80 text-indigo-800'
                                  }`}
                                >
                                  {isDivide ? (
                                    <>
                                      <Divide className="w-3.5 h-3.5" />
                                      جمع وتقسيم
                                    </>
                                  ) : (
                                    <>
                                      <Calculator className="w-3.5 h-3.5" />
                                      Total
                                    </>
                                  )}
                                </span>
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={(e) => {
                                    const newMonths = [...localStructure.term2.months];
                                    newMonths[mIdx].items[itemIdx].name = e.target.value;
                                    setLocalStructure({
                                      ...localStructure,
                                      term2: { ...localStructure.term2, months: newMonths },
                                    });
                                  }}
                                  placeholder={
                                    isDivide
                                      ? 'اسم حقل الدالة (مثلاً: معدل الشهر)...'
                                      : 'اسم حقل المجموع...'
                                  }
                                  className={`px-2.5 py-1.5 bg-white border rounded-lg flex-1 min-w-0 text-xs font-bold focus:ring-1 focus:outline-none ${
                                    isDivide
                                      ? 'border-purple-300 text-purple-950 focus:ring-purple-500'
                                      : 'border-indigo-300 text-indigo-950 focus:ring-indigo-500'
                                  }`}
                                />
                                <button
                                  onClick={() => handleRemoveItem('term2', mIdx, itemIdx)}
                                  className="text-slate-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                  title="حذف هذا الحقل"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Row 2: Controls Toolbar (Degree & Divisor) */}
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-white/70 px-2.5 py-1.5 rounded-lg border border-slate-200/80">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-slate-600 text-[11px] font-semibold whitespace-nowrap">
                                    الدرجة:
                                  </span>
                                  <input
                                    type="number"
                                    value={item.maxScore === 0 ? '' : (item.maxScore ?? '')}
                                    placeholder="100"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const newMonths = [...localStructure.term2.months];
                                      newMonths[mIdx].items[itemIdx].maxScore =
                                        val === '' ? ('' as any) : Number(val);
                                      setLocalStructure({
                                        ...localStructure,
                                        term2: { ...localStructure.term2, months: newMonths },
                                      });
                                    }}
                                    onBlur={() => {
                                      if (
                                        item.maxScore === '' ||
                                        item.maxScore === undefined ||
                                        isNaN(Number(item.maxScore))
                                      ) {
                                        const newMonths = [...localStructure.term2.months];
                                        newMonths[mIdx].items[itemIdx].maxScore = 100;
                                        setLocalStructure({
                                          ...localStructure,
                                          term2: { ...localStructure.term2, months: newMonths },
                                        });
                                      }
                                    }}
                                    className={`px-2 py-1 bg-white border rounded-lg w-16 text-center focus:ring-1 focus:outline-none text-xs font-mono font-bold ${
                                      isDivide
                                        ? 'border-purple-300 text-purple-950 focus:ring-purple-500'
                                        : 'border-indigo-300 text-indigo-950 focus:ring-indigo-500'
                                    }`}
                                  />
                                </div>

                                {isDivide && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-purple-900 text-[11px] font-semibold whitespace-nowrap">
                                      المقسوم عليه:
                                    </span>
                                    <div
                                      className="flex items-center gap-1 bg-purple-100/90 border border-purple-300 px-2 py-0.5 rounded-lg text-purple-900 font-bold"
                                      title="العدد المقسوم عليه"
                                    >
                                      <span className="text-xs">÷</span>
                                      <input
                                        type="number"
                                        min="1"
                                        step="any"
                                        value={
                                          item.divisor === undefined ||
                                          item.divisor === null ||
                                          (item.divisor as any) === ''
                                            ? ''
                                            : item.divisor
                                        }
                                        placeholder="2"
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          const newMonths = [...localStructure.term2.months];
                                          newMonths[mIdx].items[itemIdx].divisor =
                                            val === '' ? ('' as any) : Number(val);
                                          setLocalStructure({
                                            ...localStructure,
                                            term2: { ...localStructure.term2, months: newMonths },
                                          });
                                        }}
                                        onBlur={() => {
                                          if (
                                            !item.divisor ||
                                            (item.divisor as any) === '' ||
                                            isNaN(Number(item.divisor))
                                          ) {
                                            const newMonths = [...localStructure.term2.months];
                                            newMonths[mIdx].items[itemIdx].divisor = 2;
                                            setLocalStructure({
                                              ...localStructure,
                                              term2: { ...localStructure.term2, months: newMonths },
                                            });
                                          }
                                        }}
                                        className="w-12 text-center bg-white rounded border border-purple-300 px-1 py-0.5 text-xs font-mono font-bold text-purple-950 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Dedicated full-width button to configure what it sums and divides */}
                              <button
                                id={`edit_total_${item.id}`}
                                onClick={() =>
                                  setEditingTotalItem({
                                    termKey: 'term2',
                                    monthIndex: mIdx,
                                    itemIndex: itemIdx,
                                  })
                                }
                                className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer text-white ${
                                  isDivide
                                    ? 'bg-purple-600 hover:bg-purple-700 active:bg-purple-800'
                                    : 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
                                }`}
                                title={
                                  isDivide
                                    ? 'تحديد الامتحانات للجمع والقسمة'
                                    : 'تحديد الحقول التي يجمعها هذا المجموع'
                                }
                              >
                                {isDivide ? (
                                  <>
                                    <Divide className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      تحديد الامتحانات للجمع والقسمة (
                                      {item.formulaSourceIds?.length || 0} أصناف مختارة ÷{' '}
                                      {item.divisor || 2})
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Calculator className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      تحديد الحقول التي يجمعها (
                                      {item.formulaSourceIds?.length || 0} أصناف مختارة)
                                    </span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs transition-colors"
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => {
                                  const newMonths = [...localStructure.term2.months];
                                  newMonths[mIdx].items[itemIdx].name = e.target.value;
                                  setLocalStructure({
                                    ...localStructure,
                                    term2: { ...localStructure.term2, months: newMonths },
                                  });
                                }}
                                placeholder="اسم الصنف (مثلاً: امتحان يومي)..."
                                className="px-2 py-1 bg-white border border-slate-300 rounded-lg flex-1 min-w-0 focus:ring-1 focus:ring-indigo-500 focus:outline-none text-xs font-medium"
                              />
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-slate-500 text-[11px] whitespace-nowrap">
                                الدرجة:
                              </span>
                              <input
                                type="number"
                                value={item.maxScore === 0 ? '' : (item.maxScore ?? '')}
                                placeholder="10"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const newMonths = [...localStructure.term2.months];
                                  newMonths[mIdx].items[itemIdx].maxScore =
                                    val === '' ? ('' as any) : Number(val);
                                  setLocalStructure({
                                    ...localStructure,
                                    term2: { ...localStructure.term2, months: newMonths },
                                  });
                                }}
                                onBlur={() => {
                                  if (
                                    item.maxScore === '' ||
                                    item.maxScore === undefined ||
                                    isNaN(Number(item.maxScore))
                                  ) {
                                    const newMonths = [...localStructure.term2.months];
                                    newMonths[mIdx].items[itemIdx].maxScore = 10;
                                    setLocalStructure({
                                      ...localStructure,
                                      term2: { ...localStructure.term2, months: newMonths },
                                    });
                                  }
                                }}
                                className="px-1.5 py-1 bg-white border border-slate-300 rounded-lg w-14 text-center focus:ring-1 focus:ring-indigo-500 focus:outline-none text-xs font-mono font-bold"
                              />

                              <span className="text-[10px] text-slate-500 bg-slate-200/80 px-1.5 py-0.5 rounded font-medium whitespace-nowrap">
                                يدوي
                              </span>

                              <button
                                onClick={() => handleRemoveItem('term2', mIdx, itemIdx)}
                                className="text-slate-400 hover:text-red-600 p-1 rounded-lg hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                title="حذف هذا الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Main Headers (Horizontal Grouping without Grades) for Term 2 Month */}
                    {month.headerGroups && month.headerGroups.length > 0 && (
                      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-teal-700" />
                            العناوين الرئيسية (أفقي - بدون درجة):
                          </span>
                          <span className="text-[10px] text-teal-700">
                            اختر الحقول التابعة لكل عنوان رئيسي
                          </span>
                        </div>
                        <div className="space-y-2">
                          {month.headerGroups.map((hg) => (
                            <div
                              key={hg.id}
                              className="bg-white border border-teal-200 rounded-lg p-2 space-y-2 shadow-2xs"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={hg.name}
                                  onChange={(e) =>
                                    handleUpdateHeaderGroupName('term2', mIdx, hg.id, e.target.value)
                                  }
                                  placeholder="اسم العنوان الرئيسي (مثلاً: الشفهي أو English skills)..."
                                  className="px-2 py-1 bg-teal-50/40 border border-teal-300 rounded-md flex-1 min-w-0 text-xs font-bold text-teal-950 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                                />
                                <button
                                  onClick={() => handleRemoveHeaderGroup('term2', mIdx, hg.id)}
                                  className="text-slate-400 hover:text-red-600 p-1 rounded-md hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                  title="حذف هذا العنوان الرئيسي"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {month.items.map((it) => {
                                  const isSelected = hg.itemIds.includes(it.id);
                                  const otherGroup = month.headerGroups?.find(
                                    (other) => other.id !== hg.id && other.itemIds.includes(it.id)
                                  );
                                  return (
                                    <button
                                      key={it.id}
                                      type="button"
                                      onClick={() =>
                                        handleToggleItemInHeaderGroup('term2', mIdx, hg.id, it.id)
                                      }
                                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                                        isSelected
                                          ? 'bg-teal-600 text-white border-teal-700 shadow-2xs'
                                          : otherGroup
                                          ? 'bg-slate-100 text-slate-500 border-slate-200 hover:border-teal-300'
                                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                                      }`}
                                      title={
                                        otherGroup
                                          ? `مرتبط حالياً بـ "${otherGroup.name}" - انقر لنقله هنا`
                                          : 'انقر لإضافة أو إزالة هذا الحقل من العنوان الرئيسي'
                                      }
                                    >
                                      <span>{it.name}</span>
                                      <span className="opacity-75 font-mono">({it.maxScore})</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Add Buttons for Month */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <button
                        id={`add_item_t2_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term2', mIdx, 'manual')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        إضافة صنف امتحان
                      </button>
                      <button
                        id={`add_total_t2_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term2', mIdx, 'total')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        إضافة Total (مجموع)
                      </button>
                      <button
                        id={`add_divide_t2_m${mIdx}`}
                        onClick={() => handleAddItemToMonth('term2', mIdx, 'sum_divide')}
                        className="flex items-center justify-center gap-1 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-lg text-xs font-bold transition-colors cursor-pointer border border-purple-200 shadow-2xs"
                      >
                        <Divide className="w-3.5 h-3.5" />
                        إضافة دالة جمع وتقسيم
                      </button>
                      <button
                        id={`add_header_group_t2_m${mIdx}`}
                        onClick={() => handleAddHeaderGroup('term2', mIdx)}
                        className="flex items-center justify-center gap-1 py-1.5 bg-teal-100 hover:bg-teal-200 text-teal-900 rounded-lg text-xs font-bold transition-colors cursor-pointer border border-teal-200 shadow-2xs"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        إضافة عنوان رئيسي
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Term 2 Average Formula */}
              <div className="bg-white border border-indigo-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Calculator className="w-4 h-4 text-indigo-600" />
                    معدل الفصل الثاني (حساب تلقائي):
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    حقل يجمع درجات الأشهر السابقة في الفصل الثاني ويقسمها على رقم محدد
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <span>يقسم المجموع على:</span>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={
                        localStructure.term2.averageFormula.divisor === 0 ||
                        (localStructure.term2.averageFormula.divisor as any) === ''
                          ? ''
                          : localStructure.term2.averageFormula.divisor ?? ''
                      }
                      placeholder="2"
                      onChange={(e) => {
                        const val = e.target.value;
                        setLocalStructure({
                          ...localStructure,
                          term2: {
                            ...localStructure.term2,
                            averageFormula: {
                              ...localStructure.term2.averageFormula,
                              divisor: val === '' ? ('' as any) : Number(val),
                            },
                          },
                        });
                      }}
                      onBlur={() => {
                        if (
                          !localStructure.term2.averageFormula.divisor ||
                          (localStructure.term2.averageFormula.divisor as any) === '' ||
                          isNaN(Number(localStructure.term2.averageFormula.divisor))
                        ) {
                          setLocalStructure({
                            ...localStructure,
                            term2: {
                              ...localStructure.term2,
                              averageFormula: {
                                ...localStructure.term2.averageFormula,
                                divisor: 2,
                              },
                            },
                          });
                        }
                      }}
                      className="w-14 px-2 py-1 text-center font-bold border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <button
                    onClick={() => setEditingTermAverageKey('term2')}
                    className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    تخصيص الحقول المحسوبة ({localStructure.term2.averageFormula.sourceItemIds.length})
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 4: معدل السعي السنوي */}
          <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3 sm:p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-600 shrink-0"></span>
                  <h3 className="font-bold text-sm sm:text-base text-emerald-900">4 - معدل السعي السنوي</h3>
                </div>
                <p className="text-[11px] sm:text-xs text-emerald-800 mt-1">
                  تحديد الحقول التي يجمعها ويقسمها معدل السعي السنوي النهائي
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <span className="whitespace-nowrap">المقسوم عليه:</span>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={
                      localStructure.annualAverage.divisor === 0 ||
                      (localStructure.annualAverage.divisor as any) === ''
                        ? ''
                        : localStructure.annualAverage.divisor ?? ''
                    }
                    placeholder="3"
                    onChange={(e) => {
                      const val = e.target.value;
                      setLocalStructure({
                        ...localStructure,
                        annualAverage: {
                          ...localStructure.annualAverage,
                          divisor: val === '' ? ('' as any) : Number(val),
                        },
                      });
                    }}
                    onBlur={() => {
                      if (
                        !localStructure.annualAverage.divisor ||
                        (localStructure.annualAverage.divisor as any) === '' ||
                        isNaN(Number(localStructure.annualAverage.divisor))
                      ) {
                        setLocalStructure({
                          ...localStructure,
                          annualAverage: {
                            ...localStructure.annualAverage,
                            divisor: 3,
                          },
                        });
                      }
                    }}
                    className="w-14 sm:w-16 px-2 py-1 sm:py-1.5 text-center font-bold border border-emerald-300 bg-white rounded-lg text-xs font-mono"
                  />
                </div>
                <button
                  id="config_annual_average_btn"
                  onClick={() => setIsEditingAnnualAverage(true)}
                  className="flex items-center gap-1 text-[11px] sm:text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>اختيار حقول السعي ({localStructure.annualAverage.sourceItemIds.length})</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-end gap-2.5">
          <button
            id="cancel_structure_btn"
            onClick={onClose}
            className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            إلغاء
          </button>
          <button
            id="save_structure_btn"
            onClick={() => {
              const sanitized: GradebookStructure = {
                ...localStructure,
                term1: {
                  ...localStructure.term1,
                  months: localStructure.term1.months.map((m) => ({
                    ...m,
                    items: m.items.map((it) => ({
                      ...it,
                      maxScore: Number(it.maxScore) || 100,
                      divisor:
                        it.isTotal && (it.formulaType === 'sum_divide' || (it.divisor && it.divisor > 1))
                          ? Number(it.divisor) || 2
                          : 1,
                    })),
                  })),
                  averageFormula: {
                    ...localStructure.term1.averageFormula,
                    divisor: Number(localStructure.term1.averageFormula.divisor) || 2,
                  },
                },
                term2: {
                  ...localStructure.term2,
                  months: localStructure.term2.months.map((m) => ({
                    ...m,
                    items: m.items.map((it) => ({
                      ...it,
                      maxScore: Number(it.maxScore) || 100,
                      divisor:
                        it.isTotal && (it.formulaType === 'sum_divide' || (it.divisor && it.divisor > 1))
                          ? Number(it.divisor) || 2
                          : 1,
                    })),
                  })),
                  averageFormula: {
                    ...localStructure.term2.averageFormula,
                    divisor: Number(localStructure.term2.averageFormula.divisor) || 2,
                  },
                },
                midyear: {
                  ...localStructure.midyear,
                  maxScore: Number(localStructure.midyear.maxScore) || 100,
                },
                annualAverage: {
                  ...localStructure.annualAverage,
                  divisor: Number(localStructure.annualAverage.divisor) || 3,
                },
              };
              onSaveStructure(sanitized, isCustomizingSection ? targetKey : null);
              onClose();
            }}
            className="flex items-center gap-1.5 px-6 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-sm transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            حفظ وتطبيق هيكل السجل
          </button>
        </div>
      </div>

      {/* POPUP: Configure Month Total / Sum & Divide Column */}
      {editingTotalItem && (() => {
        const targetItem =
          localStructure[editingTotalItem.termKey].months[editingTotalItem.monthIndex].items[
            editingTotalItem.itemIndex
          ];
        if (!targetItem) return null;

        const isDivideFormula =
          targetItem.formulaType === 'sum_divide' ||
          (targetItem.divisor !== undefined && targetItem.divisor > 1);

        const candidateItems = localStructure[editingTotalItem.termKey].months[
          editingTotalItem.monthIndex
        ].items.filter((_, idx) => idx !== editingTotalItem.itemIndex);

        const currentSources = targetItem.formulaSourceIds || [];

        const handleToggleCandidate = (candidateId: string, checked: boolean) => {
          const newSources = checked
            ? [...currentSources, candidateId]
            : currentSources.filter((id) => id !== candidateId);

          const newMonths = [...localStructure[editingTotalItem.termKey].months];
          newMonths[editingTotalItem.monthIndex].items[editingTotalItem.itemIndex].formulaSourceIds =
            newSources;

          setLocalStructure({
            ...localStructure,
            [editingTotalItem.termKey]: {
              ...localStructure[editingTotalItem.termKey],
              months: newMonths,
            },
          });
        };

        const handleSelectAll = (selectAll: boolean) => {
          const newSources = selectAll ? candidateItems.map((c) => c.id) : [];
          const newMonths = [...localStructure[editingTotalItem.termKey].months];
          newMonths[editingTotalItem.monthIndex].items[editingTotalItem.itemIndex].formulaSourceIds =
            newSources;

          setLocalStructure({
            ...localStructure,
            [editingTotalItem.termKey]: {
              ...localStructure[editingTotalItem.termKey],
              months: newMonths,
            },
          });
        };

        return (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 text-slate-800 animate-in fade-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-2 rounded-xl text-white ${
                      isDivideFormula ? 'bg-purple-600' : 'bg-blue-600'
                    }`}
                  >
                    {isDivideFormula ? (
                      <Divide className="w-5 h-5" />
                    ) : (
                      <Calculator className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">
                      {isDivideFormula ? 'إعداد دالة جمع وتقسيم' : 'إعداد حقل المجموع'} (
                      {targetItem.name})
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {isDivideFormula
                        ? 'اختر الامتحانات المراد شمولها بحساب الدرجة تلقائياً'
                        : 'حدد أصناف الامتحانات التي يجب أن يجمعها هذا الحقل تلقائياً'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingTotalItem(null)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Candidate Selection Header */}
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-xs font-bold text-slate-700">
                  اختر الامتحانات التي تدخل في العملية ({currentSources.length} من {candidateItems.length}):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectAll(true)}
                    className="text-[11px] text-blue-700 hover:underline font-semibold cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => handleSelectAll(false)}
                    className="text-[11px] text-slate-500 hover:underline font-semibold cursor-pointer"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2 max-h-56 overflow-y-auto mb-4 border border-slate-200 rounded-xl p-2 bg-slate-50/50">
                {candidateItems.length === 0 ? (
                  <p className="text-center py-4 text-xs text-slate-400">
                    لا توجد أصناف امتحانات أخرى في هذا الشهر لاختيارها.
                  </p>
                ) : (
                  candidateItems.map((candidate) => {
                    const isChecked = currentSources.includes(candidate.id);

                    return (
                      <label
                        key={candidate.id}
                        className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer text-xs ${
                          isChecked
                            ? isDivideFormula
                              ? 'bg-purple-50/80 border-purple-300 shadow-2xs'
                              : 'bg-blue-50/80 border-blue-300 shadow-2xs'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => handleToggleCandidate(candidate.id, e.target.checked)}
                            className={`w-4 h-4 rounded border-slate-300 focus:ring-1 ${
                              isDivideFormula
                                ? 'text-purple-600 focus:ring-purple-500'
                                : 'text-blue-600 focus:ring-blue-500'
                            }`}
                          />
                          <span className="font-bold text-slate-800">{candidate.name}</span>
                          {candidate.isTotal && (
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-medium">
                              حقل محسوب
                            </span>
                          )}
                        </div>
                        <span className="text-slate-500 font-mono text-[11px] font-semibold">
                          {candidate.maxScore} درجة
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="flex justify-between items-center gap-2 pt-3 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  {currentSources.length} أصناف مختارة
                </span>
                <button
                  id="done_total_popup_btn"
                  onClick={() => setEditingTotalItem(null)}
                  className={`px-5 py-2 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                    isDivideFormula
                      ? 'bg-purple-600 hover:bg-purple-700 active:bg-purple-800'
                      : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800'
                  }`}
                >
                  تم وحفظ الإعدادات
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* POPUP: Configure Term Average (Term 1 or Term 2) */}
      {editingTermAverageKey && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-full p-5 text-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h4 className="font-bold text-sm text-slate-800">
                  تحديد حقول معدل {localStructure[editingTermAverageKey].name}
                </h4>
                <p className="text-[11px] text-slate-500">
                  اختر الحقول التي يجمعها معدل الفصل (مثلاً: Total 100 شهر أول و Total 100 شهر ثاني)
                </p>
              </div>
              <button
                onClick={() => setEditingTermAverageKey(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 max-h-72 overflow-y-auto mb-4">
              {localStructure[editingTermAverageKey].months.map((month) => (
                <div key={month.id} className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  <div className="text-xs font-bold text-slate-700 mb-2">{month.name}:</div>
                  <div className="space-y-1.5">
                    {month.items.map((item) => {
                      const currentSources =
                        localStructure[editingTermAverageKey].averageFormula.sourceItemIds || [];
                      const isChecked = currentSources.includes(item.id);

                      return (
                        <label
                          key={item.id}
                          className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const newSources = e.target.checked
                                  ? [...currentSources, item.id]
                                  : currentSources.filter((id) => id !== item.id);

                                setLocalStructure({
                                  ...localStructure,
                                  [editingTermAverageKey]: {
                                    ...localStructure[editingTermAverageKey],
                                    averageFormula: {
                                      ...localStructure[editingTermAverageKey].averageFormula,
                                      sourceItemIds: newSources,
                                    },
                                  },
                                });
                              }}
                              className="w-4 h-4 text-blue-600 rounded border-slate-300"
                            />
                            <span className="font-medium text-slate-800">{item.name}</span>
                            {item.isTotal && (
                              <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-bold">Total</span>
                            )}
                          </div>
                          <span className="text-slate-500 font-mono text-[11px]">{item.maxScore} درجة</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setEditingTermAverageKey(null)}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                حفظ الاختيار
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP: Configure Annual Average Formula */}
      {isEditingAnnualAverage && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-xl w-full p-5 text-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h4 className="font-bold text-sm text-slate-800">
                  تحديد حقول معدل السعي السنوي
                </h4>
                <p className="text-[11px] text-slate-500">
                  تظهر جميع الحقول الموجودة في (الفصل الأول - نصف السنة - الفصل الثاني) لاختيار ما يجب جمعه وتقسيمه
                </p>
              </div>
              <button
                onClick={() => setIsEditingAnnualAverage(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 max-h-80 overflow-y-auto mb-4">
              {/* Term 1 summary items */}
              <div className="border border-blue-200 rounded-lg p-3 bg-blue-50/40">
                <div className="text-xs font-bold text-blue-900 mb-2">الفصل الأول:</div>
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={localStructure.annualAverage.sourceItemIds.includes('term1_avg')}
                        onChange={(e) => {
                          const list = localStructure.annualAverage.sourceItemIds;
                          const next = e.target.checked ? [...list, 'term1_avg'] : list.filter((x) => x !== 'term1_avg');
                          setLocalStructure({
                            ...localStructure,
                            annualAverage: { ...localStructure.annualAverage, sourceItemIds: next },
                          });
                        }}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span className="font-bold text-slate-800">معدل الفصل الأول (النهائي)</span>
                    </div>
                    <span className="text-blue-700 text-[11px] font-semibold">موصى به</span>
                  </label>
                  {localStructure.term1.months.map((m) =>
                    m.items
                      .filter((it) => it.isTotal)
                      .map((it) => (
                        <label key={it.id} className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={localStructure.annualAverage.sourceItemIds.includes(it.id)}
                              onChange={(e) => {
                                const list = localStructure.annualAverage.sourceItemIds;
                                const next = e.target.checked ? [...list, it.id] : list.filter((x) => x !== it.id);
                                setLocalStructure({
                                  ...localStructure,
                                  annualAverage: { ...localStructure.annualAverage, sourceItemIds: next },
                                });
                              }}
                              className="w-4 h-4 text-emerald-600 rounded"
                            />
                            <span>{m.name} - {it.name} ({it.maxScore})</span>
                          </div>
                        </label>
                      ))
                  )}
                </div>
              </div>

              {/* Midyear */}
              <div className="border border-amber-200 rounded-lg p-3 bg-amber-50/40">
                <div className="text-xs font-bold text-amber-900 mb-2">امتحان نصف السنة:</div>
                <label className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={localStructure.annualAverage.sourceItemIds.includes(localStructure.midyear.id)}
                      onChange={(e) => {
                        const list = localStructure.annualAverage.sourceItemIds;
                        const next = e.target.checked
                          ? [...list, localStructure.midyear.id]
                          : list.filter((x) => x !== localStructure.midyear.id);
                        setLocalStructure({
                          ...localStructure,
                          annualAverage: { ...localStructure.annualAverage, sourceItemIds: next },
                        });
                      }}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                    <span className="font-bold text-slate-800">{localStructure.midyear.name} ({localStructure.midyear.maxScore} درجة)</span>
                  </div>
                  <span className="text-amber-700 text-[11px] font-semibold">موصى به</span>
                </label>
              </div>

              {/* Term 2 summary items */}
              <div className="border border-indigo-200 rounded-lg p-3 bg-indigo-50/40">
                <div className="text-xs font-bold text-indigo-900 mb-2">الفصل الثاني:</div>
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={localStructure.annualAverage.sourceItemIds.includes('term2_avg')}
                        onChange={(e) => {
                          const list = localStructure.annualAverage.sourceItemIds;
                          const next = e.target.checked ? [...list, 'term2_avg'] : list.filter((x) => x !== 'term2_avg');
                          setLocalStructure({
                            ...localStructure,
                            annualAverage: { ...localStructure.annualAverage, sourceItemIds: next },
                          });
                        }}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span className="font-bold text-slate-800">معدل الفصل الثاني (النهائي)</span>
                    </div>
                    <span className="text-indigo-700 text-[11px] font-semibold">موصى به</span>
                  </label>
                  {localStructure.term2.months.map((m) =>
                    m.items
                      .filter((it) => it.isTotal)
                      .map((it) => (
                        <label key={it.id} className="flex items-center justify-between p-1.5 rounded-md hover:bg-white text-xs cursor-pointer">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={localStructure.annualAverage.sourceItemIds.includes(it.id)}
                              onChange={(e) => {
                                const list = localStructure.annualAverage.sourceItemIds;
                                const next = e.target.checked ? [...list, it.id] : list.filter((x) => x !== it.id);
                                setLocalStructure({
                                  ...localStructure,
                                  annualAverage: { ...localStructure.annualAverage, sourceItemIds: next },
                                });
                              }}
                              className="w-4 h-4 text-emerald-600 rounded"
                            />
                            <span>{m.name} - {it.name} ({it.maxScore})</span>
                          </div>
                        </label>
                      ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                عدد الحقول المختارة: <span className="font-bold text-emerald-700">{localStructure.annualAverage.sourceItemIds.length}</span>
              </span>
              <button
                onClick={() => setIsEditingAnnualAverage(false)}
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                تأكيد حقول السعي السنوي
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
