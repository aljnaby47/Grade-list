import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  AcademicYear,
  ExamBlankLineStyle,
  ExamDirection,
  ExamFloatingImage,
  ExamFooterFieldKey,
  ExamHeaderFieldKey,
  ExamNumberingStyle,
  ExamPageBorderStyle,
  ExamPaper,
  ExamQuestionBlock,
  ExamQuestionBranch,
  ExamQuestionExtraKind,
  ExamQuestionTable,
  ExamQuestionTextAlign,
  GradeLevel,
  UserSession,
} from '../types';
import {
  createBlankExamPaper,
  createDefaultEnglishExamPaper,
  createNewQuestionBlock,
  formatItemPrefix,
  getQuestionExtrasOrder,
  stripItemPrefix,
} from '../utils/examTemplates';
import {
  compressExamImageFile,
  createFloatingExamImage,
} from '../utils/examImageUtils';
import {
  exportExamPaperToPdf,
  paginateExamPaper,
  getFloatingImageDimensions,
  getWordBoxDisplayText,
  hasWordBoxContent,
  ExamPageBlockSlice,
  ExamPreviewPage,
  EXAM_PAGE_W,
  EXAM_PAGE_H,
  EXAM_MARGIN_X,
  EXAM_MARGIN_TOP,
  EXAM_MARGIN_BOTTOM,
} from '../utils/exportExamPdf';
import { exportExamPaperToWord } from '../utils/exportExamWord';
import {
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Award,
  BookmarkCheck,
  CheckCheck,
  ChevronDown,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Layers,
  Loader2,
  LogIn,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUpDown,
  CheckCircle2,
  Pencil,
  X,
  Check,
  Undo2,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MathEquationModal } from './MathEquationModal';
import { MixedMathText } from './InlineMathText';
import {
  RichMathFieldHandle,
  RichMathFieldInput,
  VisualRichTextHandle,
  VisualRichTextInput,
} from './RichMathFieldInput';
import {
  FloatingInsertKind,
  FloatingQuestionOrb,
} from './FloatingQuestionOrb';
import { formatBlankLineToken, formatMathToken, hasArabicText } from '../utils/examMath';
import {
  TEXT_COLOR_PALETTE,
  formatExamMarkDisplay,
  stripRichMarkup,
} from '../utils/examRichText';

type MathFieldKind =
  | 'questionTitle'
  | 'sectionTitle'
  | 'branchText'
  | 'extraBranch'
  | 'passageText'
  | 'passageInstruction'
  | 'wordBox'
  | 'item'
  | 'tableHeader'
  | 'tableCell';

interface MathFieldTarget {
  qId: string;
  field: MathFieldKind;
  itemIdx?: number;
  rowIdx?: number;
  colIdx?: number;
  branchIdx?: number;
  selStart: number;
  selEnd: number;
}

type QuestionHeaderBoxKind =
  | 'sectionTitle'
  | 'markText'
  | 'questionTitle'
  | 'branchText'
  | 'branchMarkText';

type FormatTargetDescriptor =
  | { scope: 'header'; field: ExamHeaderFieldKey }
  | { scope: 'footer'; field: ExamFooterFieldKey }
  | {
      scope: 'question';
      qId: string;
      field:
        | 'markText'
        | 'sectionTitle'
        | 'questionTitle'
        | 'branchText'
        | 'branchMarkText'
        | 'extraBranch'
        | 'extraBranchMark'
        | 'passageText'
        | 'wordBox'
        | 'passageInstruction'
        | 'table'
        | 'blankSpace'
        | 'item'
        | 'itemMark';
      itemIdx?: number;
      branchIdx?: number;
    };

interface ExamQuestionsWorkspaceProps {
  papers: ExamPaper[];
  onChangePapers: (papers: ExamPaper[]) => void;
  onSavePapersNow?: (
    papersOverride?: ExamPaper[]
  ) => Promise<{ mode: 'cloud' | 'offline' | 'local'; savedAt: string }>;
  onSyncNow?: () => Promise<void>;
  onOpenAuthModal?: () => void;
  onExitLayer: () => void;
  currentYear?: AcademicYear;
  currentGrade?: GradeLevel;
  currentUser?: UserSession | null;
  isOnline?: boolean;
  isSyncing?: boolean;
  hasPendingOfflineChanges?: boolean;
  lastSyncedAt?: string | null;
}

function createStarterTable(isRtl: boolean): ExamQuestionTable {
  if (isRtl) {
    return {
      showHeaders: true,
      hasBorders: true,
      headers: ['القائمة (أ)', 'القائمة (ب)'],
      rows: [
        ['1. العنصر الأول', 'أ) المقابل الأول'],
        ['2. العنصر الثاني', 'ب) المقابل الثاني'],
        ['3. العنصر الثالث', 'ج) المقابل الثالث'],
      ],
    };
  }
  return {
    showHeaders: true,
    hasBorders: true,
    headers: ['List A', 'List B'],
    rows: [
      ['1. go', 'a) homework'],
      ['2. do', 'b) swimming'],
      ['3. watch', 'c) TV'],
    ],
  };
}

function hasVisibleContent(val?: string): boolean {
  if (!val) return false;
  return val.trim() !== '' || val.includes('\n');
}

function isQuestionBlockEmpty(q: ExamQuestionBlock): boolean {
  if (hasVisibleContent(q.sectionTitle)) return false;
  if (q.markText && q.markText.trim() !== '') return false;
  if (hasVisibleContent(q.questionTitle)) return false;
  if (hasVisibleContent(q.branchText)) return false;
  if (q.branchMarkText && q.branchMarkText.trim() !== '') return false;
  if (q.extraBranches && q.extraBranches.length > 0) return false;
  if (q.passageText !== undefined) return false;
  if (q.passageInstruction !== undefined) return false;
  if (q.wordBoxText !== undefined || (q.wordBoxItems && q.wordBoxItems.length > 0)) {
    return false;
  }
  if (q.table) return false;
  if (q.blankSpace) return false;
  if (q.items.length > 0) return false;
  if (q.itemMarks && q.itemMarks.some((m) => typeof m === 'string')) return false;
  return true;
}

function getQuestionInsertionTargetForPage(
  questions: ExamQuestionBlock[],
  pages: ExamPreviewPage[],
  targetPageIdx: number,
  openBoxesMap: Record<string, QuestionHeaderBoxKind[]> = {}
): { insertIndex: number; reuseEmptyBlock?: ExamQuestionBlock } {
  if (pages.length === 0) {
    return { insertIndex: questions.length };
  }
  const pIdx = Math.min(Math.max(0, pages.length - 1), Math.max(0, targetPageIdx));
  const pageSlices = pages[pIdx]?.slices || [];

  // If the target page currently holds only a single untouched starter block, reuse it cleanly
  const uniqueBlockIds = Array.from(new Set(pageSlices.map((s) => s.block.id)));
  let reuseEmptyBlock: ExamQuestionBlock | undefined;
  if (uniqueBlockIds.length === 1) {
    const candidate = questions.find((q) => q.id === uniqueBlockIds[0]);
    if (
      candidate &&
      isQuestionBlockEmpty(candidate) &&
      !(openBoxesMap[candidate.id] && openBoxesMap[candidate.id].length > 0)
    ) {
      reuseEmptyBlock = candidate;
    }
  }

  // Insert right before the first question block that starts on any subsequent page
  for (let p = pIdx + 1; p < pages.length; p++) {
    const nextPageSlices = pages[p]?.slices || [];
    for (const sl of nextPageSlices) {
      if (sl.showHeader) {
        const qIdx = questions.findIndex((q) => q.id === sl.block.id);
        if (qIdx >= 0) {
          return { insertIndex: qIdx, reuseEmptyBlock };
        }
      }
    }
  }

  return { insertIndex: questions.length, reuseEmptyBlock };
}

