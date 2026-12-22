import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  AcademicYear,
  GradeLevel,
  ClassSection,
  GradebookStructure,
  StudentScoreMap,
  StudentScoreValue,
  AllGradesStore,
  StudentNote,
  WeeklyScheduleStore,
  ExamPaper,
} from './types';
import {
  DEFAULT_GRADEBOOK_STRUCTURE,
  INITIAL_ACADEMIC_YEARS,
} from './defaultData';
import { YearSetupModal } from './components/YearSetupModal';
import { GradebookStructureModal } from './components/GradebookStructureModal';
import { SecurityBackupModal } from './components/SecurityBackupModal';
import { AuthModal } from './components/AuthModal';
import { WeeklyScheduleModal } from './components/WeeklyScheduleModal';
import { ExamQuestionsWorkspace } from './components/ExamQuestionsWorkspace';
import { GradebookTable } from './components/GradebookTable';
import {
  createDefaultEnglishExamPaper,
  sanitizeExamPapers,
} from './utils/examTemplates';
import { secureStorage } from './utils/secureStorage';
import { usePWAInstall } from './utils/usePWAInstall';
import {
  getCurrentUserSession,
  syncUserDataToCloud,
  subscribeToUserData,
  fetchLatestUserData,
} from './utils/authService';
import { UserSession, CloudGradebookData } from './types';
import {
  Calendar,
  CalendarDays,
  Settings,
  GraduationCap,
  BookOpen,
  Users,
  Sparkles,
  School,
  ShieldCheck,
  WifiOff,
  Smartphone,
  Lock,
  UserPlus,
  CloudCheck,
  RefreshCw,
  FileEdit,
  Download,
  X,
  ExternalLink,
  Share,
} from 'lucide-react';

const TelegramIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M21.944 4.198a1.2 1.2 0 0 0-1.267-.194L2.94 11.11a1.15 1.15 0 0 0 .062 2.155l4.387 1.464 1.69 5.367a.95.95 0 0 0 1.564.413l2.487-2.297 4.492 3.311a1.2 1.2 0 0 0 1.883-.72l2.92-15.497a1.2 1.2 0 0 0-.48-1.108Zm-3.68 3.377-8.717 7.82a.45.45 0 0 0-.143.255l-.365 2.41a.15.15 0 0 1-.292.02l-1.012-3.25a.45.45 0 0 1 .192-.517l10.03-6.43c.26-.167.535.19.307.692Z" />
  </svg>
);

const STORAGE_KEY_YEARS = 'teacher_gradebook_years_v1';
const STORAGE_KEY_STRUCTURE = 'teacher_gradebook_structure_v1';
const STORAGE_KEY_SCORES = 'teacher_gradebook_scores_v1';
const STORAGE_KEY_NOTES = 'teacher_gradebook_student_notes_v1';
const STORAGE_KEY_SCHEDULE = 'teacher_gradebook_weekly_schedule_v1';
const STORAGE_KEY_EXAM_PAPERS = 'teacher_gradebook_exam_papers_v1';
const STORAGE_KEY_DELETED_EXAM_IDS = 'teacher_gradebook_deleted_exam_ids_v1';
const STORAGE_KEY_PENDING_SYNC = 'teacher_gradebook_pending_sync_v1';
const STORAGE_KEY_LOCAL_MODIFIED_AT = 'teacher_gradebook_local_modified_at_v1';

function parseIsoTimeMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function mergeExamPapers(
  localPapers: ExamPaper[],
  remotePapers: ExamPaper[],
  deletedIds: Set<string>
): ExamPaper[] {
  const cleanLocal = sanitizeExamPapers(Array.isArray(localPapers) ? localPapers : []);
  const cleanRemote = sanitizeExamPapers(Array.isArray(remotePapers) ? remotePapers : []);

  const byId = new Map<string, ExamPaper>();

  for (const paper of cleanLocal) {
    if (!paper?.id || deletedIds.has(paper.id)) continue;
    byId.set(paper.id, paper);
  }

  for (const remotePaper of cleanRemote) {
    if (!remotePaper?.id || deletedIds.has(remotePaper.id)) continue;
    const existing = byId.get(remotePaper.id);
    if (!existing) {
      byId.set(remotePaper.id, remotePaper);
    } else if (parseIsoTimeMs(remotePaper.updatedAt) > parseIsoTimeMs(existing.updatedAt)) {
      byId.set(remotePaper.id, remotePaper);
    }
  }

  const merged = Array.from(byId.values());
  return merged.length > 0 ? merged : cleanLocal;
}

function normalizeGradebookStructure(raw: GradebookStructure | null | undefined): GradebookStructure {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_GRADEBOOK_STRUCTURE;
  }
  const normalizeTerm = (
    term: GradebookStructure['term1'] | undefined,
    fallbackTerm: GradebookStructure['term1']
  ): GradebookStructure['term1'] => {
    if (!term || typeof term !== 'object') return fallbackTerm;
    const months = Array.isArray(term.months)
      ? term.months.map((m) => ({
          ...m,
          items: Array.isArray(m.items) ? m.items : [],
          headerGroups: Array.isArray(m.headerGroups) ? m.headerGroups : [],
        }))
      : fallbackTerm.months;
    return {
      ...fallbackTerm,
      ...term,
      months,
      averageFormula: term.averageFormula || fallbackTerm.averageFormula,
    };
  };

  return {
    ...DEFAULT_GRADEBOOK_STRUCTURE,
    ...raw,
    term1: normalizeTerm(raw.term1, DEFAULT_GRADEBOOK_STRUCTURE.term1),
    midyear: raw.midyear || DEFAULT_GRADEBOOK_STRUCTURE.midyear,
    term2: normalizeTerm(raw.term2, DEFAULT_GRADEBOOK_STRUCTURE.term2),
    annualAverage: raw.annualAverage || DEFAULT_GRADEBOOK_STRUCTURE.annualAverage,
  };
}