export const ExamQuestionsWorkspace: React.FC<ExamQuestionsWorkspaceProps> = ({
  papers,
  onChangePapers,
  onSavePapersNow,
  onSyncNow,
  onOpenAuthModal,
  onExitLayer,
  currentYear,
  currentGrade,
  currentUser = null,
  isOnline = true,
  isSyncing = false,
  hasPendingOfflineChanges = false,
  lastSyncedAt = null,
}) => {
  const [activePaperId, setActivePaperId] = useState<string>(() => papers[0]?.id || '');
  const activePaper = papers.find((p) => p.id === activePaperId) || papers[0];

  const [workspaceView, setWorkspaceView] = useState<'hub' | 'workspace' | 'preview'>('hub');
  const [isCreateChoicesOpen, setIsCreateChoicesOpen] = useState(false);
  const [selectedHubPaperId, setSelectedHubPaperId] = useState<string | null>(null);
  const [renamingPaperId, setRenamingPaperId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savedSearchQuery, setSavedSearchQuery] = useState('');
  const [confirmDeletePaperId, setConfirmDeletePaperId] = useState<string | null>(null);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [saveTitleDraft, setSaveTitleDraft] = useState('');
  const [isSavingNow, setIsSavingNow] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const [selectedPart, setSelectedPart] = useState<'header' | 'footer' | string>(
    () => activePaper?.questions[0]?.id || ''
  );
  const [openQuestionBoxes, setOpenQuestionBoxes] = useState<
    Record<string, QuestionHeaderBoxKind[]>
  >({});
  const [ribbonPopover, setRibbonPopover] = useState<{
    name:
      | 'color'
      | 'fontSize'
      | 'lineHeight'
      | 'numbering'
      | 'globalQuestions'
      | 'pageBorder';
    top: number;
    left: number;
  } | null>(null);
  const ribbonScrollRef = useRef<HTMLDivElement | null>(null);
  const [activeFormatTarget, setActiveFormatTarget] =
    useState<FormatTargetDescriptor | null>(null);
  const [activeBlankTarget, setActiveBlankTarget] = useState<{
    qId: string;
    mode: 'inline' | 'block';
    field?: MathFieldKind;
    itemIdx?: number;
    rowIdx?: number;
    colIdx?: number;
    branchIdx?: number;
    blankIdx?: number;
    style: ExamBlankLineStyle;
  } | null>(null);
  const [lastActiveQuestionId, setLastActiveQuestionId] = useState<string>(
    () => activePaper?.questions[0]?.id || ''
  );
  const [lastTextColor, setLastTextColor] = useState<string>('#DC2626');
  const [previewZoom, setPreviewZoom] = useState<'fit' | number>('fit');
  const [isExporting, setIsExporting] = useState(false);
  const [exportingPaperId, setExportingPaperId] = useState<string | null>(null);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [exportingWordPaperId, setExportingWordPaperId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pendingFocusRef = useRef<{
    scope: 'header' | 'footer' | 'question';
    qId?: string;
    field: string;
    itemIdx?: number;
    rowIdx?: number;
    colIdx?: number;
    branchIdx?: number;
  } | null>(null);
  const pendingMathInsertQIdRef = useRef<string | null>(null);
  const pendingScrollToPageRef = useRef<number | null>(null);
  const [activeWorkingPageIdx, setActiveWorkingPageIdx] = useState<number>(0);
  const [confirmDeletePageIdx, setConfirmDeletePageIdx] = useState<number | null>(null);
  const [pagePickerPos, setPagePickerPos] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const pagePickerBtnRef = useRef<HTMLButtonElement | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const requestFieldFocus = (target: NonNullable<typeof pendingFocusRef.current>) => {
    pendingFocusRef.current = target;
    setFocusNonce((n) => n + 1);
  };

  // Undo History Stack (stores previous snapshots of `papers`)
  const [undoStack, setUndoStack] = useState<ExamPaper[][]>([]);
  const lastCoalesceRef = useRef<{ key: string; time: number } | null>(null);
  const papersRef = useRef(papers);
  papersRef.current = papers;

  // Keep activePaperId and lastActiveQuestionId synchronized
  useEffect(() => {
    if (papers.length > 0 && !papers.some((p) => p.id === activePaperId)) {
      setActivePaperId(papers[0].id);
    }
  }, [papers, activePaperId]);

  useEffect(() => {
    if (!activePaper?.questions?.length) return;
    if (
      selectedPart &&
      selectedPart !== 'header' &&
      selectedPart !== 'footer' &&
      activePaper.questions.some((q) => q.id === selectedPart)
    ) {
      setLastActiveQuestionId(selectedPart);
    } else if (
      !activePaper.questions.some((q) => q.id === lastActiveQuestionId)
    ) {
      setLastActiveQuestionId(activePaper.questions[0].id);
    }
  }, [activePaper, selectedPart, lastActiveQuestionId]);

  // Track focused sub-item for formatting buttons & active rich/visual field handles
  const [focusedItem, setFocusedItem] = useState<{ qId: string; index: number } | null>(null);
  const richFieldRefs = useRef<Record<string, RichMathFieldHandle | null>>({});
  const lastFocusedRichKeyRef = useRef<string | null>(null);
  const visualFieldRefs = useRef<Record<string, VisualRichTextHandle | null>>({});
  const lastTableCellTargetRef = useRef<
    Record<
      string,
      { field: 'tableHeader' | 'tableCell'; colIdx: number; rowIdx?: number }
    >
  >({});
  const mathTargetRef = useRef<MathFieldTarget | null>(null);
  const [mathModalState, setMathModalState] = useState<{
    isOpen: boolean;
    mode: 'insert' | 'edit';
    initialExpr: string;
    target: MathFieldTarget;
    editEqIdx?: number;
  } | null>(null);

  // Device image upload & Word-style ("أمام النص") free-floating image interaction state
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [selectedFloatingImgId, setSelectedFloatingImgId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    imgId: string;
    pageIndex: number;
    x: number;
    y: number;
    width: number;
  } | null>(null);
  const pageContainerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const dragInteractionRef = useRef<{
    mode: 'move' | 'resize';
    imgId: string;
    startClientX: number;
    startClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    origX: number;
    origY: number;
    origWidth: number;
    origPageIndex: number;
    aspect: number;
    latest: { pageIndex: number; x: number; y: number; width: number };
  } | null>(null);

  // Responsive fit-width measurement for A4 preview
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(620);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const nextW = el.clientWidth;
      if (nextW > 0) {
        setContainerWidth((prev) => (prev === nextW ? prev : nextW));
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [workspaceView]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 2600);
  };

  // Commit changes to `papers` while recording an Undo snapshot cleanly
  const commitPapersChange = useCallback(
    (nextPapers: ExamPaper[], coalesceKey?: string) => {
      const now = Date.now();
      const prevSnapshot = papersRef.current;
      const isCoalesced =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current !== null &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.time < 750;

      if (!isCoalesced) {
        setUndoStack((prev) => [...prev.slice(-14), prevSnapshot]);
      }

      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, time: now } : null;
      papersRef.current = nextPapers;
      onChangePapers(nextPapers);
    },
    [onChangePapers]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    lastCoalesceRef.current = null;
    papersRef.current = prevSnapshot;
    onChangePapers(prevSnapshot);

    // Ensure activePaperId still points to a valid paper after undo
    if (!prevSnapshot.some((p) => p.id === activePaperId) && prevSnapshot[0]) {
      setActivePaperId(prevSnapshot[0].id);
    }
    showToast('تم التراجع عن آخر تعديل');
  }, [undoStack, onChangePapers, activePaperId]);

  const activePaperIdSafe = activePaper?.id || '';
  const isRtlPaper = activePaper?.direction === 'rtl';
  const defaultFontSize = activePaper?.typography?.fontSize ?? (isRtlPaper ? 13 : 13.5);
  const defaultLineHeight = activePaper?.typography?.lineHeight ?? (isRtlPaper ? 1.55 : 1.42);

  const headerFontSize = activePaper?.header.fontSize ?? defaultFontSize;
  const headerLineHeight = activePaper?.header.lineHeight ?? 1.35;

  const footerFontSize =
    activePaper?.footer.fontSize ?? Math.max(11.5, defaultFontSize - 0.5);
  const footerLineHeight = activePaper?.footer.lineHeight ?? 1.45;

  // Accurate Canvas-based multi-page pagination
  const previewPages = useMemo(() => {
    if (!activePaper) return [];
    return paginateExamPaper(activePaper);
  }, [activePaper]);

  const safeWorkingPageIdx = Math.min(
    Math.max(0, previewPages.length - 1),
    Math.max(0, activeWorkingPageIdx)
  );

  useEffect(() => {
    setActiveWorkingPageIdx(0);
    setPagePickerPos(null);
    setConfirmDeletePageIdx(null);
  }, [activePaperIdSafe]);

  useEffect(() => {
    if (previewPages.length > 0 && activeWorkingPageIdx >= previewPages.length) {
      setActiveWorkingPageIdx(previewPages.length - 1);
    }
  }, [previewPages.length, activeWorkingPageIdx]);

  useEffect(() => {
    if (!pagePickerPos) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPagePickerPos(null);
    };
    const onResize = () => setPagePickerPos(null);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [pagePickerPos]);

  const effectiveScale = useMemo(() => {
    if (typeof previewZoom === 'number') return previewZoom;
    const available = Math.max(260, containerWidth - 36);
    return Math.min(1, available / EXAM_PAGE_W);
  }, [previewZoom, containerWidth]);

  const handleZoomStep = (delta: number) => {
    const baseScale =
      typeof previewZoom === 'number' ? previewZoom : effectiveScale;
    const nextScale = Math.max(
      0.35,
      Math.min(1.8, Math.round((baseScale + delta) * 100) / 100)
    );
    setPreviewZoom(nextScale);
  };

  const effectiveScaleRef = useRef(effectiveScale);
  effectiveScaleRef.current = effectiveScale;
  const previewPageCountRef = useRef(previewPages.length);
  previewPageCountRef.current = previewPages.length;

  const updateActivePaper = (
    updater: (prev: ExamPaper) => ExamPaper,
    coalesceKey?: string
  ) => {
    if (!activePaperIdSafe) return;
    const nowIso = new Date().toISOString();
    const updatedList = papersRef.current.map((p) =>
      p.id === activePaperIdSafe ? { ...updater(p), updatedAt: nowIso } : p
    );
    commitPapersChange(updatedList, coalesceKey);
  };

  const updateActivePaperRef = useRef(updateActivePaper);
  updateActivePaperRef.current = updateActivePaper;

  const handleSelectPaper = (id: string) => {
    setActivePaperId(id);
    setSelectedFloatingImgId(null);
    const target = papersRef.current.find((p) => p.id === id);
    if (target && target.questions[0]) {
      selectWorkspacePart(target.questions[0].id);
    }
  };

  const makeUniqueExamId = () =>
    `exam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const openSaveModal = () => {
    if (isSavingNow) return;
    setSaveTitleDraft(activePaper.title || 'ورقة أسئلة');
    setIsSaveModalOpen(true);
  };

  const handleConfirmSavePaper = async (saveMode: 'new' | 'update') => {
    if (isSavingNow) return;
    setIsSaveModalOpen(false);
    setIsSavingNow(true);
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    try {
      const nowIso = new Date().toISOString();
      const currentList = papersRef.current;
      const trimmedTitle =
        saveTitleDraft.trim() || activePaper.title || `ورقة أسئلة (${currentList.length + 1})`;

      let updatedList: ExamPaper[];
      let targetActiveId = activePaper.id;

      if (saveMode === 'new') {
        const isDuplicateTitle = currentList.some((p) => p.title.trim() === trimmedTitle);
        const finalNewTitle = isDuplicateTitle
          ? `${trimmedTitle} (${currentList.length + 1})`
          : trimmedTitle;

        const newId = makeUniqueExamId();
        const clonedPaper: ExamPaper = {
          ...JSON.parse(JSON.stringify(activePaper)),
          id: newId,
          title: finalNewTitle,
          updatedAt: nowIso,
        };
        updatedList = [clonedPaper, ...currentList];
        targetActiveId = newId;
      } else {
        const exists = currentList.some((p) => p.id === activePaper.id);
        if (exists) {
          updatedList = currentList.map((p) =>
            p.id === activePaper.id
              ? { ...p, title: trimmedTitle, updatedAt: nowIso }
              : p
          );
        } else {
          updatedList = [
            { ...activePaper, title: trimmedTitle, updatedAt: nowIso },
            ...currentList,
          ];
        }
      }

      papersRef.current = updatedList;
      setActivePaperId(targetActiveId);

      if (onSavePapersNow) {
        const timeoutFallback = new Promise<{
          mode: 'cloud' | 'offline' | 'local';
          savedAt: string;
        }>((resolve) => {
          safetyTimer = setTimeout(
            () => resolve({ mode: currentUser ? 'offline' : 'local', savedAt: nowIso }),
            5000
          );
        });

        const res = await Promise.race([onSavePapersNow(updatedList), timeoutFallback]);
        const countBadge = `(${updatedList.length} ورقة محفوظة)`;
        if (res.mode === 'cloud') {
          showToast(
            saveMode === 'new'
              ? `تمت إضافة الورقة إلى المحفوظات ومزامنتها ${countBadge}`
              : `تم تحديث الورقة ومزامنتها ${countBadge}`
          );
        } else if (res.mode === 'offline') {
          showToast(
            saveMode === 'new'
              ? `تمت إضافة الورقة محلياً وستُرفع عند توفر الإنترنت ${countBadge}`
              : `تم تحديث الورقة محلياً وستُرفع عند توفر الإنترنت ${countBadge}`
          );
        } else {
          showToast(
            saveMode === 'new'
              ? `تمت إضافة الورقة إلى المحفوظات بنجاح ${countBadge}`
              : `تم تحديث الورقة الحالية بنجاح ${countBadge}`
          );
        }
      } else {
        onChangePapers(updatedList);
        showToast(
          saveMode === 'new'
            ? `تمت إضافة الورقة إلى المحفوظات (${updatedList.length})`
            : `تم تحديث الورقة الحالية بنجاح (${updatedList.length})`
        );
      }

      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2200);
    } catch (err) {
      console.error('Explicit save error:', err);
      showToast('تم حفظ الأسئلة محلياً على جهازك');
    } finally {
      if (safetyTimer) clearTimeout(safetyTimer);
      setIsSavingNow(false);
    }
  };

  const handleCreatePaper = (mode: 'english_template' | 'english_blank' | 'arabic_blank') => {
    const currentList = papersRef.current;
    let created: ExamPaper;
    if (mode === 'english_template') {
      created = {
        ...createDefaultEnglishExamPaper(currentYear),
        id: makeUniqueExamId(),
        title: `أسئلة إنكليزي (${currentList.length + 1})`,
      };
    } else if (mode === 'english_blank') {
      created = {
        ...createBlankExamPaper('ltr', currentYear),
        id: makeUniqueExamId(),
        title: `ورقة أسئلة إنكليزي (${currentList.length + 1})`,
      };
    } else {
      created = {
        ...createBlankExamPaper('rtl', currentYear),
        id: makeUniqueExamId(),
        title: `أسئلة عربي (${currentList.length + 1})`,
      };
    }
    commitPapersChange([created, ...currentList]);
    setActivePaperId(created.id);
    selectWorkspacePart(created.questions[0]?.id || '');
    setIsCreateChoicesOpen(false);
    setSelectedHubPaperId(null);
    setWorkspaceView('workspace');
    showToast('تم إنشاء ورقة أسئلة جديدة');
  };

  const handleConfirmRenamePaper = (paperId: string) => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle) {
      showToast('يرجى كتابة اسم للملف');
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedList = papersRef.current.map((p) =>
      p.id === paperId ? { ...p, title: nextTitle, updatedAt: nowIso } : p
    );
    commitPapersChange(updatedList);
    setRenamingPaperId(null);
    setRenameDraft('');
    showToast('تمت إعادة تسمية الملف');
  };

  const handleDuplicatePaperById = (paperToCopy: ExamPaper) => {
    const currentList = papersRef.current;
    const copy: ExamPaper = {
      ...JSON.parse(JSON.stringify(paperToCopy)),
      id: makeUniqueExamId(),
      title: `${paperToCopy.title} (نسخة)`,
      updatedAt: new Date().toISOString(),
    };
    commitPapersChange([copy, ...currentList]);
    setActivePaperId(copy.id);
    setSelectedHubPaperId(copy.id);
    showToast('تم عمل نسخة من الأسئلة');
  };

  const handleDeletePaperById = (paperId: string) => {
    const currentList = papersRef.current;
    if (currentList.length <= 1) {
      showToast('يجب الإبقاء على ورقة أسئلة واحدة على الأقل');
      return;
    }
    const remaining = currentList.filter((p) => p.id !== paperId);
    commitPapersChange(remaining);
    if (activePaper.id === paperId && remaining[0]) {
      setActivePaperId(remaining[0].id);
      selectWorkspacePart(remaining[0].questions[0]?.id || '');
    }
    if (selectedHubPaperId === paperId) {
      setSelectedHubPaperId(null);
    }
    setConfirmDeletePaperId(null);
    showToast('تم حذف ورقة الأسئلة');
  };

  const handleAutofillHeaderFromGradebook = () => {
    const yearFormatted = currentYear?.yearName
      ? currentYear.yearName.replace(/\s*-\s*/g, '/')
      : activePaper.header.centerBottom;

    updateActivePaper((prev) => ({
      ...prev,
      header: {
        ...prev.header,
        leftTop:
          prev.direction === 'rtl' && currentGrade?.name
            ? currentGrade.name
            : prev.header.leftTop,
        centerTop:
          prev.direction === 'rtl' && currentYear?.subjectName
            ? `أسئلة امتحان مادة ${currentYear.subjectName}`
            : prev.header.centerTop,
        centerBottom: yearFormatted,
        rightTop: currentYear?.schoolName || prev.header.rightTop,
      },
      footer: {
        ...prev.footer,
        teacherNames:
          currentYear?.teacherName &&
          prev.footer.teacherNames.length === 1 &&
          prev.footer.teacherNames[0] === 'اسم المدرس'
            ? [currentYear.teacherName]
            : prev.footer.teacherNames,
      },
    }));
    showToast('تم تحديث الترويسة من بيانات السجل');
  };

  const updateQuestion = (
    qId: string,
    patch: Partial<ExamQuestionBlock>,
    coalesceKey?: string
  ) => {
    updateActivePaper(
      (prev) => ({
        ...prev,
        questions: prev.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
      }),
      coalesceKey
    );
  };

  const isExtraActive = (
    q: ExamQuestionBlock,
    kind: ExamQuestionExtraKind
  ): boolean => {
    if (kind === 'passage') return q.passageText !== undefined;
    if (kind === 'wordBox') {
      return (
        q.wordBoxText !== undefined ||
        Boolean(q.wordBoxItems && q.wordBoxItems.length > 0)
      );
    }
    if (kind === 'intro') {
      return q.passageInstruction !== undefined;
    }
    if (kind === 'blankSpace') {
      return Boolean(q.blankSpace);
    }
    return Boolean(q.table);
  };

  const toggleQuestionExtra = (
    q: ExamQuestionBlock,
    kind: ExamQuestionExtraKind
  ) => {
    const currentlyActive = isExtraActive(q, kind);
    const activeOthers = getQuestionExtrasOrder(q).filter(
      (k) => k !== kind && isExtraActive(q, k)
    );
    const nextOrder = currentlyActive ? activeOthers : [...activeOthers, kind];

    if (kind === 'passage') {
      updateQuestion(q.id, {
        passageText: currentlyActive ? undefined : '',
        extrasOrder: nextOrder,
      });
    } else if (kind === 'wordBox') {
      updateQuestion(q.id, {
        wordBoxItems: [],
        wordBoxText: currentlyActive ? undefined : '',
        extrasOrder: nextOrder,
      });
    } else if (kind === 'intro') {
      updateQuestion(q.id, {
        passageInstruction: currentlyActive ? undefined : '',
        extrasOrder: nextOrder,
      });
    } else if (kind === 'blankSpace') {
      updateQuestion(q.id, {
        blankSpace: currentlyActive ? undefined : { style: 'solid', lines: 1 },
        extrasOrder: nextOrder,
      });
      if (currentlyActive && activeBlankTarget?.mode === 'block' && activeBlankTarget.qId === q.id) {
        setActiveBlankTarget(null);
      }
    } else {
      updateQuestion(q.id, {
        table: currentlyActive ? undefined : createStarterTable(isRtlPaper),
        extrasOrder: nextOrder,
      });
    }
  };

  const moveQuestionExtra = (
    q: ExamQuestionBlock,
    kind: ExamQuestionExtraKind,
    dir: -1 | 1
  ) => {
    const active = getQuestionExtrasOrder(q).filter((k) =>
      isExtraActive(q, k)
    );
    const idx = active.indexOf(kind);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= active.length) return;
    const nextActive = [...active];
    const [moved] = nextActive.splice(idx, 1);
    nextActive.splice(targetIdx, 0, moved);
    updateQuestion(q.id, { extrasOrder: nextActive });
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= activePaper.questions.length) return;
    updateActivePaper((prev) => {
      const next = [...prev.questions];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, questions: next };
    });
  };

  const deleteQuestion = (qId: string) => {
    if (activePaper.questions.length <= 1) {
      showToast('يجب أن تحتوي الورقة على سؤال واحد على الأقل');
      return;
    }
    updateActivePaper((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== qId),
    }));
  };

  const selectWorkspacePart = useCallback(
    (nextPart: 'header' | 'footer' | string) => {
      lastFocusedRichKeyRef.current = null;
      setSelectedPart(nextPart);
      setActiveBlankTarget((prev) => (prev && prev.qId === nextPart ? prev : null));
      setOpenQuestionBoxes((cur) => {
        if (!nextPart || nextPart === 'header' || nextPart === 'footer') {
          return Object.keys(cur).length > 0 ? {} : cur;
        }
        if (cur[nextPart] && Object.keys(cur).length === 1) {
          return cur;
        }
        return cur[nextPart] ? { [nextPart]: cur[nextPart] } : {};
      });
    },
    []
  );

  const clearBlankIfOtherField = (
    qId?: string,
    field?: MathFieldKind,
    extra?: {
      itemIdx?: number;
      rowIdx?: number;
      colIdx?: number;
      branchIdx?: number;
    }
  ) => {
    setActiveBlankTarget((prev) => {
      if (!prev) return null;
      if (
        prev.mode === 'inline' &&
        prev.qId === qId &&
        prev.field === field &&
        prev.itemIdx === extra?.itemIdx &&
        prev.rowIdx === extra?.rowIdx &&
        prev.colIdx === extra?.colIdx &&
        prev.branchIdx === extra?.branchIdx
      ) {
        return prev;
      }
      return null;
    });
  };

  const openHeaderFieldBox = (qId: string, box: QuestionHeaderBoxKind) => {
    setOpenQuestionBoxes((prev) => {
      const existing = prev[qId] || [];
      if (existing.includes(box)) return prev;
      return { ...prev, [qId]: [...existing, box] };
    });
  };

  const closeHeaderFieldBox = (qId: string, box: QuestionHeaderBoxKind) => {
    setOpenQuestionBoxes((prev) => {
      const existing = prev[qId] || [];
      return { ...prev, [qId]: existing.filter((b) => b !== box) };
    });
  };

  const isHeaderFieldBoxVisible = (
    q: ExamQuestionBlock,
    box: QuestionHeaderBoxKind
  ): boolean => {
    if ((openQuestionBoxes[q.id] || []).includes(box)) return true;
    const val = q[box];
    return typeof val === 'string' && hasVisibleContent(val);
  };

  const togglePagePickerPopover = (anchorEl: HTMLElement) => {
    if (pagePickerPos) {
      setPagePickerPos(null);
      return;
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const width = Math.min(248, vw - 20);
    const rect = anchorEl.getBoundingClientRect();
    let left = rect.left;
    left = Math.max(10, Math.min(vw - width - 10, left));
    const estH = Math.min(320, 96 + previewPages.length * 42);
    let top = rect.bottom + 6;
    if (top + estH > vh - 12) {
      top = Math.max(12, rect.top - estH - 6);
    }
    setRibbonPopover(null);
    setPagePickerPos({ top, left, width });
  };

  const selectWorkingPage = (targetPageIdx: number, notify = true) => {
    const clampedIdx = Math.min(
      Math.max(0, previewPages.length - 1),
      Math.max(0, targetPageIdx)
    );
    setActiveWorkingPageIdx(clampedIdx);
    setPagePickerPos(null);
    setSelectedFloatingImgId(null);

    const targetPageSlices = previewPages[clampedIdx]?.slices || [];
    if (selectedPart === 'header' && clampedIdx !== 0) {
      selectWorkspacePart('');
    } else if (selectedPart === 'footer' && clampedIdx !== previewPages.length - 1) {
      selectWorkspacePart('');
    } else if (
      selectedPart &&
      selectedPart !== 'header' &&
      selectedPart !== 'footer' &&
      !targetPageSlices.some((s) => s.block.id === selectedPart)
    ) {
      selectWorkspacePart('');
    }

    const pageEl = pageContainerRefs.current[clampedIdx];
    if (pageEl) {
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (notify && previewPages.length > 1) {
      showToast(`تم تحديد الصفحة ${clampedIdx + 1} للعمل عليها`);
    }
  };

  const handleRequestDeletePage = (targetPageIdx: number) => {
    if (previewPages.length <= 1) {
      showToast('يجب الإبقاء على صفحة واحدة على الأقل');
      return;
    }
    setPagePickerPos(null);
    setConfirmDeletePageIdx(targetPageIdx);
  };

  const handleConfirmDeletePage = (targetPageIdx: number) => {
    if (previewPages.length <= 1) {
      setConfirmDeletePageIdx(null);
      showToast('يجب الإبقاء على صفحة واحدة على الأقل');
      return;
    }
    const pageObj = previewPages[targetPageIdx];
    if (!pageObj) {
      setConfirmDeletePageIdx(null);
      return;
    }

    const pageSlices = pageObj.slices;
    const blocksStartedOnTarget = new Set(
      pageSlices.filter((s) => s.showHeader).map((s) => s.block.id)
    );
    const continuationSlicesByQId = new Map<string, ExamPageBlockSlice[]>();
    for (const sl of pageSlices) {
      if (!sl.showHeader && !blocksStartedOnTarget.has(sl.block.id)) {
        const list = continuationSlicesByQId.get(sl.block.id) || [];
        list.push(sl);
        continuationSlicesByQId.set(sl.block.id, list);
      }
    }

    const totalPagesBefore = previewPages.length;

    updateActivePaper((prev) => {
      let nextQuestions = prev.questions
        .filter((q) => !blocksStartedOnTarget.has(q.id))
        .map((q) => {
          const contSlices = continuationSlicesByQId.get(q.id);
          if (!contSlices || contSlices.length === 0) return q;

          let nextQ: ExamQuestionBlock = { ...q };
          const indicesToRemove = new Set<number>();
          let removeBlank = false;
          let rowsToRemoveCount = 0;

          for (const cSlice of contSlices) {
            if (cSlice.items.length > 0) {
              const startIdx = cSlice.origItemStartIndex ?? cSlice.itemStartIndex;
              for (let k = 0; k < cSlice.items.length; k++) {
                indicesToRemove.add(startIdx + k);
              }
            }
            if (cSlice.tableSlice && cSlice.tableSlice.rows.length > 0) {
              rowsToRemoveCount += cSlice.tableSlice.rows.length;
            }
            if (cSlice.showBlankSpace) {
              removeBlank = true;
            }
          }

          if (indicesToRemove.size > 0) {
            nextQ = {
              ...nextQ,
              items: nextQ.items.filter((_, idx) => !indicesToRemove.has(idx)),
              ...(nextQ.itemMarks
                ? {
                    itemMarks: nextQ.itemMarks.filter(
                      (_, idx) => !indicesToRemove.has(idx)
                    ),
                  }
                : {}),
            };
          }
          if (rowsToRemoveCount > 0 && nextQ.table) {
            const keepCount = Math.max(0, nextQ.table.rows.length - rowsToRemoveCount);
            nextQ = {
              ...nextQ,
              table: {
                ...nextQ.table,
                rows: nextQ.table.rows.slice(0, keepCount),
              },
            };
          }
          if (removeBlank) {
            nextQ = {
              ...nextQ,
              blankSpace: undefined,
            };
          }
          return nextQ;
        });

      if (nextQuestions.length === 0) {
        nextQuestions = [createNewQuestionBlock(1, prev.direction)];
      } else if (nextQuestions[0]?.pageBreakBefore) {
        nextQuestions = [
          { ...nextQuestions[0], pageBreakBefore: false },
          ...nextQuestions.slice(1),
        ];
      }

      const nextFloatingImages = (prev.floatingImages || [])
        .filter((im) => {
          const clampedImgPage = Math.min(
            totalPagesBefore - 1,
            Math.max(0, im.pageIndex || 0)
          );
          return clampedImgPage !== targetPageIdx;
        })
        .map((im) => {
          const clampedImgPage = Math.min(
            totalPagesBefore - 1,
            Math.max(0, im.pageIndex || 0)
          );
          return clampedImgPage > targetPageIdx
            ? { ...im, pageIndex: clampedImgPage - 1 }
            : im;
        });

      return {
        ...prev,
        questions: nextQuestions,
        floatingImages: nextFloatingImages,
      };
    });

    if (
      (selectedPart && blocksStartedOnTarget.has(selectedPart)) ||
      (selectedPart === 'header' && targetPageIdx === 0) ||
      (selectedPart === 'footer' && targetPageIdx === totalPagesBefore - 1)
    ) {
      selectWorkspacePart('');
    }
    setSelectedFloatingImgId(null);
    setConfirmDeletePageIdx(null);
    setActiveWorkingPageIdx(Math.max(0, Math.min(totalPagesBefore - 2, targetPageIdx - 1)));
    showToast(`تم حذف الصفحة ${targetPageIdx + 1} مع محتوياتها`);
  };

  const handleAddQuestion = () => {
    const targetPage = safeWorkingPageIdx;
    const plan = getQuestionInsertionTargetForPage(
      activePaper.questions,
      previewPages,
      targetPage,
      openQuestionBoxes
    );

    if (plan.reuseEmptyBlock && targetPage > 0 && !selectedQuestionObj) {
      const reuseQ = plan.reuseEmptyBlock;
      setSelectedFloatingImgId(null);
      selectWorkspacePart(reuseQ.id);
      setLastActiveQuestionId(reuseQ.id);
      setActiveFormatTarget({
        scope: 'question',
        qId: reuseQ.id,
        field: 'questionTitle',
      });
      setWorkspaceView('workspace');
      return;
    }

    const nextNum = plan.insertIndex + 1;
    const newQ = createNewQuestionBlock(nextNum, activePaper.direction);
    updateActivePaper((prev) => {
      const idx = Math.max(0, Math.min(prev.questions.length, plan.insertIndex));
      const nextQuestions = [...prev.questions];
      nextQuestions.splice(idx, 0, newQ);
      return {
        ...prev,
        questions: nextQuestions,
      };
    });
    setSelectedFloatingImgId(null);
    selectWorkspacePart(newQ.id);
    setLastActiveQuestionId(newQ.id);
    setActiveFormatTarget({
      scope: 'question',
      qId: newQ.id,
      field: 'questionTitle',
    });
    setWorkspaceView('workspace');
  };

  const handleAddPage = () => {
    const nextNum = activePaper.questions.length + 1;
    const newQ: ExamQuestionBlock = {
      ...createNewQuestionBlock(nextNum, activePaper.direction),
      pageBreakBefore: true,
      hasDividerAfter: false,
    };
    const targetPageIdx = previewPages.length;
    updateActivePaper((prev) => ({
      ...prev,
      questions: [...prev.questions, newQ],
    }));
    setSelectedFloatingImgId(null);
    setSelectedPart(newQ.id);
    setLastActiveQuestionId(newQ.id);
    setOpenQuestionBoxes({ [newQ.id]: ['questionTitle'] });
    setActiveWorkingPageIdx(targetPageIdx);
    setPagePickerPos(null);
    setActiveFormatTarget({
      scope: 'question',
      qId: newQ.id,
      field: 'questionTitle',
    });
    pendingFocusRef.current = {
      scope: 'question',
      qId: newQ.id,
      field: 'questionTitle',
    };
    pendingScrollToPageRef.current = targetPageIdx;
    setWorkspaceView('workspace');
    showToast(`تمت إضافة الصفحة ${targetPageIdx + 1} — يمكنك متابعة كتابة الأسئلة عليها`);
  };

  useEffect(() => {
    if (pendingScrollToPageRef.current !== null && workspaceView === 'workspace') {
      const targetPage = Math.min(previewPages.length - 1, pendingScrollToPageRef.current);
      pendingScrollToPageRef.current = null;
      requestAnimationFrame(() => {
        const pageEl = pageContainerRefs.current[targetPage];
        if (pageEl) {
          pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }
  }, [previewPages.length, workspaceView]);

  const triggerFloatingImagePicker = () => {
    if (imageUploadInputRef.current) {
      imageUploadInputRef.current.value = '';
      imageUploadInputRef.current.click();
    }
  };

  const handleImageFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = (Array.from(fileList) as File[]).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) {
      showToast('يرجى اختيار ملف صورة صالح');
      return;
    }

    setIsProcessingImage(true);
    try {
      const compressedList = await Promise.all(
        files.map((file) => compressExamImageFile(file))
      );

      const existingCount = activePaper.floatingImages?.length || 0;
      const newFloatingImages: ExamFloatingImage[] = compressedList.map((comp, idx) =>
        createFloatingExamImage(comp, {
          pageIndex: safeWorkingPageIdx,
          y: Math.min(EXAM_PAGE_H - 220, 175 + (existingCount + idx) * 42),
        })
      );

      updateActivePaper((prev) => ({
        ...prev,
        floatingImages: [...(prev.floatingImages || []), ...newFloatingImages],
      }));

      if (newFloatingImages[0]) {
        setSelectedFloatingImgId(newFloatingImages[0].id);
        selectWorkspacePart('');
      }

      showToast(
        newFloatingImages.length > 1
          ? `تم إدراج ${newFloatingImages.length} صور (توسيط أمام النص) — اسحبها لأي مكان على الورقة`
          : 'تم إدراج الصورة بوضع «توسيط أمام النص» — اسحبها لوضعها بأي مكان على الورقة'
      );
    } catch (err) {
      console.error('Image processing failed:', err);
      showToast('تعذر قراءة الصورة المختارة، يرجى تجربة صورة أخرى');
    } finally {
      setIsProcessingImage(false);
      if (imageUploadInputRef.current) {
        imageUploadInputRef.current.value = '';
      }
    }
  };

  const updateFloatingImage = (
    imgId: string,
    patch: Partial<ExamFloatingImage>,
    coalesceKey?: string
  ) => {
    updateActivePaper(
      (prev) => ({
        ...prev,
        floatingImages: (prev.floatingImages || []).map((im) =>
          im.id === imgId ? { ...im, ...patch } : im
        ),
      }),
      coalesceKey
    );
  };

  const removeFloatingImage = (imgId: string) => {
    updateActivePaper((prev) => ({
      ...prev,
      floatingImages: (prev.floatingImages || []).filter((im) => im.id !== imgId),
    }));
    if (selectedFloatingImgId === imgId) {
      setSelectedFloatingImgId(null);
    }
    showToast('تم حذف الصورة');
  };

  const centerFloatingImageHorizontally = (img: ExamFloatingImage) => {
    const dim = getFloatingImageDimensions(img);
    updateFloatingImage(img.id, {
      x: Math.round((EXAM_PAGE_W - dim.width) / 2),
    });
    showToast('تم توسيط الصورة أفقياً أمام النص');
  };

  // Global window pointer listeners for smooth Word-style floating image drag & corner resize
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const active = dragInteractionRef.current;
      if (!active) return;

      const scale = Math.max(0.2, effectiveScaleRef.current);

      if (active.mode === 'move') {
        let nextPageIndex = active.origPageIndex;
        let nextX = active.origX + (e.clientX - active.startClientX) / scale;
        let nextY = active.origY + (e.clientY - active.startClientY) / scale;

        // Check if pointer moved onto any rendered A4 page to support smooth cross-page dragging
        const pageCount = Math.max(1, previewPageCountRef.current);
        for (let pIdx = 0; pIdx < pageCount; pIdx++) {
          const el = pageContainerRefs.current[pIdx];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (e.clientY >= rect.top - 14 && e.clientY <= rect.bottom + 14) {
            nextPageIndex = pIdx;
            nextX = (e.clientX - rect.left) / scale - active.grabOffsetX;
            nextY = (e.clientY - rect.top) / scale - active.grabOffsetY;
            break;
          }
        }

        const drawW = active.origWidth;
        const drawH = Math.max(24, Math.round(drawW * active.aspect));
        const clampedX = Math.round(Math.max(0, Math.min(EXAM_PAGE_W - drawW, nextX)));
        const clampedY = Math.round(Math.max(0, Math.min(EXAM_PAGE_H - drawH, nextY)));

        const nextState = {
          imgId: active.imgId,
          pageIndex: nextPageIndex,
          x: clampedX,
          y: clampedY,
          width: drawW,
        };
        active.latest = {
          pageIndex: nextPageIndex,
          x: clampedX,
          y: clampedY,
          width: drawW,
        };
        setDragPreview(nextState);
      } else {
        const dxPage = (e.clientX - active.startClientX) / scale;
        const maxWidthByX = Math.max(56, EXAM_PAGE_W - active.origX - 8);
        const maxWidthByY = Math.max(
          56,
          Math.floor((EXAM_PAGE_H - active.origY - 8) / Math.max(0.15, active.aspect))
        );
        const nextWidth = Math.round(
          Math.max(56, Math.min(maxWidthByX, maxWidthByY, active.origWidth + dxPage))
        );

        const nextState = {
          imgId: active.imgId,
          pageIndex: active.origPageIndex,
          x: active.origX,
          y: active.origY,
          width: nextWidth,
        };
        active.latest = {
          pageIndex: active.origPageIndex,
          x: active.origX,
          y: active.origY,
          width: nextWidth,
        };
        setDragPreview(nextState);
      }
    };

    const handlePointerFinish = () => {
      const active = dragInteractionRef.current;
      if (!active) return;

      dragInteractionRef.current = null;
      setDragPreview(null);

      const { latest, imgId, origX, origY, origWidth, origPageIndex } = active;
      if (
        latest.x !== origX ||
        latest.y !== origY ||
        latest.width !== origWidth ||
        latest.pageIndex !== origPageIndex
      ) {
        const nowIso = new Date().toISOString();
        const updatedList = papersRef.current.map((p) =>
          p.id === activePaperIdSafe
            ? {
                ...p,
                floatingImages: (p.floatingImages || []).map((im) =>
                  im.id === imgId ? { ...im, ...latest } : im
                ),
                updatedAt: nowIso,
              }
            : p
        );
        commitPapersChange(updatedList);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerFinish);
    window.addEventListener('pointercancel', handlePointerFinish);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerFinish);
      window.removeEventListener('pointercancel', handlePointerFinish);
    };
  }, [activePaperIdSafe, commitPapersChange]);

  if (!activePaper) return null;

  const startFloatingImageInteraction = (
    e: React.PointerEvent,
    img: ExamFloatingImage,
    pageIdx: number,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setActiveWorkingPageIdx(pageIdx);
    setSelectedFloatingImgId(img.id);
    selectWorkspacePart('');

    const dim = getFloatingImageDimensions(img);
    const scale = Math.max(0.2, effectiveScaleRef.current);
    const pageEl = pageContainerRefs.current[pageIdx];
    const rect = pageEl?.getBoundingClientRect();

    const grabOffsetX = rect
      ? (e.clientX - rect.left) / scale - img.x
      : dim.width / 2;
    const grabOffsetY = rect
      ? (e.clientY - rect.top) / scale - img.y
      : dim.height / 2;

    const aspect =
      img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalHeight / img.naturalWidth
        : 0.7;

    dragInteractionRef.current = {
      mode,
      imgId: img.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      grabOffsetX,
      grabOffsetY,
      origX: img.x,
      origY: img.y,
      origWidth: dim.width,
      origPageIndex: pageIdx,
      aspect,
      latest: {
        pageIndex: pageIdx,
        x: img.x,
        y: img.y,
        width: dim.width,
      },
    };
    setDragPreview({
      imgId: img.id,
      pageIndex: pageIdx,
      x: img.x,
      y: img.y,
      width: dim.width,
    });
  };

  const applyItemSnippet = (
    q: ExamQuestionBlock,
    action: 'blank' | 'tf' | 'use'
  ) => {
    const itemsCopy = q.items.length > 0 ? [...q.items] : [''];
    const targetIdx =
      focusedItem && focusedItem.qId === q.id && focusedItem.index < itemsCopy.length
        ? focusedItem.index
        : itemsCopy.length - 1;

    const currentText = itemsCopy[targetIdx] || '';

    if (action === 'blank') {
      itemsCopy[targetIdx] = currentText ? `${currentText} _____________` : '_____________';
    } else if (action === 'tf') {
      itemsCopy[targetIdx] = currentText ? `${currentText} ( **True** / **False** )` : '( **True** / **False** )';
    } else if (action === 'use') {
      itemsCopy[targetIdx] = currentText ? `${currentText} ( **Use : ...** )` : '( **Use : ...** )';
    }

    updateQuestion(q.id, { items: itemsCopy });
  };

  const trackMathFieldOffset = (
    qId: string,
    field: MathFieldKind,
    selStart: number,
    selEnd: number,
    extra?: { itemIdx?: number; rowIdx?: number; colIdx?: number; branchIdx?: number }
  ) => {
    mathTargetRef.current = {
      qId,
      field,
      itemIdx: extra?.itemIdx,
      rowIdx: extra?.rowIdx,
      colIdx: extra?.colIdx,
      branchIdx: extra?.branchIdx,
      selStart,
      selEnd,
    };
    if (field === 'tableHeader' || field === 'tableCell') {
      lastTableCellTargetRef.current[qId] = {
        field,
        colIdx: extra?.colIdx ?? 0,
        rowIdx: extra?.rowIdx,
      };
    }
  };

  const applyFormatToTarget = (
    target: FormatTargetDescriptor,
    action: 'bold' | 'underline' | 'color',
    colorHex?: string
  ) => {
    let applied = false;

    if (target.scope === 'header') {
      const visualKey = `header:${target.field}`;
      applied =
        visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
    } else if (target.scope === 'footer') {
      const visualKey = `footer:${target.field}`;
      applied =
        visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
    } else {
      const q = activePaper.questions.find((item) => item.id === target.qId);
      if (!q) return;

      if (target.field === 'markText') {
        const visualKey = `q:${q.id}:markText`;
        applied =
          visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'branchMarkText') {
        const visualKey = `q:${q.id}:branchMarkText`;
        applied =
          visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'extraBranchMark') {
        const visualKey = `q:${q.id}:extraBranchMark:${target.branchIdx ?? 0}`;
        applied =
          visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'itemMark') {
        const visualKey = `q:${q.id}:itemMark:${target.itemIdx ?? 0}`;
        applied =
          visualFieldRefs.current[visualKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'extraBranch') {
        const richKey = getRichFieldKey(q.id, 'extraBranch', {
          branchIdx: target.branchIdx ?? 0,
        });
        applied =
          richFieldRefs.current[richKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'table') {
        if (!q.table) return;
        const lastTbl = lastTableCellTargetRef.current[q.id];
        const maxCols = q.table.headers?.length || q.table.rows[0]?.length || 1;
        const safeColIdx = Math.min(Math.max(0, lastTbl?.colIdx ?? 0), maxCols - 1);
        const maxRows = q.table.rows.length;
        const safeRowIdx =
          maxRows > 0 ? Math.min(Math.max(0, lastTbl?.rowIdx ?? 0), maxRows - 1) : 0;
        const subField: 'tableHeader' | 'tableCell' =
          lastTbl?.field === 'tableHeader' && q.table.showHeaders !== false
            ? 'tableHeader'
            : maxRows > 0
            ? 'tableCell'
            : 'tableHeader';

        const richKey =
          subField === 'tableHeader'
            ? `${q.id}:tableHeader:${safeColIdx}`
            : `${q.id}:tableCell:${safeRowIdx}:${safeColIdx}`;
        applied =
          richFieldRefs.current[richKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field === 'item') {
        const idx = target.itemIdx ?? 0;
        const richKey = `${q.id}:item:${idx}`;
        applied =
          richFieldRefs.current[richKey]?.applyRichStyle(action, colorHex) ?? false;
      } else if (target.field !== 'blankSpace') {
        const richKey = `${q.id}:${target.field}`;
        applied =
          richFieldRefs.current[richKey]?.applyRichStyle(action, colorHex) ?? false;
      }
    }

    if (!applied) {
      showToast('يرجى تحديد الكلام داخل الحقل أولاً لتطبيق التنسيق');
    }
  };

  const getResolvedQuestionForRibbon = (): ExamQuestionBlock | undefined => {
    if (!activePaper?.questions?.length) return undefined;
    if (activeFormatTarget?.scope === 'question') {
      const found = activePaper.questions.find(
        (q) => q.id === activeFormatTarget.qId
      );
      if (found) return found;
    }
    if (
      selectedPart &&
      selectedPart !== 'header' &&
      selectedPart !== 'footer'
    ) {
      const found = activePaper.questions.find((q) => q.id === selectedPart);
      if (found) return found;
    }
    const lastFound = activePaper.questions.find(
      (q) => q.id === lastActiveQuestionId
    );
    return lastFound || activePaper.questions[0];
  };

  const getResolvedFormatTarget = (): FormatTargetDescriptor => {
    const fallbackQ = getResolvedQuestionForRibbon();
    if (activeFormatTarget) {
      if (activeFormatTarget.scope === 'question') {
        const exists = activePaper.questions.some(
          (q) => q.id === activeFormatTarget.qId
        );
        if (exists) return activeFormatTarget;
      } else if (
        (activeFormatTarget.scope === 'header' && selectedPart === 'header') ||
        (activeFormatTarget.scope === 'footer' && selectedPart === 'footer')
      ) {
        return activeFormatTarget;
      }
    }
    if (selectedPart === 'header') {
      return { scope: 'header', field: 'centerTop' };
    }
    if (selectedPart === 'footer') {
      return { scope: 'footer', field: 'teachersHeading' };
    }
    return {
      scope: 'question',
      qId: fallbackQ?.id || '',
      field: 'questionTitle',
    };
  };

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;

    const rafId = requestAnimationFrame(() => {
      const target = pendingFocusRef.current;
      if (!target) return;

      if (target.scope === 'header' || target.scope === 'footer') {
        const handle = visualFieldRefs.current[`${target.scope}:${target.field}`];
        if (handle) {
          pendingFocusRef.current = null;
          handle.focusField();
        }
        return;
      }

      if (target.qId) {
        if (target.field === 'markText') {
          const handle = visualFieldRefs.current[`q:${target.qId}:markText`];
          if (handle) {
            pendingFocusRef.current = null;
            handle.focusField();
          }
          return;
        }
        if (target.field === 'branchMarkText') {
          const handle = visualFieldRefs.current[`q:${target.qId}:branchMarkText`];
          if (handle) {
            pendingFocusRef.current = null;
            handle.focusField();
          }
          return;
        }
        if (target.field === 'extraBranchMark') {
          const handle =
            visualFieldRefs.current[`q:${target.qId}:extraBranchMark:${target.branchIdx ?? 0}`];
          if (handle) {
            pendingFocusRef.current = null;
            handle.focusField();
          }
          return;
        }
        if (target.field === 'itemMark') {
          const handle =
            visualFieldRefs.current[`q:${target.qId}:itemMark:${target.itemIdx ?? 0}`];
          if (handle) {
            pendingFocusRef.current = null;
            handle.focusField();
          }
          return;
        }

        const key = getRichFieldKey(target.qId, target.field as MathFieldKind, {
          itemIdx: target.itemIdx,
          rowIdx: target.rowIdx,
          colIdx: target.colIdx,
          branchIdx: target.branchIdx,
        });
        const handle = richFieldRefs.current[key];
        if (handle) {
          pendingFocusRef.current = null;
          if (pendingMathInsertQIdRef.current === target.qId) {
            pendingMathInsertQIdRef.current = null;
            handle.insertInlineEquationBox();
          } else {
            handle.focusField();
          }
        }
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [activePaper, openQuestionBoxes, selectedPart, focusNonce]);

  const selectedQuestionObj = useMemo(() => {
    if (!activePaper?.questions?.length) return undefined;
    if (
      !selectedPart ||
      selectedPart === 'header' ||
      selectedPart === 'footer'
    ) {
      return undefined;
    }
    return activePaper.questions.find((q) => q.id === selectedPart);
  }, [activePaper, selectedPart]);

  const handleFloatingInsertOption = (kind: FloatingInsertKind) => {
    if (kind === 'image') {
      if (selectedFloatingImgId) {
        setSelectedFloatingImgId(null);
      }
      triggerFloatingImagePicker();
      return;
    }

    const existingSelected = selectedQuestionObj;
    const isBrandNewQuestion = !existingSelected;
    const insertionPlan = isBrandNewQuestion
      ? getQuestionInsertionTargetForPage(
          activePaper.questions,
          previewPages,
          safeWorkingPageIdx,
          openQuestionBoxes
        )
      : null;
    const reuseBlock = insertionPlan?.reuseEmptyBlock;
    const q: ExamQuestionBlock =
      existingSelected ??
      reuseBlock ??
      createNewQuestionBlock(
        (insertionPlan?.insertIndex ?? activePaper.questions.length) + 1,
        activePaper.direction
      );

    if (selectedFloatingImgId) {
      setSelectedFloatingImgId(null);
    }

    const commitQuestionMutation = (
      patch: Partial<ExamQuestionBlock>,
      openBoxes?: QuestionHeaderBoxKind[]
    ) => {
      if (isBrandNewQuestion && !reuseBlock) {
        const createdQ: ExamQuestionBlock = { ...q, ...patch };
        const targetIdx =
          insertionPlan?.insertIndex ?? activePaper.questions.length;
        updateActivePaper((prev) => {
          const idx = Math.max(0, Math.min(prev.questions.length, targetIdx));
          const nextQuestions = [...prev.questions];
          nextQuestions.splice(idx, 0, createdQ);
          return {
            ...prev,
            questions: nextQuestions,
          };
        });
        setSelectedPart(createdQ.id);
        setLastActiveQuestionId(createdQ.id);
        setOpenQuestionBoxes(
          openBoxes && openBoxes.length > 0 ? { [createdQ.id]: openBoxes } : {}
        );
      } else {
        if (selectedPart !== q.id) {
          selectWorkspacePart(q.id);
        }
        if (Object.keys(patch).length > 0) {
          updateQuestion(q.id, patch);
        }
        if (openBoxes) {
          openBoxes.forEach((box) => openHeaderFieldBox(q.id, box));
        }
      }
    };

    switch (kind) {
      case 'section': {
        commitQuestionMutation({}, ['sectionTitle']);
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'sectionTitle' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'sectionTitle',
        });
        break;
      }
      case 'mark': {
        if (
          !isBrandNewQuestion &&
          activeFormatTarget?.scope === 'question' &&
          activeFormatTarget.qId === q.id
        ) {
          if (
            activeFormatTarget.field === 'branchText' ||
            activeFormatTarget.field === 'branchMarkText'
          ) {
            commitQuestionMutation({}, ['branchText', 'branchMarkText']);
            setActiveFormatTarget({
              scope: 'question',
              qId: q.id,
              field: 'branchMarkText',
            });
            requestFieldFocus({
              scope: 'question',
              qId: q.id,
              field: 'branchMarkText',
            });
            break;
          }
          if (
            activeFormatTarget.field === 'extraBranch' ||
            activeFormatTarget.field === 'extraBranchMark'
          ) {
            const bIdx = activeFormatTarget.branchIdx ?? 0;
            const curBranches = q.extraBranches || [];
            if (curBranches[bIdx]) {
              const nextBranches = curBranches.map((br, i) =>
                i === bIdx ? { ...br, markText: br.markText ?? '' } : br
              );
              commitQuestionMutation({ extraBranches: nextBranches });
              setActiveFormatTarget({
                scope: 'question',
                qId: q.id,
                field: 'extraBranchMark',
                branchIdx: bIdx,
              });
              requestFieldFocus({
                scope: 'question',
                qId: q.id,
                field: 'extraBranchMark',
                branchIdx: bIdx,
              });
              break;
            }
          }
          if (
            activeFormatTarget.field === 'item' ||
            activeFormatTarget.field === 'itemMark'
          ) {
            const targetItemIdx =
              activeFormatTarget.itemIdx ??
              (focusedItem?.qId === q.id ? focusedItem.index : 0);
            if (q.items[targetItemIdx] !== undefined) {
              const nextMarks = Array.from(
                { length: Math.max(q.items.length, targetItemIdx + 1) },
                (_, mIdx) =>
                  mIdx === targetItemIdx
                    ? typeof q.itemMarks?.[mIdx] === 'string'
                      ? q.itemMarks[mIdx]
                      : ''
                    : q.itemMarks?.[mIdx] ?? null
              );
              commitQuestionMutation({ itemMarks: nextMarks });
              setActiveFormatTarget({
                scope: 'question',
                qId: q.id,
                field: 'itemMark',
                itemIdx: targetItemIdx,
              });
              requestFieldFocus({
                scope: 'question',
                qId: q.id,
                field: 'itemMark',
                itemIdx: targetItemIdx,
              });
              break;
            }
          }
        }

        commitQuestionMutation({}, ['markText']);
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'markText' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'markText',
        });
        break;
      }
      case 'mainTitle': {
        commitQuestionMutation({}, ['questionTitle']);
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'questionTitle' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'questionTitle',
        });
        break;
      }
      case 'branch': {
        if (isBrandNewQuestion || !isHeaderFieldBoxVisible(q, 'branchText')) {
          commitQuestionMutation({}, ['branchText']);
          setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'branchText' });
          requestFieldFocus({
            scope: 'question',
            qId: q.id,
            field: 'branchText',
          });
        } else {
          const existing = q.extraBranches || [];
          const nextIdx = existing.length;
          const newBr: ExamQuestionBranch = {
            id: makeUniqueExamId(),
            text: '',
          };
          commitQuestionMutation({ extraBranches: [...existing, newBr] });
          setActiveFormatTarget({
            scope: 'question',
            qId: q.id,
            field: 'extraBranch',
            branchIdx: nextIdx,
          });
          requestFieldFocus({
            scope: 'question',
            qId: q.id,
            field: 'extraBranch',
            branchIdx: nextIdx,
          });
        }
        break;
      }
      case 'passage': {
        if (isBrandNewQuestion || !isExtraActive(q, 'passage')) {
          const activeOthers = getQuestionExtrasOrder(q).filter(
            (k) => k !== 'passage' && isExtraActive(q, k)
          );
          commitQuestionMutation({
            passageText: '',
            extrasOrder: [...activeOthers, 'passage'],
          });
        } else {
          commitQuestionMutation({});
        }
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'passageText' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'passageText',
        });
        break;
      }
      case 'wordBox': {
        if (isBrandNewQuestion || !isExtraActive(q, 'wordBox')) {
          const activeOthers = getQuestionExtrasOrder(q).filter(
            (k) => k !== 'wordBox' && isExtraActive(q, k)
          );
          commitQuestionMutation({
            wordBoxItems: [],
            wordBoxText: '',
            extrasOrder: [...activeOthers, 'wordBox'],
          });
        } else {
          commitQuestionMutation({});
        }
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'wordBox' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'wordBox',
        });
        break;
      }
      case 'table': {
        if (isBrandNewQuestion || !isExtraActive(q, 'table')) {
          const activeOthers = getQuestionExtrasOrder(q).filter(
            (k) => k !== 'table' && isExtraActive(q, k)
          );
          commitQuestionMutation({
            table: createStarterTable(isRtlPaper),
            extrasOrder: [...activeOthers, 'table'],
          });
        } else {
          commitQuestionMutation({});
        }
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'table' });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'tableCell',
          rowIdx: 0,
          colIdx: 0,
        });
        break;
      }
      case 'equation': {
        if (!isBrandNewQuestion) {
          let eqField: MathFieldKind = 'questionTitle';
          let itemIdx: number | undefined;
          let rowIdx: number | undefined;
          let colIdx: number | undefined;
          let branchIdx: number | undefined;

          if (activeFormatTarget?.scope === 'question' && activeFormatTarget.qId === q.id) {
            const f = activeFormatTarget.field;
            if (f === 'item' || f === 'itemMark') {
              eqField = 'item';
              itemIdx = activeFormatTarget.itemIdx ?? Math.max(0, q.items.length - 1);
            } else if (f === 'extraBranch' || f === 'extraBranchMark') {
              eqField = 'extraBranch';
              branchIdx = activeFormatTarget.branchIdx ?? 0;
            } else if (f === 'table') {
              const lastTbl = lastTableCellTargetRef.current[q.id];
              eqField = lastTbl?.field || 'tableCell';
              rowIdx = lastTbl?.rowIdx ?? 0;
              colIdx = lastTbl?.colIdx ?? 0;
            } else if (
              f !== 'markText' &&
              f !== 'branchMarkText' &&
              f !== 'blankSpace'
            ) {
              eqField = f as MathFieldKind;
            }
          } else if (q.items.length > 0) {
            eqField = 'item';
            itemIdx = q.items.length - 1;
          } else if (isExtraActive(q, 'passage')) {
            eqField = 'passageText';
          } else if (isHeaderFieldBoxVisible(q, 'branchText')) {
            eqField = 'branchText';
          }

          const existingKey = getRichFieldKey(q.id, eqField, {
            itemIdx,
            rowIdx,
            colIdx,
            branchIdx,
          });
          const existingHandle = richFieldRefs.current[existingKey];
          if (existingHandle) {
            existingHandle.insertInlineEquationBox();
            break;
          }
        }

        commitQuestionMutation({}, ['questionTitle']);
        setActiveFormatTarget({ scope: 'question', qId: q.id, field: 'questionTitle' });
        pendingMathInsertQIdRef.current = q.id;
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'questionTitle',
        });
        break;
      }
      case 'subItem': {
        const nextIdx = q.items.length;
        commitQuestionMutation({ items: [...q.items, ''] });
        setFocusedItem({ qId: q.id, index: nextIdx });
        setActiveFormatTarget({
          scope: 'question',
          qId: q.id,
          field: 'item',
          itemIdx: nextIdx,
        });
        requestFieldFocus({
          scope: 'question',
          qId: q.id,
          field: 'item',
          itemIdx: nextIdx,
        });
        break;
      }
      case 'blankSpace': {
        const getValForRichKey = (key: string): string => {
          const parts = key.split(':');
          const subField = parts[1];
          if (subField === 'questionTitle') return q.questionTitle || '';
          if (subField === 'sectionTitle') return q.sectionTitle || '';
          if (subField === 'branchText') return q.branchText || '';
          if (subField === 'extraBranch') {
            const bIdx = Number(parts[2] || 0);
            return q.extraBranches?.[bIdx]?.text || '';
          }
          if (subField === 'passageText') return q.passageText || '';
          if (subField === 'passageInstruction') return q.passageInstruction || '';
          if (subField === 'wordBox') {
            return q.wordBoxText !== undefined
              ? q.wordBoxText
              : (q.wordBoxItems || []).join('   ,   ');
          }
          if (subField === 'item') {
            const idx = Number(parts[2] || 0);
            return q.items[idx] || '';
          }
          if (subField === 'tableHeader') {
            const cIdx = Number(parts[2] || 0);
            return q.table?.headers?.[cIdx] || '';
          }
          if (subField === 'tableCell') {
            const rIdx = Number(parts[2] || 0);
            const cIdx = Number(parts[3] || 0);
            return q.table?.rows?.[rIdx]?.[cIdx] || '';
          }
          return '';
        };

        if (!isBrandNewQuestion) {
          let focusedKey: string | null = null;
          let focusedRichHandle: RichMathFieldHandle | null = null;
          for (const k of Object.keys(richFieldRefs.current)) {
            const handle = richFieldRefs.current[k];
            if (handle && k.startsWith(`${q.id}:`) && handle.isDomFocused()) {
              focusedKey = k;
              focusedRichHandle = handle;
              break;
            }
          }

          if (
            !focusedRichHandle &&
            lastFocusedRichKeyRef.current &&
            lastFocusedRichKeyRef.current.startsWith(`${q.id}:`)
          ) {
            const fallbackHandle = richFieldRefs.current[lastFocusedRichKeyRef.current];
            if (fallbackHandle) {
              focusedKey = lastFocusedRichKeyRef.current;
              focusedRichHandle = fallbackHandle;
            }
          }

          if (focusedRichHandle && focusedKey) {
            const fieldVal = getValForRichKey(focusedKey);
            if (fieldVal.trim().length > 0) {
              focusedRichHandle.insertBlankSpaceSmart('solid');
              break;
            }
          }
        }

        lastFocusedRichKeyRef.current = null;
        const curStyle: ExamBlankLineStyle = q.blankSpace?.style || 'solid';
        const curPlacement = q.blankSpace?.placement;
        const nextLines = q.blankSpace
          ? Math.min(12, (q.blankSpace.lines || 1) + 1)
          : 1;
        const activeOthers = getQuestionExtrasOrder(q).filter(
          (k) => k !== 'blankSpace' && isExtraActive(q, k)
        );
        const nextOrder: ExamQuestionExtraKind[] = isExtraActive(q, 'blankSpace')
          ? getQuestionExtrasOrder(q).filter((k) => isExtraActive(q, k))
          : [...activeOthers, 'blankSpace'];

        commitQuestionMutation({
          blankSpace: {
            style: curStyle,
            lines: nextLines,
            ...(curPlacement ? { placement: curPlacement } : {}),
          },
          extrasOrder: nextOrder,
          ...(isBrandNewQuestion ? { hasDividerAfter: false } : {}),
        });
        setActiveFormatTarget({
          scope: 'question',
          qId: q.id,
          field: 'blankSpace',
        });
        setActiveBlankTarget({
          qId: q.id,
          mode: 'block',
          style: curStyle,
        });
        break;
      }
    }
  };

  const updateQuestionsOnlyTypography = (patch: {
    fontSize?: number;
    lineHeight?: number;
  }) => {
    updateActivePaper(
      (prev) => {
        const prevIsRtl = prev.direction === 'rtl';
        const prevDefFont = prev.typography?.fontSize ?? (prevIsRtl ? 13 : 13.5);
        const prevDefLh = prev.typography?.lineHeight ?? (prevIsRtl ? 1.55 : 1.42);
        return {
          ...prev,
          header: {
            ...prev.header,
            fontSize: prev.header.fontSize ?? prevDefFont,
            lineHeight: prev.header.lineHeight ?? 1.35,
          },
          footer: {
            ...prev.footer,
            fontSize: prev.footer.fontSize ?? Math.max(11.5, prevDefFont - 0.5),
            lineHeight: prev.footer.lineHeight ?? 1.45,
          },
          typography: {
            ...prev.typography,
            ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
            ...(patch.lineHeight !== undefined
              ? { lineHeight: patch.lineHeight }
              : {}),
          },
        };
      },
      patch.fontSize !== undefined
        ? 'global_questions_fontSize'
        : 'global_questions_lineHeight'
    );
  };

  const renderTopUnifiedRibbon = () => {
    const resolvedTarget = getResolvedFormatTarget();
    const activeQuestion = getResolvedQuestionForRibbon();
    const activeQIdx = activeQuestion
      ? activePaper.questions.findIndex((q) => q.id === activeQuestion.id)
      : -1;
    const sectionQuestion =
      resolvedTarget.scope === 'question'
        ? activePaper.questions.find((q) => q.id === resolvedTarget.qId) ||
          activeQuestion
        : activeQuestion;

    const sectionFontSize =
      resolvedTarget.scope === 'header'
        ? headerFontSize
        : resolvedTarget.scope === 'footer'
        ? footerFontSize
        : sectionQuestion?.fontSize ?? defaultFontSize;

    const sectionLineHeight =
      resolvedTarget.scope === 'header'
        ? headerLineHeight
        : resolvedTarget.scope === 'footer'
        ? footerLineHeight
        : sectionQuestion?.lineHeight ?? defaultLineHeight;

    const defaultAlignForTarget = (): ExamQuestionTextAlign => {
      if (resolvedTarget.scope === 'header') {
        if (
          resolvedTarget.field === 'leftTop' ||
          resolvedTarget.field === 'leftBottom'
        ) {
          return 'left';
        }
        if (
          resolvedTarget.field === 'centerTop' ||
          resolvedTarget.field === 'centerBottom'
        ) {
          return 'center';
        }
        return 'right';
      }
      if (resolvedTarget.scope === 'footer') {
        if (resolvedTarget.field === 'closingPhrase') return 'center';
        if (
          resolvedTarget.field === 'teachersHeading' ||
          resolvedTarget.field === 'teacherNames'
        ) {
          return isRtlPaper ? 'right' : 'left';
        }
        return isRtlPaper ? 'left' : 'right';
      }
      return isRtlPaper ? 'right' : 'left';
    };

    const currentAlign: ExamQuestionTextAlign =
      resolvedTarget.scope === 'header'
        ? activePaper.header.fieldAlignments?.[resolvedTarget.field] ??
          defaultAlignForTarget()
        : resolvedTarget.scope === 'footer'
        ? activePaper.footer.fieldAlignments?.[resolvedTarget.field] ??
          defaultAlignForTarget()
        : sectionQuestion?.textAlign ?? defaultAlignForTarget();

    const setTargetAlign = (align: ExamQuestionTextAlign) => {
      if (resolvedTarget.scope === 'header') {
        updateActivePaper((prev) => ({
          ...prev,
          header: {
            ...prev.header,
            fieldAlignments: {
              ...(prev.header.fieldAlignments || {}),
              [resolvedTarget.field]: align,
            },
          },
        }));
      } else if (resolvedTarget.scope === 'footer') {
        updateActivePaper((prev) => ({
          ...prev,
          footer: {
            ...prev.footer,
            fieldAlignments: {
              ...(prev.footer.fieldAlignments || {}),
              [resolvedTarget.field]: align,
            },
          },
        }));
      } else if (sectionQuestion) {
        updateQuestion(sectionQuestion.id, { textAlign: align });
      }
    };

    const setSectionFontSize = (nextSize: number) => {
      if (resolvedTarget.scope === 'header') {
        updateActivePaper(
          (prev) => ({
            ...prev,
            header: { ...prev.header, fontSize: nextSize },
          }),
          'header_fontSize'
        );
      } else if (resolvedTarget.scope === 'footer') {
        updateActivePaper(
          (prev) => ({
            ...prev,
            footer: { ...prev.footer, fontSize: nextSize },
          }),
          'footer_fontSize'
        );
      } else if (sectionQuestion) {
        updateQuestion(
          sectionQuestion.id,
          { fontSize: nextSize },
          `q_${sectionQuestion.id}_fontSize`
        );
      }
    };

    const setSectionLineHeight = (nextLh: number) => {
      if (resolvedTarget.scope === 'header') {
        updateActivePaper(
          (prev) => ({
            ...prev,
            header: { ...prev.header, lineHeight: nextLh },
          }),
          'header_lineHeight'
        );
      } else if (resolvedTarget.scope === 'footer') {
        updateActivePaper(
          (prev) => ({
            ...prev,
            footer: { ...prev.footer, lineHeight: nextLh },
          }),
          'footer_lineHeight'
        );
      } else if (sectionQuestion) {
        updateQuestion(
          sectionQuestion.id,
          { lineHeight: nextLh },
          `q_${sectionQuestion.id}_lineHeight`
        );
      }
    };

    const hasCustomSectionFormatting =
      resolvedTarget.scope === 'header'
        ? activePaper.header.fontSize !== undefined ||
          activePaper.header.lineHeight !== undefined ||
          activePaper.header.fieldAlignments?.[resolvedTarget.field] !== undefined
        : resolvedTarget.scope === 'footer'
        ? activePaper.footer.fontSize !== undefined ||
          activePaper.footer.lineHeight !== undefined ||
          activePaper.footer.fieldAlignments?.[resolvedTarget.field] !== undefined
        : Boolean(
            sectionQuestion &&
              (sectionQuestion.fontSize !== undefined ||
                sectionQuestion.lineHeight !== undefined ||
                sectionQuestion.textAlign !== undefined)
          );

    const handleResetSectionFormatting = () => {
      if (resolvedTarget.scope === 'header') {
        updateActivePaper((prev) => {
          const nextAligns = { ...(prev.header.fieldAlignments || {}) };
          delete nextAligns[resolvedTarget.field];
          return {
            ...prev,
            header: {
              ...prev.header,
              fontSize: undefined,
              lineHeight: undefined,
              fieldAlignments: nextAligns,
            },
          };
        });
      } else if (resolvedTarget.scope === 'footer') {
        updateActivePaper((prev) => {
          const nextAligns = { ...(prev.footer.fieldAlignments || {}) };
          delete nextAligns[resolvedTarget.field];
          return {
            ...prev,
            footer: {
              ...prev.footer,
              fontSize: undefined,
              lineHeight: undefined,
              fieldAlignments: nextAligns,
            },
          };
        });
      } else if (sectionQuestion) {
        updateQuestion(sectionQuestion.id, {
          fontSize: undefined,
          lineHeight: undefined,
          textAlign: undefined,
        });
      }
      setRibbonPopover(null);
    };

    const toggleAnchoredPopover = (
      name:
        | 'color'
        | 'fontSize'
        | 'lineHeight'
        | 'numbering'
        | 'globalQuestions'
        | 'pageBorder',
      el: HTMLElement,
      popoverW: number
    ) => {
      if (ribbonPopover?.name === name) {
        setRibbonPopover(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const clampedLeft = Math.max(
        10,
        Math.min(vw - popoverW - 10, rect.right - popoverW)
      );
      setRibbonPopover({
        name,
        top: rect.bottom + 6,
        left: clampedLeft,
      });
    };

    const setNthBlankStyle = (
      src: string,
      targetBlankIdx: number,
      nextStyle: ExamBlankLineStyle
    ): string => {
      let idx = 0;
      return src.replace(/⟪blank:(solid|dotted)⟫/g, (full) => {
        if (idx++ === targetBlankIdx) {
          return formatBlankLineToken(nextStyle);
        }
        return full;
      });
    };

    const removeNthBlankToken = (src: string, targetBlankIdx: number): string => {
      let idx = 0;
      return src.replace(/\s?⟪blank:(solid|dotted)⟫/g, (full) => {
        if (idx++ === targetBlankIdx) {
          return '';
        }
        return full;
      });
    };

    const effectiveBlankContext =
      activeBlankTarget &&
      activeQuestion &&
      activeBlankTarget.qId === activeQuestion.id
        ? activeBlankTarget
        : resolvedTarget.scope === 'question' &&
          resolvedTarget.field === 'blankSpace' &&
          sectionQuestion?.blankSpace
        ? {
            qId: sectionQuestion.id,
            mode: 'block' as const,
            style: sectionQuestion.blankSpace.style,
          }
        : null;

    const applyBlankStyleChange = (nextStyle: ExamBlankLineStyle) => {
      if (!effectiveBlankContext) return;
      const targetQ = activePaper.questions.find(
        (item) => item.id === effectiveBlankContext.qId
      );
      if (!targetQ) return;

      if (effectiveBlankContext.mode === 'block') {
        const curLines = targetQ.blankSpace?.lines || 1;
        updateQuestion(targetQ.id, {
          blankSpace: { style: nextStyle, lines: curLines },
        });
        setActiveBlankTarget({
          qId: targetQ.id,
          mode: 'block',
          style: nextStyle,
        });
      } else if (
        effectiveBlankContext.field !== undefined &&
        effectiveBlankContext.blankIdx !== undefined
      ) {
        const mathTarget: MathFieldTarget = {
          qId: targetQ.id,
          field: effectiveBlankContext.field,
          itemIdx: effectiveBlankContext.itemIdx,
          rowIdx: effectiveBlankContext.rowIdx,
          colIdx: effectiveBlankContext.colIdx,
          branchIdx: effectiveBlankContext.branchIdx,
          selStart: 0,
          selEnd: 0,
        };
        const curVal = getQuestionFieldValue(targetQ, mathTarget);
        const nextVal = setNthBlankStyle(
          curVal,
          effectiveBlankContext.blankIdx,
          nextStyle
        );
        setQuestionFieldValue(targetQ, mathTarget, nextVal);
        setActiveBlankTarget({
          ...effectiveBlankContext,
          style: nextStyle,
        });
      }
    };

    const adjustStandaloneBlankLines = (delta: 1 | -1) => {
      if (!effectiveBlankContext || effectiveBlankContext.mode !== 'block') return;
      const targetQ = activePaper.questions.find(
        (item) => item.id === effectiveBlankContext.qId
      );
      if (!targetQ?.blankSpace) return;
      const nextLines = Math.max(1, Math.min(12, targetQ.blankSpace.lines + delta));
      updateQuestion(targetQ.id, {
        blankSpace: { ...targetQ.blankSpace, lines: nextLines },
      });
    };

    const removeCurrentBlankSelection = () => {
      if (!effectiveBlankContext) return;
      const targetQ = activePaper.questions.find(
        (item) => item.id === effectiveBlankContext.qId
      );
      if (!targetQ) return;

      if (effectiveBlankContext.mode === 'block') {
        toggleQuestionExtra(targetQ, 'blankSpace');
        setActiveBlankTarget(null);
      } else if (
        effectiveBlankContext.field !== undefined &&
        effectiveBlankContext.blankIdx !== undefined
      ) {
        const mathTarget: MathFieldTarget = {
          qId: targetQ.id,
          field: effectiveBlankContext.field,
          itemIdx: effectiveBlankContext.itemIdx,
          rowIdx: effectiveBlankContext.rowIdx,
          colIdx: effectiveBlankContext.colIdx,
          branchIdx: effectiveBlankContext.branchIdx,
          selStart: 0,
          selEnd: 0,
        };
        const curVal = getQuestionFieldValue(targetQ, mathTarget);
        const nextVal = removeNthBlankToken(curVal, effectiveBlankContext.blankIdx);
        setQuestionFieldValue(targetQ, mathTarget, nextVal);
        setActiveBlankTarget(null);
      }
    };

    const targetLabel =
      resolvedTarget.scope === 'header'
        ? 'رأس الورقة'
        : resolvedTarget.scope === 'footer'
        ? 'ذيل الورقة'
        : activeQIdx >= 0
        ? `السؤال #${activeQIdx + 1}`
        : 'الأسئلة';

    const hasAnyQuestionOverrides = activePaper.questions.some(
      (q) => q.fontSize !== undefined || q.lineHeight !== undefined
    );

    const numberingOptions: Array<{
      value: ExamNumberingStyle;
      label: string;
    }> = [
      { value: '1.', label: '1.  2.  3.' },
      { value: 'ar_num', label: '١-  ٢-  ٣-' },
      { value: 'A/', label: 'A/  B/  C/' },
      { value: 'ar_alpha', label: 'أ-  ب-  ج-' },
      { value: 'none', label: 'بدون ترقيم' },
    ];

    const pageBorderOptions: Array<{
      value: ExamPageBorderStyle;
      label: string;
    }> = [
      { value: 'none', label: 'بدون إطار' },
      { value: 'single', label: 'إطار بخط واحد' },
      { value: 'double', label: 'إطار بخطين' },
      { value: 'dotted', label: 'إطار نقطي' },
      { value: 'thick_thin', label: 'خط غليظ وخط رفيع' },
    ];

    const curPageBorder: ExamPageBorderStyle = activePaper.pageBorder || 'none';

    const curNumbering: ExamNumberingStyle =
      activeQuestion?.numberingStyle || '1.';

    return (
      <div
        dir="rtl"
        className="relative bg-slate-50 border-b border-slate-200 px-2 sm:px-3 py-1.5 shrink-0 z-20 shadow-2xs"
      >
        {/* Single Horizontally-Scrollable Ribbon Row */}
        <div
          ref={ribbonScrollRef}
          onScroll={() => {
            if (ribbonPopover) setRibbonPopover(null);
          }}
          onWheel={(e) => {
            const el = ribbonScrollRef.current;
            if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            el.scrollLeft -= e.deltaY;
          }}
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          {/* + (Add New Question) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleAddQuestion}
            title="إضافة سؤال جديد"
            aria-label="إضافة سؤال جديد"
            className="w-8 h-7 shrink-0 rounded-lg bg-blue-600 hover:bg-blue-500 text-white border border-blue-600 flex items-center justify-center shadow-2xs cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </button>

          {/* Contextual Top Selector for Writing Blank Line Style (Solid vs Dotted) */}
          {effectiveBlankContext && (
            <div className="flex shrink-0 items-center gap-1 bg-sky-50 border border-sky-300 rounded-lg px-1.5 py-0.5 shadow-2xs">
              <span className="text-[10px] font-black text-sky-900 whitespace-nowrap">
                نوع الفراغ:
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyBlankStyleChange('solid')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  effectiveBlankContext.style === 'solid'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>مستمر</span>
                <span className="inline-block w-4 border-b-[1.5px] border-current translate-y-[1px]" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyBlankStyleChange('dotted')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  effectiveBlankContext.style === 'dotted'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>نقطي</span>
                <span className="inline-block w-4 border-b-[2px] border-dotted border-current translate-y-[1px]" />
              </button>
              {effectiveBlankContext.mode === 'block' && (
                <>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => adjustStandaloneBlankLines(1)}
                    title="إضافة سطر كتابة إضافي"
                    className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 text-[10px] font-black cursor-pointer"
                  >
                    + سطر
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => adjustStandaloneBlankLines(-1)}
                    title="تقليل سطر"
                    className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-rose-50 text-rose-600 text-[10px] font-black cursor-pointer"
                  >
                    - سطر
                  </button>
                </>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={removeCurrentBlankSelection}
                title="حذف هذا الفراغ"
                className="p-0.5 rounded text-rose-600 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <span className="w-px h-5 bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />

          {/* B (Bold) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyFormatToTarget(resolvedTarget, 'bold')}
            title="خط غامق (Bold) للكلام المحدد"
            aria-label="خط غامق B"
            className="w-8 h-7 shrink-0 rounded-lg bg-white hover:bg-blue-50 text-slate-900 border border-slate-200 hover:border-blue-300 flex items-center justify-center font-black font-serif text-[14px] leading-none cursor-pointer transition-colors"
          >
            B
          </button>

          {/* Underlined A */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyFormatToTarget(resolvedTarget, 'underline')}
            title="وضع أو إزالة خط تحت النص المحدد"
            aria-label="تسطير النص المحدد"
            className="w-8 h-7 shrink-0 rounded-lg bg-white hover:bg-blue-50 text-slate-900 border border-slate-200 hover:border-blue-300 flex flex-col items-center justify-center cursor-pointer transition-colors"
          >
            <span className="font-black text-[12px] leading-none">A</span>
            <span className="w-4 h-[2px] bg-slate-900 mt-0.5 rounded-full" />
          </button>

          {/* Colored A (10-Color Popup including Black) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => toggleAnchoredPopover('color', e.currentTarget, 212)}
            title="تغيير لون الكلمات المحددة (10 ألوان)"
            aria-label="لون النص"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              ribbonPopover?.name === 'color'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 border-slate-200 hover:border-blue-300'
            }`}
          >
            <span className="flex flex-col items-center justify-center">
              <span
                className="font-black text-[12px] leading-none"
                style={{
                  color:
                    ribbonPopover?.name === 'color'
                      ? '#FFFFFF'
                      : lastTextColor === '#000000'
                      ? '#DC2626'
                      : lastTextColor,
                }}
              >
                A
              </span>
              <span
                className="w-4 h-[3px] mt-0.5 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #DC2626 0%, #D97706 25%, #16A34A 50%, #2563EB 75%, #7C3AED 100%)',
                }}
              />
            </span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <span className="w-px h-5 bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />

          {/* T (Selected Font Size) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => toggleAnchoredPopover('fontSize', e.currentTarget, 240)}
            title={`تغيير حجم النص المحدد (${sectionFontSize}px)`}
            aria-label="حجم النص T"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
              ribbonPopover?.name === 'fontSize'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <span className="font-serif font-black text-[14px] leading-none">
              T
            </span>
            <span dir="ltr" className="text-[10px] font-black opacity-80">
              {sectionFontSize}
            </span>
          </button>

          {/* Opposing Arrows (Line Height / Spacing) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => toggleAnchoredPopover('lineHeight', e.currentTarget, 240)}
            title={`تغيير تباعد السطور (${sectionLineHeight})`}
            aria-label="التباعد بين النصوص"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
              ribbonPopover?.name === 'lineHeight'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
            <span dir="ltr" className="text-[10px] font-black opacity-80">
              {sectionLineHeight}
            </span>
          </button>

          <span className="w-px h-5 bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />

          {/* Word-Style 3-Way Alignment Icons */}
          <div
            dir="rtl"
            className="flex shrink-0 items-center bg-white border border-slate-200 rounded-lg p-0.5 gap-0.5"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTargetAlign('right')}
              title="محاذاة من اليمين لليسار"
              aria-label="محاذاة من اليمين لليسار"
              className={`p-1 rounded-md transition-all cursor-pointer ${
                currentAlign === 'right'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTargetAlign('center')}
              title="محاذاة في الوسط"
              aria-label="محاذاة في الوسط"
              className={`p-1 rounded-md transition-all cursor-pointer ${
                currentAlign === 'center'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTargetAlign('left')}
              title="محاذاة من اليسار لليمين"
              aria-label="محاذاة من اليسار لليمين"
              className={`p-1 rounded-md transition-all cursor-pointer ${
                currentAlign === 'left'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="w-px h-5 bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />

          {/* A\1 (Numbering Style Picker) */}
          <button
            type="button"
            disabled={!activeQuestion}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => toggleAnchoredPopover('numbering', e.currentTarget, 184)}
            title="نوع ترقيم النقاط للسؤال المحدد"
            aria-label="تحديد نوع الترقيم A\1"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ${
              ribbonPopover?.name === 'numbering'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <span
              dir="ltr"
              className="font-mono font-black text-[11px] leading-none"
            >
              A\1
            </span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* Split Square (1 Column / 2 Columns Toggle) */}
          <button
            type="button"
            disabled={!activeQuestion}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!activeQuestion) return;
              updateQuestion(activeQuestion.id, {
                itemsColumns: activeQuestion.itemsColumns === 2 ? 1 : 2,
              });
            }}
            title={
              activeQuestion?.itemsColumns === 2
                ? 'عرض النقاط بعمودين (اضغط للتبديل إلى عمود واحد)'
                : 'عرض النقاط بعمود واحد (اضغط للتبديل إلى عمودين)'
            }
            aria-label="تبديل عرض النقاط عمود واحد أو عمودين"
            className={`w-8 h-7 shrink-0 rounded-lg border flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40 ${
              activeQuestion?.itemsColumns === 2
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2.5"
                y="3"
                width="13"
                height="12"
                rx="2"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <line
                x1="9"
                y1="3"
                x2="9"
                y2="15"
                stroke="currentColor"
                strokeWidth="1.7"
              />
            </svg>
          </button>

          {/* Divider After Question Toggle (فاصل) */}
          <button
            type="button"
            disabled={!activeQuestion}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!activeQuestion) return;
              updateQuestion(activeQuestion.id, {
                hasDividerAfter: !activeQuestion.hasDividerAfter,
              });
            }}
            title="إضافة / إزالة خط فاصل بعد السؤال المحدد"
            aria-label="خط فاصل بين الأسئلة"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center justify-center font-black text-[11px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-40 ${
              activeQuestion?.hasDividerAfter
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <span>فاصل</span>
          </button>

          {/* ↵ (Start Question on New Page Toggle) */}
          <button
            type="button"
            disabled={!activeQuestion}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!activeQuestion) return;
              updateQuestion(activeQuestion.id, {
                pageBreakBefore: !activeQuestion.pageBreakBefore,
              });
            }}
            title="بدء السؤال المحدد في صفحة جديدة"
            aria-label="بدء صفحة جديدة ↵"
            className={`w-8 h-7 shrink-0 rounded-lg border flex items-center justify-center font-black text-[14px] leading-none cursor-pointer transition-colors disabled:opacity-40 ${
              activeQuestion?.pageBreakBefore
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            ↵
          </button>

          {/* Â (Questions-only Global Size & Spacing - excludes Header & Footer) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) =>
              toggleAnchoredPopover('globalQuestions', e.currentTarget, 256)
            }
            title="الحجم العام والتباعد للأسئلة فقط (لا يشمل الرأس أو الذيل)"
            aria-label="الحجم العام للأسئلة Â"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
              ribbonPopover?.name === 'globalQuestions'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                : 'bg-white hover:bg-indigo-50 text-indigo-800 border-slate-200 hover:border-indigo-300'
            }`}
          >
            <span className="font-serif font-black text-[14px] leading-none">
              Â
            </span>
          </button>

          {/* Page Border Frame Selector */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) =>
              toggleAnchoredPopover('pageBorder', e.currentTarget, 224)
            }
            title="إطار صفحة الأسئلة (6 أشكال)"
            aria-label="إطار صفحة الأسئلة"
            className={`h-7 px-2 shrink-0 rounded-lg border flex items-center gap-1 cursor-pointer transition-colors ${
              ribbonPopover?.name === 'pageBorder' || curPageBorder !== 'none'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
            }`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="14"
                height="14"
                rx="1.5"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <rect
                x="4.5"
                y="4.5"
                width="9"
                height="9"
                rx="0.8"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </svg>
            <span className="text-[10px] font-bold whitespace-nowrap">إطار</span>
            <ChevronDown className="w-3 h-3 opacity-75" />
          </button>

          {hasCustomSectionFormatting && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleResetSectionFormatting}
              title={`استعادة التنسيق الافتراضي (${targetLabel})`}
              aria-label="استعادة التنسيق الافتراضي"
              className="w-7 h-7 shrink-0 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Selected Question Move Up / Move Down / Delete Controls */}
          {selectedQuestionObj && activeQIdx >= 0 && (
            <>
              <span className="w-px h-5 bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />
              <div className="flex shrink-0 items-center gap-1 bg-white border border-slate-200 rounded-lg px-1 py-0.5">
                <span className="text-[11px] font-black text-blue-700 px-1 whitespace-nowrap">
                  س{activeQIdx + 1}
                </span>
                <button
                  type="button"
                  disabled={activeQIdx === 0}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => moveQuestion(activeQIdx, -1)}
                  title="تحريك السؤال للأعلى"
                  aria-label="تحريك السؤال للأعلى"
                  className="p-1 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={activeQIdx === activePaper.questions.length - 1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => moveQuestion(activeQIdx, 1)}
                  title="تحريك السؤال للأسفل"
                  aria-label="تحريك السؤال للأسفل"
                  className="p-1 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => deleteQuestion(selectedQuestionObj.id)}
                  title="حذف السؤال المحدد"
                  aria-label="حذف السؤال المحدد"
                  className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}

          <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap pr-1 shrink-0">
            {targetLabel}
          </span>
        </div>

        {/* Fixed Unclipped Popovers Outside Scrollable Strip */}
        {ribbonPopover !== null && (
          <>
            <div
              className="fixed inset-0 z-40"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setRibbonPopover(null)}
            />

            {ribbonPopover.name === 'color' && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 w-52"
              >
                <div className="text-[11px] font-bold text-slate-600 mb-2">
                  لون الكلمات المحددة (الأسود للتراجع):
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {TEXT_COLOR_PALETTE.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setLastTextColor(swatch.hex);
                        applyFormatToTarget(resolvedTarget, 'color', swatch.hex);
                        setRibbonPopover(null);
                      }}
                      title={swatch.label}
                      aria-label={swatch.label}
                      className={`w-8 h-8 rounded-lg border-2 flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                        lastTextColor === swatch.hex
                          ? 'border-blue-500 ring-2 ring-blue-200'
                          : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {swatch.hex === '#000000' && (
                        <span className="text-[9px] font-black text-white">
                          أسود
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {ribbonPopover.name === 'fontSize' && (
              <div
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).tagName !== 'INPUT') {
                    e.preventDefault();
                  }
                }}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-64 space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>حجم النص ({targetLabel})</span>
                  <span dir="ltr" className="font-black text-blue-600">
                    {sectionFontSize}px
                  </span>
                </div>
                <div className="flex items-center gap-2" dir="ltr">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setSectionFontSize(
                        Math.max(10, Math.round((sectionFontSize - 0.5) * 2) / 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="تصغير حجم النص"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={10}
                    max={23}
                    step={0.5}
                    value={sectionFontSize}
                    onChange={(e) => setSectionFontSize(Number(e.target.value))}
                    className="flex-1 min-w-0 accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setSectionFontSize(
                        Math.min(23, Math.round((sectionFontSize + 0.5) * 2) / 2)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="تكبير حجم النص"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {ribbonPopover.name === 'lineHeight' && (
              <div
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).tagName !== 'INPUT') {
                    e.preventDefault();
                  }
                }}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-64 space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>تباعد السطور ({targetLabel})</span>
                  <span dir="ltr" className="font-black text-blue-600">
                    {sectionLineHeight}
                  </span>
                </div>
                <div className="flex items-center gap-2" dir="ltr">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setSectionLineHeight(
                        Math.max(1.0, Math.round((sectionLineHeight - 0.05) * 100) / 100)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="تقليل التباعد"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={1.0}
                    max={2.1}
                    step={0.05}
                    value={sectionLineHeight}
                    onChange={(e) => setSectionLineHeight(Number(e.target.value))}
                    className="flex-1 min-w-0 accent-blue-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setSectionLineHeight(
                        Math.min(2.1, Math.round((sectionLineHeight + 0.05) * 100) / 100)
                      )
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="زيادة التباعد"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {ribbonPopover.name === 'globalQuestions' && (
              <div
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).tagName !== 'INPUT') {
                    e.preventDefault();
                  }
                }}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3.5 w-64 space-y-3"
              >
                <div className="text-xs font-black text-indigo-900 border-b border-slate-100 pb-1.5">
                  الحجم العام والتباعد للأسئلة فقط
                  <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                    لا يؤثر على رأس أو ذيل الورقة
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                    <span>حجم خط الأسئلة العام</span>
                    <span dir="ltr" className="font-black text-indigo-700">
                      {defaultFontSize}px
                    </span>
                  </div>
                  <div className="flex items-center gap-2" dir="ltr">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        updateQuestionsOnlyTypography({
                          fontSize: Math.max(
                            10.5,
                            Math.round((defaultFontSize - 0.5) * 2) / 2
                          ),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="تصغير حجم الأسئلة العام"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={10.5}
                      max={23}
                      step={0.5}
                      value={defaultFontSize}
                      onChange={(e) =>
                        updateQuestionsOnlyTypography({
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 accent-indigo-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        updateQuestionsOnlyTypography({
                          fontSize: Math.min(
                            23,
                            Math.round((defaultFontSize + 0.5) * 2) / 2
                          ),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="تكبير حجم الأسئلة العام"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                    <span>تباعد سطور الأسئلة العام</span>
                    <span dir="ltr" className="font-black text-indigo-700">
                      {defaultLineHeight}
                    </span>
                  </div>
                  <div className="flex items-center gap-2" dir="ltr">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        updateQuestionsOnlyTypography({
                          lineHeight: Math.max(
                            1.1,
                            Math.round((defaultLineHeight - 0.05) * 100) / 100
                          ),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="تقليل تباعد الأسئلة العام"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={1.1}
                      max={1.9}
                      step={0.05}
                      value={defaultLineHeight}
                      onChange={(e) =>
                        updateQuestionsOnlyTypography({
                          lineHeight: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 accent-indigo-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        updateQuestionsOnlyTypography({
                          lineHeight: Math.min(
                            1.9,
                            Math.round((defaultLineHeight + 0.05) * 100) / 100
                          ),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="زيادة تباعد الأسئلة العام"
                    >
                      +
                    </button>
                  </div>
                </div>

                {hasAnyQuestionOverrides && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      updateActivePaper((prev) => ({
                        ...prev,
                        questions: prev.questions.map((q) => ({
                          ...q,
                          fontSize: undefined,
                          lineHeight: undefined,
                        })),
                      }))
                    }
                    className="w-full py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    تعميم الحجم والتباعد على كل الأسئلة
                  </button>
                )}
              </div>
            )}

            {ribbonPopover.name === 'numbering' && activeQuestion && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 w-44 space-y-0.5"
              >
                <div className="px-2 py-1 text-[10px] font-bold text-slate-500">
                  نوع ترقيم النقاط (السؤال #{activeQIdx + 1}):
                </div>
                {numberingOptions.map((opt) => {
                  const isSel = curNumbering === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        updateQuestion(activeQuestion.id, {
                          numberingStyle: opt.value,
                        });
                        setRibbonPopover(null);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        dir={
                          opt.value === '1.' || opt.value === 'A/'
                            ? 'ltr'
                            : 'rtl'
                        }
                      >
                        {opt.label}
                      </span>
                      {isSel && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </button>
                  );
                })}
              </div>
            )}

            {ribbonPopover.name === 'pageBorder' && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                style={{ top: `${ribbonPopover.top}px`, left: `${ribbonPopover.left}px` }}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 w-56 space-y-0.5"
              >
                <div className="px-2 py-1 text-[10px] font-bold text-slate-500">
                  اختر شكل إطار ورقة الأسئلة:
                </div>
                {pageBorderOptions.map((opt) => {
                  const isSel = curPageBorder === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        updateActivePaper((prev) => ({
                          ...prev,
                          pageBorder: opt.value,
                        }));
                        setRibbonPopover(null);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-5 rounded-sm bg-white flex items-center justify-center shrink-0">
                          {opt.value === 'none' && (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                          {opt.value === 'single' && (
                            <span className="w-6 h-4 border-[1.5px] border-slate-900 rounded-[1px]" />
                          )}
                          {opt.value === 'double' && (
                            <span className="w-6 h-4 border-[3px] border-double border-slate-900 rounded-[1px]" />
                          )}
                          {opt.value === 'dotted' && (
                            <span className="w-6 h-4 border-[2px] border-dotted border-slate-900 rounded-[1px]" />
                          )}
                          {opt.value === 'thick_thin' && (
                            <span className="w-6 h-4 border-[2.5px] border-slate-900 p-[1.5px] flex">
                              <span className="w-full h-full border border-slate-900" />
                            </span>
                          )}
                          {opt.value === 'dashed' && (
                            <span className="w-6 h-4 border-[1.5px] border-dashed border-slate-900 rounded-[1px]" />
                          )}
                        </span>
                        <span>{opt.label}</span>
                      </div>
                      {isSel && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const getQuestionFieldValue = (
    q: ExamQuestionBlock,
    target: MathFieldTarget
  ): string => {
    switch (target.field) {
      case 'questionTitle':
        return q.questionTitle || '';
      case 'sectionTitle':
        return q.sectionTitle || '';
      case 'branchText':
        return q.branchText || '';
      case 'extraBranch':
        return q.extraBranches?.[target.branchIdx ?? 0]?.text || '';
      case 'passageText':
        return q.passageText || '';
      case 'passageInstruction':
        return q.passageInstruction || '';
      case 'wordBox':
        return q.wordBoxText !== undefined
          ? q.wordBoxText
          : (q.wordBoxItems || []).join('   ,   ');
      case 'item':
        return q.items[target.itemIdx ?? 0] || '';
      case 'tableHeader':
        return q.table?.headers?.[target.colIdx ?? 0] || '';
      case 'tableCell':
        return q.table?.rows?.[target.rowIdx ?? 0]?.[target.colIdx ?? 0] || '';
      default:
        return '';
    }
  };

  const setQuestionFieldValue = (
    q: ExamQuestionBlock,
    target: MathFieldTarget,
    nextVal: string
  ) => {
    switch (target.field) {
      case 'questionTitle':
        updateQuestion(q.id, { questionTitle: nextVal });
        break;
      case 'sectionTitle':
        updateQuestion(q.id, { sectionTitle: nextVal });
        break;
      case 'branchText':
        updateQuestion(q.id, { branchText: nextVal });
        break;
      case 'extraBranch': {
        const bIdx = target.branchIdx ?? 0;
        const nextBranches = (q.extraBranches || []).map((br, i) =>
          i === bIdx ? { ...br, text: nextVal } : br
        );
        updateQuestion(q.id, { extraBranches: nextBranches });
        break;
      }
      case 'passageText':
        updateQuestion(q.id, { passageText: nextVal });
        break;
      case 'passageInstruction':
        updateQuestion(q.id, { passageInstruction: nextVal });
        break;
      case 'wordBox':
        updateQuestion(q.id, {
          wordBoxText: nextVal,
          wordBoxItems: nextVal
            .split(/[,،]/)
            .map((s) => s.trim())
            .filter(Boolean),
        });
        break;
      case 'item': {
        const idx = target.itemIdx ?? 0;
        const nextItems = q.items.length > 0 ? [...q.items] : [''];
        while (nextItems.length <= idx) nextItems.push('');
        nextItems[idx] = nextVal;
        updateQuestion(q.id, { items: nextItems });
        break;
      }
      case 'tableHeader': {
        if (!q.table) return;
        const cIdx = target.colIdx ?? 0;
        const nextHdrs = [...(q.table.headers || [])];
        nextHdrs[cIdx] = nextVal;
        updateQuestion(q.id, { table: { ...q.table, headers: nextHdrs } });
        break;
      }
      case 'tableCell': {
        if (!q.table) return;
        const rIdx = target.rowIdx ?? 0;
        const cIdx = target.colIdx ?? 0;
        const nextRows = q.table.rows.map((r, ri) =>
          ri === rIdx ? r.map((cv, ci) => (ci === cIdx ? nextVal : cv)) : r
        );
        updateQuestion(q.id, { table: { ...q.table, rows: nextRows } });
        break;
      }
    }
  };

  const getTargetDisplayLabel = (target: MathFieldTarget): string => {
    switch (target.field) {
      case 'questionTitle':
        return 'السؤال الرئيسي';
      case 'sectionTitle':
        return 'القسم';
      case 'branchText':
        return 'الفرع';
      case 'extraBranch':
        return `الفرع #${(target.branchIdx ?? 0) + 2}`;
      case 'passageText':
        return 'النص / القطعة';
      case 'passageInstruction':
        return 'الجملة التمهيدية';
      case 'wordBox':
        return 'صندوق الكلمات';
      case 'item':
        return `النقطة الفرعية #${(target.itemIdx ?? 0) + 1}`;
      case 'tableHeader':
        return `عنوان العمود #${(target.colIdx ?? 0) + 1}`;
      case 'tableCell':
        return `خلية الجدول (صف ${(target.rowIdx ?? 0) + 1}، عمود ${(target.colIdx ?? 0) + 1})`;
      default:
        return 'النص الحالي';
    }
  };

  const findMathTokenAtCursor = (
    text: string,
    pos: number
  ): { eqIdx: number; raw: string } | null => {
    const regex = /⟦([\s\S]*?)⟧/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (pos > start && pos < end) {
        return { eqIdx: idx, raw: match[1] };
      }
      idx++;
    }
    return null;
  };

  const replaceNthMathToken = (
    text: string,
    eqIdx: number,
    replacementExpr: string | null
  ): string => {
    const regex = /⟦([\s\S]*?)⟧/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = regex.exec(text)) !== null) {
      if (idx === eqIdx) {
        const before = text.slice(0, match.index);
        const after = text.slice(match.index + match[0].length);
        if (replacementExpr === null) {
          return (before.replace(/\s+$/, '') + ' ' + after.replace(/^\s+/, '')).trim();
        }
        return before + formatMathToken(replacementExpr) + after;
      }
      idx++;
    }
    return text;
  };

  const getRichFieldKey = (
    qId: string,
    field: MathFieldKind,
    extra?: { itemIdx?: number; rowIdx?: number; colIdx?: number; branchIdx?: number }
  ): string => {
    if (field === 'item') return `${qId}:item:${extra?.itemIdx ?? 0}`;
    if (field === 'extraBranch') return `${qId}:extraBranch:${extra?.branchIdx ?? 0}`;
    if (field === 'tableHeader') return `${qId}:tableHeader:${extra?.colIdx ?? 0}`;
    if (field === 'tableCell') return `${qId}:tableCell:${extra?.rowIdx ?? 0}:${extra?.colIdx ?? 0}`;
    return `${qId}:${field}`;
  };

  const openInsertMathForQuestion = (
    q: ExamQuestionBlock,
    preferredField?: MathFieldKind,
    itemIdxOverride?: number
  ) => {
    let target: MathFieldTarget;

    if (preferredField === 'item') {
      const targetIdx =
        itemIdxOverride !== undefined
          ? itemIdxOverride
          : focusedItem && focusedItem.qId === q.id && focusedItem.index < q.items.length
          ? focusedItem.index
          : Math.max(0, q.items.length - 1);
      const tracked = mathTargetRef.current;
      if (tracked && tracked.qId === q.id && tracked.field === 'item' && tracked.itemIdx === targetIdx) {
        target = tracked;
      } else {
        const val = q.items[targetIdx] || '';
        target = {
          qId: q.id,
          field: 'item',
          itemIdx: targetIdx,
          selStart: val.length,
          selEnd: val.length,
        };
      }
    } else if (mathTargetRef.current && mathTargetRef.current.qId === q.id) {
      target = mathTargetRef.current;
    } else if ((q.passageText || '').trim().length > 0) {
      const val = q.passageText || '';
      target = {
        qId: q.id,
        field: 'passageText',
        selStart: val.length,
        selEnd: val.length,
      };
    } else if ((q.branchText || '').trim().length > 0) {
      const val = q.branchText || '';
      target = {
        qId: q.id,
        field: 'branchText',
        selStart: val.length,
        selEnd: val.length,
      };
    } else if (q.items.length > 0) {
      const lastIdx = q.items.length - 1;
      const val = q.items[lastIdx] || '';
      target = {
        qId: q.id,
        field: 'item',
        itemIdx: lastIdx,
        selStart: val.length,
        selEnd: val.length,
      };
    } else {
      const val = q.questionTitle || '';
      target = {
        qId: q.id,
        field: 'questionTitle',
        selStart: val.length,
        selEnd: val.length,
      };
    }

    const fieldHandle =
      richFieldRefs.current[
        getRichFieldKey(target.qId, target.field, {
          itemIdx: target.itemIdx,
          rowIdx: target.rowIdx,
          colIdx: target.colIdx,
          branchIdx: target.branchIdx,
        })
      ];

    if (fieldHandle) {
      fieldHandle.insertInlineEquationBox();
      return;
    }

    const curText = getQuestionFieldValue(q, target);
    const insideToken = findMathTokenAtCursor(curText, target.selStart);
    if (insideToken) {
      setMathModalState({
        isOpen: true,
        mode: 'edit',
        initialExpr: insideToken.raw,
        target,
        editEqIdx: insideToken.eqIdx,
      });
    } else {
      setMathModalState({
        isOpen: true,
        mode: 'insert',
        initialExpr: '',
        target,
      });
    }
  };

  const openEditMathChip = (
    q: ExamQuestionBlock,
    field: MathFieldKind,
    eqIdx: number,
    rawExpr: string,
    extra?: { itemIdx?: number; rowIdx?: number; colIdx?: number; branchIdx?: number }
  ) => {
    setMathModalState({
      isOpen: true,
      mode: 'edit',
      initialExpr: rawExpr,
      editEqIdx: eqIdx,
      target: {
        qId: q.id,
        field,
        itemIdx: extra?.itemIdx,
        rowIdx: extra?.rowIdx,
        colIdx: extra?.colIdx,
        branchIdx: extra?.branchIdx,
        selStart: 0,
        selEnd: 0,
      },
    });
  };

  const handleConfirmMathModal = (expr: string, insertAsNewItem?: boolean) => {
    if (!mathModalState) return;
    const q = activePaper.questions.find((item) => item.id === mathModalState.target.qId);
    if (!q) {
      setMathModalState(null);
      return;
    }

    const token = formatMathToken(expr);
    if (mathModalState.mode === 'edit' && mathModalState.editEqIdx !== undefined) {
      const curVal = getQuestionFieldValue(q, mathModalState.target);
      const nextVal = replaceNthMathToken(curVal, mathModalState.editEqIdx, expr);
      setQuestionFieldValue(q, mathModalState.target, nextVal);
      showToast('تم تحديث المعادلة الرياضية');
    } else if (insertAsNewItem) {
      updateQuestion(q.id, { items: [...q.items, token] });
      showToast('تمت إضافة المعادلة كنقطة جديدة داخل السؤال');
    } else {
      const curVal = getQuestionFieldValue(q, mathModalState.target);
      const start = Math.max(0, Math.min(curVal.length, mathModalState.target.selStart));
      const end = Math.max(start, Math.min(curVal.length, mathModalState.target.selEnd));
      const before = curVal.slice(0, start);
      const after = curVal.slice(end);
      const padLeft = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
      const padRight = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
      const nextVal = before + padLeft + token + padRight + after;
      setQuestionFieldValue(q, mathModalState.target, nextVal);
      showToast('تم إدراج المعادلة في النص بنجاح');
    }
    setMathModalState(null);
  };

  const handleDeleteMathFromModal = () => {
    if (
      !mathModalState ||
      mathModalState.mode !== 'edit' ||
      mathModalState.editEqIdx === undefined
    ) {
      return;
    }
    const q = activePaper.questions.find((item) => item.id === mathModalState.target.qId);
    if (q) {
      const curVal = getQuestionFieldValue(q, mathModalState.target);
      const nextVal = replaceNthMathToken(curVal, mathModalState.editEqIdx, null);
      setQuestionFieldValue(q, mathModalState.target, nextVal);
      showToast('تم حذف المعادلة');
    }
    setMathModalState(null);
  };

  const handleExportSpecificPdf = (targetPaper: ExamPaper) => {
    exportExamPaperToPdf({
      paper: targetPaper,
      fileName: targetPaper.header.centerTop || targetPaper.title,
      onStart: () => {
        setIsExporting(true);
        setExportingPaperId(targetPaper.id);
      },
      onComplete: () => {
        setIsExporting(false);
        setExportingPaperId(null);
        showToast('تم تصدير ورقة الأسئلة بصيغة PDF بنجاح');
      },
      onError: () => {
        setIsExporting(false);
        setExportingPaperId(null);
        showToast('حدث خطأ أثناء تصدير PDF');
      },
    });
  };

  const handleExportPdf = () => {
    handleExportSpecificPdf(activePaper);
  };

  const handleExportSpecificWord = (targetPaper: ExamPaper) => {
    exportExamPaperToWord({
      paper: targetPaper,
      fileName: targetPaper.header.centerTop || targetPaper.title,
      onStart: () => {
        setIsExportingWord(true);
        setExportingWordPaperId(targetPaper.id);
      },
      onComplete: () => {
        setIsExportingWord(false);
        setExportingWordPaperId(null);
        showToast('تم تصدير ورقة الأسئلة بصيغة Word بنجاح');
      },
      onError: () => {
        setIsExportingWord(false);
        setExportingWordPaperId(null);
        showToast('حدث خطأ أثناء تصدير Word');
      },
    });
  };

  const handleExportWord = () => {
    handleExportSpecificWord(activePaper);
  };

  const renderQuestionPreviewSlice = (
    slice: ExamPageBlockSlice,
    sliceIdx: number,
    isLastSliceOfQ: boolean,
    pageIdx: number
  ) => {
    const q = slice.block;
    const isPreviewOnly = workspaceView === 'preview';
    const isSelected = !isPreviewOnly && selectedPart === q.id;
    const itemsCleanPairs = slice.items
      .map((it, idx) => ({
        text: it,
        mark: slice.itemMarks?.[idx] ?? '',
      }))
      .filter((pair) => hasVisibleContent(pair.text) || pair.mark.trim() !== '');

    const qFontSize = q.fontSize ?? defaultFontSize;
    const qLineHeight = q.lineHeight ?? defaultLineHeight;
    const qLineHeightPx = Math.round(qFontSize * qLineHeight);

    const activeExtras = getQuestionExtrasOrder(q).filter((k) =>
      isExtraActive(q, k)
    );
    const upperActiveExtras = activeExtras.filter(
      (k) => !(k === 'blankSpace' && q.blankSpace?.placement === 'after_items')
    );
    const qIdxInPaper = activePaper.questions.findIndex((item) => item.id === q.id);
    const showSectionBox = isSelected
      ? isHeaderFieldBoxVisible(q, 'sectionTitle')
      : hasVisibleContent(q.sectionTitle);
    const showTitleBox = isSelected
      ? isHeaderFieldBoxVisible(q, 'questionTitle')
      : hasVisibleContent(q.questionTitle);
    const showMarkBox = isSelected
      ? isHeaderFieldBoxVisible(q, 'markText')
      : q.markText.trim() !== '';
    const showBranchBox = isSelected
      ? isHeaderFieldBoxVisible(q, 'branchText')
      : hasVisibleContent(q.branchText);
    const showBranchMarkBox = isSelected
      ? isHeaderFieldBoxVisible(q, 'branchMarkText')
      : Boolean(q.branchMarkText && q.branchMarkText.trim() !== '');

    const hasAnyVisibleBoxInSelected =
      showSectionBox ||
      showTitleBox ||
      showMarkBox ||
      showBranchBox ||
      showBranchMarkBox ||
      (q.extraBranches?.length || 0) > 0 ||
      activeExtras.length > 0 ||
      q.items.length > 0;

    const makeBlankProps = (
      field: MathFieldKind,
      extra?: {
        itemIdx?: number;
        rowIdx?: number;
        colIdx?: number;
        branchIdx?: number;
      }
    ) => ({
      activeBlankIdx:
        isSelected &&
        activeBlankTarget?.qId === q.id &&
        activeBlankTarget.mode === 'inline' &&
        activeBlankTarget.field === field &&
        activeBlankTarget.itemIdx === extra?.itemIdx &&
        activeBlankTarget.rowIdx === extra?.rowIdx &&
        activeBlankTarget.colIdx === extra?.colIdx &&
        activeBlankTarget.branchIdx === extra?.branchIdx
          ? activeBlankTarget.blankIdx ?? null
          : null,
      onSelectBlankLine: (blankIdx: number, style: ExamBlankLineStyle) => {
        setActiveBlankTarget({
          qId: q.id,
          mode: 'inline',
          field,
          itemIdx: extra?.itemIdx,
          rowIdx: extra?.rowIdx,
          colIdx: extra?.colIdx,
          branchIdx: extra?.branchIdx,
          blankIdx,
          style,
        });
      },
    });

    const canvasBoxBase =
      'relative border border-dashed border-sky-400/90 bg-sky-50/20 focus-within:border-blue-600 focus-within:bg-white/95 rounded px-1.5 py-0.5 transition-colors group/tbox';

    const selectedSliceStartOrig = slice.origItemStartIndex ?? slice.itemStartIndex;
    const itemsToDisplayInSelected = isLastSliceOfQ
      ? q.items.slice(selectedSliceStartOrig)
      : slice.items;

    return (
      <div
        key={`${q.id}_${sliceIdx}`}
        onClick={(e) => {
          if (isPreviewOnly) return;
          e.stopPropagation();
          setActiveWorkingPageIdx(pageIdx);
          setSelectedFloatingImgId(null);
          if (!isSelected) {
            selectWorkspacePart(q.id);
            setActiveFormatTarget({
              scope: 'question',
              qId: q.id,
              field: showTitleBox
                ? 'questionTitle'
                : showSectionBox
                ? 'sectionTitle'
                : showBranchBox
                ? 'branchText'
                : q.items.length > 0
                ? 'item'
                : 'questionTitle',
              ...(q.items.length > 0 && !showTitleBox ? { itemIdx: 0 } : {}),
            });
          }
        }}
        style={{
          fontSize: `${qFontSize}px`,
          lineHeight: `${qLineHeightPx}px`,
          ...(q.textAlign ? { textAlign: q.textAlign } : {}),
        }}
        className={`transition-all px-1 py-0.5 rounded ${
          isPreviewOnly
            ? ''
            : isSelected
            ? 'outline-2 outline-dashed outline-blue-500 bg-blue-50/10'
            : 'cursor-pointer hover:bg-slate-50/70'
        }`}
      >
        {/* Empty Selected Question Hint */}
        {isSelected && slice.showHeader && !hasAnyVisibleBoxInSelected && (
          <div
            dir="rtl"
            className="text-center py-2.5 px-3 text-[11px] font-bold text-blue-600/80 border border-dashed border-blue-300 rounded-lg bg-blue-50/30 select-none"
          >
            سؤال جديد — اضغط على الدائرة الحمراء العائمة لإضافة (قسم، درجة، سؤال رئيسي، فرع، نص، صندوق، جدول، معادلة، أو نقاط فرعية)
          </div>
        )}

        {/* Section Title */}
        {slice.showHeader && showSectionBox && (
          isSelected ? (
            <div
              className={`${canvasBoxBase} font-bold mb-1 flex items-center justify-between gap-1 ${
                isRtlPaper || hasArabicText(q.sectionTitle || '')
                  ? 'exam-arabic-paper '
                  : ''
              }${!isRtlPaper && q.sectionTitleStyle !== 'bold' ? 'italic' : ''}`}
              dir={
                isRtlPaper || hasArabicText(q.sectionTitle || '') ? 'rtl' : 'ltr'
              }
              style={{
                ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                ...(isRtlPaper || hasArabicText(q.sectionTitle || '')
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : {}),
              }}
            >
              <div className="flex-1 min-w-0">
                <RichMathFieldInput
                  ref={(el) => {
                    richFieldRefs.current[getRichFieldKey(q.id, 'sectionTitle')] = el;
                  }}
                  canvasMode
                  multiline
                  rows={1}
                  dir={
                    isRtlPaper || hasArabicText(q.sectionTitle || '') ? 'rtl' : 'ltr'
                  }
                  value={q.sectionTitle || ''}
                  placeholder={isRtlPaper ? 'اسم القسم...' : 'Section title...'}
                  onFocusField={() => {
                    lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'sectionTitle');
                    openHeaderFieldBox(q.id, 'sectionTitle');
                    clearBlankIfOtherField(q.id, 'sectionTitle');
                    setActiveFormatTarget({
                      scope: 'question',
                      qId: q.id,
                      field: 'sectionTitle',
                    });
                  }}
                  onTrackCursor={(s, end) =>
                    trackMathFieldOffset(q.id, 'sectionTitle', s, end)
                  }
                  onChange={(nextVal) => {
                    openHeaderFieldBox(q.id, 'sectionTitle');
                    updateQuestion(
                      q.id,
                      { sectionTitle: nextVal },
                      `q_${q.id}_sec`
                    );
                  }}
                  onEditEquation={(eqIdx, raw) =>
                    openEditMathChip(q, 'sectionTitle', eqIdx, raw)
                  }
                  {...makeBlankProps('sectionTitle')}
                  style={{
                    fontSize: `${qFontSize}px`,
                    lineHeight: `${qLineHeightPx}px`,
                    ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                  }}
                />
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeHeaderFieldBox(q.id, 'sectionTitle');
                  updateQuestion(q.id, { sectionTitle: '' });
                }}
                title="حذف حقل القسم"
                aria-label="حذف حقل القسم"
                className="shrink-0 w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5 stroke-[2.75]" />
              </button>
            </div>
          ) : (
            <div
              dir={isRtlPaper || hasArabicText(q.sectionTitle || '') ? 'rtl' : 'ltr'}
              style={{
                ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                ...(isRtlPaper || hasArabicText(q.sectionTitle || '')
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : {}),
              }}
              className={`font-bold mb-0.5 whitespace-break-spaces break-words ${
                isRtlPaper || hasArabicText(q.sectionTitle || '')
                  ? 'exam-arabic-paper '
                  : ''
              }${!isRtlPaper && q.sectionTitleStyle !== 'bold' ? 'italic' : ''}`}
            >
              <MixedMathText
                text={q.sectionTitle || ''}
                fontSize={qFontSize}
                stripBold={false}
              />
            </div>
          )
        )}

        {/* Question Prompt + Mark */}
        {slice.showHeader && (showTitleBox || showMarkBox) && (
          isSelected ? (
            <div
              dir={
                isRtlPaper || hasArabicText(q.questionTitle || '')
                  ? 'rtl'
                  : 'ltr'
              }
              style={
                isRtlPaper || hasArabicText(q.questionTitle || '')
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : undefined
              }
              className={`flex items-start justify-between gap-2 font-bold mb-1 ${
                isRtlPaper || hasArabicText(q.questionTitle || '')
                  ? 'exam-arabic-paper'
                  : ''
              }`}
            >
              {showTitleBox ? (
                <div className={`${canvasBoxBase} flex-1 min-w-0 flex items-start justify-between gap-1`}>
                  <div className="flex-1 min-w-0">
                    <RichMathFieldInput
                      ref={(el) => {
                        richFieldRefs.current[
                          getRichFieldKey(q.id, 'questionTitle')
                        ] = el;
                      }}
                      canvasMode
                      multiline
                      rows={1}
                      dir={
                        isRtlPaper || hasArabicText(q.questionTitle || '')
                          ? 'rtl'
                          : 'ltr'
                      }
                      value={q.questionTitle}
                      placeholder={
                        isRtlPaper
                          ? 'اكتب عنوان السؤال الرئيسي هنا...'
                          : 'Main question prompt...'
                      }
                      onFocusField={() => {
                        lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'questionTitle');
                        openHeaderFieldBox(q.id, 'questionTitle');
                        clearBlankIfOtherField(q.id, 'questionTitle');
                        setActiveFormatTarget({
                          scope: 'question',
                          qId: q.id,
                          field: 'questionTitle',
                        });
                      }}
                      onTrackCursor={(s, end) =>
                        trackMathFieldOffset(q.id, 'questionTitle', s, end)
                      }
                      onChange={(nextVal) => {
                        openHeaderFieldBox(q.id, 'questionTitle');
                        updateQuestion(
                          q.id,
                          { questionTitle: nextVal },
                          `q_${q.id}_title`
                        );
                      }}
                      onEditEquation={(eqIdx, raw) =>
                        openEditMathChip(q, 'questionTitle', eqIdx, raw)
                      }
                      {...makeBlankProps('questionTitle')}
                      style={{
                        fontSize: `${qFontSize}px`,
                        lineHeight: `${qLineHeightPx}px`,
                        ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeHeaderFieldBox(q.id, 'questionTitle');
                      updateQuestion(q.id, { questionTitle: '' });
                    }}
                    title="حذف السؤال الرئيسي"
                    aria-label="حذف السؤال الرئيسي"
                    className="shrink-0 w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors mt-0.5"
                  >
                    <X className="w-3.5 h-3.5 stroke-[2.75]" />
                  </button>
                </div>
              ) : (
                <span className="flex-1" />
              )}

              {showMarkBox && (() => {
                const isArabicQuestionMark = isRtlPaper || hasArabicText(q.questionTitle);
                const previewFormattedMark = formatExamMarkDisplay(
                  q.markText,
                  isArabicQuestionMark
                );
                return (
                  <div className={`${canvasBoxBase} shrink-0 min-w-[68px]`}>
                    <div className="flex items-center gap-1">
                      <div className="flex-1 min-w-0">
                        <VisualRichTextInput
                          ref={(el) => {
                            visualFieldRefs.current[`q:${q.id}:markText`] = el;
                          }}
                          canvasMode
                          dir={isArabicQuestionMark ? 'rtl' : 'ltr'}
                          value={q.markText}
                          placeholder={isArabicQuestionMark ? 'الرقم' : '10'}
                          onFocusField={() => {
                            lastFocusedRichKeyRef.current = null;
                            openHeaderFieldBox(q.id, 'markText');
                            clearBlankIfOtherField();
                            setActiveFormatTarget({
                              scope: 'question',
                              qId: q.id,
                              field: 'markText',
                            });
                          }}
                          onChange={(nextVal) => {
                            openHeaderFieldBox(q.id, 'markText');
                            updateQuestion(
                              q.id,
                              { markText: nextVal },
                              `q_${q.id}_mark`
                            );
                          }}
                          className="text-center font-bold"
                          style={{
                            fontSize: `${qFontSize}px`,
                            lineHeight: `${qLineHeightPx}px`,
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeHeaderFieldBox(q.id, 'markText');
                          updateQuestion(q.id, { markText: '' });
                        }}
                        title="حذف الدرجة"
                        aria-label="حذف الدرجة"
                        className="shrink-0 w-4 h-4 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3 stroke-[2.75]" />
                      </button>
                    </div>
                    {previewFormattedMark &&
                      previewFormattedMark !== q.markText.trim() && (
                        <span
                          dir={isArabicQuestionMark ? 'rtl' : 'ltr'}
                          className="block text-[10px] font-bold text-sky-700 text-center leading-tight mt-0.5 select-none"
                        >
                          {previewFormattedMark}
                        </span>
                      )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div
              dir={
                isRtlPaper || hasArabicText(q.questionTitle) ? 'rtl' : 'ltr'
              }
              style={
                isRtlPaper || hasArabicText(q.questionTitle)
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : undefined
              }
              className={`flex items-start justify-between gap-4 font-bold mb-0.5 ${
                isRtlPaper || hasArabicText(q.questionTitle)
                  ? 'exam-arabic-paper'
                  : ''
              }`}
            >
              <span
                className="flex-1 whitespace-break-spaces break-words"
                style={q.textAlign ? { textAlign: q.textAlign } : undefined}
              >
                <MixedMathText
                  text={q.questionTitle}
                  fontSize={qFontSize}
                  stripBold={false}
                />
              </span>
              {q.markText && (() => {
                const isArabicQuestionMark = isRtlPaper || hasArabicText(q.questionTitle);
                const formattedMark = formatExamMarkDisplay(
                  q.markText,
                  isArabicQuestionMark
                );
                return (
                  <span
                    dir={isArabicQuestionMark || hasArabicText(formattedMark) ? 'rtl' : 'ltr'}
                    className="shrink-0"
                  >
                    <MixedMathText
                      text={formattedMark}
                      fontSize={qFontSize}
                      stripBold={false}
                    />
                  </span>
                );
              })()}
            </div>
          )
        )}

        {/* Branch Field (فرع + درجة الفرع) */}
        {slice.showHeader && (showBranchBox || showBranchMarkBox) && (() => {
          const isArabicBranch = isRtlPaper || hasArabicText(q.branchText || '');
          const isArabicBranchMark = isArabicBranch || hasArabicText(q.branchMarkText || '');
          const previewBranchMark = formatExamMarkDisplay(
            q.branchMarkText || '',
            isArabicBranchMark
          );
          if (isSelected) {
            return (
              <div
                dir={isArabicBranch ? 'rtl' : 'ltr'}
                style={
                  isArabicBranch
                    ? {
                        fontFamily:
                          "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                      }
                    : undefined
                }
                className={`flex items-start justify-between gap-2 font-bold mb-1 ${
                  isArabicBranch ? 'exam-arabic-paper' : ''
                }`}
              >
                {showBranchBox ? (
                  <div className={`${canvasBoxBase} flex-1 min-w-0 flex items-start justify-between gap-1`}>
                    <div className="flex-1 min-w-0">
                      <RichMathFieldInput
                        ref={(el) => {
                          richFieldRefs.current[getRichFieldKey(q.id, 'branchText')] = el;
                        }}
                        canvasMode
                        multiline
                        rows={1}
                        dir={isArabicBranch ? 'rtl' : 'ltr'}
                        value={q.branchText || ''}
                        placeholder={
                          isRtlPaper
                            ? 'أكتب نص الفرع هنا (مثال: فرع أ / أو A)...'
                            : 'Branch label...'
                        }
                        onFocusField={() => {
                          lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'branchText');
                          openHeaderFieldBox(q.id, 'branchText');
                          clearBlankIfOtherField(q.id, 'branchText');
                          setActiveFormatTarget({
                            scope: 'question',
                            qId: q.id,
                            field: 'branchText',
                          });
                        }}
                        onTrackCursor={(s, end) =>
                          trackMathFieldOffset(q.id, 'branchText', s, end)
                        }
                        onChange={(nextVal) => {
                          openHeaderFieldBox(q.id, 'branchText');
                          updateQuestion(
                            q.id,
                            { branchText: nextVal },
                            `q_${q.id}_branch`
                          );
                        }}
                        onEditEquation={(eqIdx, raw) =>
                          openEditMathChip(q, 'branchText', eqIdx, raw)
                        }
                        {...makeBlankProps('branchText')}
                        style={{
                          fontSize: `${qFontSize}px`,
                          lineHeight: `${qLineHeightPx}px`,
                          ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeHeaderFieldBox(q.id, 'branchText');
                        closeHeaderFieldBox(q.id, 'branchMarkText');
                        updateQuestion(q.id, { branchText: '', branchMarkText: '' });
                      }}
                      title="حذف الفرع"
                      aria-label="حذف الفرع"
                      className="shrink-0 w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors mt-0.5"
                    >
                      <X className="w-3.5 h-3.5 stroke-[2.75]" />
                    </button>
                  </div>
                ) : (
                  <span className="flex-1" />
                )}

                {showBranchMarkBox && (
                  <div className={`${canvasBoxBase} shrink-0 min-w-[68px]`}>
                    <div className="flex items-center gap-1">
                      <div className="flex-1 min-w-0">
                        <VisualRichTextInput
                          ref={(el) => {
                            visualFieldRefs.current[`q:${q.id}:branchMarkText`] = el;
                          }}
                          canvasMode
                          dir={isArabicBranchMark ? 'rtl' : 'ltr'}
                          value={q.branchMarkText || ''}
                          placeholder={isArabicBranchMark ? 'الرقم' : '13'}
                          onFocusField={() => {
                            lastFocusedRichKeyRef.current = null;
                            openHeaderFieldBox(q.id, 'branchMarkText');
                            clearBlankIfOtherField();
                            setActiveFormatTarget({
                              scope: 'question',
                              qId: q.id,
                              field: 'branchMarkText',
                            });
                          }}
                          onChange={(nextVal) => {
                            openHeaderFieldBox(q.id, 'branchMarkText');
                            updateQuestion(
                              q.id,
                              { branchMarkText: nextVal },
                              `q_${q.id}_branch_mark`
                            );
                          }}
                          className="text-center font-bold"
                          style={{
                            fontSize: `${qFontSize}px`,
                            lineHeight: `${qLineHeightPx}px`,
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeHeaderFieldBox(q.id, 'branchMarkText');
                          updateQuestion(q.id, { branchMarkText: '' });
                        }}
                        title="حذف درجة الفرع"
                        aria-label="حذف درجة الفرع"
                        className="shrink-0 w-4 h-4 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3 stroke-[2.75]" />
                      </button>
                    </div>
                    {previewBranchMark &&
                      previewBranchMark !== (q.branchMarkText || '').trim() && (
                        <span
                          dir={isArabicBranchMark ? 'rtl' : 'ltr'}
                          className="block text-[10px] font-bold text-sky-700 text-center leading-tight mt-0.5 select-none"
                        >
                          {previewBranchMark}
                        </span>
                      )}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              dir={isArabicBranch ? 'rtl' : 'ltr'}
              style={
                isArabicBranch
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : undefined
              }
              className={`flex items-start justify-between gap-4 font-bold mb-0.5 ${
                isArabicBranch ? 'exam-arabic-paper' : ''
              }`}
            >
              <span
                className="flex-1 whitespace-break-spaces break-words"
                style={q.textAlign ? { textAlign: q.textAlign } : undefined}
              >
                <MixedMathText
                  text={q.branchText || ''}
                  fontSize={qFontSize}
                  stripBold={false}
                />
              </span>
              {q.branchMarkText && q.branchMarkText.trim() !== '' && (
                <span
                  dir={isArabicBranchMark || hasArabicText(previewBranchMark) ? 'rtl' : 'ltr'}
                  className="shrink-0"
                >
                  <MixedMathText
                    text={previewBranchMark}
                    fontSize={qFontSize}
                    stripBold={false}
                  />
                </span>
              )}
            </div>
          );
        })()}

        {/* Additional Branches (فروع إضافية + درجاتها) */}
        {slice.showHeader && (q.extraBranches || []).map((br, bIdx) => {
          const isArabicBr = isRtlPaper || hasArabicText(br.text);
          const isArabicBrMark = isArabicBr || hasArabicText(br.markText || '');
          const formattedBrMark = formatExamMarkDisplay(br.markText || '', isArabicBrMark);

          if (isSelected) {
            return (
              <div
                key={br.id || bIdx}
                dir={isArabicBr ? 'rtl' : 'ltr'}
                style={
                  isArabicBr
                    ? {
                        fontFamily:
                          "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                      }
                    : undefined
                }
                className={`flex items-start justify-between gap-2 font-bold mb-1 ${
                  isArabicBr ? 'exam-arabic-paper' : ''
                }`}
              >
                <div className={`${canvasBoxBase} flex-1 min-w-0 flex items-start justify-between gap-1`}>
                  <div className="flex-1 min-w-0">
                    <RichMathFieldInput
                      ref={(el) => {
                        richFieldRefs.current[
                          getRichFieldKey(q.id, 'extraBranch', { branchIdx: bIdx })
                        ] = el;
                      }}
                      canvasMode
                      multiline
                      rows={1}
                      dir={isArabicBr ? 'rtl' : 'ltr'}
                      value={br.text}
                      placeholder={
                        isRtlPaper
                          ? `أكتب نص الفرع #${bIdx + 2} هنا...`
                          : `Branch #${bIdx + 2}...`
                      }
                      onFocusField={() => {
                        lastFocusedRichKeyRef.current = getRichFieldKey(
                          q.id,
                          'extraBranch',
                          { branchIdx: bIdx }
                        );
                        clearBlankIfOtherField(q.id, 'extraBranch', { branchIdx: bIdx });
                        setActiveFormatTarget({
                          scope: 'question',
                          qId: q.id,
                          field: 'extraBranch',
                          branchIdx: bIdx,
                        });
                      }}
                      onTrackCursor={(s, end) =>
                        trackMathFieldOffset(q.id, 'extraBranch', s, end, { branchIdx: bIdx })
                      }
                      onChange={(nextVal) => {
                        const nextBranches = (q.extraBranches || []).map((item, i) =>
                          i === bIdx ? { ...item, text: nextVal } : item
                        );
                        updateQuestion(
                          q.id,
                          { extraBranches: nextBranches },
                          `q_${q.id}_extrabranch_${bIdx}`
                        );
                      }}
                      onEditEquation={(eqIdx, raw) =>
                        openEditMathChip(q, 'extraBranch', eqIdx, raw, { branchIdx: bIdx })
                      }
                      {...makeBlankProps('extraBranch', { branchIdx: bIdx })}
                      style={{
                        fontSize: `${qFontSize}px`,
                        lineHeight: `${qLineHeightPx}px`,
                        ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextBranches = (q.extraBranches || []).filter((_, i) => i !== bIdx);
                      updateQuestion(q.id, { extraBranches: nextBranches });
                    }}
                    title="حذف الفرع"
                    aria-label="حذف الفرع"
                    className="shrink-0 w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors mt-0.5"
                  >
                    <X className="w-3.5 h-3.5 stroke-[2.75]" />
                  </button>
                </div>

                {br.markText !== undefined && (
                  <div className={`${canvasBoxBase} shrink-0 min-w-[68px]`}>
                    <div className="flex items-center gap-1">
                      <div className="flex-1 min-w-0">
                        <VisualRichTextInput
                          ref={(el) => {
                            visualFieldRefs.current[`q:${q.id}:extraBranchMark:${bIdx}`] = el;
                          }}
                          canvasMode
                          dir={isArabicBrMark ? 'rtl' : 'ltr'}
                          value={br.markText || ''}
                          placeholder={isArabicBrMark ? 'الرقم' : '12'}
                          onFocusField={() => {
                            lastFocusedRichKeyRef.current = null;
                            clearBlankIfOtherField();
                            setActiveFormatTarget({
                              scope: 'question',
                              qId: q.id,
                              field: 'extraBranchMark',
                              branchIdx: bIdx,
                            });
                          }}
                          onChange={(nextVal) => {
                            const nextBranches = (q.extraBranches || []).map((item, i) =>
                              i === bIdx ? { ...item, markText: nextVal } : item
                            );
                            updateQuestion(
                              q.id,
                              { extraBranches: nextBranches },
                              `q_${q.id}_extrabranch_mark_${bIdx}`
                            );
                          }}
                          className="text-center font-bold"
                          style={{
                            fontSize: `${qFontSize}px`,
                            lineHeight: `${qLineHeightPx}px`,
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextBranches = (q.extraBranches || []).map((item, i) =>
                            i === bIdx ? { ...item, markText: undefined } : item
                          );
                          updateQuestion(q.id, { extraBranches: nextBranches });
                        }}
                        title="حذف درجة الفرع"
                        aria-label="حذف درجة الفرع"
                        className="shrink-0 w-4 h-4 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3 stroke-[2.75]" />
                      </button>
                    </div>
                    {formattedBrMark && formattedBrMark !== (br.markText || '').trim() && (
                      <span
                        dir={isArabicBrMark ? 'rtl' : 'ltr'}
                        className="block text-[10px] font-bold text-sky-700 text-center leading-tight mt-0.5 select-none"
                      >
                        {formattedBrMark}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          }

          if (!hasVisibleContent(br.text) && !(br.markText && br.markText.trim())) return null;
          return (
            <div
              key={br.id || bIdx}
              dir={isArabicBr ? 'rtl' : 'ltr'}
              style={
                isArabicBr
                  ? {
                      fontFamily:
                        "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                    }
                  : undefined
              }
              className={`flex items-start justify-between gap-4 font-bold mb-0.5 ${
                isArabicBr ? 'exam-arabic-paper' : ''
              }`}
            >
              <span
                className="flex-1 whitespace-break-spaces break-words"
                style={q.textAlign ? { textAlign: q.textAlign } : undefined}
              >
                <MixedMathText
                  text={br.text}
                  fontSize={qFontSize}
                  stripBold={false}
                />
              </span>
              {br.markText && br.markText.trim() !== '' && (
                <span
                  dir={isArabicBrMark || hasArabicText(formattedBrMark) ? 'rtl' : 'ltr'}
                  className="shrink-0"
                >
                  <MixedMathText
                    text={formattedBrMark}
                    fontSize={qFontSize}
                    stripBold={false}
                  />
                </span>
              )}
            </div>
          );
        })}

        {/* Helper for Blank Space Section (supports both extras area & after_items) */}
        {(() => {
          const renderBlankSpaceSection = () => {
            if (isSelected && slice.showHeader && q.blankSpace) {
              const bs = q.blankSpace;
              const isAfterItems = bs.placement === 'after_items';
              const upperIdx = upperActiveExtras.indexOf('blankSpace');
              const isStandaloneBlankBlock =
                !q.sectionTitle?.trim() &&
                !q.questionTitle.trim() &&
                !q.branchText?.trim() &&
                !(q.extraBranches && q.extraBranches.length > 0) &&
                activeExtras.length === 1 &&
                q.items.length === 0;
              const canMoveBlankUp =
                isAfterItems ||
                upperIdx > 0 ||
                (isStandaloneBlankBlock && qIdxInPaper > 0);
              const canMoveBlankDown =
                (!isAfterItems &&
                  (upperIdx < upperActiveExtras.length - 1 || q.items.length > 0)) ||
                (isStandaloneBlankBlock &&
                  qIdxInPaper >= 0 &&
                  qIdxInPaper < activePaper.questions.length - 1);

              const handleMoveBlankUp = () => {
                if (isAfterItems) {
                  const activeWithoutBlank = getQuestionExtrasOrder(q).filter(
                    (k) => k !== 'blankSpace' && isExtraActive(q, k)
                  );
                  updateQuestion(q.id, {
                    blankSpace: { ...bs, placement: 'extras' },
                    extrasOrder: [...activeWithoutBlank, 'blankSpace'],
                  });
                } else if (upperIdx > 0) {
                  const nextOrder = [...upperActiveExtras];
                  const [moved] = nextOrder.splice(upperIdx, 1);
                  nextOrder.splice(upperIdx - 1, 0, moved);
                  updateQuestion(q.id, { extrasOrder: nextOrder });
                } else if (isStandaloneBlankBlock && qIdxInPaper > 0) {
                  moveQuestion(qIdxInPaper, -1);
                }
              };

              const handleMoveBlankDown = () => {
                if (!isAfterItems && upperIdx >= 0 && upperIdx < upperActiveExtras.length - 1) {
                  const nextOrder = [...upperActiveExtras];
                  const [moved] = nextOrder.splice(upperIdx, 1);
                  nextOrder.splice(upperIdx + 1, 0, moved);
                  updateQuestion(q.id, { extrasOrder: nextOrder });
                } else if (!isAfterItems && q.items.length > 0) {
                  updateQuestion(q.id, {
                    blankSpace: { ...bs, placement: 'after_items' },
                  });
                } else if (
                  isStandaloneBlankBlock &&
                  qIdxInPaper >= 0 &&
                  qIdxInPaper < activePaper.questions.length - 1
                ) {
                  moveQuestion(qIdxInPaper, 1);
                }
              };

              const borderBottomStyle =
                bs.style === 'dotted'
                  ? '2px dotted rgba(100, 116, 139, 0.52)'
                  : '1.5px solid rgba(100, 116, 139, 0.52)';
              return (
                <div
                  key="blankSpace"
                  onClick={(e) => {
                    e.stopPropagation();
                    lastFocusedRichKeyRef.current = null;
                    setActiveFormatTarget({
                      scope: 'question',
                      qId: q.id,
                      field: 'blankSpace',
                    });
                    setActiveBlankTarget({
                      qId: q.id,
                      mode: 'block',
                      style: bs.style,
                    });
                  }}
                  className={`${canvasBoxBase} my-1 cursor-pointer ${
                    activeBlankTarget?.qId === q.id && activeBlankTarget.mode === 'block'
                      ? 'ring-2 ring-cyan-500/70'
                      : ''
                  }`}
                >
                  <div
                    dir="rtl"
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-wrap items-center justify-between gap-1 mb-1 pb-1 border-b border-sky-200/70 text-[10px] font-bold text-slate-600 select-none"
                  >
                    <span className="text-slate-500">
                      فراغ للكتابة ({bs.lines} {bs.lines <= 2 ? 'سطر' : 'أسطر'})
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          updateQuestion(q.id, { blankSpace: { ...bs, style: 'solid' } });
                          setActiveBlankTarget({ qId: q.id, mode: 'block', style: 'solid' });
                        }}
                        className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                          bs.style === 'solid'
                            ? 'bg-cyan-600 text-white border-cyan-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        مستمر ───
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateQuestion(q.id, { blankSpace: { ...bs, style: 'dotted' } });
                          setActiveBlankTarget({ qId: q.id, mode: 'block', style: 'dotted' });
                        }}
                        className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                          bs.style === 'dotted'
                            ? 'bg-cyan-600 text-white border-cyan-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        نقطي . . .
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(q.id, {
                            blankSpace: { ...bs, lines: Math.min(12, bs.lines + 1) },
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 cursor-pointer"
                      >
                        + سطر
                      </button>
                      {bs.lines > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, {
                              blankSpace: { ...bs, lines: Math.max(1, bs.lines - 1) },
                            })
                          }
                          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        >
                          - سطر
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canMoveBlankUp}
                        onClick={handleMoveBlankUp}
                        title="تحريك مربع الفراغ للأعلى"
                        aria-label="تحريك مربع الفراغ للأعلى"
                        className="p-0.5 rounded bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveBlankDown}
                        onClick={handleMoveBlankDown}
                        title="تحريك مربع الفراغ للأسفل"
                        aria-label="تحريك مربع الفراغ للأسفل"
                        className="p-0.5 rounded bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleQuestionExtra(q, 'blankSpace')}
                        title="حذف الحقل"
                        aria-label="حذف الحقل"
                        className="w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3.5 h-3.5 stroke-[2.75]" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1 py-1">
                    {Array.from({ length: Math.max(1, bs.lines) }).map((_, lIdx) => (
                      <div
                        key={lIdx}
                        style={{
                          height: `${Math.max(20, Math.round(qLineHeightPx * 0.92))}px`,
                          borderBottom: borderBottomStyle,
                        }}
                        className="w-full"
                      />
                    ))}
                  </div>
                </div>
              );
            }

            if (!slice.showBlankSpace || !q.blankSpace) {
              return null;
            }
            const bs = q.blankSpace;
            const borderBottomStyle =
              bs.style === 'dotted'
                ? '2px dotted rgba(100, 116, 139, 0.52)'
                : '1.5px solid rgba(100, 116, 139, 0.52)';
            return (
              <div key="blankSpace" className="my-1 space-y-1">
                {Array.from({ length: Math.max(1, bs.lines) }).map((_, lIdx) => (
                  <div
                    key={lIdx}
                    style={{
                      height: `${Math.max(20, Math.round(qLineHeightPx * 0.92))}px`,
                      borderBottom: borderBottomStyle,
                    }}
                    className="w-full"
                  />
                ))}
              </div>
            );
          };

          return (
            <>
              {/* Dynamic Optional Sections rendered in user's chosen order */}
              {getQuestionExtrasOrder(q).map((extraKind) => {
                const extraOrderIdx = upperActiveExtras.indexOf(extraKind);
                const renderExtraControls = () => (
                  <div
                    dir="rtl"
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 flex items-center gap-0.5 select-none"
                  >
                    {upperActiveExtras.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={extraOrderIdx <= 0}
                          onClick={() => moveQuestionExtra(q, extraKind, -1)}
                          title="تقديم للأعلى"
                          className="p-0.5 text-slate-500 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={extraOrderIdx >= upperActiveExtras.length - 1}
                          onClick={() => moveQuestionExtra(q, extraKind, 1)}
                          title="تأخير للأسفل"
                          className="p-0.5 text-slate-500 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </>
                    )}
              <button
                type="button"
                onClick={() => toggleQuestionExtra(q, extraKind)}
                title="حذف الحقل"
                aria-label="حذف الحقل"
                className="w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5 stroke-[2.75]" />
              </button>
            </div>
          );

          if (extraKind === 'passage') {
            if (isSelected && slice.showHeader) {
              if (!isExtraActive(q, 'passage')) return null;
              const pRtl = isRtlPaper || hasArabicText(q.passageText || '');
              return (
                <div
                  key="passage"
                  dir={pRtl ? 'rtl' : 'ltr'}
                  className={`${canvasBoxBase} mb-1 flex items-start justify-between gap-1 ${pRtl ? 'exam-arabic-paper' : ''}`}
                  style={{
                    ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                    ...(pRtl
                      ? {
                          fontFamily:
                            "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                        }
                      : {}),
                  }}
                >
                  <div className="flex-1 min-w-0">
                    <RichMathFieldInput
                      ref={(el) => {
                        richFieldRefs.current[
                          getRichFieldKey(q.id, 'passageText')
                        ] = el;
                      }}
                      canvasMode
                      multiline
                      rows={2}
                      dir={pRtl ? 'rtl' : 'ltr'}
                      value={q.passageText || ''}
                      placeholder={
                        isRtlPaper ? 'أكتب نص القطعة أو السؤال هنا...' : 'Write passage text here...'
                      }
                      onFocusField={() => {
                        lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'passageText');
                        clearBlankIfOtherField(q.id, 'passageText');
                        setActiveFormatTarget({
                          scope: 'question',
                          qId: q.id,
                          field: 'passageText',
                        });
                      }}
                      onTrackCursor={(s, end) =>
                        trackMathFieldOffset(q.id, 'passageText', s, end)
                      }
                      onChange={(nextVal) =>
                        updateQuestion(
                          q.id,
                          { passageText: nextVal },
                          `q_${q.id}_passage`
                        )
                      }
                      onEditEquation={(eqIdx, raw) =>
                        openEditMathChip(q, 'passageText', eqIdx, raw)
                      }
                      {...makeBlankProps('passageText')}
                      style={{
                        fontSize: `${qFontSize}px`,
                        lineHeight: `${qLineHeightPx}px`,
                        ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                      }}
                    />
                  </div>
                  {renderExtraControls()}
                </div>
              );
            }

            if (!(slice.showPassage && hasVisibleContent(q.passageText))) {
              return null;
            }
            return (
              <div
                key="passage"
                className="mb-0.5 space-y-0.5"
                style={q.textAlign ? { textAlign: q.textAlign } : undefined}
              >
                {(q.passageText || '').split('\n').map((para, pIdx) => {
                  if (!hasVisibleContent(para)) {
                    return <div key={pIdx} style={{ height: `${qLineHeightPx}px` }} />;
                  }
                  const paraRtl = isRtlPaper || hasArabicText(para);
                  return (
                    <div
                      key={pIdx}
                      dir={paraRtl ? 'rtl' : 'ltr'}
                      style={
                        paraRtl
                          ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                          : undefined
                      }
                      className={`whitespace-break-spaces break-words ${paraRtl ? 'exam-arabic-paper' : ''}`}
                    >
                      <MixedMathText
                        text={para}
                        fontSize={qFontSize}
                        stripBold={false}
                      />
                    </div>
                  );
                })}
              </div>
            );
          }

          if (extraKind === 'intro') {
            if (isSelected && slice.showHeader) {
              if (!isExtraActive(q, 'intro')) return null;
              const introRtl =
                isRtlPaper || hasArabicText(q.passageInstruction || '');
              return (
                <div
                  key="intro"
                  dir={introRtl ? 'rtl' : 'ltr'}
                  style={{
                    ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                    ...(introRtl
                      ? {
                          fontFamily:
                            "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                        }
                      : {}),
                  }}
                  className={`${canvasBoxBase} mb-1 flex items-start justify-between gap-1 ${
                    introRtl ? 'exam-arabic-paper' : ''
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <RichMathFieldInput
                      ref={(el) => {
                        richFieldRefs.current[
                          getRichFieldKey(q.id, 'passageInstruction')
                        ] = el;
                      }}
                      canvasMode
                      multiline
                      rows={1}
                      dir={introRtl ? 'rtl' : 'ltr'}
                      value={q.passageInstruction || ''}
                      placeholder={
                        isRtlPaper ? 'أكتب الجملة التمهيدية هنا...' : 'Introductory line...'
                      }
                      onFocusField={() => {
                        lastFocusedRichKeyRef.current = getRichFieldKey(
                          q.id,
                          'passageInstruction'
                        );
                        clearBlankIfOtherField(q.id, 'passageInstruction');
                        setActiveFormatTarget({
                          scope: 'question',
                          qId: q.id,
                          field: 'passageInstruction',
                        });
                      }}
                      onTrackCursor={(s, end) =>
                        trackMathFieldOffset(q.id, 'passageInstruction', s, end)
                      }
                      onChange={(nextVal) =>
                        updateQuestion(
                          q.id,
                          { passageInstruction: nextVal },
                          `q_${q.id}_intro`
                        )
                      }
                      onEditEquation={(eqIdx, raw) =>
                        openEditMathChip(q, 'passageInstruction', eqIdx, raw)
                      }
                      {...makeBlankProps('passageInstruction')}
                      style={{
                        fontSize: `${qFontSize}px`,
                        lineHeight: `${qLineHeightPx}px`,
                        ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                      }}
                    />
                  </div>
                  {renderExtraControls()}
                </div>
              );
            }

            if (
              !(
                (slice.showIntro ?? slice.showPassage) &&
                hasVisibleContent(q.passageInstruction)
              )
            ) {
              return null;
            }
            const introRtl = isRtlPaper || hasArabicText(q.passageInstruction);
            return (
              <div
                key="intro"
                dir={introRtl ? 'rtl' : 'ltr'}
                style={{
                  ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                  ...(introRtl
                    ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                    : {}),
                }}
                className={`mb-0.5 whitespace-break-spaces break-words ${introRtl ? 'exam-arabic-paper' : ''}`}
              >
                <MixedMathText
                  text={q.passageInstruction}
                  fontSize={qFontSize}
                  stripBold={false}
                />
              </div>
            );
          }

          if (extraKind === 'wordBox') {
            if (isSelected && slice.showHeader) {
              if (!isExtraActive(q, 'wordBox')) return null;
              const boxVal =
                q.wordBoxText !== undefined
                  ? q.wordBoxText
                  : (q.wordBoxItems || []).join('   ,   ');
              const boxRtl = isRtlPaper || hasArabicText(boxVal);
              return (
                <div
                  key="wordBox"
                  dir={boxRtl ? 'rtl' : 'ltr'}
                  style={
                    boxRtl
                      ? {
                          fontFamily:
                            "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                        }
                      : undefined
                  }
                  className={`relative border border-black px-3 py-1 my-1 text-center flex items-center justify-between gap-1 group/tbox ring-1 ring-dashed ring-sky-400 ${
                    boxRtl ? 'exam-arabic-paper' : ''
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <RichMathFieldInput
                      ref={(el) => {
                        richFieldRefs.current[getRichFieldKey(q.id, 'wordBox')] =
                          el;
                      }}
                      canvasMode
                      multiline
                      rows={1}
                      dir={boxRtl ? 'rtl' : 'ltr'}
                      value={boxVal}
                      placeholder={
                        isRtlPaper
                          ? 'كلمات الصندوق (افصل بينها بمسافات أو فواصل)...'
                          : 'Word box items...'
                      }
                      onFocusField={() => {
                        lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'wordBox');
                        clearBlankIfOtherField(q.id, 'wordBox');
                        setActiveFormatTarget({
                          scope: 'question',
                          qId: q.id,
                          field: 'wordBox',
                        });
                      }}
                      onTrackCursor={(s, end) =>
                        trackMathFieldOffset(q.id, 'wordBox', s, end)
                      }
                      onChange={(nextVal) =>
                        updateQuestion(
                          q.id,
                          {
                            wordBoxText: nextVal,
                            wordBoxItems: nextVal
                              .split(/[,،]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          },
                          `q_${q.id}_wordbox`
                        )
                      }
                      onEditEquation={(eqIdx, raw) =>
                        openEditMathChip(q, 'wordBox', eqIdx, raw)
                      }
                      {...makeBlankProps('wordBox')}
                      className="text-center"
                      style={{
                        fontSize: `${qFontSize}px`,
                        lineHeight: `${qLineHeightPx}px`,
                      }}
                    />
                  </div>
                  {renderExtraControls()}
                </div>
              );
            }

            if (!(slice.showWordBox && hasWordBoxContent(q))) {
              return null;
            }
            const boxRtl = isRtlPaper || hasArabicText(getWordBoxDisplayText(q));
            return (
              <div
                key="wordBox"
                dir={boxRtl ? 'rtl' : 'ltr'}
                style={
                  boxRtl
                    ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                    : undefined
                }
                className={`border border-black px-3 py-1 my-1 text-center whitespace-break-spaces break-words ${
                  boxRtl ? 'exam-arabic-paper' : ''
                }`}
              >
                <MixedMathText
                  text={getWordBoxDisplayText(q)}
                  fontSize={qFontSize}
                  stripBold={false}
                />
              </div>
            );
          }

          if (extraKind === 'table') {
            if (isSelected && slice.showHeader && q.table) {
              const tbl = q.table;
              const numCols = tbl.headers?.length || tbl.rows[0]?.length || 2;
              return (
                <div
                  key="table"
                  className={`${canvasBoxBase} my-1.5`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    dir="rtl"
                    className="flex flex-wrap items-center justify-between gap-1 mb-1 pb-1 border-b border-sky-200/70 text-[10px] font-bold text-slate-600"
                  >
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(q.id, {
                            table: {
                              ...tbl,
                              rows: [
                                ...tbl.rows,
                                Array.from({ length: numCols }, () => ''),
                              ],
                            },
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 cursor-pointer"
                      >
                        + صف
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextHeaders = [
                            ...(tbl.headers ||
                              Array.from({ length: numCols }, (_, i) => `عمود ${i + 1}`)),
                            `عمود ${numCols + 1}`,
                          ];
                          const nextRows = tbl.rows.map((r) => [...r, '']);
                          updateQuestion(q.id, {
                            table: { ...tbl, headers: nextHeaders, rows: nextRows },
                          });
                        }}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 cursor-pointer"
                      >
                        + عمود
                      </button>
                      {numCols > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextHeaders = (tbl.headers || []).slice(0, -1);
                            const nextRows = tbl.rows.map((r) => r.slice(0, -1));
                            updateQuestion(q.id, {
                              table: { ...tbl, headers: nextHeaders, rows: nextRows },
                            });
                          }}
                          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        >
                          - عمود
                        </button>
                      )}
                      {tbl.rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            updateQuestion(q.id, {
                              table: { ...tbl, rows: tbl.rows.slice(0, -1) },
                            });
                          }}
                          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        >
                          - صف
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tbl.showHeaders !== false}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              table: { ...tbl, showHeaders: e.target.checked },
                            })
                          }
                          className="w-3 h-3 accent-blue-600"
                        />
                        <span>عناوين</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tbl.hasBorders !== false}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              table: { ...tbl, hasBorders: e.target.checked },
                            })
                          }
                          className="w-3 h-3 accent-blue-600"
                        />
                        <span>حدود</span>
                      </label>
                      {renderExtraControls()}
                    </div>
                  </div>

                  <table className="w-full border-collapse">
                    {tbl.showHeaders !== false && tbl.headers && (
                      <thead>
                        <tr className="bg-slate-50">
                          {tbl.headers.map((hdr, cIdx) => {
                            const hdrRtl = isRtlPaper || hasArabicText(hdr);
                            return (
                              <th
                                key={cIdx}
                                dir={hdrRtl ? 'rtl' : 'ltr'}
                                style={
                                  hdrRtl
                                    ? {
                                        fontFamily:
                                          "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                                      }
                                    : undefined
                                }
                                className={`px-2 py-1 font-bold text-start ${
                                  hdrRtl ? 'exam-arabic-paper ' : ''
                                }${
                                  tbl.hasBorders !== false
                                    ? 'border border-black'
                                    : 'border border-dashed border-sky-300'
                                }`}
                              >
                                <RichMathFieldInput
                                  ref={(el) => {
                                    richFieldRefs.current[
                                      getRichFieldKey(q.id, 'tableHeader', {
                                        colIdx: cIdx,
                                      })
                                    ] = el;
                                  }}
                                  canvasMode
                                  multiline
                                  rows={1}
                                  dir={hdrRtl ? 'rtl' : 'ltr'}
                                  value={hdr}
                                  placeholder={`عنوان ${cIdx + 1}`}
                                  onFocusField={() => {
                                    lastFocusedRichKeyRef.current = getRichFieldKey(
                                      q.id,
                                      'tableHeader',
                                      { colIdx: cIdx }
                                    );
                                    clearBlankIfOtherField(q.id, 'tableHeader', { colIdx: cIdx });
                                    lastTableCellTargetRef.current[q.id] = {
                                      field: 'tableHeader',
                                      colIdx: cIdx,
                                    };
                                    setActiveFormatTarget({
                                      scope: 'question',
                                      qId: q.id,
                                      field: 'table',
                                    });
                                  }}
                                  onTrackCursor={(s, end) =>
                                    trackMathFieldOffset(
                                      q.id,
                                      'tableHeader',
                                      s,
                                      end,
                                      { colIdx: cIdx }
                                    )
                                  }
                                  onChange={(nextVal) => {
                                    const nextHdrs = [...(tbl.headers || [])];
                                    nextHdrs[cIdx] = nextVal;
                                    updateQuestion(
                                      q.id,
                                      { table: { ...tbl, headers: nextHdrs } },
                                      `q_${q.id}_tbl_hdr_${cIdx}`
                                    );
                                  }}
                                  onEditEquation={(eqIdx, raw) =>
                                    openEditMathChip(
                                      q,
                                      'tableHeader',
                                      eqIdx,
                                      raw,
                                      { colIdx: cIdx }
                                    )
                                  }
                                  {...makeBlankProps('tableHeader', { colIdx: cIdx })}
                                  style={{
                                    fontSize: `${qFontSize}px`,
                                    lineHeight: `${qLineHeightPx}px`,
                                  }}
                                />
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {tbl.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => {
                            const cellRtl = isRtlPaper || hasArabicText(cell);
                            return (
                              <td
                                key={cIdx}
                                dir={cellRtl ? 'rtl' : 'ltr'}
                                style={
                                  cellRtl
                                    ? {
                                        fontFamily:
                                          "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                                      }
                                    : undefined
                                }
                                className={`px-2 py-1 align-top ${
                                  cellRtl ? 'exam-arabic-paper ' : ''
                                }${
                                  tbl.hasBorders !== false
                                    ? 'border border-black'
                                    : 'border border-dashed border-sky-300'
                                }`}
                              >
                                <RichMathFieldInput
                                  ref={(el) => {
                                    richFieldRefs.current[
                                      getRichFieldKey(q.id, 'tableCell', {
                                        rowIdx: rIdx,
                                        colIdx: cIdx,
                                      })
                                    ] = el;
                                  }}
                                  canvasMode
                                  multiline
                                  rows={1}
                                  dir={cellRtl ? 'rtl' : 'ltr'}
                                  value={cell}
                                  placeholder="..."
                                  onFocusField={() => {
                                    lastFocusedRichKeyRef.current = getRichFieldKey(
                                      q.id,
                                      'tableCell',
                                      { rowIdx: rIdx, colIdx: cIdx }
                                    );
                                    clearBlankIfOtherField(q.id, 'tableCell', { rowIdx: rIdx, colIdx: cIdx });
                                    lastTableCellTargetRef.current[q.id] = {
                                      field: 'tableCell',
                                      rowIdx: rIdx,
                                      colIdx: cIdx,
                                    };
                                    setActiveFormatTarget({
                                      scope: 'question',
                                      qId: q.id,
                                      field: 'table',
                                    });
                                  }}
                                  onTrackCursor={(s, end) =>
                                    trackMathFieldOffset(
                                      q.id,
                                      'tableCell',
                                      s,
                                      end,
                                      { rowIdx: rIdx, colIdx: cIdx }
                                    )
                                  }
                                  onChange={(nextVal) => {
                                    const nextRows = tbl.rows.map((r, ri) =>
                                      ri === rIdx
                                        ? r.map((cv, ci) =>
                                            ci === cIdx ? nextVal : cv
                                          )
                                        : r
                                    );
                                    updateQuestion(
                                      q.id,
                                      { table: { ...tbl, rows: nextRows } },
                                      `q_${q.id}_tbl_r${rIdx}_c${cIdx}`
                                    );
                                  }}
                                  onEditEquation={(eqIdx, raw) =>
                                    openEditMathChip(
                                      q,
                                      'tableCell',
                                      eqIdx,
                                      raw,
                                      { rowIdx: rIdx, colIdx: cIdx }
                                    )
                                  }
                                  {...makeBlankProps('tableCell', { rowIdx: rIdx, colIdx: cIdx })}
                                  style={{
                                    fontSize: `${qFontSize}px`,
                                    lineHeight: `${qLineHeightPx}px`,
                                  }}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }

            if (
              !(
                slice.tableSlice &&
                (slice.tableSlice.showHeaders || slice.tableSlice.rows.length > 0)
              )
            ) {
              return null;
            }
            return (
              <table key="table" className="w-full border-collapse my-1.5">
                {slice.tableSlice.showHeaders && (
                  <thead>
                    <tr className="bg-slate-50">
                      {slice.tableSlice.headers.map((hdr, cIdx) => {
                        const hdrRtl = isRtlPaper || hasArabicText(hdr);
                        return (
                          <th
                            key={cIdx}
                            dir={hdrRtl ? 'rtl' : 'ltr'}
                            style={
                              hdrRtl
                                ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                                : undefined
                            }
                            className={`px-2 py-1 font-bold text-start whitespace-break-spaces break-words ${
                              hdrRtl ? 'exam-arabic-paper ' : ''
                            }${
                              slice.tableSlice?.hasBorders !== false
                                ? 'border border-black'
                                : ''
                            }`}
                          >
                            <MixedMathText
                              text={hdr}
                              fontSize={qFontSize}
                              stripBold={false}
                            />
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {slice.tableSlice.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => {
                        const cellRtl = isRtlPaper || hasArabicText(cell);
                        return (
                          <td
                            key={cIdx}
                            dir={cellRtl ? 'rtl' : 'ltr'}
                            style={
                              cellRtl
                                ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                                : undefined
                            }
                            className={`px-2 py-1 align-top whitespace-break-spaces break-words ${
                              cellRtl ? 'exam-arabic-paper ' : ''
                            }${
                              slice.tableSlice?.hasBorders !== false
                                ? 'border border-black'
                                : ''
                            }`}
                          >
                            <MixedMathText
                              text={cell}
                              fontSize={qFontSize}
                              stripBold={false}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          }

          if (extraKind === 'blankSpace') {
            if (q.blankSpace?.placement === 'after_items') {
              return null;
            }
            return renderBlankSpaceSection();
          }

          return null;
        })}

        {/* Sub-items (1-col or 2-col grid) */}
        {isSelected ? (
          itemsToDisplayInSelected.length > 0 && (
            <div
              className={
                q.itemsColumns === 2
                  ? 'grid grid-cols-2 gap-x-4 gap-y-1 mt-1'
                  : 'space-y-1 mt-1'
              }
            >
              {itemsToDisplayInSelected.map((itemText, localIdx) => {
                const globalIdx = selectedSliceStartOrig + localIdx;
                const hasNumbering = Boolean(
                  q.numberingStyle && q.numberingStyle !== 'none'
                );
                const displayBody = hasNumbering
                  ? stripItemPrefix(itemText)
                  : itemText;
                const prefix = hasNumbering
                  ? formatItemPrefix(globalIdx, q.numberingStyle)
                  : '';
                const itemRtl = isRtlPaper || hasArabicText(displayBody);
                const rawItemMark = q.itemMarks?.[globalIdx];
                const hasItemMarkBox = typeof rawItemMark === 'string';
                const isArabicItemMark =
                  itemRtl || hasArabicText(hasItemMarkBox ? rawItemMark : '');
                const previewItemMark = hasItemMarkBox
                  ? formatExamMarkDisplay(rawItemMark, isArabicItemMark)
                  : '';

                return (
                  <div
                    key={globalIdx}
                    dir={itemRtl ? 'rtl' : 'ltr'}
                    style={{
                      ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                      ...(itemRtl
                        ? {
                            fontFamily:
                              "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif",
                          }
                        : {}),
                    }}
                    className={`${canvasBoxBase} flex items-start justify-between gap-1 ${
                      itemRtl ? 'exam-arabic-paper' : ''
                    }`}
                  >
                    {prefix && (
                      <span
                        className="shrink-0 select-none font-bold"
                        style={{
                          fontSize: `${qFontSize}px`,
                          lineHeight: `${qLineHeightPx}px`,
                        }}
                      >
                        {prefix}
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <RichMathFieldInput
                        ref={(el) => {
                          richFieldRefs.current[
                            getRichFieldKey(q.id, 'item', { itemIdx: globalIdx })
                          ] = el;
                        }}
                        canvasMode
                        multiline
                        rows={1}
                        dir={itemRtl ? 'rtl' : 'ltr'}
                        value={displayBody}
                        placeholder={
                          isRtlPaper
                            ? `أكتب النقطة #${globalIdx + 1}...`
                            : `Sub-item #${globalIdx + 1}...`
                        }
                        onFocusField={() => {
                          lastFocusedRichKeyRef.current = getRichFieldKey(q.id, 'item', {
                            itemIdx: globalIdx,
                          });
                          clearBlankIfOtherField(q.id, 'item', { itemIdx: globalIdx });
                          setFocusedItem({ qId: q.id, index: globalIdx });
                          setActiveFormatTarget({
                            scope: 'question',
                            qId: q.id,
                            field: 'item',
                            itemIdx: globalIdx,
                          });
                        }}
                        onTrackCursor={(s, end) =>
                          trackMathFieldOffset(q.id, 'item', s, end, {
                            itemIdx: globalIdx,
                          })
                        }
                        onChange={(nextVal) => {
                          const nextItems = [...q.items];
                          nextItems[globalIdx] = nextVal;
                          updateQuestion(
                            q.id,
                            { items: nextItems },
                            `q_${q.id}_item_${globalIdx}`
                          );
                        }}
                        onEditEquation={(eqIdx, raw) =>
                          openEditMathChip(q, 'item', eqIdx, raw, {
                            itemIdx: globalIdx,
                          })
                        }
                        {...makeBlankProps('item', { itemIdx: globalIdx })}
                        style={{
                          fontSize: `${qFontSize}px`,
                          lineHeight: `${qLineHeightPx}px`,
                          ...(q.textAlign ? { textAlign: q.textAlign } : {}),
                        }}
                      />
                    </div>
                    <div className="shrink-0 flex items-start gap-1">
                      {hasItemMarkBox ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`border border-dashed border-sky-400/90 bg-white/95 focus-within:border-blue-600 rounded px-1 py-0.5 shrink-0 ${
                            q.itemsColumns === 2
                              ? 'min-w-[48px] max-w-[80px]'
                              : 'min-w-[64px]'
                          }`}
                        >
                          <div className="flex items-center gap-0.5">
                            <div className="flex-1 min-w-0">
                              <VisualRichTextInput
                                ref={(el) => {
                                  visualFieldRefs.current[`q:${q.id}:itemMark:${globalIdx}`] =
                                    el;
                                }}
                                canvasMode
                                dir={isArabicItemMark ? 'rtl' : 'ltr'}
                                value={rawItemMark}
                                placeholder={isArabicItemMark ? 'الدرجة' : '2M'}
                                onFocusField={() => {
                                  lastFocusedRichKeyRef.current = null;
                                  clearBlankIfOtherField();
                                  setFocusedItem({ qId: q.id, index: globalIdx });
                                  setActiveFormatTarget({
                                    scope: 'question',
                                    qId: q.id,
                                    field: 'itemMark',
                                    itemIdx: globalIdx,
                                  });
                                }}
                                onChange={(nextVal) => {
                                  const nextMarks = Array.from(
                                    { length: Math.max(q.items.length, globalIdx + 1) },
                                    (_, mIdx) =>
                                      mIdx === globalIdx
                                        ? nextVal
                                        : q.itemMarks?.[mIdx] ?? null
                                  );
                                  updateQuestion(
                                    q.id,
                                    { itemMarks: nextMarks },
                                    `q_${q.id}_itemMark_${globalIdx}`
                                  );
                                }}
                                className="text-center font-bold"
                                style={{
                                  fontSize: `${qFontSize}px`,
                                  lineHeight: `${qLineHeightPx}px`,
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextMarks = Array.from(
                                  { length: Math.max(q.items.length, globalIdx + 1) },
                                  (_, mIdx) =>
                                    mIdx === globalIdx
                                      ? null
                                      : q.itemMarks?.[mIdx] ?? null
                                );
                                updateQuestion(q.id, { itemMarks: nextMarks });
                              }}
                              title="حذف درجة النقطة"
                              aria-label="حذف درجة النقطة"
                              className="shrink-0 w-4 h-4 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <X className="w-3 h-3 stroke-[2.75]" />
                            </button>
                          </div>
                          {previewItemMark && previewItemMark !== rawItemMark.trim() && (
                            <span
                              dir={isArabicItemMark ? 'rtl' : 'ltr'}
                              className="block text-[10px] font-bold text-sky-700 text-center leading-tight mt-0.5 select-none"
                            >
                              {previewItemMark}
                            </span>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextMarks = Array.from(
                              { length: Math.max(q.items.length, globalIdx + 1) },
                              (_, mIdx) =>
                                mIdx === globalIdx
                                  ? ''
                                  : q.itemMarks?.[mIdx] ?? null
                            );
                            updateQuestion(q.id, { itemMarks: nextMarks });
                            setFocusedItem({ qId: q.id, index: globalIdx });
                            setActiveFormatTarget({
                              scope: 'question',
                              qId: q.id,
                              field: 'itemMark',
                              itemIdx: globalIdx,
                            });
                            requestFieldFocus({
                              scope: 'question',
                              qId: q.id,
                              field: 'itemMark',
                              itemIdx: globalIdx,
                            });
                          }}
                          title="إضافة درجة لهذه النقطة"
                          aria-label="إضافة درجة لهذه النقطة"
                          className="shrink-0 w-5 h-5 rounded-full text-amber-600 hover:bg-amber-100 flex items-center justify-center cursor-pointer transition-colors mt-0.5"
                        >
                          <Award className="w-3.5 h-3.5 stroke-[2.25]" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextItems = q.items.filter(
                            (_, idx2) => idx2 !== globalIdx
                          );
                          const nextItemMarks = q.itemMarks
                            ? q.itemMarks.filter((_, idx2) => idx2 !== globalIdx)
                            : undefined;
                          updateQuestion(q.id, {
                            items: nextItems,
                            ...(nextItemMarks !== undefined
                              ? { itemMarks: nextItemMarks }
                              : {}),
                          });
                        }}
                        title="حذف النقطة"
                        aria-label="حذف النقطة"
                        className="shrink-0 w-5 h-5 rounded-full text-red-600 hover:bg-red-100 flex items-center justify-center cursor-pointer transition-colors mt-0.5"
                      >
                        <X className="w-3.5 h-3.5 stroke-[2.75]" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          itemsCleanPairs.length > 0 && (
            <div className="space-y-0.5">
              {q.itemsColumns === 2 ? (
                Array.from({ length: Math.ceil(itemsCleanPairs.length / 2) }).map((_, rowIdx) => {
                  const leftLocalIdx = rowIdx * 2;
                  const rightLocalIdx = rowIdx * 2 + 1;
                  const leftPair = itemsCleanPairs[leftLocalIdx];
                  const rightPair = itemsCleanPairs[rightLocalIdx];
                  const leftGlobal = slice.itemStartIndex + leftLocalIdx;
                  const rightGlobal = slice.itemStartIndex + rightLocalIdx;
                  const hasNumbering = Boolean(
                    q.numberingStyle && q.numberingStyle !== 'none'
                  );
                  const leftBody = hasNumbering
                    ? stripItemPrefix(leftPair.text)
                    : leftPair.text;
                  const rightBody = rightPair
                    ? hasNumbering
                      ? stripItemPrefix(rightPair.text)
                      : rightPair.text
                    : '';
                  const leftRtl = isRtlPaper || hasArabicText(leftBody || leftPair.mark);
                  const rightRtl = rightPair
                    ? isRtlPaper || hasArabicText(rightBody || rightPair.mark)
                    : isRtlPaper;
                  const leftMarkFormatted = leftPair.mark
                    ? formatExamMarkDisplay(
                        leftPair.mark,
                        leftRtl || hasArabicText(leftPair.mark)
                      )
                    : '';
                  const rightMarkFormatted =
                    rightPair && rightPair.mark
                      ? formatExamMarkDisplay(
                          rightPair.mark,
                          rightRtl || hasArabicText(rightPair.mark)
                        )
                      : '';

                  return (
                    <div key={rowIdx} className="grid grid-cols-2 gap-x-5">
                      <div
                        dir={leftRtl ? 'rtl' : 'ltr'}
                        style={
                          leftRtl
                            ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                            : undefined
                        }
                        className={`flex items-start justify-between gap-2 ${leftRtl ? 'exam-arabic-paper' : ''}`}
                      >
                        <div
                          style={q.textAlign ? { textAlign: q.textAlign } : undefined}
                          className="flex-1 min-w-0 whitespace-break-spaces break-words"
                        >
                          <MixedMathText
                            prefix={hasNumbering ? formatItemPrefix(leftGlobal, q.numberingStyle) : undefined}
                            text={leftBody}
                            fontSize={qFontSize}
                            stripBold={false}
                          />
                        </div>
                        {leftMarkFormatted && (
                          <span
                            dir={leftRtl || hasArabicText(leftMarkFormatted) ? 'rtl' : 'ltr'}
                            className="shrink-0 font-bold"
                          >
                            <MixedMathText
                              text={leftMarkFormatted}
                              fontSize={qFontSize}
                              stripBold={false}
                            />
                          </span>
                        )}
                      </div>
                      {rightPair !== undefined && (
                        <div
                          dir={rightRtl ? 'rtl' : 'ltr'}
                          style={
                            rightRtl
                              ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                              : undefined
                          }
                          className={`flex items-start justify-between gap-2 ${rightRtl ? 'exam-arabic-paper' : ''}`}
                        >
                          <div
                            style={q.textAlign ? { textAlign: q.textAlign } : undefined}
                            className="flex-1 min-w-0 whitespace-break-spaces break-words"
                          >
                            <MixedMathText
                              prefix={hasNumbering ? formatItemPrefix(rightGlobal, q.numberingStyle) : undefined}
                              text={rightBody}
                              fontSize={qFontSize}
                              stripBold={false}
                            />
                          </div>
                          {rightMarkFormatted && (
                            <span
                              dir={rightRtl || hasArabicText(rightMarkFormatted) ? 'rtl' : 'ltr'}
                              className="shrink-0 font-bold"
                            >
                              <MixedMathText
                                text={rightMarkFormatted}
                                fontSize={qFontSize}
                                stripBold={false}
                              />
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                itemsCleanPairs.map((pair, i) => {
                  const globalIdx = slice.itemStartIndex + i;
                  const hasNumbering = Boolean(
                    q.numberingStyle && q.numberingStyle !== 'none'
                  );
                  const displayBody = hasNumbering
                    ? stripItemPrefix(pair.text)
                    : pair.text;
                  const prefix = hasNumbering
                    ? formatItemPrefix(globalIdx, q.numberingStyle)
                    : '';
                  const itemRtl = isRtlPaper || hasArabicText(displayBody || pair.mark);
                  const itemMarkFormatted = pair.mark
                    ? formatExamMarkDisplay(
                        pair.mark,
                        itemRtl || hasArabicText(pair.mark)
                      )
                    : '';
                  return (
                    <div
                      key={globalIdx}
                      dir={itemRtl ? 'rtl' : 'ltr'}
                      style={
                        itemRtl
                          ? { fontFamily: "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif" }
                          : undefined
                      }
                      className={`flex items-start justify-between gap-3 ${itemRtl ? 'exam-arabic-paper' : ''}`}
                    >
                      <div
                        style={q.textAlign ? { textAlign: q.textAlign } : undefined}
                        className="flex-1 min-w-0 whitespace-break-spaces break-words"
                      >
                        <MixedMathText
                          prefix={prefix || undefined}
                          text={displayBody}
                          fontSize={qFontSize}
                          stripBold={false}
                        />
                      </div>
                      {itemMarkFormatted && (
                        <span
                          dir={itemRtl || hasArabicText(itemMarkFormatted) ? 'rtl' : 'ltr'}
                          className="shrink-0 font-bold"
                        >
                          <MixedMathText
                            text={itemMarkFormatted}
                            fontSize={qFontSize}
                            stripBold={false}
                          />
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )
        )}

        {/* Blank Space positioned below items (when moved down past items) */}
        {q.blankSpace?.placement === 'after_items' &&
          (isSelected ? slice.showHeader : slice.showBlankSpace) &&
          renderBlankSpaceSection()}
            </>
          );
        })()}

        {/* Horizontal Divider */}
        {slice.showDividerAfter && (
          <div className="border-b-[1.5px] border-black mt-2 mb-0.5" />
        )}
      </div>
    );
  };

  const filteredSavedPapers = useMemo(() => {
    const q = savedSearchQuery.trim().toLowerCase();
    const sorted = [...papers].sort((a, b) => {
      const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      return tb - ta;
    });
    if (!q) return sorted;
    return sorted.filter((p) => {
      const hay = [
        p.title,
        p.header.centerTop,
        p.header.leftTop,
        p.header.leftBottom,
        p.header.rightTop,
        p.header.centerBottom,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [papers, savedSearchQuery]);

  const formatSavedDate = (iso?: string) => {
    if (!iso) return 'غير محدد';
    try {
      const d = new Date(iso);
      return d.toLocaleString('ar-IQ', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="min-h-screen h-screen bg-[#E8EDF4] text-slate-900 font-['Scheherazade_New',serif] flex flex-col overflow-hidden"
      dir="rtl"
    >
      {/* Offline Banner inside Exam Writer */}
      {!isOnline && (
        <div className="bg-amber-600 text-white text-[11px] font-bold px-4 py-1.5 flex items-center justify-center gap-2 shrink-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            وضع عدم الاتصال بالإنترنت: التعديلات محفوظة تلقائياً على جهازك وستتم المزامنة مع حسابك فور عودة الاتصال
          </span>
        </div>
      )}

      {/* 1. COMPACT SINGLE-ROW ICON TAB BAR */}
      <header className="relative bg-[#0B132B] text-white border-b border-slate-800 px-2 sm:px-4 shrink-0 z-30 shadow-md">
        <div className="flex flex-nowrap items-stretch justify-between gap-1 sm:gap-2 h-[48px] sm:h-[52px]">
          {/* Navigation & Document Tabs */}
          <div className="flex flex-nowrap items-stretch gap-1 min-w-0">
            <button
              id="exit_exam_writer_btn"
              type="button"
              onClick={() => {
                if (workspaceView === 'preview') {
                  setWorkspaceView('hub');
                } else {
                  onExitLayer();
                }
              }}
              title={workspaceView === 'preview' ? 'العودة إلى الأسئلة السابقة' : 'العودة للسجل'}
              aria-label={workspaceView === 'preview' ? 'العودة إلى الأسئلة السابقة' : 'العودة للسجل'}
              className="flex items-center justify-center gap-1.5 px-2 sm:px-3 min-w-[38px] text-slate-200 hover:text-white hover:bg-slate-800/70 border-b-2 border-transparent transition-colors cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold">
                {workspaceView === 'preview' ? 'رجوع' : 'السجل'}
              </span>
            </button>

            {workspaceView !== 'hub' && (
              <button
                id="saved_exam_papers_btn"
                type="button"
                onClick={() => {
                  setWorkspaceView('hub');
                }}
                title={`الأسئلة السابقة (${papers.length})`}
                aria-label={`الأسئلة السابقة (${papers.length})`}
                className="flex items-center justify-center gap-1.5 px-2 sm:px-3 min-w-[38px] border-b-2 border-transparent text-slate-200 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              >
                <BookmarkCheck className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="hidden sm:inline text-xs font-bold">الأسئلة السابقة</span>
                <span className="text-[11px] font-black tabular-nums text-sky-300">
                  ({papers.length})
                </span>
              </button>
            )}

            {workspaceView === 'hub' && (
              <div className="flex items-center px-2 text-xs sm:text-sm font-black text-white whitespace-nowrap truncate">
                كتابة الأسئلة
              </div>
            )}

            {workspaceView === 'preview' && (
              <div className="flex items-center px-2 text-xs sm:text-sm font-bold text-slate-200 whitespace-nowrap truncate max-w-[200px] sm:max-w-[340px]">
                معاينة: {activePaper.title}
              </div>
            )}

            {workspaceView === 'workspace' && (
              <>
                <span className="my-2.5 w-px bg-slate-800 shrink-0" aria-hidden="true" />

                {/* Paper Selector Icon Tab */}
                <div
                  className="relative flex items-center justify-center gap-1 px-1.5 sm:px-2.5 min-w-[36px] text-slate-200 hover:text-white hover:bg-slate-800/70 border-b-2 border-transparent transition-colors shrink-0"
                  title={`النموذج الحالي: ${activePaper.title}`}
                >
                  <FileText className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="hidden md:inline text-xs font-bold max-w-[120px] lg:max-w-[165px] truncate">
                    {activePaper.title}
                  </span>
                  <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                  <select
                    value={activePaper.id}
                    onChange={(e) => {
                      handleSelectPaper(e.target.value);
                      setWorkspaceView('workspace');
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer bg-slate-900 text-white"
                    aria-label="اختيار نموذج الأسئلة"
                  >
                    {papers.map((p) => (
                      <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  id="exam_undo_btn"
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="تراجع عن آخر تعديل"
                  aria-label="تراجع عن آخر تعديل"
                  className={`flex items-center justify-center gap-1 px-1.5 sm:px-2.5 min-w-[34px] sm:min-w-[38px] border-b-2 border-transparent transition-colors shrink-0 whitespace-nowrap ${
                    undoStack.length > 0
                      ? 'text-amber-300 hover:bg-amber-500/15 cursor-pointer active:scale-95'
                      : 'text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-4 h-4 scale-x-[-1] shrink-0" />
                  <span className="hidden xl:inline text-xs font-bold">تراجع</span>
                </button>
              </>
            )}
          </div>

          {/* Right Header Actions */}
          <div className="flex flex-nowrap items-stretch gap-1 sm:gap-1.5 shrink-0">
            {workspaceView === 'hub' && (
              <>
                {!currentUser && onOpenAuthModal && (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="flex items-center justify-center gap-1.5 px-2.5 my-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-700 transition-colors cursor-pointer shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">تسجيل الدخول</span>
                  </button>
                )}
                {currentUser && onSyncNow && (
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={isSyncing || !isOnline}
                    className="flex items-center justify-center gap-1.5 px-2.5 my-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-700 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">مزامنة</span>
                  </button>
                )}
              </>
            )}

            {workspaceView === 'preview' && (
              <>
                <button
                  type="button"
                  onClick={() => setWorkspaceView('workspace')}
                  className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 my-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>التعديل</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExporting}
                  className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 my-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 disabled:opacity-60 shrink-0 whitespace-nowrap"
                >
                  {isExporting && exportingPaperId === activePaper.id ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isExporting ? 'جاري التصدير...' : 'تصدير PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportWord}
                  disabled={isExportingWord}
                  className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 my-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 disabled:opacity-60 shrink-0 whitespace-nowrap"
                >
                  {isExportingWord && exportingWordPaperId === activePaper.id ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isExportingWord ? 'جاري التصدير...' : 'تصدير Word'}</span>
                </button>
              </>
            )}

            {workspaceView === 'workspace' && (
              <>
                <button
                  id="save_exam_papers_btn"
                  type="button"
                  onClick={openSaveModal}
                  disabled={isSavingNow}
                  title="حفظ الأسئلة في الأسئلة السابقة ومزامنتها"
                  aria-label="حفظ الأسئلة"
                  className="flex items-center justify-center gap-1.5 px-2 sm:px-3 my-1.5 min-w-[36px] rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 disabled:opacity-70 shrink-0 whitespace-nowrap"
                >
                  {isSavingNow ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : justSaved ? (
                    <CheckCheck className="w-4 h-4 text-purple-100 shrink-0" />
                  ) : (
                    <Save className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {isSavingNow ? 'جاري الحفظ...' : justSaved ? 'تم الحفظ' : 'حفظ'}
                  </span>
                </button>

                <button
                  id="export_exam_pdf_btn"
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExporting}
                  title="تصدير PDF"
                  aria-label="تصدير PDF"
                  className="flex items-center justify-center gap-1.5 px-2 sm:px-3 my-1.5 min-w-[36px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 disabled:opacity-60 shrink-0 whitespace-nowrap"
                >
                  {isExporting && exportingPaperId === activePaper.id ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {isExporting ? 'جاري التصدير...' : 'PDF'}
                  </span>
                </button>

                <button
                  id="export_exam_word_btn"
                  type="button"
                  onClick={handleExportWord}
                  disabled={isExportingWord}
                  title="تصدير Word"
                  aria-label="تصدير Word"
                  className="flex items-center justify-center gap-1.5 px-2 sm:px-3 my-1.5 min-w-[36px] rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-black transition-all cursor-pointer active:scale-95 disabled:opacity-60 shrink-0 whitespace-nowrap"
                >
                  {isExportingWord && exportingWordPaperId === activePaper.id ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {isExportingWord ? 'جاري التصدير...' : 'تصدير Word'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {statusMessage && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2 max-w-[92vw]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Hidden shared file input for inserting floating images ("أمام النص") from device */}
      <input
        ref={imageUploadInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageFilesSelected}
        className="hidden"
      />

      {/* Save Choice Modal (Save as New Paper vs Update Current Paper) */}
      {isSaveModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsSaveModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-violet-700 via-purple-700 to-fuchsia-700 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookmarkCheck className="w-5 h-5 text-purple-100 shrink-0" />
                <div>
                  <h3 className="text-sm font-black">حفظ ورقة الأسئلة</h3>
                  <p className="text-[11px] text-purple-100">
                    المحفوظات الحالية: {papers.length} {papers.length === 1 ? 'ورقة' : 'أوراق'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSaveModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white transition-colors cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">
                  اسم ورقة الأسئلة في المحفوظات:
                </label>
                <input
                  type="text"
                  value={saveTitleDraft}
                  onChange={(e) => setSaveTitleDraft(e.target.value)}
                  placeholder="مثال: أسئلة نهاية السنة - الدور الأول"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 outline-none"
                  autoFocus
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  id="save_as_new_paper_btn"
                  type="button"
                  onClick={() => handleConfirmSavePaper('new')}
                  className="w-full flex items-center justify-between gap-3 bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-500 hover:via-purple-500 hover:to-fuchsia-500 text-white px-4 py-3 rounded-xl shadow-md transition-all cursor-pointer active:scale-[0.99]"
                >
                  <div className="text-right">
                    <div className="text-xs font-black">
                      حفظ كورقة جديدة في المحفوظات (+1)
                    </div>
                    <div className="text-[11px] text-purple-100 mt-0.5">
                      يحتفظ بالمحفوظات القديمة كما هي ويضيف هذه الورقة بشكل مستقل
                    </div>
                  </div>
                  <Plus className="w-5 h-5 shrink-0" />
                </button>

                <button
                  id="update_current_paper_btn"
                  type="button"
                  onClick={() => handleConfirmSavePaper('update')}
                  className="w-full flex items-center justify-between gap-3 bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-3 rounded-xl border border-slate-300 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <div className="text-right">
                    <div className="text-xs font-black">
                      تحديث الورقة المفتوحة حالياً فقط
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      يحفظ التعديلات على نفس الورقة دون زيادة العدد (دون حذف البقية)
                    </div>
                  </div>
                  <Check className="w-5 h-5 text-slate-600 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW A: INITIAL EXAM HUB (إنشاء أسئلة + الأسئلة السابقة) */}
      {workspaceView === 'hub' && (
        <main className="flex-1 overflow-y-auto bg-[#E8EDF4] p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Primary Action Card: Create Questions (إنشاء أسئلة) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-lg sm:text-xl font-black text-slate-900">
                    كتابة الأسئلة الامتحانية
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    أنشئ ورقة أسئلة جديدة أو اختر أي ورقة من الأسئلة السابقة لمتابعة العمل عليها
                  </p>
                </div>

                <button
                  id="create_questions_hub_btn"
                  type="button"
                  onClick={() => setIsCreateChoicesOpen((v) => !v)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black shadow-sm transition-all cursor-pointer active:scale-[0.99] min-h-[44px]"
                >
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                  <span>إنشاء أسئلة</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      isCreateChoicesOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {isCreateChoicesOpen && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                  <button
                    id="create_arabic_exam_btn"
                    type="button"
                    onClick={() => handleCreatePaper('arabic_blank')}
                    className="flex items-center justify-between gap-3 p-4 rounded-xl bg-emerald-50/80 hover:bg-emerald-100/80 border border-emerald-200 text-right transition-colors cursor-pointer min-h-[56px]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <AlignRight className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-black text-slate-900">
                          أسئلة بنموذج عربي
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          تنسيق من اليمين إلى اليسار لجميع المواد العربية والعلمية
                        </div>
                      </div>
                    </div>
                  </button>

                  <button
                    id="create_english_exam_btn"
                    type="button"
                    onClick={() => handleCreatePaper('english_blank')}
                    className="flex items-center justify-between gap-3 p-4 rounded-xl bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200 text-right transition-colors cursor-pointer min-h-[56px]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <AlignLeft className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-black text-slate-900">
                          أسئلة بنموذج إنكليزي
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          صفحة فارغة تحتوي على رأس وتذييل الصفحة بتنسيق من اليسار إلى اليمين
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </section>

            {/* Previous Questions Section (الأسئلة السابقة) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900">
                    الأسئلة السابقة ({papers.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    تُحفظ هنا جميع الأسئلة التي تم العمل عليها تلقائياً فور كتابتها أو حفظها
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={savedSearchQuery}
                    onChange={(e) => setSavedSearchQuery(e.target.value)}
                    placeholder="ابحث في الأسئلة السابقة..."
                    className="w-full bg-white border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 outline-none"
                  />
                </div>
              </div>

              {filteredSavedPapers.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
                  <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">
                    لا توجد أسئلة مطابقة لبحثك
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredSavedPapers.map((paper) => {
                    const isArabic = paper.direction === 'rtl';
                    const isExpanded = selectedHubPaperId === paper.id;
                    const isRenaming = renamingPaperId === paper.id;
                    const isConfirmingDel = confirmDeletePaperId === paper.id;

                    return (
                      <div
                        key={paper.id}
                        className={`bg-white rounded-2xl border transition-all shadow-xs ${
                          isExpanded
                            ? 'border-blue-500 ring-2 ring-blue-500/15'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {/* Clickable Paper Summary Header */}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (isRenaming) return;
                            setConfirmDeletePaperId(null);
                            setSelectedHubPaperId((cur) =>
                              cur === paper.id ? null : paper.id
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (isRenaming) return;
                              setSelectedHubPaperId((cur) =>
                                cur === paper.id ? null : paper.id
                              );
                            }
                          }}
                          className="p-4 cursor-pointer select-none space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                                {paper.title}
                              </h3>
                              <p
                                className="text-xs font-bold text-slate-600 mt-0.5 truncate"
                                dir={isArabic ? 'rtl' : 'ltr'}
                              >
                                {stripRichMarkup(paper.header.centerTop || '') || 'بدون عنوان مادة'}
                              </p>
                            </div>
                            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg shrink-0">
                              {isArabic ? 'نموذج عربي' : 'نموذج إنكليزي'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                            <span className="flex items-center gap-1 font-bold">
                              <Clock className="w-3.5 h-3.5" />
                              {paper.questions.length} سؤال • {formatSavedDate(paper.updatedAt)}
                            </span>
                            <span className="text-blue-600 font-bold">
                              {isExpanded ? 'إخفاء الخيارات' : 'اضغط للخيارات'}
                            </span>
                          </div>
                        </div>

                        {/* Revealed Options on Click */}
                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3">
                            {isRenaming ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      handleConfirmRenamePaper(paper.id);
                                    } else if (e.key === 'Escape') {
                                      setRenamingPaperId(null);
                                      setRenameDraft('');
                                    }
                                  }}
                                  placeholder="اكتب الاسم الجديد للملف..."
                                  className="flex-1 min-w-[160px] bg-slate-50 border border-blue-400 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleConfirmRenamePaper(paper.id)}
                                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  حفظ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingPaperId(null);
                                    setRenameDraft('');
                                  }}
                                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : isConfirmingDel ? (
                              <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                                <span className="text-xs font-bold text-rose-800">
                                  هل تريد حذف هذا الملف نهائياً؟
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePaperById(paper.id)}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                                  >
                                    نعم، حذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePaperId(null)}
                                    className="px-3 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectPaper(paper.id);
                                    setWorkspaceView('workspace');
                                  }}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer min-h-[38px]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>التعديل</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectPaper(paper.id);
                                    setPreviewZoom('fit');
                                    setWorkspaceView('preview');
                                  }}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200 transition-colors cursor-pointer min-h-[38px]"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>معاينة</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleExportSpecificPdf(paper)}
                                  disabled={isExporting && exportingPaperId === paper.id}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 min-h-[38px]"
                                >
                                  {isExporting && exportingPaperId === paper.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                  <span>تصدير PDF</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleExportSpecificWord(paper)}
                                  disabled={isExportingWord && exportingWordPaperId === paper.id}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 min-h-[38px]"
                                >
                                  {isExportingWord && exportingWordPaperId === paper.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <FileText className="w-3.5 h-3.5" />
                                  )}
                                  <span>تصدير Word</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDuplicatePaperById(paper)}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition-colors cursor-pointer min-h-[38px]"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>عمل نسخة</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenameDraft(paper.title);
                                    setRenamingPaperId(paper.id);
                                  }}
                                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition-colors cursor-pointer min-h-[38px]"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>إعادة تسمية الملف</span>
                                </button>

                                {papers.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePaperId(paper.id)}
                                    className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer mr-auto min-h-[38px]"
                                    title="حذف الملف"
                                    aria-label="حذف الملف"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </main>
      )}

      {/* VIEW B & C: DIRECT WORD-LIKE A4 EDITOR WORKSPACE OR READ-ONLY PREVIEW */}
      {(workspaceView === 'workspace' || workspaceView === 'preview') && (
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {workspaceView === 'workspace' && renderTopUnifiedRibbon()}

        <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#E8EDF4]">
          {/* Preview / Editor Sub-Header Bar */}
          <div className="bg-[#F1F5F9] border-b border-slate-200 px-2 sm:px-3 py-1.5 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0">
            <div className="flex flex-nowrap items-center gap-2 shrink-0">
              {workspaceView === 'workspace' && (
                <FloatingQuestionOrb
                  hasSelectedQuestion={Boolean(selectedQuestionObj)}
                  onSelectOption={handleFloatingInsertOption}
                  activePageNumber={safeWorkingPageIdx + 1}
                  totalPages={previewPages.length}
                />
              )}

              <div className="flex flex-nowrap items-center gap-1.5 text-[11px] text-slate-600 font-bold whitespace-nowrap">
                <span className="hidden sm:inline text-slate-800">
                  {workspaceView === 'preview' ? 'معاينة ورقة الأسئلة' : 'ورقة الأسئلة'}
                </span>
                <span className="hidden sm:inline">•</span>
                <span>{previewPages.length} صفحة</span>
                {workspaceView === 'workspace' && (
                  <>
                    <span className="hidden lg:inline">•</span>
                    <span className="hidden lg:inline text-slate-500 font-medium">
                      انقر على أي سؤال أو الترويسة أو الذيل للتعديل المباشر
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
              {workspaceView === 'workspace' && (
                <>
                  {/* Active Working Page Selector Button */}
                  <button
                    ref={pagePickerBtnRef}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePagePickerPopover(e.currentTarget);
                    }}
                    title="تحديد الصفحة المراد العمل عليها حالياً"
                    aria-label="تحديد الصفحة المراد العمل عليها"
                    aria-expanded={Boolean(pagePickerPos)}
                    className={`h-7 px-2 rounded-lg border flex items-center gap-1 text-[11px] font-bold whitespace-nowrap shadow-2xs transition-colors cursor-pointer shrink-0 ${
                      pagePickerPos
                        ? 'bg-blue-600 text-white border-blue-600'
                        : previewPages.length > 1
                        ? 'bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>صفحة {safeWorkingPageIdx + 1}</span>
                    {previewPages.length > 1 && (
                      <span className="opacity-70 text-[10px]">
                        / {previewPages.length}
                      </span>
                    )}
                    <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
                  </button>

                  {/* Language Toggle (عربي / انكليزي) */}
                  <div className="flex flex-nowrap items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-2xs shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePaper((prev) => ({
                          ...prev,
                          direction: 'rtl' as ExamDirection,
                          subjectType: 'general',
                        }))
                      }
                      className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        activePaper.direction === 'rtl'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      عربي
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePaper((prev) => ({
                          ...prev,
                          direction: 'ltr' as ExamDirection,
                          subjectType: 'english',
                        }))
                      }
                      className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        activePaper.direction === 'ltr'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      انكليزي
                    </button>
                  </div>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleFloatingInsertOption('blankSpace')}
                    className="h-7 min-w-[34px] px-2 flex items-center justify-center rounded-lg bg-white hover:bg-sky-50 text-slate-800 hover:text-sky-700 border border-slate-200 hover:border-sky-300 shadow-2xs transition-colors cursor-pointer shrink-0"
                    title="إضافة فراغ للكتابة"
                    aria-label="فراغ للكتابة"
                  >
                    <span className="flex items-center gap-[2px]" aria-hidden="true">
                      <span className="w-[6px] h-[2px] rounded-full bg-current" />
                      <span className="w-[6px] h-[2px] rounded-full bg-current" />
                      <span className="w-[6px] h-[2px] rounded-full bg-current" />
                    </span>
                  </button>

                  {activePaper.header.hidden && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePaper((prev) => ({
                          ...prev,
                          header: { ...prev.header, hidden: false },
                        }))
                      }
                      className="h-7 px-2 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      + رأس الصفحة
                    </button>
                  )}

                  {activePaper.footer.hidden && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePaper((prev) => ({
                          ...prev,
                          footer: { ...prev.footer, hidden: false },
                        }))
                      }
                      className="h-7 px-2 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      + ذيل الصفحة
                    </button>
                  )}
                </>
              )}

              <div className="flex flex-nowrap items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewZoom('fit')}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    previewZoom === 'fit'
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ملاءمة
                </button>
                <button
                  type="button"
                  onClick={() => handleZoomStep(0.15)}
                  title="تكبير ورقة الأسئلة"
                  aria-label="تكبير الورقة"
                  className="p-1 rounded-md text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleZoomStep(-0.15)}
                  title="تصغير وإبعاد ورقة الأسئلة"
                  aria-label="تصغير الورقة"
                  className="p-1 rounded-md text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Unclipped Popover for Working Page Selection */}
          {workspaceView === 'workspace' && pagePickerPos && (
            <>
              <div
                className="fixed inset-0 z-40"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPagePickerPos(null)}
              />
              <div
                dir="rtl"
                style={{
                  top: `${pagePickerPos.top}px`,
                  left: `${pagePickerPos.left}px`,
                  width: `${pagePickerPos.width}px`,
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => e.stopPropagation()}
                className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-2 space-y-1.5"
              >
                <div className="text-[11px] font-black text-slate-700 px-1.5 pb-1 border-b border-slate-100">
                  تحديد الصفحة المراد العمل عليها:
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1">
                  {previewPages.map((pg, pIdx) => {
                    const isActivePg = pIdx === safeWorkingPageIdx;
                    const nonEmptyCount = Array.from(
                      new Set(
                        pg.slices
                          .map((s) => s.block)
                          .filter((b) => !isQuestionBlockEmpty(b))
                          .map((b) => b.id)
                      )
                    ).length;
                    return (
                      <div key={pIdx} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => selectWorkingPage(pIdx)}
                          className={`flex-1 min-w-0 px-2.5 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isActivePg
                              ? 'bg-blue-600 text-white shadow-2xs'
                              : 'bg-slate-50 text-slate-800 hover:bg-blue-50 hover:text-blue-800'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Layers className="w-3.5 h-3.5 shrink-0" />
                            <span>الصفحة {pIdx + 1}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className={isActivePg ? 'text-blue-100' : 'text-slate-500'}>
                              {nonEmptyCount > 0 ? `${nonEmptyCount} سؤال` : 'فارغة'}
                            </span>
                            {isActivePg && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDeletePage(pIdx);
                          }}
                          title={`حذف الصفحة ${pIdx + 1} مع محتوياتها`}
                          aria-label={`حذف الصفحة ${pIdx + 1}`}
                          className={`p-2 rounded-lg border transition-colors shrink-0 ${
                            previewPages.length > 1
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200 cursor-pointer'
                              : 'bg-rose-50/50 text-rose-300 border-rose-100 cursor-not-allowed'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleAddPage}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>إضافة صفحة جديدة</span>
                </button>
              </div>
            </>
          )}

          {/* Delete Page Confirmation Modal */}
          {workspaceView === 'workspace' && confirmDeletePageIdx !== null && (
            <div
              dir="rtl"
              onClick={() => setConfirmDeletePageIdx(null)}
              className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-black text-slate-900">
                      تأكيد حذف الصفحة {confirmDeletePageIdx + 1}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      هل أنت متأكد من حذف الصفحة {confirmDeletePageIdx + 1} مع جميع الأسئلة والمحتويات الموجودة فيها؟
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePageIdx(null)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmDeletePage(confirmDeletePageIdx)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer transition-colors shadow-2xs"
                  >
                    نعم، حذف الصفحة
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Quick Floating Image Bar above Preview when an image is selected */}
          {workspaceView === 'workspace' && selectedFloatingImgId && (() => {
            const activeFloat = (activePaper.floatingImages || []).find(
              (im) => im.id === selectedFloatingImgId
            );
            if (!activeFloat) return null;

            return (
              <div className="bg-emerald-950 text-white px-3 sm:px-4 py-2 border-b border-emerald-800 flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
                <div className="flex items-center gap-2 font-bold">
                  <Move className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>وضع أمام النص: اسحب الصورة في الصفحة أو عدّل حجمها</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 font-bold">
                    <span>الحجم:</span>
                    <input
                      type="range"
                      min={56}
                      max={680}
                      step={4}
                      value={Math.min(680, Math.max(56, Math.round(activeFloat.width)))}
                      onChange={(e) =>
                        updateFloatingImage(
                          activeFloat.id,
                          { width: Number(e.target.value) },
                          `fimg_bar_w_${activeFloat.id}`
                        )
                      }
                      className="w-24 sm:w-28 accent-emerald-400"
                    />
                  </label>

                  <input
                    type="text"
                    dir={isRtlPaper ? 'rtl' : 'ltr'}
                    value={activeFloat.caption || ''}
                    onChange={(e) =>
                      updateFloatingImage(
                        activeFloat.id,
                        { caption: e.target.value },
                        `fimg_cap_${activeFloat.id}`
                      )
                    }
                    placeholder="تسمية أسفل الصورة..."
                    className="w-32 sm:w-40 bg-emerald-900 border border-emerald-700 rounded-md px-2 py-1 text-[11px] font-medium text-white placeholder:text-emerald-300/60"
                  />

                  <button
                    type="button"
                    onClick={() => centerFloatingImageHorizontally(activeFloat)}
                    className="px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    توسيط أمام النص
                  </button>

                  {previewPages.length > 1 && (
                    <select
                      value={Math.min(
                        previewPages.length - 1,
                        Math.max(0, activeFloat.pageIndex || 0)
                      )}
                      onChange={(e) =>
                        updateFloatingImage(activeFloat.id, {
                          pageIndex: Number(e.target.value),
                        })
                      }
                      className="bg-emerald-900 border border-emerald-700 rounded-md px-2 py-1 font-bold text-white"
                    >
                      {previewPages.map((_, pIdx) => (
                        <option key={pIdx} value={pIdx}>
                          صفحة {pIdx + 1}
                        </option>
                      ))}
                    </select>
                  )}

                  <label className="flex items-center gap-1 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeFloat.hasBorder)}
                      onChange={(e) =>
                        updateFloatingImage(activeFloat.id, {
                          hasBorder: e.target.checked,
                        })
                      }
                      className="w-3.5 h-3.5 accent-emerald-400"
                    />
                    <span>إطار</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => removeFloatingImage(activeFloat.id)}
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>حذف</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedFloatingImgId(null)}
                    className="p-1 rounded-md hover:bg-emerald-800 text-emerald-200 cursor-pointer"
                    title="إلغاء تحديد الصورة"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Scrollable Multi-Page A4 Canvas Desk */}
          <div
            ref={previewContainerRef}
            onClick={() => {
              if (workspaceView !== 'workspace') return;
              setSelectedFloatingImgId(null);
              selectWorkspacePart('');
            }}
            className="flex-1 overflow-auto p-4 sm:p-6 space-y-6"
          >
            {(() => {
              const lastSliceKeyByQId: Record<string, string> = {};
              previewPages.forEach((pg, pIdx) => {
                pg.slices.forEach((sl, sIdx) => {
                  lastSliceKeyByQId[sl.block.id] = `${pIdx}_${sIdx}`;
                });
              });

              return previewPages.map((pageObj, pageIdx) => {
                const scaledW = Math.round(EXAM_PAGE_W * effectiveScale);
                const scaledMinH = Math.round(EXAM_PAGE_H * effectiveScale);

                const pageFloatingImages = (activePaper.floatingImages || []).filter((im) => {
                  const effectivePage =
                    dragPreview && dragPreview.imgId === im.id
                      ? dragPreview.pageIndex
                      : Math.min(previewPages.length - 1, Math.max(0, im.pageIndex || 0));
                  return effectivePage === pageIdx;
                });

                const isPreviewOnly = workspaceView === 'preview';
                const isHeaderSelected = !isPreviewOnly && selectedPart === 'header';
                const isFooterSelected = !isPreviewOnly && selectedPart === 'footer';
                const canvasHeaderBoxClass =
                  'border border-dashed border-sky-400/90 bg-sky-50/20 focus-within:border-blue-600 focus-within:bg-white/95 rounded px-1.5 py-0.5 mb-0.5';

                return (
                  <div
                    key={pageIdx}
                    className="mx-auto"
                    style={{ width: `${scaledW}px` }}
                  >
                    {workspaceView === 'workspace' && previewPages.length > 1 && (
                      <div
                        dir="rtl"
                        className="flex items-center justify-between mb-1.5 px-0.5"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            selectWorkingPage(pageIdx);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                            pageIdx === safeWorkingPageIdx
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                          }`}
                        >
                          <Layers className="w-3 h-3" />
                          <span>صفحة {pageIdx + 1}</span>
                          {pageIdx === safeWorkingPageIdx && (
                            <span className="text-[10px] opacity-90">
                              • قيد العمل
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                    <div
                      dir="ltr"
                      style={{
                        width: `${scaledW}px`,
                        minHeight: `${scaledMinH}px`,
                      }}
                      className="relative"
                    >
                      <div
                        ref={(el) => {
                          pageContainerRefs.current[pageIdx] = el;
                        }}
                        onClick={(e) => {
                          if (isPreviewOnly) return;
                          e.stopPropagation();
                          setActiveWorkingPageIdx(pageIdx);
                          setSelectedFloatingImgId(null);
                          selectWorkspacePart('');
                        }}
                        dir={activePaper.direction}
                        style={{
                          width: `${EXAM_PAGE_W}px`,
                          minHeight: `${EXAM_PAGE_H}px`,
                          paddingTop: `${EXAM_MARGIN_TOP}px`,
                          paddingBottom: `${EXAM_MARGIN_BOTTOM}px`,
                          paddingLeft: `${EXAM_MARGIN_X}px`,
                          paddingRight: `${EXAM_MARGIN_X}px`,
                          transform: `scale(${effectiveScale})`,
                          transformOrigin: 'top left',
                          fontFamily: isRtlPaper
                            ? "'ExamArabic', 'Scheherazade New', 'Cairo', 'Alexandria', sans-serif"
                            : "'Times New Roman', Times, Georgia, 'ExamArabic', 'Scheherazade New', serif",
                        }}
                        className={`bg-white text-black shadow-lg border flex flex-col justify-between relative ${
                          workspaceView === 'workspace' &&
                          previewPages.length > 1 &&
                          pageIdx === safeWorkingPageIdx
                            ? 'border-blue-400 ring-2 ring-blue-500/40'
                            : 'border-slate-300'
                        } ${isRtlPaper ? 'exam-arabic-paper' : ''}`}
                      >
                      {/* Page Frame Border Overlay */}
                      {activePaper.pageBorder && activePaper.pageBorder !== 'none' && (() => {
                        const bStyle = activePaper.pageBorder;
                        if (bStyle === 'single') {
                          return (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute z-10"
                              style={{ inset: '9px', border: '1.6px solid #0F172A' }}
                            />
                          );
                        }
                        if (bStyle === 'double') {
                          return (
                            <>
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute z-10"
                                style={{ inset: '9px', border: '1.3px solid #0F172A' }}
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute z-10"
                                style={{ inset: '13.5px', border: '1.3px solid #0F172A' }}
                              />
                            </>
                          );
                        }
                        if (bStyle === 'dotted') {
                          return (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute z-10"
                              style={{ inset: '10px', border: '2px dotted #0F172A' }}
                            />
                          );
                        }
                        if (bStyle === 'thick_thin') {
                          return (
                            <>
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute z-10"
                                style={{ inset: '9px', border: '3.2px solid #0F172A' }}
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute z-10"
                                style={{ inset: '14px', border: '1px solid #0F172A' }}
                              />
                            </>
                          );
                        }
                        if (bStyle === 'dashed') {
                          return (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute z-10"
                              style={{ inset: '10px', border: '1.6px dashed #0F172A' }}
                            />
                          );
                        }
                        return null;
                      })()}

                      <div>
                        {/* Page 1 Header (Direct Inline Editing when selected) */}
                        {pageObj.includeHeader && (
                          <div
                            dir="ltr"
                            onClick={(e) => {
                              if (isPreviewOnly) return;
                              e.stopPropagation();
                              setActiveWorkingPageIdx(pageIdx);
                              setSelectedFloatingImgId(null);
                              if (!isHeaderSelected) {
                                selectWorkspacePart('header');
                                setActiveFormatTarget({ scope: 'header', field: 'centerTop' });
                              }
                            }}
                            className={`relative pb-1.5 border-b-[1.8px] border-black font-bold transition-all rounded px-1 ${
                              isPreviewOnly
                                ? ''
                                : isHeaderSelected
                                ? 'outline-2 outline-dashed outline-blue-500 bg-blue-50/15 pt-7'
                                : 'cursor-pointer hover:bg-slate-50'
                            }`}
                            style={{
                              fontSize: `${headerFontSize}px`,
                              lineHeight: `${Math.round(headerFontSize * headerLineHeight)}px`,
                            }}
                          >
                            {isHeaderSelected && (
                              <div
                                dir="rtl"
                                onClick={(e) => e.stopPropagation()}
                                className="absolute top-1 right-1 left-1 flex flex-wrap items-center justify-between gap-1.5 z-10 text-[10px] font-sans"
                              >
                                <div className="flex flex-wrap items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={handleAutofillHeaderFromGradebook}
                                    className="px-2 py-0.5 rounded bg-blue-600 text-white font-bold hover:bg-blue-500 cursor-pointer"
                                  >
                                    جلب من السجل
                                  </button>
                                  {(isRtlPaper
                                    ? ['الدور الأول', 'الدور الثاني']
                                    : ['First attempt', 'Second attempt']
                                  ).map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        updateActivePaper((prev) => ({
                                          ...prev,
                                          header: { ...prev.header, leftBottom: preset },
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 font-bold cursor-pointer"
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateActivePaper((prev) => ({
                                        ...prev,
                                        header: { ...prev.header, hidden: true },
                                      }));
                                      selectWorkspacePart('');
                                      showToast('تم حذف رأس الصفحة');
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold hover:bg-rose-500 cursor-pointer"
                                  >
                                    حذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => selectWorkspacePart('')}
                                    className="px-2 py-0.5 rounded bg-slate-800 text-white font-bold hover:bg-slate-700 cursor-pointer"
                                  >
                                    تم
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-3 gap-4">
                              <div dir={isRtlPaper ? 'rtl' : 'ltr'}>
                                {isHeaderSelected ? (
                                  <>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:leftTop'] = el;
                                        }}
                                        canvasMode
                                        dir={isRtlPaper ? 'rtl' : 'ltr'}
                                        value={activePaper.header.leftTop}
                                        placeholder="الصف / المرحلة"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'leftTop' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, leftTop: nextVal },
                                            }),
                                            'header_leftTop'
                                          )
                                        }
                                        style={{
                                          textAlign: activePaper.header.fieldAlignments?.leftTop || 'left',
                                        }}
                                      />
                                    </div>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:leftBottom'] = el;
                                        }}
                                        canvasMode
                                        dir={isRtlPaper ? 'rtl' : 'ltr'}
                                        value={activePaper.header.leftBottom}
                                        placeholder="الدور"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'leftBottom' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, leftBottom: nextVal },
                                            }),
                                            'header_leftBottom'
                                          )
                                        }
                                        style={{
                                          textAlign: activePaper.header.fieldAlignments?.leftBottom || 'left',
                                        }}
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign: activePaper.header.fieldAlignments?.leftTop || 'left',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.leftTop}
                                        fontSize={headerFontSize}
                                        stripBold={false}
                                      />
                                    </div>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign: activePaper.header.fieldAlignments?.leftBottom || 'left',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.leftBottom}
                                        fontSize={headerFontSize}
                                        stripBold={false}
                                      />
                                    </div>
                                  </>
                                )}
                              </div>

                              <div dir={isRtlPaper ? 'rtl' : 'ltr'}>
                                {isHeaderSelected ? (
                                  <>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:centerTop'] = el;
                                        }}
                                        canvasMode
                                        dir={isRtlPaper ? 'rtl' : 'ltr'}
                                        value={activePaper.header.centerTop}
                                        placeholder="اسم الامتحان / المادة"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'centerTop' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, centerTop: nextVal },
                                            }),
                                            'header_centerTop'
                                          )
                                        }
                                        style={{
                                          fontSize: `${headerFontSize + 0.5}px`,
                                          textAlign: activePaper.header.fieldAlignments?.centerTop || 'center',
                                        }}
                                      />
                                    </div>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:centerBottom'] = el;
                                        }}
                                        canvasMode
                                        dir="ltr"
                                        value={activePaper.header.centerBottom}
                                        placeholder="السنة الدراسية"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'centerBottom' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, centerBottom: nextVal },
                                            }),
                                            'header_centerBottom'
                                          )
                                        }
                                        style={{
                                          textAlign: activePaper.header.fieldAlignments?.centerBottom || 'center',
                                        }}
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign:
                                          activePaper.header.fieldAlignments?.centerTop || 'center',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.centerTop}
                                        fontSize={headerFontSize + 0.5}
                                        stripBold={false}
                                      />
                                    </div>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign:
                                          activePaper.header.fieldAlignments?.centerBottom || 'center',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.centerBottom}
                                        fontSize={headerFontSize}
                                        stripBold={false}
                                      />
                                    </div>
                                  </>
                                )}
                              </div>

                              <div dir={isRtlPaper ? 'rtl' : 'ltr'}>
                                {isHeaderSelected ? (
                                  <>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:rightTop'] = el;
                                        }}
                                        canvasMode
                                        dir={isRtlPaper ? 'rtl' : 'ltr'}
                                        value={activePaper.header.rightTop}
                                        placeholder="اسم المدرسة"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'rightTop' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, rightTop: nextVal },
                                            }),
                                            'header_rightTop'
                                          )
                                        }
                                        style={{
                                          textAlign: activePaper.header.fieldAlignments?.rightTop || 'right',
                                        }}
                                      />
                                    </div>
                                    <div className={canvasHeaderBoxClass}>
                                      <VisualRichTextInput
                                        ref={(el) => {
                                          visualFieldRefs.current['header:rightBottom'] = el;
                                        }}
                                        canvasMode
                                        dir={isRtlPaper ? 'rtl' : 'ltr'}
                                        value={activePaper.header.rightBottom}
                                        placeholder="الوقت"
                                        onFocusField={() =>
                                          setActiveFormatTarget({ scope: 'header', field: 'rightBottom' })
                                        }
                                        onChange={(nextVal) =>
                                          updateActivePaper(
                                            (prev) => ({
                                              ...prev,
                                              header: { ...prev.header, rightBottom: nextVal },
                                            }),
                                            'header_rightBottom'
                                          )
                                        }
                                        style={{
                                          textAlign: activePaper.header.fieldAlignments?.rightBottom || 'right',
                                        }}
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign: activePaper.header.fieldAlignments?.rightTop || 'right',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.rightTop}
                                        fontSize={headerFontSize}
                                        stripBold={false}
                                      />
                                    </div>
                                    <div
                                      className="whitespace-break-spaces break-words"
                                      style={{
                                        textAlign:
                                          activePaper.header.fieldAlignments?.rightBottom || 'right',
                                      }}
                                    >
                                      <MixedMathText
                                        text={activePaper.header.rightBottom}
                                        fontSize={headerFontSize}
                                        stripBold={false}
                                      />
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Questions on This Page */}
                        <div className={pageObj.includeHeader ? 'mt-2 space-y-1.5' : 'space-y-1.5'}>
                          {pageObj.slices.map((slice, sIdx) =>
                            renderQuestionPreviewSlice(
                              slice,
                              sIdx,
                              lastSliceKeyByQId[slice.block.id] === `${pageIdx}_${sIdx}`,
                              pageIdx
                            )
                          )}
                        </div>
                      </div>

                      {/* Final Page Footer (Direct Inline Editing when selected) */}
                      {pageObj.includeFooter && (() => {
                        const primaryNames = activePaper.footer.teacherNames.filter((n) => n.trim() !== '');
                        const hasPrimaryBlock = Boolean(
                          activePaper.footer.teachersHeading.trim() || primaryNames.length > 0
                        );
                        const memberNames = (activePaper.footer.memberTeacherNames || []).filter(
                          (n) => n.trim() !== ''
                        );
                        const memberHeading = (activePaper.footer.memberTeacherHeading || '').trim();
                        const hasMemberActive = Boolean(
                          activePaper.footer.showMemberTeacher ||
                            memberHeading ||
                            memberNames.length > 0
                        );
                        const hasMemberBlock = Boolean(
                          hasMemberActive && (memberHeading || memberNames.length > 0)
                        );

                        const primaryDefaultAlign: ExamQuestionTextAlign = isRtlPaper
                          ? 'right'
                          : 'left';
                        const memberDefaultAlign: ExamQuestionTextAlign = isRtlPaper
                          ? 'left'
                          : 'right';

                        const primaryEditableNode = (
                          <div className={`space-y-0.5 ${isRtlPaper ? '' : 'italic'}`}>
                            <div className={canvasHeaderBoxClass}>
                              <VisualRichTextInput
                                ref={(el) => {
                                  visualFieldRefs.current['footer:teachersHeading'] = el;
                                }}
                                canvasMode
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                value={activePaper.footer.teachersHeading}
                                placeholder={isRtlPaper ? 'مدرس المادة :' : 'Teacher :'}
                                onFocusField={() =>
                                  setActiveFormatTarget({ scope: 'footer', field: 'teachersHeading' })
                                }
                                onChange={(nextVal) =>
                                  updateActivePaper(
                                    (prev) => ({
                                      ...prev,
                                      footer: { ...prev.footer, teachersHeading: nextVal },
                                    }),
                                    'footer_heading'
                                  )
                                }
                                className="font-bold"
                                style={{
                                  textAlign:
                                    activePaper.footer.fieldAlignments?.teachersHeading ||
                                    primaryDefaultAlign,
                                }}
                              />
                            </div>
                            <div className={canvasHeaderBoxClass}>
                              <VisualRichTextInput
                                ref={(el) => {
                                  visualFieldRefs.current['footer:teacherNames'] = el;
                                }}
                                canvasMode
                                multiline
                                rows={1}
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                value={activePaper.footer.teacherNames.join('\n')}
                                placeholder={isRtlPaper ? 'اسم المدرس' : 'Teacher Name'}
                                onFocusField={() =>
                                  setActiveFormatTarget({ scope: 'footer', field: 'teacherNames' })
                                }
                                onChange={(nextVal) =>
                                  updateActivePaper(
                                    (prev) => ({
                                      ...prev,
                                      footer: {
                                        ...prev.footer,
                                        teacherNames: nextVal.split('\n'),
                                      },
                                    }),
                                    'footer_names'
                                  )
                                }
                                style={{
                                  textAlign:
                                    activePaper.footer.fieldAlignments?.teacherNames ||
                                    primaryDefaultAlign,
                                }}
                              />
                            </div>
                          </div>
                        );

                        const memberEditableNode = hasMemberActive ? (
                          <div className={`space-y-0.5 ${isRtlPaper ? '' : 'italic'}`}>
                            <div className={canvasHeaderBoxClass}>
                              <VisualRichTextInput
                                ref={(el) => {
                                  visualFieldRefs.current['footer:memberTeacherHeading'] = el;
                                }}
                                canvasMode
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                value={activePaper.footer.memberTeacherHeading || ''}
                                placeholder={isRtlPaper ? 'مدرس عضو :' : 'Member Teacher :'}
                                onFocusField={() =>
                                  setActiveFormatTarget({
                                    scope: 'footer',
                                    field: 'memberTeacherHeading',
                                  })
                                }
                                onChange={(nextVal) =>
                                  updateActivePaper(
                                    (prev) => ({
                                      ...prev,
                                      footer: {
                                        ...prev.footer,
                                        showMemberTeacher: true,
                                        memberTeacherHeading: nextVal,
                                      },
                                    }),
                                    'footer_member_heading'
                                  )
                                }
                                className="font-bold"
                                style={{
                                  textAlign:
                                    activePaper.footer.fieldAlignments?.memberTeacherHeading ||
                                    memberDefaultAlign,
                                }}
                              />
                            </div>
                            <div className={canvasHeaderBoxClass}>
                              <VisualRichTextInput
                                ref={(el) => {
                                  visualFieldRefs.current['footer:memberTeacherNames'] = el;
                                }}
                                canvasMode
                                multiline
                                rows={1}
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                value={(activePaper.footer.memberTeacherNames || []).join('\n')}
                                placeholder={isRtlPaper ? 'اسم المدرس العضو' : 'Member Name'}
                                onFocusField={() =>
                                  setActiveFormatTarget({
                                    scope: 'footer',
                                    field: 'memberTeacherNames',
                                  })
                                }
                                onChange={(nextVal) =>
                                  updateActivePaper(
                                    (prev) => ({
                                      ...prev,
                                      footer: {
                                        ...prev.footer,
                                        showMemberTeacher: true,
                                        memberTeacherNames: nextVal.split('\n'),
                                      },
                                    }),
                                    'footer_member_names'
                                  )
                                }
                                style={{
                                  textAlign:
                                    activePaper.footer.fieldAlignments?.memberTeacherNames ||
                                    memberDefaultAlign,
                                }}
                              />
                            </div>
                          </div>
                        ) : null;

                        const primaryNode = isFooterSelected
                          ? primaryEditableNode
                          : hasPrimaryBlock
                          ? (
                            <div className={isRtlPaper ? '' : 'italic'}>
                              {activePaper.footer.teachersHeading.trim() && (
                                <div
                                  className="font-bold mb-0.5 whitespace-break-spaces break-words"
                                  style={{
                                    textAlign:
                                      activePaper.footer.fieldAlignments?.teachersHeading ||
                                      primaryDefaultAlign,
                                  }}
                                >
                                  <MixedMathText
                                    text={activePaper.footer.teachersHeading}
                                    fontSize={footerFontSize + 0.5}
                                    stripBold={false}
                                  />
                                </div>
                              )}
                              {primaryNames.map((name, idx) => (
                                <div
                                  key={idx}
                                  className="whitespace-break-spaces break-words"
                                  style={{
                                    textAlign:
                                      activePaper.footer.fieldAlignments?.teacherNames ||
                                      primaryDefaultAlign,
                                  }}
                                >
                                  <MixedMathText
                                    text={name}
                                    fontSize={footerFontSize}
                                    stripBold={false}
                                  />
                                </div>
                              ))}
                            </div>
                          )
                          : null;

                        const memberNode = isFooterSelected
                          ? memberEditableNode
                          : hasMemberBlock
                          ? (
                            <div className={isRtlPaper ? '' : 'italic'}>
                              {memberHeading && (
                                <div
                                  className="font-bold mb-0.5 whitespace-break-spaces break-words"
                                  style={{
                                    textAlign:
                                      activePaper.footer.fieldAlignments?.memberTeacherHeading ||
                                      memberDefaultAlign,
                                  }}
                                >
                                  <MixedMathText
                                    text={memberHeading}
                                    fontSize={footerFontSize + 0.5}
                                    stripBold={false}
                                  />
                                </div>
                              )}
                              {memberNames.map((name, idx) => (
                                <div
                                  key={idx}
                                  className="whitespace-break-spaces break-words"
                                  style={{
                                    textAlign:
                                      activePaper.footer.fieldAlignments?.memberTeacherNames ||
                                      memberDefaultAlign,
                                  }}
                                >
                                  <MixedMathText
                                    text={name}
                                    fontSize={footerFontSize}
                                    stripBold={false}
                                  />
                                </div>
                              ))}
                            </div>
                          )
                          : null;

                        const leftNode = isRtlPaper ? memberNode : primaryNode;
                        const rightNode = isRtlPaper ? primaryNode : memberNode;

                        return (
                          <div
                            dir="ltr"
                            onClick={(e) => {
                              if (isPreviewOnly) return;
                              e.stopPropagation();
                              setActiveWorkingPageIdx(pageIdx);
                              setSelectedFloatingImgId(null);
                              if (!isFooterSelected) {
                                selectWorkspacePart('footer');
                                setActiveFormatTarget({ scope: 'footer', field: 'teachersHeading' });
                              }
                            }}
                            className={`mt-4 relative min-h-[60px] rounded px-1 transition-all ${
                              isPreviewOnly
                                ? 'pt-2'
                                : isFooterSelected
                                ? 'outline-2 outline-dashed outline-blue-500 bg-blue-50/15 pt-7 pb-1'
                                : 'pt-2 cursor-pointer hover:bg-slate-50'
                            }`}
                            style={{
                              fontSize: `${footerFontSize}px`,
                              lineHeight: `${Math.round(footerFontSize * footerLineHeight)}px`,
                            }}
                          >
                            {isFooterSelected && (
                              <div
                                dir="rtl"
                                onClick={(e) => e.stopPropagation()}
                                className="absolute top-1 right-1 left-1 flex flex-wrap items-center justify-between gap-1.5 z-10 text-[10px] font-sans"
                              >
                                <div className="flex flex-wrap items-center gap-1">
                                  {!hasMemberActive ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActivePaper((prev) => ({
                                          ...prev,
                                          footer: {
                                            ...prev.footer,
                                            showMemberTeacher: true,
                                            memberTeacherHeading:
                                              prev.footer.memberTeacherHeading?.trim() ||
                                              (isRtlPaper ? 'مدرس عضو :' : 'Member Teacher :'),
                                            memberTeacherNames: prev.footer.memberTeacherNames?.length
                                              ? prev.footer.memberTeacherNames
                                              : [''],
                                          },
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold hover:bg-indigo-500 cursor-pointer"
                                    >
                                      + مدرس عضو
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActivePaper((prev) => ({
                                          ...prev,
                                          footer: {
                                            ...prev.footer,
                                            showMemberTeacher: false,
                                            memberTeacherHeading: '',
                                            memberTeacherNames: [],
                                          },
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold hover:bg-rose-500 cursor-pointer"
                                    >
                                      حذف المدرس العضو
                                    </button>
                                  )}
                                  {['Good Luck', 'Best Wishes', 'مع تمنياتي لكم بالنجاح'].map(
                                    (phrase) => (
                                      <button
                                        key={phrase}
                                        type="button"
                                        onClick={() =>
                                          updateActivePaper((prev) => ({
                                            ...prev,
                                            footer: { ...prev.footer, closingPhrase: phrase },
                                          }))
                                        }
                                        className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 font-bold cursor-pointer"
                                      >
                                        {phrase}
                                      </button>
                                    )
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateActivePaper((prev) => ({
                                        ...prev,
                                        footer: { ...prev.footer, hidden: true },
                                      }));
                                      selectWorkspacePart('');
                                      showToast('تم حذف ذيل الصفحة');
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold hover:bg-rose-500 cursor-pointer"
                                  >
                                    حذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => selectWorkspacePart('')}
                                    className="px-2 py-0.5 rounded bg-slate-800 text-white font-bold hover:bg-slate-700 cursor-pointer"
                                  >
                                    تم
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-3 gap-4 items-start">
                              <div className="text-left" dir={isRtlPaper ? 'rtl' : 'ltr'}>
                                {leftNode}
                              </div>

                              <div
                                className="font-bold self-center whitespace-break-spaces break-words"
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                style={{
                                  fontSize: `${Math.round(footerFontSize * 1.65)}px`,
                                  textAlign:
                                    activePaper.footer.fieldAlignments?.closingPhrase || 'center',
                                }}
                              >
                                {isFooterSelected ? (
                                  <div className={canvasHeaderBoxClass}>
                                    <VisualRichTextInput
                                      ref={(el) => {
                                        visualFieldRefs.current['footer:closingPhrase'] = el;
                                      }}
                                      canvasMode
                                      dir={isRtlPaper ? 'rtl' : 'ltr'}
                                      value={activePaper.footer.closingPhrase}
                                      placeholder="عبارة الختام"
                                      onFocusField={() =>
                                        setActiveFormatTarget({ scope: 'footer', field: 'closingPhrase' })
                                      }
                                      onChange={(nextVal) =>
                                        updateActivePaper(
                                          (prev) => ({
                                            ...prev,
                                            footer: { ...prev.footer, closingPhrase: nextVal },
                                          }),
                                          'footer_phrase'
                                        )
                                      }
                                      style={{
                                        fontSize: `${Math.round(footerFontSize * 1.65)}px`,
                                        textAlign:
                                          activePaper.footer.fieldAlignments?.closingPhrase || 'center',
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <MixedMathText
                                    text={activePaper.footer.closingPhrase}
                                    fontSize={Math.round(footerFontSize * 1.65)}
                                    stripBold={false}
                                  />
                                )}
                              </div>

                              <div className="text-right" dir={isRtlPaper ? 'rtl' : 'ltr'}>
                                {rightNode}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Word-style Free-Floating Overlay Layer ("أمام النص" / In Front of Text) */}
                      {pageFloatingImages.map((im) => {
                        const activeCoords =
                          dragPreview && dragPreview.imgId === im.id
                            ? dragPreview
                            : im;
                        const mergedImg: ExamFloatingImage = {
                          ...im,
                          x: activeCoords.x,
                          y: activeCoords.y,
                          width: activeCoords.width,
                          pageIndex: activeCoords.pageIndex,
                        };
                        const dim = getFloatingImageDimensions(mergedImg);
                        const isImgSelected = !isPreviewOnly && selectedFloatingImgId === im.id;

                        return (
                          <div
                            key={im.id}
                            dir="ltr"
                            onPointerDown={(e) => {
                              if (isPreviewOnly) return;
                              startFloatingImageInteraction(e, mergedImg, pageIdx, 'move');
                            }}
                            onClick={(e) => {
                              if (isPreviewOnly) return;
                              e.stopPropagation();
                              setActiveWorkingPageIdx(pageIdx);
                              setSelectedFloatingImgId(im.id);
                            }}
                            style={{
                              position: 'absolute',
                              left: `${Math.max(0, Math.min(EXAM_PAGE_W - dim.width, mergedImg.x))}px`,
                              top: `${Math.max(0, Math.min(EXAM_PAGE_H - dim.height, mergedImg.y))}px`,
                              width: `${dim.width}px`,
                              zIndex: isImgSelected ? 35 : 25,
                            }}
                            className={`group touch-none select-none transition-shadow ${
                              isPreviewOnly
                                ? ''
                                : isImgSelected
                                ? 'cursor-move ring-2 ring-emerald-500 ring-offset-1 shadow-xl'
                                : 'cursor-move hover:ring-2 hover:ring-blue-400/80'
                            }`}
                            title={isPreviewOnly ? undefined : 'اسحب الصورة لتحريكها ووضعها في أي مكان أمام النص'}
                          >
                            <img
                              src={im.dataUrl}
                              alt={im.caption || 'صورة مدرجة'}
                              draggable={false}
                              style={{
                                width: `${dim.width}px`,
                                height: `${dim.height}px`,
                              }}
                              className={`block object-contain pointer-events-none select-none ${
                                im.hasBorder ? 'border border-black' : ''
                              }`}
                            />

                            {im.caption && im.caption.trim() !== '' && (
                              <div
                                dir={isRtlPaper ? 'rtl' : 'ltr'}
                                style={{ fontSize: `${Math.max(10, defaultFontSize - 1)}px` }}
                                className="font-bold text-black text-center mt-0.5 leading-tight pointer-events-none"
                              >
                                {im.caption}
                              </div>
                            )}

                            {/* Interactive Word-style Drag & Resize Handles */}
                            {isImgSelected && (
                              <>
                                {/* Top Drag Badge */}
                                <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-md flex items-center gap-1 whitespace-nowrap pointer-events-none">
                                  <Move className="w-3 h-3" />
                                  <span>أمام النص</span>
                                </div>

                                {/* Quick Delete Button */}
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeFloatingImage(im.id);
                                  }}
                                  className="absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer"
                                  title="حذف الصورة"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>

                                {/* Bottom-Right Corner Resize Handle */}
                                <div
                                  onPointerDown={(e) =>
                                    startFloatingImageInteraction(
                                      e,
                                      mergedImg,
                                      pageIdx,
                                      'resize'
                                    )
                                  }
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-white border-2 border-emerald-600 shadow-md cursor-nwse-resize touch-none flex items-center justify-center"
                                  title="اسحب لتكبير أو تصغير حجم الصورة"
                                >
                                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </section>

      </div>
      )}

      {/* Interactive Mathematics Equation Builder Modal */}
      <MathEquationModal
        isOpen={Boolean(mathModalState?.isOpen)}
        mode={mathModalState?.mode || 'insert'}
        initialExpr={mathModalState?.initialExpr || ''}
        targetLabel={
          mathModalState ? getTargetDisplayLabel(mathModalState.target) : 'النص الحالي'
        }
        onClose={() => setMathModalState(null)}
        onConfirm={handleConfirmMathModal}
        onDeleteEquation={
          mathModalState?.mode === 'edit' ? handleDeleteMathFromModal : undefined
        }
      />
    </div>
  );
};