export default function App() {
  // PWA and offline status
  const { isInstallable, isInstalled, isIOS, isMobile, isInIframe, isOnline, install } =
    usePWAInstall();

  // Load initial data from encrypted localStorage or start empty
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>(() => {
    const saved = secureStorage.getItem(STORAGE_KEY_YEARS, INITIAL_ACADEMIC_YEARS);
    return Array.isArray(saved) ? saved : INITIAL_ACADEMIC_YEARS;
  });

  const [globalStructure, setGlobalStructure] = useState<GradebookStructure>(() => {
    return normalizeGradebookStructure(
      secureStorage.getItem(STORAGE_KEY_STRUCTURE, DEFAULT_GRADEBOOK_STRUCTURE)
    );
  });

  const [sectionStructures, setSectionStructures] = useState<Record<string, GradebookStructure>>(() => {
    return secureStorage.getItem('teacher_section_structures_v1', {});
  });

  const [allScores, setAllScores] = useState<AllGradesStore>(() => {
    return secureStorage.getItem(STORAGE_KEY_SCORES, {});
  });

  const [studentNotes, setStudentNotes] = useState<StudentNote[]>(() => {
    return secureStorage.getItem(STORAGE_KEY_NOTES, []);
  });

  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleStore>(() => {
    return secureStorage.getItem(STORAGE_KEY_SCHEDULE, {});
  });

  const [examPapers, setExamPapers] = useState<ExamPaper[]>(() => {
    const saved = secureStorage.getItem<ExamPaper[]>(STORAGE_KEY_EXAM_PAPERS, []);
    if (Array.isArray(saved) && saved.length > 0) {
      if (
        saved.length === 1 &&
        saved[0].id === 'exam_template_english_default' &&
        !saved[0].typography
      ) {
        return [createDefaultEnglishExamPaper(academicYears[0])];
      }
      return sanitizeExamPapers(saved);
    }
    return [createDefaultEnglishExamPaper(academicYears[0])];
  });

  // Automatically keep encrypted storage updated whenever state changes
  useEffect(() => {
    secureStorage.setItem(STORAGE_KEY_YEARS, academicYears);
  }, [academicYears]);

  useEffect(() => {
    secureStorage.setItem(STORAGE_KEY_STRUCTURE, globalStructure);
  }, [globalStructure]);

  useEffect(() => {
    secureStorage.setItem('teacher_section_structures_v1', sectionStructures);
  }, [sectionStructures]);

  useEffect(() => {
    secureStorage.setItem(STORAGE_KEY_SCORES, allScores);
  }, [allScores]);

  useEffect(() => {
    secureStorage.setItem(STORAGE_KEY_NOTES, studentNotes);
  }, [studentNotes]);

  useEffect(() => {
    secureStorage.setItem(STORAGE_KEY_SCHEDULE, weeklySchedule);
  }, [weeklySchedule]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, examPapers);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [examPapers]);

  useEffect(() => {
    const flushExamPapers = () => {
      secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, examPapersRef.current);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushExamPapers();
      }
    };
    window.addEventListener('beforeunload', flushExamPapers);
    window.addEventListener('pagehide', flushExamPapers);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flushExamPapers);
      window.removeEventListener('pagehide', flushExamPapers);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Selected filters: Year, Grade, Section
  const [selectedYearId, setSelectedYearId] = useState<string>(() => {
    return academicYears[0]?.id || '';
  });

  const currentYear =
    academicYears.find((y) => y.id === selectedYearId) || academicYears[0];

  const [selectedGradeId, setSelectedGradeId] = useState<string>(() => {
    return currentYear?.grades[0]?.id || '';
  });

  const currentGrade =
    currentYear?.grades.find((g) => g.id === selectedGradeId) ||
    currentYear?.grades[0];

  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    return currentGrade?.sections[0]?.id || '';
  });

  const currentSection =
    currentGrade?.sections.find((s) => s.id === selectedSectionId) ||
    currentGrade?.sections[0];

  const activeSectionKey = `${selectedYearId}_${selectedGradeId}_${selectedSectionId}`;
  const structure = sectionStructures[activeSectionKey] || globalStructure;

  // Active screen layer ('gradebook' | 'exam_writer') and modals state
  const [activeLayer, setActiveLayer] = useState<'gradebook' | 'exam_writer'>('gradebook');
  const [isYearModalOpen, setIsYearModalOpen] = useState(false);
  const [isStructureModalOpen, setIsStructureModalOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [isInstallGuideModalOpen, setIsInstallGuideModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserSession | null>(() => getCurrentUserSession());
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Track if this device has pending local changes made while offline or before sync finished
  const [hasPendingOfflineChanges, setHasPendingOfflineChanges] = useState<boolean>(() => {
    return secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);
  });

  // State refs to guarantee access to freshest data inside async callbacks & event listeners
  const academicYearsRef = useRef(academicYears);
  academicYearsRef.current = academicYears;

  const globalStructureRef = useRef(globalStructure);
  globalStructureRef.current = globalStructure;

  const sectionStructuresRef = useRef(sectionStructures);
  sectionStructuresRef.current = sectionStructures;

  const allScoresRef = useRef(allScores);
  allScoresRef.current = allScores;

  const studentNotesRef = useRef(studentNotes);
  studentNotesRef.current = studentNotes;

  const weeklyScheduleRef = useRef(weeklySchedule);
  weeklyScheduleRef.current = weeklySchedule;

  const examPapersRef = useRef(examPapers);
  examPapersRef.current = examPapers;

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  // Sync guards to distinguish remote updates from user input and avoid echo loops / OOM storms
  const isApplyingRemoteUpdateRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  const lastCloudTimestampRef = useRef<string | null>(null);
  const autoSyncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasMountedRef = useRef(false);
  const prevSyncDataRef = useRef<{
    academicYears: AcademicYear[];
    globalStructure: GradebookStructure;
    sectionStructures: Record<string, GradebookStructure>;
    allScores: AllGradesStore;
    studentNotes: StudentNote[];
    weeklySchedule: WeeklyScheduleStore;
    examPapers: ExamPaper[];
  } | null>(null);
  const hasPendingOfflineChangesRef = useRef<boolean>(hasPendingOfflineChanges);
  const cloudPushInFlightRef = useRef<Promise<boolean> | null>(null);
  const lastFailedPushAtRef = useRef<number>(0);
  const deletedExamIdsRef = useRef<Set<string>>(
    new Set(
      (() => {
        const saved = secureStorage.getItem<string[]>(STORAGE_KEY_DELETED_EXAM_IDS, []);
        return Array.isArray(saved) ? saved : [];
      })()
    )
  );

  // Helper to mark that the user made local changes (especially while offline)
  const markLocalChangeOccurred = useCallback(() => {
    if (isApplyingRemoteUpdateRef.current) return;
    hasPendingOfflineChangesRef.current = true;
    setHasPendingOfflineChanges(true);
    const nowIso = new Date().toISOString();
    try {
      secureStorage.setItem(STORAGE_KEY_PENDING_SYNC, true);
      secureStorage.setItem(STORAGE_KEY_LOCAL_MODIFIED_AT, nowIso);
    } catch (e) {
      console.error('Failed to save pending sync flag', e);
    }
  }, []);

  // Safe single-flight cloud push with timeout protection and weak-network backoff
  const executeCloudPush = useCallback(
    async (uid: string, force = false): Promise<boolean> => {
      if (!uid || !navigator.onLine) return false;

      // Reuse in-flight promise so weak mobile links never stack duplicate Firestore writes in RAM
      if (cloudPushInFlightRef.current) {
        return cloudPushInFlightRef.current;
      }

      // Apply 8s cooldown after a failed/timed-out push unless user explicitly forced save/sync
      if (!force && lastFailedPushAtRef.current > 0) {
        const elapsed = Date.now() - lastFailedPushAtRef.current;
        if (elapsed < 8000) {
          return false;
        }
      }

      const runPush = (async (): Promise<boolean> => {
        setIsSyncing(true);
        let timeoutHandle: NodeJS.Timeout | null = null;
        try {
          const currentYears = academicYearsRef.current;
          const currentGlobalStructure = globalStructureRef.current;
          const currentSectionStructures = sectionStructuresRef.current;
          const currentScores = allScoresRef.current;
          const currentNotes = studentNotesRef.current;
          const currentSchedule = weeklyScheduleRef.current;
          const currentExamPapers = examPapersRef.current;

          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(() => reject(new Error('CLOUD_SYNC_TIMEOUT')), 15000);
          });

          const res = await Promise.race([
            syncUserDataToCloud(uid, {
              years: currentYears,
              structure: currentGlobalStructure,
              sectionStructures: currentSectionStructures,
              scores: currentScores,
              studentNotes: currentNotes,
              weeklySchedule: currentSchedule,
              examPapers: currentExamPapers,
            }),
            timeoutPromise,
          ]);

          lastFailedPushAtRef.current = 0;
          lastCloudTimestampRef.current = res.updatedAt;
          setLastSyncedAt(res.updatedAt);
          hasPendingOfflineChangesRef.current = false;
          setHasPendingOfflineChanges(false);
          secureStorage.removeItem(STORAGE_KEY_PENDING_SYNC);
          deletedExamIdsRef.current.clear();
          secureStorage.removeItem(STORAGE_KEY_DELETED_EXAM_IDS);
          return true;
        } catch (err) {
          lastFailedPushAtRef.current = Date.now();
          console.warn('executeCloudPush paused or failed (saved locally):', err);
          return false;
        } finally {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          cloudPushInFlightRef.current = null;
          setIsSyncing(false);
        }
      })();

      cloudPushInFlightRef.current = runPush;
      return runPush;
    },
    []
  );

  // Helper to safely apply remote cloud data across all state and local storage
  const applyRemoteGradebookData = useCallback((cloudData: CloudGradebookData) => {
    if (!cloudData) return;

    // CRITICAL: If local has unsynced offline changes, NEVER overwrite with cloud data!
    if (hasPendingOfflineChangesRef.current || secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false)) {
      console.warn('Blocked cloud overwrite: local device has newer offline edits.');
      return;
    }

    // Set lock to block echo debounced auto-save
    isApplyingRemoteUpdateRef.current = true;
    lastCloudTimestampRef.current = cloudData.updatedAt || new Date().toISOString();
    setLastSyncedAt(cloudData.updatedAt || new Date().toISOString());

    if (cloudData.years && Array.isArray(cloudData.years) && cloudData.years.length > 0) {
      setAcademicYears(cloudData.years);
      secureStorage.setItem(STORAGE_KEY_YEARS, cloudData.years);
      setSelectedYearId((prev) => {
        const exists = cloudData.years.some((y) => y.id === prev);
        return exists ? prev : cloudData.years[0].id;
      });
    }

    if (cloudData.structure) {
      const normalizedStructure = normalizeGradebookStructure(cloudData.structure);
      setGlobalStructure(normalizedStructure);
      secureStorage.setItem(STORAGE_KEY_STRUCTURE, normalizedStructure);
    }

    if (cloudData.sectionStructures && typeof cloudData.sectionStructures === 'object') {
      const normalizedSections: Record<string, GradebookStructure> = {};
      for (const [k, v] of Object.entries(cloudData.sectionStructures)) {
        if (v) normalizedSections[k] = normalizeGradebookStructure(v);
      }
      setSectionStructures(normalizedSections);
      secureStorage.setItem('teacher_section_structures_v1', normalizedSections);
    }

    if (cloudData.scores) {
      setAllScores(cloudData.scores);
      secureStorage.setItem(STORAGE_KEY_SCORES, cloudData.scores);
    }

    if (cloudData.studentNotes) {
      setStudentNotes(cloudData.studentNotes);
      secureStorage.setItem(STORAGE_KEY_NOTES, cloudData.studentNotes);
    }

    if (cloudData.weeklySchedule) {
      setWeeklySchedule(cloudData.weeklySchedule);
      secureStorage.setItem(STORAGE_KEY_SCHEDULE, cloudData.weeklySchedule);
    }

    if (cloudData.examPapers && Array.isArray(cloudData.examPapers) && cloudData.examPapers.length > 0) {
      const mergedPapers = mergeExamPapers(
        examPapersRef.current,
        cloudData.examPapers,
        deletedExamIdsRef.current
      );
      examPapersRef.current = mergedPapers;
      setExamPapers(mergedPapers);
      secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, mergedPapers);
    }

    // Release lock once state has propagated
    setTimeout(() => {
      isApplyingRemoteUpdateRef.current = false;
    }, 500);
  }, []);

  // 1. Cross-Device Real-time Synchronization & Offline Resilience:
  // On mount and whenever user is logged in:
  // - If offline changes exist, push them immediately when online.
  // - Otherwise fetch latest cloud data and subscribe to real-time updates.
  useEffect(() => {
    if (!currentUser?.uid) return;

    let isMounted = true;
    const hasPending = hasPendingOfflineChangesRef.current || secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);

    if (hasPending && navigator.onLine) {
      console.log('App started with pending offline changes - uploading to cloud now...');
      executeCloudPush(currentUser.uid);
    } else {
      // Instant cloud hydration on app launch if no offline changes exist
      fetchLatestUserData(currentUser.uid)
        .then((cloudData) => {
          if (!isMounted || !cloudData) return;
          const stillPending = hasPendingOfflineChangesRef.current || secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);
          if (stillPending) {
            executeCloudPush(currentUser.uid);
            return;
          }
          if (!lastCloudTimestampRef.current || (cloudData.updatedAt && cloudData.updatedAt > lastCloudTimestampRef.current)) {
            applyRemoteGradebookData(cloudData);
          }
        })
        .catch((err) => {
          console.warn('Initial cloud hydration check:', err);
        });
    }

    // Real-time snapshot listener on user_data/{uid}
    const unsubscribe = subscribeToUserData(
      currentUser.uid,
      (cloudData) => {
        if (!isMounted || !cloudData) return;

        // CRITICAL CHECK: Never overwrite pending offline changes and NEVER trigger a push loop from onSnapshot!
        const pendingNow =
          hasPendingOfflineChangesRef.current ||
          secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);
        if (pendingNow) {
          return;
        }

        // Ignore update if it's the one we just pushed from this device
        if (cloudData.updatedAt && cloudData.updatedAt !== lastCloudTimestampRef.current) {
          applyRemoteGradebookData(cloudData);
        }
      },
      (err) => {
        console.warn('Real-time gradebook subscription notice:', err);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [currentUser?.uid, applyRemoteGradebookData, executeCloudPush]);

  // 2. Automatic Upload When Reconnecting to Network (Single guarded effect with backoff):
  useEffect(() => {
    if (!isOnline || !currentUser?.uid) return;
    let cancelled = false;
    let retryTimer: NodeJS.Timeout | null = null;

    const tryUploadPending = async () => {
      const hasPending =
        hasPendingOfflineChangesRef.current ||
        secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);
      if (!hasPending || cancelled || !navigator.onLine) return;

      const ok = await executeCloudPush(currentUser.uid);
      if (!ok && !cancelled && navigator.onLine) {
        retryTimer = setTimeout(() => {
          if (!cancelled && navigator.onLine && currentUserRef.current?.uid) {
            executeCloudPush(currentUserRef.current.uid);
          }
        }, 9000);
      }
    };

    tryUploadPending();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [isOnline, currentUser?.uid, executeCloudPush]);

  // 3. Debounced Automatic Cloud Sync on Local User Changes:
  // When teacher enters scores, modifies structure or years on Device A:
  // - Mark local change occurred (persists offline flag in secureStorage).
  // - If online, sync to cloud after 1.2s.
  useEffect(() => {
    const currentSnapshot = {
      academicYears,
      globalStructure,
      sectionStructures,
      allScores,
      studentNotes,
      weeklySchedule,
      examPapers,
    };

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevSyncDataRef.current = currentSnapshot;
      return;
    }

    const prev = prevSyncDataRef.current;
    prevSyncDataRef.current = currentSnapshot;

    const didLocalDataChange =
      !prev ||
      prev.academicYears !== academicYears ||
      prev.globalStructure !== globalStructure ||
      prev.sectionStructures !== sectionStructures ||
      prev.allScores !== allScores ||
      prev.studentNotes !== studentNotes ||
      prev.weeklySchedule !== weeklySchedule ||
      prev.examPapers !== examPapers;

    if (!didLocalDataChange) {
      return;
    }

    // Do NOT trigger cloud sync if the change came from Firestore / Device B
    if (isApplyingRemoteUpdateRef.current) {
      return;
    }

    // If an explicit save handler just persisted & initiated sync, skip scheduling duplicate debounce
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }

    // Mark that a local modification was made!
    markLocalChangeOccurred();

    if (!currentUser?.uid || !navigator.onLine) {
      return;
    }

    if (autoSyncTimeoutRef.current) {
      clearTimeout(autoSyncTimeoutRef.current);
    }

    autoSyncTimeoutRef.current = setTimeout(async () => {
      if (isApplyingRemoteUpdateRef.current) {
        return;
      }
      await executeCloudPush(currentUser.uid);
    }, 1200);

    return () => {
      if (autoSyncTimeoutRef.current) {
        clearTimeout(autoSyncTimeoutRef.current);
      }
    };
  }, [academicYears, globalStructure, sectionStructures, allScores, studentNotes, weeklySchedule, examPapers, currentUser?.uid, markLocalChangeOccurred, executeCloudPush]);

  // Sync selected filters when year or grade changes
  useEffect(() => {
    if (!currentYear) {
      if (selectedYearId) setSelectedYearId('');
      if (selectedGradeId) setSelectedGradeId('');
      if (selectedSectionId) setSelectedSectionId('');
      return;
    }
    if (!currentYear.grades.some((g) => g.id === selectedGradeId)) {
      if (currentYear.grades.length > 0) {
        setSelectedGradeId(currentYear.grades[0].id);
        if (currentYear.grades[0].sections.length > 0) {
          setSelectedSectionId(currentYear.grades[0].sections[0].id);
        } else {
          setSelectedSectionId('');
        }
      } else {
        if (selectedGradeId) setSelectedGradeId('');
        if (selectedSectionId) setSelectedSectionId('');
      }
    }
  }, [selectedYearId, currentYear, selectedGradeId, selectedSectionId]);

  useEffect(() => {
    if (!currentGrade) {
      if (selectedSectionId) setSelectedSectionId('');
      return;
    }
    if (!currentGrade.sections.some((s) => s.id === selectedSectionId)) {
      if (currentGrade.sections.length > 0) {
        setSelectedSectionId(currentGrade.sections[0].id);
      } else {
        if (selectedSectionId) setSelectedSectionId('');
      }
    }
  }, [selectedGradeId, currentGrade, selectedSectionId]);

  // Section score store key
  const currentSectionKey = `${currentYear?.id}_${currentGrade?.id}_${currentSection?.id}`;
  const currentSectionScores: Record<string, StudentScoreMap> =
    allScores[currentSectionKey] || {};

  // Update a single score
  const handleUpdateScore = (
    studentId: string,
    columnId: string,
    val: StudentScoreValue
  ) => {
    setAllScores((prev) => {
      const sectionMap = prev[currentSectionKey] || {};
      const studentMap = sectionMap[studentId] || {};
      return {
        ...prev,
        [currentSectionKey]: {
          ...sectionMap,
          [studentId]: {
            ...studentMap,
            [columnId]: val,
          },
        },
      };
    });
  };

  // Update multiple scores atomically for a student (e.g. distributing a Total score across source items)
  const handleUpdateStudentScores = (
    studentId: string,
    updates: Record<string, StudentScoreValue>
  ) => {
    setAllScores((prev) => {
      const sectionMap = prev[currentSectionKey] || {};
      const studentMap = sectionMap[studentId] || {};
      return {
        ...prev,
        [currentSectionKey]: {
          ...sectionMap,
          [studentId]: {
            ...studentMap,
            ...updates,
          },
        },
      };
    });
  };

  // Save changes to encrypted local storage and cloud if logged in
  const handleSaveToStorage = () => {
    try {
      secureStorage.setItem(STORAGE_KEY_YEARS, academicYears);
      secureStorage.setItem(STORAGE_KEY_STRUCTURE, globalStructure);
      secureStorage.setItem('teacher_section_structures_v1', sectionStructures);
      secureStorage.setItem(STORAGE_KEY_SCORES, allScores);
      secureStorage.setItem(STORAGE_KEY_NOTES, studentNotes);
      secureStorage.setItem(STORAGE_KEY_SCHEDULE, weeklySchedule);
      secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, examPapers);
      const timeStr = new Date().toLocaleTimeString('ar-IQ', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastSavedAt(timeStr);

      // Cancel debounced auto-sync and perform immediate push
      if (autoSyncTimeoutRef.current) {
        clearTimeout(autoSyncTimeoutRef.current);
      }

      if (currentUser) {
        if (navigator.onLine) {
          executeCloudPush(currentUser.uid);
        } else {
          // Explicitly mark pending offline sync
          markLocalChangeOccurred();
        }
      }
    } catch (e) {
      console.error('Failed to save to secureStorage', e);
    }
  };

  // Track deleted exam paper IDs and update state immediately; optionally persist synchronously
  const trackExamPaperChangesAndPersist = useCallback(
    (nextPapers: ExamPaper[], immediate = false) => {
      const prevPapers = examPapersRef.current;
      const nextIds = new Set(nextPapers.map((p) => p.id));
      let hadDeleted = false;

      for (const prevP of prevPapers) {
        if (prevP?.id && !nextIds.has(prevP.id)) {
          deletedExamIdsRef.current.add(prevP.id);
          hadDeleted = true;
        }
      }
      for (const id of nextIds) {
        deletedExamIdsRef.current.delete(id);
      }

      if (hadDeleted || deletedExamIdsRef.current.size > 0) {
        if (deletedExamIdsRef.current.size > 0) {
          secureStorage.setItem(
            STORAGE_KEY_DELETED_EXAM_IDS,
            Array.from(deletedExamIdsRef.current)
          );
        } else {
          secureStorage.removeItem(STORAGE_KEY_DELETED_EXAM_IDS);
        }
      }

      examPapersRef.current = nextPapers;
      setExamPapers(nextPapers);
      if (immediate || hadDeleted) {
        secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, nextPapers);
      }
    },
    []
  );

  const handleExamPapersChange = useCallback(
    (nextPapers: ExamPaper[]) => {
      trackExamPaperChangesAndPersist(nextPapers, false);
    },
    [trackExamPaperChangesAndPersist]
  );

  // Explicit save & sync handler for Exam Questions Workspace (works both online and offline)
  const handleSaveExamPapersNow = useCallback(
    async (
      papersOverride?: ExamPaper[]
    ): Promise<{ mode: 'cloud' | 'offline' | 'local'; savedAt: string }> => {
      const nowIso = new Date().toISOString();
      const targetPapers = papersOverride ?? examPapersRef.current;
      const changedReference = targetPapers !== examPapersRef.current;

      if (autoSyncTimeoutRef.current) {
        clearTimeout(autoSyncTimeoutRef.current);
        autoSyncTimeoutRef.current = null;
      }

      if (changedReference) {
        skipNextAutoSyncRef.current = true;
      }

      trackExamPaperChangesAndPersist(targetPapers, true);

      // Mark pending local change immediately BEFORE network push so in-flight remote snapshots cannot overwrite saved papers
      if (currentUserRef.current?.uid) {
        markLocalChangeOccurred();
      }

      const timeStr = new Date().toLocaleTimeString('ar-IQ', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastSavedAt(timeStr);

      if (currentUserRef.current?.uid) {
        if (navigator.onLine) {
          const ok = await executeCloudPush(currentUserRef.current.uid, true);
          if (ok) {
            return { mode: 'cloud', savedAt: nowIso };
          }
          return { mode: 'offline', savedAt: nowIso };
        }
        return { mode: 'offline', savedAt: nowIso };
      }

      return { mode: 'local', savedAt: nowIso };
    },
    [executeCloudPush, markLocalChangeOccurred, trackExamPaperChangesAndPersist]
  );

  // Auth & Cloud Sync callbacks
  const handleLoginSuccess = (
    session: UserSession,
    cloudData: CloudGradebookData | null
  ) => {
    setCurrentUser(session);
    if (cloudData) {
      applyRemoteGradebookData(cloudData);
    }
  };

  const handleLogoutSuccess = () => {
    setCurrentUser(null);
    lastCloudTimestampRef.current = null;
    hasPendingOfflineChangesRef.current = false;
    setHasPendingOfflineChanges(false);
    secureStorage.setItem(STORAGE_KEY_PENDING_SYNC, false);
    secureStorage.removeItem(STORAGE_KEY_PENDING_SYNC);
  };

  const handleManualSync = async () => {
    if (!currentUser) return;
    if (!navigator.onLine) {
      alert('لا يوجد اتصال بالإنترنت حالياً للمزامنة السحابية. تم حفظ جميع الدرجات محلياً بأمان وسترفع تلقائياً فور توفر الاتصال.');
      return;
    }
    setIsSyncing(true);
    let fetchTimeout: NodeJS.Timeout | null = null;
    try {
      // If we have pending offline work, ALWAYS push local data to cloud first!
      const hasPending = hasPendingOfflineChangesRef.current || secureStorage.getItem(STORAGE_KEY_PENDING_SYNC, false);
      if (hasPending) {
        await executeCloudPush(currentUser.uid, true);
      } else {
        // Otherwise check if remote cloud has newer updates (guarded with 10s timeout for weak networks)
        const remoteData = await Promise.race([
          fetchLatestUserData(currentUser.uid),
          new Promise<null>((resolve) => {
            fetchTimeout = setTimeout(() => resolve(null), 10000);
          }),
        ]);
        if (remoteData && remoteData.updatedAt && (!lastCloudTimestampRef.current || remoteData.updatedAt > lastCloudTimestampRef.current)) {
          applyRemoteGradebookData(remoteData);
        } else {
          await executeCloudPush(currentUser.uid, true);
        }
      }
    } catch (err) {
      console.error('Manual sync error:', err);
    } finally {
      if (fetchTimeout) clearTimeout(fetchTimeout);
      setIsSyncing(false);
    }
  };

  // Student notes handlers
  const handleSaveNote = (newNoteData: {
    yearId: string;
    gradeId: string;
    sectionId: string;
    studentId: string;
    studentName: string;
    noteText: string;
  }) => {
    const newNote: StudentNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      ...newNoteData,
      createdAt: new Date().toISOString(),
    };
    setStudentNotes((prev) => [newNote, ...prev]);
  };

  const handleDeleteNote = (noteId: string) => {
    setStudentNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  // Restore backup from JSON
  const handleRestoreBackup = (data: {
    academicYears: AcademicYear[];
    structure: GradebookStructure;
    sectionStructures?: Record<string, GradebookStructure>;
    allScores: AllGradesStore;
    studentNotes?: StudentNote[];
    weeklySchedule?: WeeklyScheduleStore;
    examPapers?: ExamPaper[];
  }) => {
    const normalizedGlobal = normalizeGradebookStructure(data.structure);
    setAcademicYears(data.academicYears);
    setGlobalStructure(normalizedGlobal);
    if (data.sectionStructures) {
      const normalizedSections: Record<string, GradebookStructure> = {};
      for (const [k, v] of Object.entries(data.sectionStructures)) {
        if (v) normalizedSections[k] = normalizeGradebookStructure(v);
      }
      setSectionStructures(normalizedSections);
      secureStorage.setItem('teacher_section_structures_v1', normalizedSections);
    }
    setAllScores(data.allScores);
    if (data.studentNotes) {
      setStudentNotes(data.studentNotes);
      secureStorage.setItem(STORAGE_KEY_NOTES, data.studentNotes);
    }
    if (data.weeklySchedule) {
      setWeeklySchedule(data.weeklySchedule);
      secureStorage.setItem(STORAGE_KEY_SCHEDULE, data.weeklySchedule);
    }
    if (data.examPapers && data.examPapers.length > 0) {
      setExamPapers(data.examPapers);
      secureStorage.setItem(STORAGE_KEY_EXAM_PAPERS, data.examPapers);
    }
    if (data.academicYears.length > 0) {
      setSelectedYearId(data.academicYears[0].id);
      if (data.academicYears[0].grades.length > 0) {
        setSelectedGradeId(data.academicYears[0].grades[0].id);
        if (data.academicYears[0].grades[0].sections.length > 0) {
          setSelectedSectionId(data.academicYears[0].grades[0].sections[0].id);
        }
      }
    }
    secureStorage.setItem(STORAGE_KEY_YEARS, data.academicYears);
    secureStorage.setItem(STORAGE_KEY_STRUCTURE, normalizedGlobal);
    secureStorage.setItem(STORAGE_KEY_SCORES, data.allScores);
    const timeStr = new Date().toLocaleTimeString('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setLastSavedAt(timeStr);
  };

  if (activeLayer === 'exam_writer') {
    return (
      <>
        <ExamQuestionsWorkspace
          papers={examPapers}
          onChangePapers={handleExamPapersChange}
          onSavePapersNow={handleSaveExamPapersNow}
          onSyncNow={handleManualSync}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onExitLayer={() => setActiveLayer('gradebook')}
          currentYear={currentYear}
          currentGrade={currentGrade}
          currentUser={currentUser}
          isOnline={isOnline}
          isSyncing={isSyncing}
          hasPendingOfflineChanges={hasPendingOfflineChanges}
          lastSyncedAt={lastSyncedAt}
        />
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          currentUser={currentUser}
          onLoginSuccess={handleLoginSuccess}
          onLogoutSuccess={handleLogoutSuccess}
          currentLocalData={{
            years: academicYears,
            structure: globalStructure,
            sectionStructures,
            scores: allScores,
            studentNotes,
            weeklySchedule,
            examPapers,
          }}
          onDataSyncRequested={handleManualSync}
          isSyncing={isSyncing}
          lastSyncedAt={lastSyncedAt}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-16 font-['Scheherazade_New',serif]">
      {/* Offline banner */}
      {!isOnline && (
        <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white text-xs py-2 px-4 text-center font-bold flex items-center justify-center gap-2 shadow-sm">
          <WifiOff className="w-4 h-4 animate-pulse" />
          <span>
            {hasPendingOfflineChanges
              ? 'وضع عدم الاتصال بالإنترنت - توجد درجات مسجلة محلياً بأمان، وسترفع تلقائياً لحسابك فور عودة الاتصال'
              : 'وضع عدم الاتصال بالإنترنت - يتم حفظ كل الدرجات والتغييرات محلياً بأمان وسترفع تلقائياً فور عودة الاتصال'}
          </span>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="bg-gradient-to-r from-blue-900 via-indigo-900 to-blue-950 text-white shadow-md border-b border-blue-800/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Logo and App Title */}
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-inner border border-blue-400/30">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black tracking-tight text-white">
                    سجل المدرس الإلكتروني
                  </h1>
                  <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-400/30">
                    <Lock className="w-2.5 h-2.5" />
                    مشفر ومحمي محلياً
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {currentYear?.schoolName || 'سجل المدرس'} • {currentYear?.subjectName || 'المادة الدراسية'}
                  {currentYear?.teacherName?.trim() ? ` • ${currentYear.teacherName.trim()}` : ''}
                </p>
              </div>
            </div>

            {/* Top Action Buttons (2 rows on mobile, single bar on tablet/desktop) */}
            <div className="flex flex-col items-start sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2">
              {/* Row 1 on mobile: الحساب - السنة - السجل - علامة الدرع */}
              <div className="flex flex-wrap items-center gap-1.5 sm:contents">
                {/* Button: الحساب */}
                <div className="flex items-center gap-1">
                  <button
                    id="account_auth_btn"
                    onClick={() => setIsAuthModalOpen(true)}
                    className={`flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border active:scale-95 ${
                      currentUser
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400/40'
                        : 'bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black border-amber-300 shadow-sm ring-1 ring-amber-400/30'
                    }`}
                    title={currentUser ? 'إدارة الحساب والمزامنة السحابية' : 'تسجيل الدخول أو إنشاء حساب جديد'}
                  >
                    {currentUser ? (
                      <>
                        <CloudCheck className="w-3.5 h-3.5 text-emerald-100" />
                        <span className="hidden sm:inline">حساب: {currentUser.displayName}</span>
                        <span className="sm:hidden">الحساب</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5 text-slate-950" />
                        <span>الحساب</span>
                      </>
                    )}
                  </button>

                  {/* مؤشر المزامنة الحية بين الأجهزة (Live Multi-Device Sync Indicator) */}
                  {currentUser && (
                    <div
                      className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-lg bg-blue-950/70 border border-blue-400/25 text-[11px] select-none shadow-inner"
                      title={
                        isSyncing
                          ? 'جاري مزامنة التغييرات وحفظها سحابياً...'
                          : hasPendingOfflineChanges
                          ? 'توجد درجات وتغييرات مسجلة بوضع عدم الاتصال - سيتم رفعها تلقائياً فور توفر النت'
                          : 'المزامنة الحية مفعلة: أي تعديل على أي جهاز يظهر على الأجهزة الأخرى فوراً'
                      }
                    >
                      {isSyncing ? (
                        <>
                          <RefreshCw className="w-3 h-3 text-amber-300 animate-spin" />
                          <span className="text-amber-200 text-[10px] font-bold">جاري المزامنة...</span>
                        </>
                      ) : hasPendingOfflineChanges ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                          <span className="text-amber-300 text-[10px] font-bold">
                            {isOnline ? 'جاري رفع درجات عدم الاتصال...' : 'درجات محفوظة (تنتظر الرفع)'}
                          </span>
                        </>
                      ) : isOnline ? (
                        <>
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                          </span>
                          <span className="text-emerald-300 text-[10px] font-bold">متزامن لحظياً</span>
                        </>
                      ) : (
                        <>
                          <WifiOff className="w-3 h-3 text-slate-400" />
                          <span className="text-slate-300 text-[10px]">أوفلاين</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Button: السنة */}
                <button
                  id="add_academic_year_btn"
                  onClick={() => setIsYearModalOpen(true)}
                  className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border border-blue-400/30 active:scale-95"
                >
                  <Calendar className="w-3.5 h-3.5 text-blue-200" />
                  <span className="hidden sm:inline">إضافة السنة الدراسية</span>
                  <span className="sm:hidden">السنة</span>
                </button>

                {/* Button: السجل */}
                <button
                  id="manage_gradebook_structure_btn"
                  onClick={() => setIsStructureModalOpen(true)}
                  className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border border-indigo-400/30 active:scale-95"
                >
                  <Settings className="w-3.5 h-3.5 text-indigo-200" />
                  <span className="hidden sm:inline">إدارة السجل</span>
                  <span className="sm:hidden">السجل</span>
                </button>

                {/* Button: علامة الدرع (أمان البيانات والنسخ) */}
                <button
                  id="security_backup_btn"
                  onClick={() => setIsSecurityModalOpen(true)}
                  className="w-8 h-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-400/40 flex items-center justify-center shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
                  title="أمان البيانات والنسخ الاحتياطي"
                  aria-label="أمان البيانات والنسخ الاحتياطي"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </button>
              </div>

              {/* Row 2 on mobile: كتابة الأسئلة - الجدول - أيقونة تلكرام - تثبيت */}
              <div className="flex flex-wrap items-center gap-1.5 sm:contents">
                {/* Button: كتابة الأسئلة */}
                <button
                  id="open_exam_writer_btn"
                  onClick={() => setActiveLayer('exam_writer')}
                  className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border border-violet-400/30 active:scale-95"
                  title="كتابة وتنضيد الأسئلة وتصديرها PDF"
                >
                  <FileEdit className="w-3.5 h-3.5 text-violet-100" />
                  <span>كتابة الأسئلة</span>
                </button>

                {/* Button: الجدول */}
                <button
                  id="weekly_schedule_btn"
                  onClick={() => setIsScheduleModalOpen(true)}
                  className="flex items-center gap-1.5 bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border border-cyan-400/30 active:scale-95"
                  title="جدول الدروس الأسبوعي"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-cyan-100" />
                  <span>الجدول</span>
                </button>

                {/* Button: أيقونة تلكرام */}
                <button
                  id="telegram_channel_btn"
                  onClick={() => setIsTelegramModalOpen(true)}
                  className="w-8 h-8 rounded-lg bg-[#229ED9]/25 hover:bg-[#229ED9]/40 text-[#5ec4f7] border border-[#229ED9]/50 flex items-center justify-center shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
                  title="قناتنا على تلكرام للتحديثات والشروحات"
                  aria-label="تلكرام"
                >
                  <TelegramIcon className="w-4 h-4" />
                </button>

                {/* Button: تثبيت */}
                {!isInstalled && (
                  <button
                    id="install_pwa_btn"
                    onClick={async () => {
                      if (isInstallable) {
                        const accepted = await install();
                        if (accepted) return;
                      }
                      setIsInstallGuideModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer border border-sky-400/35 active:scale-95"
                    title="تثبيت التطبيق في الهاتف أو الحاسوب"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-100" />
                    <span>تثبيت</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Selection Bar (اختيار السنة الدراسية، اختيار الصف، اختيار الشعبة) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* اختيار السنة الدراسية */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                اختيار السنة الدراسية:
              </label>
              <div className="relative">
                <select
                  id="select_academic_year"
                  value={currentYear?.id || ''}
                  onChange={(e) => {
                    const yrId = e.target.value;
                    setSelectedYearId(yrId);
                    const yr = academicYears.find((y) => y.id === yrId);
                    if (yr && yr.grades.length > 0) {
                      setSelectedGradeId(yr.grades[0].id);
                      if (yr.grades[0].sections.length > 0) {
                        setSelectedSectionId(yr.grades[0].sections[0].id);
                      }
                    }
                  }}
                  className="w-full bg-slate-50 hover:bg-white text-slate-800 text-xs font-bold py-2.5 px-3 border border-slate-300 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                >
                  {academicYears.length === 0 ? (
                    <option value="">لا توجد سنة دراسية</option>
                  ) : (
                    academicYears.map((yr) => (
                      <option key={yr.id} value={yr.id}>
                        السنة الدراسية: {yr.yearName}
                      </option>
                    ))
                  )}
                </select>
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-3 text-slate-500">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20">
                    <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                  </svg>
                </div>
              </div>
            </div>

            {/* اختيار الصف */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                اختيار الصف:
              </label>
              <div className="relative">
                <select
                  id="select_grade_level"
                  value={currentGrade?.id || ''}
                  onChange={(e) => {
                    const gId = e.target.value;
                    setSelectedGradeId(gId);
                    const gr = currentYear?.grades.find((g) => g.id === gId);
                    if (gr && gr.sections.length > 0) {
                      setSelectedSectionId(gr.sections[0].id);
                    } else {
                      setSelectedSectionId('');
                    }
                  }}
                  className="w-full bg-slate-50 hover:bg-white text-slate-800 text-xs font-bold py-2.5 px-3 border border-slate-300 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                >
                  {!currentYear?.grades.length ? (
                    <option value="">لا توجد صفوف</option>
                  ) : (
                    currentYear.grades.map((gr) => (
                      <option key={gr.id} value={gr.id}>
                        {gr.name}
                      </option>
                    ))
                  )}
                </select>
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-3 text-slate-500">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20">
                    <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                  </svg>
                </div>
              </div>
            </div>

            {/* اختيار الشعبة */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-600" />
                اختيار الشعبة:
              </label>
              <div className="relative">
                <select
                  id="select_class_section"
                  value={currentSection?.id || ''}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="w-full bg-slate-50 hover:bg-white text-slate-800 text-xs font-bold py-2.5 px-3 border border-slate-300 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors"
                >
                  {!currentGrade?.sections.length ? (
                    <option value="">لا توجد شعب</option>
                  ) : (
                    currentGrade.sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        شعبة ({sec.name}) - {sec.students.length} طالب
                      </option>
                    ))
                  )}
                </select>
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-3 text-slate-500">
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20">
                    <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Gradebook Table View */}
        {currentYear && currentGrade && currentSection ? (
          <GradebookTable
            currentYear={currentYear}
            currentGrade={currentGrade}
            currentSection={currentSection}
            structure={structure}
            scores={currentSectionScores}
            onUpdateScore={handleUpdateScore}
            onUpdateStudentScores={handleUpdateStudentScores}
            onSaveToStorage={handleSaveToStorage}
            lastSavedAt={lastSavedAt}
            studentNotes={studentNotes}
            onSaveNote={handleSaveNote}
            onDeleteNote={handleDeleteNote}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500">
            <School className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-sm">يرجى إضافة سنة دراسية وصف وشعبة للبدء في تدوين الدرجات.</p>
            <button
              onClick={() => setIsYearModalOpen(true)}
              className="mt-4 inline-flex items-center gap-2 bg-blue-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl"
            >
              <Calendar className="w-4 h-4" />
              إضافة السنة الدراسية الآن
            </button>
          </div>
        )}
      </main>

      {/* Modal 1: Year, Grades, Sections, Students Setup */}
      <YearSetupModal
        isOpen={isYearModalOpen}
        onClose={() => setIsYearModalOpen(false)}
        academicYears={academicYears}
        currentYearId={selectedYearId}
        onSaveYears={(updatedYears, newActiveYearId) => {
          setAcademicYears(updatedYears);
          setSelectedYearId(newActiveYearId);
          try {
            secureStorage.setItem(STORAGE_KEY_YEARS, updatedYears);
          } catch (e) {
            console.error(e);
          }
        }}
      />

      {/* Modal 2: Gradebook Structure & Formulas */}
      <GradebookStructureModal
        isOpen={isStructureModalOpen}
        onClose={() => setIsStructureModalOpen(false)}
        structure={globalStructure}
        academicYears={academicYears}
        currentYearId={selectedYearId}
        currentGradeId={selectedGradeId}
        currentSectionId={selectedSectionId}
        sectionStructures={sectionStructures}
        onSaveStructure={(newStructure, targetSectionKey) => {
          if (targetSectionKey) {
            setSectionStructures((prev) => {
              const next = { ...prev };
              if (newStructure === null) {
                delete next[targetSectionKey];
              } else {
                next[targetSectionKey] = newStructure;
              }
              try {
                secureStorage.setItem('teacher_section_structures_v1', next);
              } catch (e) {
                console.error(e);
              }
              return next;
            });
          } else if (newStructure !== null) {
            setGlobalStructure(newStructure);
            try {
              secureStorage.setItem(STORAGE_KEY_STRUCTURE, newStructure);
            } catch (e) {
              console.error(e);
            }
          }
        }}
      />

      {/* Modal 3: Security & Encrypted Backup / Restore / PWA Modal */}
      <SecurityBackupModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
        academicYears={academicYears}
        structure={globalStructure}
        sectionStructures={sectionStructures}
        allScores={allScores}
        studentNotes={studentNotes}
        weeklySchedule={weeklySchedule}
        examPapers={examPapers}
        onRestoreBackup={handleRestoreBackup}
      />

      {/* Modal 4: Account Registration & Cloud Sync Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onLoginSuccess={handleLoginSuccess}
        onLogoutSuccess={handleLogoutSuccess}
        currentLocalData={{
          years: academicYears,
          structure: globalStructure,
          sectionStructures,
          scores: allScores,
          studentNotes,
          weeklySchedule,
          examPapers,
        }}
        onDataSyncRequested={handleManualSync}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
      />

      {/* Modal 5: Weekly Lesson Schedule Modal (جدول الدروس) */}
      <WeeklyScheduleModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        currentYear={currentYear}
        scheduleForYear={currentYear ? weeklySchedule[currentYear.id] || {} : {}}
        onUpdateSchedule={(updatedYearSchedule) => {
          if (!currentYear) return;
          setWeeklySchedule((prev) => ({
            ...prev,
            [currentYear.id]: updatedYearSchedule,
          }));
        }}
      />

      {/* Modal 6: Telegram Channel Modal */}
      {isTelegramModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setIsTelegramModalOpen(false)}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[390px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#229ED9] to-[#1a87bd] px-4 py-3 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center border border-white/25">
                  <TelegramIcon className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-black">قناة التطبيق على تلكرام</h3>
                  <p className="text-[11px] text-sky-100" dir="ltr">@grader100</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTelegramModalOpen(false)}
                aria-label="إغلاق"
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <div className="px-3.5 py-4 text-center space-y-4">
              <p className="exam-arabic-paper font-['Scheherazade_New',serif] font-bold text-[13px] sm:text-[14.5px] text-slate-800 leading-relaxed space-y-0.5">
                <span className="block whitespace-nowrap">
                  للتواصل والاستفسار ولمشاهدة اخر تحديثات وشروحات التطبيق
                </span>
                <span className="block whitespace-nowrap">
                  يمكنكم متابعتنا على تطبيق تلكرام
                </span>
              </p>

              <div className="flex items-center gap-2 pt-1">
                <a
                  href="https://t.me/grader100"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setIsTelegramModalOpen(false)}
                  className="flex-1 inline-flex items-center justify-center gap-2 bg-[#229ED9] hover:bg-[#1b8bc2] text-white text-sm font-black py-2.5 px-4 rounded-xl shadow-sm transition-all active:scale-95"
                >
                  <TelegramIcon className="w-4 h-4 text-white" />
                  <span>اشتراك</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-85" />
                </a>
                <button
                  type="button"
                  onClick={() => setIsTelegramModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 7: PWA Install Guide Modal (Fallback for iOS Safari / browsers without prompt) */}
      {isInstallGuideModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setIsInstallGuideModalOpen(false)}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="bg-gradient-to-r from-blue-700 to-sky-600 px-4 py-3 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center border border-white/25">
                  <Smartphone className="w-4 h-4 text-white" />
                </div>
                <h3 className="text-sm font-black">تثبيت التطبيق على جهازك</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsInstallGuideModalOpen(false)}
                aria-label="إغلاق"
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              {isInIframe && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-2.5 font-semibold">
                  ملاحظة: يبدو أن التطبيق مفتوح داخل نافذة معاينة. لتثبيت التطبيق مباشرة على جهازك، افتح رابط التطبيق في نافذة المتصفح الرئيسية ثم اضغط على تثبيت.
                </div>
              )}

              {isIOS ? (
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="font-black text-slate-900">التثبيت على أجهزة آيفون وآيباد (Safari):</p>
                  <p className="flex items-center gap-1.5">
                    <span className="font-black text-blue-700">1.</span>
                    <span>اضغط على أيقونة المشاركة</span>
                    <Share className="w-3.5 h-3.5 text-blue-600 inline shrink-0" />
                    <span>في شريط المتصفح.</span>
                  </p>
                  <p>
                    <span className="font-black text-blue-700">2.</span> اختر{' '}
                    <strong>إضافة إلى الصفحة الرئيسية</strong> (Add to Home Screen) ثم اضغط <strong>إضافة</strong>.
                  </p>
                </div>
              ) : isMobile ? (
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="font-black text-slate-900">التثبيت على الهاتف (Android):</p>
                  <p>
                    <span className="font-black text-blue-700">1.</span> افتح قائمة المتصفح (⋮ أعلى الشاشة).
                  </p>
                  <p>
                    <span className="font-black text-blue-700">2.</span> اختر{' '}
                    <strong>تثبيت التطبيق</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="font-black text-slate-900">التثبيت على الحاسوب (Chrome / Edge):</p>
                  <p>
                    <span className="font-black text-blue-700">1.</span> اضغط على أيقونة التثبيت الموجودة في شريط العنوان أعلى المتصفح.
                  </p>
                  <p>
                    <span className="font-black text-blue-700">2.</span> أو من قائمة المتصفح (⋮) اختر{' '}
                    <strong>تثبيت سجل المدرس الإلكتروني</strong> (Install App).
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setIsInstallGuideModalOpen(false);
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black transition-colors cursor-pointer"
                  >
                    تثبيت الآن
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsInstallGuideModalOpen(false)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition-colors cursor-pointer"
                >
                  حسناً
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

