import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  MousePointerClick,
  PauseCircle,
  Plus,
  PlusCircle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type {
  AutoBalanceConfig,
  BlockedSlot,
  ClassOffer,
  DayCondensationBias,
  PlannedSemester,
  WorkloadCurve,
} from '../../types';
import {
  type CourseValidationIssue,
  computeGraduationForecast,
  validateScenarioTimeline,
} from '../../utils/dependencyGraph';
import { downloadFile, generateSemesterICS } from '../../utils/icsExport';
import {
  type CandidatePriority,
  type SolverResult,
  detectScheduleConflicts,
  getEffectiveBlockedSlotsForTerm,
  offerConflictsWithBlocked,
  offersConflict,
  solveSchedules,
} from '../../utils/scheduleSolver';
import {
  generateBalancedScenario,
  getAvailableGraduationTargets,
  getDefaultAutoBalanceConfig,
} from '../../utils/semesterBalancer';
import {
  DAY_ORDER,
  formatDuration,
  formatMinutes,
} from '../../utils/semesterUtils';
import { formatDifficultyValue } from '../../utils/storage';
import { WeeklyCalendarGrid } from '../builder/WeeklyCalendarGrid';
import { ClassOfferFormModal } from '../classes/ClassOfferFormModal';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { CoursePickerModal } from '../simulator/CoursePickerModal';
import { ScenarioManagerBar } from '../simulator/ScenarioManagerBar';
import { AutoBalanceModal } from './AutoBalanceModal';
import { BlockedSlotsModal } from './BlockedSlotsModal';

type ControlsSideTab = 'manual' | 'optimizer';

/**
 * Clean 3-Column + Collapsible Top Horizontal Semesters Bar Layout:
 * - Top Strip: Thin horizontal semesters bar (entire bar expands/collapses cleanly).
 * - Left Column: Quick Auto-Balance preferences + Confirm button (+ Advanced modal link).
 * - Center Column: Spacious Weekly Schedule Grid for the selected semester.
 * - Right Column: Class selection, per-semester Optimizer, and Blocked slots.
 */
export const PlannerWorkspaceTab: React.FC = () => {
  const {
    state,
    activeScenario,
    focusedSemesterForBuilder,
    setFocusedSemesterForBuilder,
    addSemester,
    removeSemester,
    addCourseToSemester,
    removeCourseFromSemester,
    moveCourseBetweenSemesters,
    postponeCourseAndSimulate,
    setCourseDifficulty,
    setSemesterCourseOffer,
    applyScheduleToSemester,
    updateSemesterBlockedSlots,
    updateSettings,
    createAutoBalancedScenario,
    pushToast,
  } = useAppState();

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>(
    focusedSemesterForBuilder ?? activeScenario.semesters[0]?.id ?? ''
  );
  // Entire horizontal semesters bar can expand/collapse
  const [semestersBarExpanded, setSemestersBarExpanded] = useState(false);

  // Quick left auto-balance config state (synced with saved settings)
  const [balanceCfg, setBalanceCfg] = useState<AutoBalanceConfig>(() =>
    getDefaultAutoBalanceConfig(state.settings)
  );
  const [advancedBalanceOpen, setAdvancedBalanceOpen] = useState(false);

  // Keep quick left panel synced when user edits via Advanced modal
  useEffect(() => {
    setBalanceCfg(getDefaultAutoBalanceConfig(state.settings));
  }, [state.settings.autoBalanceConfig, state.settings.maxCreditsLimit]);

  // Course Picker & Drag-and-drop state
  const [pickerTarget, setPickerTarget] = useState<{
    semesterId: string;
    semesterIndex: number;
    label: string;
  } | null>(null);
  const [dragPayload, setDragPayload] = useState<{
    courseCode: string;
    fromSemesterId: string;
  } | null>(null);
  const [dragOverSemId, setDragOverSemId] = useState<string | null>(null);

  // Right Controls state
  const [sideTab, setSideTab] = useState<ControlsSideTab>('manual');
  const [quickAddOfferCourse, setQuickAddOfferCourse] = useState<string | null>(null);

  // Optimizer state
  const [priorities, setPriorities] = useState<Record<string, CandidatePriority | 'ignore'>>({});
  const [extraCourseToAdd, setExtraCourseToAdd] = useState('');
  const [respectBlockedSlots, setRespectBlockedSlots] = useState(true);
  const [minimizeGaps, setMinimizeGaps] = useState(true);
  const [minimizeDays, setMinimizeDays] = useState(true);
  const [solverMode, setSolverMode] = useState<'zero_conflicts' | 'max_courses'>('zero_conflicts');
  const [balanceDifficulty, setBalanceDifficulty] = useState(true);
  const [maxHardCourses, setMaxHardCourses] = useState<number | null>(2);
  const [maxTotalDifficulty, setMaxTotalDifficulty] = useState<number | null>(null);
  const [targetMaxCourses, setTargetMaxCourses] = useState<number | null>(null);
  const [sortByDifficulty, setSortByDifficulty] = useState(true);
  const [solverResult, setSolverResult] = useState<SolverResult | null>(null);
  const [activeOptionIdx, setActiveOptionIdx] = useState(0);
  const [previewActive, setPreviewActive] = useState(false);

  // Global / multi-period blocked slots modal
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [blockedSectionOpen, setBlockedSectionOpen] = useState(true);

  useEffect(() => {
    if (focusedSemesterForBuilder) {
      setSelectedSemesterId(focusedSemesterForBuilder);
      setFocusedSemesterForBuilder(null);
    }
  }, [focusedSemesterForBuilder, setFocusedSemesterForBuilder]);

  const currentSemester = useMemo(() => {
    return (
      activeScenario.semesters.find((s) => s.id === selectedSemesterId) ??
      activeScenario.semesters[0] ??
      null
    );
  }, [activeScenario.semesters, selectedSemesterId]);

  const currentSemesterIndex = useMemo(() => {
    if (!currentSemester) return 0;
    return Math.max(
      0,
      activeScenario.semesters.findIndex((s) => s.id === currentSemester.id)
    );
  }, [activeScenario.semesters, currentSemester]);

  useEffect(() => {
    if (currentSemester && currentSemester.id !== selectedSemesterId) {
      setSelectedSemesterId(currentSemester.id);
    }
  }, [currentSemester, selectedSemesterId]);

  const currentSemCoursesKey = currentSemester
    ? currentSemester.selectedCourses.map((c) => c.courseCode).join(',')
    : '';

  useEffect(() => {
    setSolverResult(null);
    setPreviewActive(false);
    setActiveOptionIdx(0);
    if (!currentSemester) return;
    setPriorities((prev) => {
      const next: Record<string, CandidatePriority | 'ignore'> = {};
      for (const sel of currentSemester.selectedCourses) {
        next[sel.courseCode] = prev[sel.courseCode] ?? 'required';
      }
      return next;
    });
  }, [currentSemester?.id, currentSemCoursesKey]);

  const coursesMap = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
  );

  const offersById = useMemo(
    () => new Map(state.classOffers.map((o) => [o.id, o])),
    [state.classOffers]
  );

  const activeOffersByCourse = useMemo(() => {
    const map = new Map<string, ClassOffer[]>();
    for (const o of state.classOffers) {
      if (!o.active) continue;
      if (!map.has(o.courseCode)) map.set(o.courseCode, []);
      map.get(o.courseCode)!.push(o);
    }
    return map;
  }, [state.classOffers]);

  const validation = useMemo(
    () => validateScenarioTimeline(state.courses, activeScenario),
    [state.courses, activeScenario]
  );

  const forecast = useMemo(
    () => computeGraduationForecast(state.courses, activeScenario, state.settings),
    [state.courses, activeScenario, state.settings]
  );

  const globalBlockedSlots = useMemo(
    () => state.settings.blockedSlots ?? [],
    [state.settings.blockedSlots]
  );

  const effectiveBlockedSlots = useMemo(() => {
    if (!currentSemester) return globalBlockedSlots;
    return getEffectiveBlockedSlotsForTerm(
      currentSemester.termCode,
      globalBlockedSlots,
      currentSemester.blockedSlots
    );
  }, [currentSemester, globalBlockedSlots]);

  const sortedGlobalBlockedSlots = useMemo(() => {
    const dayIdx = new Map(DAY_ORDER.map((d, i) => [d, i]));
    return [...globalBlockedSlots].sort(
      (a, b) =>
        (dayIdx.get(a.day) ?? 99) - (dayIdx.get(b.day) ?? 99) ||
        a.startMinutes - b.startMinutes ||
        a.endMinutes - b.endMinutes
    );
  }, [globalBlockedSlots]);

  // Instant compact preview for the left quick auto-balance panel
  const balancePreview = useMemo(() => {
    return generateBalancedScenario(state.courses, state.settings, {
      ...balanceCfg,
      classOffers: state.classOffers,
      blockedSlots: globalBlockedSlots,
    });
  }, [state.courses, state.settings, state.classOffers, globalBlockedSlots, balanceCfg]);

  const graduationOptions = useMemo(
    () =>
      getAvailableGraduationTargets(
        state.courses,
        state.settings,
        balanceCfg.maxCreditsPerSemester
      ),
    [state.courses, state.settings, balanceCfg.maxCreditsPerSemester]
  );

  const getSelectedDifficulty = (sel: PlannedSemester['selectedCourses'][number]): number => {
    if (sel.classOfferId) {
      const offer = offersById.get(sel.classOfferId);
      if (typeof offer?.difficultyOverride === 'number') {
        return offer.difficultyOverride;
      }
    }
    return coursesMap.get(sel.courseCode)?.difficulty ?? 3;
  };

  const manualSelectedOffers = useMemo(() => {
    if (!currentSemester) return [];
    const list: { courseCode: string; offer: ClassOffer }[] = [];
    for (const sel of currentSemester.selectedCourses) {
      if (!sel.classOfferId) continue;
      const offer = offersById.get(sel.classOfferId);
      if (offer) list.push({ courseCode: sel.courseCode, offer });
    }
    return list;
  }, [currentSemester, offersById]);

  const activeSolution =
    previewActive && solverResult && solverResult.solutions[activeOptionIdx]
      ? solverResult.solutions[activeOptionIdx]
      : null;

  const displayedOffers = useMemo(() => {
    if (activeSolution) {
      return activeSolution.assignments.map((a) => ({
        courseCode: a.courseCode,
        offer: a.offer,
      }));
    }
    return manualSelectedOffers;
  }, [activeSolution, manualSelectedOffers]);

  const extraCoursesWithOffers = useMemo(() => {
    return state.courses.filter(
      (c) =>
        (activeOffersByCourse.get(c.code)?.length ?? 0) > 0 &&
        !(c.code in priorities)
    );
  }, [state.courses, activeOffersByCourse, priorities]);

  const handleConfirmAutoBalance = () => {
    createAutoBalancedScenario(balanceCfg);
  };

  const handleRunOptimizer = () => {
    if (!currentSemester) return;
    const candidates = Object.entries(priorities)
      .filter(([, p]) => p !== 'ignore')
      .map(([courseCode, p]) => ({
        courseCode,
        priority: p as CandidatePriority,
        difficulty: coursesMap.get(courseCode)?.difficulty ?? 3,
      }));

    if (candidates.length === 0) {
      pushToast({
        title: 'Selecione ao menos 1 disciplina',
        description: 'Marque disciplinas como Obrigatória ou Desejável para otimizar.',
        tone: 'warning',
      });
      return;
    }

    const res = solveSchedules({
      candidates,
      classOffers: state.classOffers,
      blockedSlots: effectiveBlockedSlots,
      preferences: {
        respectBlockedSlots,
        minimizeGaps,
        minimizeDays,
        mode: solverMode,
        maxResults: 25,
        balanceDifficulty,
        maxHardCourses: balanceDifficulty ? maxHardCourses : null,
        maxTotalDifficulty: balanceDifficulty ? maxTotalDifficulty : null,
        targetMaxCourses: balanceDifficulty ? targetMaxCourses : null,
        sortByDifficulty,
      },
    });

    setSolverResult(res);
    setActiveOptionIdx(0);
    setPreviewActive(res.solutions.length > 0);
  };

  const handleApplySolution = () => {
    if (!currentSemester || !activeSolution) return;
    applyScheduleToSemester(
      currentSemester.id,
      activeSolution.assignments.map((a) => ({
        courseCode: a.courseCode,
        classOfferId: a.offer.id,
      }))
    );
    setPreviewActive(false);
  };

  const handleExportIcs = () => {
    if (!currentSemester) return;
    const ics = generateSemesterICS(currentSemester, state.courses, state.classOffers);
    downloadFile(
      `grade-${currentSemester.termCode}.ics`,
      ics,
      'text/calendar;charset=utf-8'
    );
    pushToast({
      title: `Calendário ${currentSemester.termCode}.ics exportado`,
      description: 'Importe no Google Calendar, Outlook ou Apple Calendar.',
      tone: 'success',
    });
  };

  const handleAddGlobalBlockedSlots = (created: BlockedSlot[]) => {
    if (created.length === 0) return;
    updateSettings({
      blockedSlots: [...globalBlockedSlots, ...created],
    });
    pushToast({
      title: `${created.length} bloqueio(s) de horário salvo(s)`,
      description: 'Já aplicados à grade e ao Auto-Balanceador.',
      tone: 'success',
    });
  };

  const handleRemoveGlobalBlockedSlot = (id: string) => {
    updateSettings({
      blockedSlots: globalBlockedSlots.filter((b) => b.id !== id),
    });
  };

  const handleClearAllGlobalBlockedSlots = () => {
    updateSettings({ blockedSlots: [] });
    pushToast({
      title: 'Todos os bloqueios globais removidos',
      tone: 'info',
    });
  };

  const handleToggleBlockScopeAll = (blk: BlockedSlot) => {
    if (!currentSemester) return;
    const isAll = !blk.termCodes || blk.termCodes.length === 0;
    const nextList = globalBlockedSlots.map((item) => {
      if (item.id !== blk.id) return item;
      if (isAll) {
        return { ...item, termCodes: [currentSemester.termCode] };
      }
      const copy = { ...item };
      delete copy.termCodes;
      return copy;
    });
    updateSettings({ blockedSlots: nextList });
  };

  const handlePromoteLegacyBlockToGlobal = (blk: BlockedSlot) => {
    if (!currentSemester) return;
    const promoted: BlockedSlot = {
      ...blk,
      termCodes: undefined,
    };
    updateSettings({
      blockedSlots: [...globalBlockedSlots, promoted],
    });
    updateSemesterBlockedSlots(
      currentSemester.id,
      currentSemester.blockedSlots.filter((b) => b.id !== blk.id)
    );
    pushToast({
      title: 'Bloqueio movido para Global (todos os períodos)',
      tone: 'success',
    });
  };

  const handleRemoveLegacyBlockedSlot = (id: string) => {
    if (!currentSemester) return;
    updateSemesterBlockedSlots(
      currentSemester.id,
      currentSemester.blockedSlots.filter((b) => b.id !== id)
    );
  };

  const maxWarn = state.settings.maxCreditsWarning;
  const maxLimit = state.settings.maxCreditsLimit ?? 32;
  const previewLastTerm =
    balancePreview.scenario.semesters[balancePreview.scenario.semesters.length - 1]?.termCode ??
    '—';

  return (
    <div className="space-y-3">
      {/* 1. Compact Scenario Bar */}
      <ScenarioManagerBar forecast={forecast} totalIssues={validation.totalIssues} />

      {/* 2. Top Horizontal Semesters Bar (thin by default, entire bar expands/collapses) */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
        {/* Thin Compact Strip */}
        <div className="px-2.5 py-1.5 flex items-center gap-2">
          <div className="flex-1 overflow-x-auto flex items-center gap-1.5 py-0.5">
            {activeScenario.semesters.map((semester) => {
              const isSelected = currentSemester?.id === semester.id;
              const issuesMap =
                validation.issuesBySemesterAndCourse.get(semester.id) ??
                new Map<string, CourseValidationIssue[]>();
              const issueCount = Array.from(issuesMap.values()).reduce(
                (acc, arr) => acc + arr.length,
                0
              );
              const semOffers: { courseCode: string; offer: ClassOffer }[] = [];
              for (const sel of semester.selectedCourses) {
                if (!sel.classOfferId) continue;
                const off = offersById.get(sel.classOfferId);
                if (off) semOffers.push({ courseCode: sel.courseCode, offer: off });
              }
              const conflictCount = detectScheduleConflicts(
                semOffers,
                getEffectiveBlockedSlotsForTerm(
                  semester.termCode,
                  globalBlockedSlots,
                  semester.blockedSlots
                )
              ).conflicts.length;

              const totalCredits = semester.selectedCourses.reduce(
                (sum, sel) => sum + (coursesMap.get(sel.courseCode)?.credits.total ?? 0),
                0
              );
              const totalDifficulty =
                Math.round(
                  semester.selectedCourses.reduce(
                    (sum, sel) => sum + getSelectedDifficulty(sel),
                    0
                  ) * 10
                ) / 10;
              const isOverLimit = totalCredits > maxLimit;
              const isHighLoad = !isOverLimit && totalCredits > maxWarn;

              return (
                <button
                  key={semester.id}
                  type="button"
                  onClick={() => setSelectedSemesterId(semester.id)}
                  title={`${semester.label} · ${semester.selectedCourses.length} matérias · ${totalCredits}/${maxLimit} créditos · ${formatDifficultyValue(totalDifficulty)}★`}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-all cursor-pointer tabular-nums ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs font-semibold'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <span>{semester.termCode}</span>
                  <span
                    className={`text-[10px] ${
                      isSelected ? 'text-indigo-100' : 'text-zinc-400'
                    }`}
                  >
                    {semester.selectedCourses.length}m · {formatDifficultyValue(totalDifficulty)}★
                  </span>
                  {(isOverLimit || isHighLoad) && (
                    <span
                      className={`text-[9px] font-bold px-1 rounded ${
                        isOverLimit
                          ? 'bg-rose-500 text-white'
                          : isSelected
                            ? 'bg-amber-400 text-zinc-950'
                            : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {totalCredits}cr
                    </span>
                  )}
                  {(issueCount > 0 || conflictCount > 0) && (
                    <AlertTriangle
                      className={`w-3 h-3 ${
                        isSelected ? 'text-amber-300' : 'text-rose-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={addSemester}
              title="Adicionar novo semestre"
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 text-zinc-500 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSemestersBarExpanded((v) => !v)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            {semestersBarExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Recolher
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Expandir ({activeScenario.semesters.length})
              </>
            )}
          </button>
        </div>

        {/* Expanded Full Semesters Matrix (Horizontal Drag & Drop) */}
        {semestersBarExpanded && (
          <div className="border-t border-zinc-200 dark:border-zinc-800 p-3 bg-zinc-50/60 dark:bg-zinc-950/40 overflow-x-auto">
            <div className="inline-flex items-stretch gap-2.5 min-w-full">
              {activeScenario.semesters.map((semester, semIdx) => {
                const isSelected = currentSemester?.id === semester.id;
                const issuesMap =
                  validation.issuesBySemesterAndCourse.get(semester.id) ??
                  new Map<string, CourseValidationIssue[]>();
                const totalCredits = semester.selectedCourses.reduce(
                  (sum, sel) => sum + (coursesMap.get(sel.courseCode)?.credits.total ?? 0),
                  0
                );
                const totalDifficulty =
                  Math.round(
                    semester.selectedCourses.reduce(
                      (sum, sel) => sum + getSelectedDifficulty(sel),
                      0
                    ) * 10
                  ) / 10;
                const avgDifficulty =
                  semester.selectedCourses.length > 0
                    ? Math.round((totalDifficulty / semester.selectedCourses.length) * 10) / 10
                    : 0;
                const isOverLimit = totalCredits > maxLimit;
                const isHighLoad = !isOverLimit && totalCredits > maxWarn;
                const prevSem = semIdx > 0 ? activeScenario.semesters[semIdx - 1] : null;
                const nextSem =
                  semIdx < activeScenario.semesters.length - 1
                    ? activeScenario.semesters[semIdx + 1]
                    : null;

                return (
                  <div
                    key={semester.id}
                    onClick={() => setSelectedSemesterId(semester.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverSemId(semester.id);
                    }}
                    onDragLeave={() => setDragOverSemId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverSemId(null);
                      if (dragPayload) {
                        moveCourseBetweenSemesters(
                          dragPayload.fromSemesterId,
                          semester.id,
                          dragPayload.courseCode
                        );
                        setDragPayload(null);
                      }
                    }}
                    className={`w-60 shrink-0 rounded-xl border p-2.5 flex flex-col transition-all ${
                      dragOverSemId === semester.id
                        ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-500/5'
                        : isSelected
                          ? 'border-indigo-500 bg-white dark:bg-zinc-900 shadow-xs'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1 pb-2 mb-2 border-b border-zinc-200 dark:border-zinc-800">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {semester.label}
                        </div>
                        <div className="text-[10px] text-zinc-500 tabular-nums flex items-center gap-1.5 mt-0.5">
                          <span
                            className={
                              isOverLimit
                                ? 'text-rose-500 font-semibold'
                                : isHighLoad
                                  ? 'text-amber-500 font-semibold'
                                  : ''
                            }
                          >
                            {totalCredits}/{maxLimit} cr
                          </span>
                          <span>·</span>
                          <span>
                            {avgDifficulty.toFixed(1)}★ ({formatDifficultyValue(totalDifficulty)}★)
                          </span>
                        </div>
                      </div>
                      {activeScenario.semesters.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSemester(semester.id);
                          }}
                          title="Remover semestre"
                          className="p-1 rounded text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5 flex-1 max-h-56 overflow-y-auto pr-0.5">
                      {semester.selectedCourses.length === 0 ? (
                        <div className="py-5 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-400 text-center">
                          Arraste ou adicione
                        </div>
                      ) : (
                        semester.selectedCourses.map((sel) => {
                          const course = coursesMap.get(sel.courseCode);
                          const issues = issuesMap.get(sel.courseCode) ?? [];
                          const effDiff = getSelectedDifficulty(sel);
                          return (
                            <div
                              key={sel.courseCode}
                              draggable
                              onDragStart={() =>
                                setDragPayload({
                                  courseCode: sel.courseCode,
                                  fromSemesterId: semester.id,
                                })
                              }
                              className={`group rounded-lg border p-1.5 bg-zinc-50 dark:bg-zinc-950/60 cursor-grab active:cursor-grabbing ${
                                issues.length > 0
                                  ? 'border-rose-500/50 bg-rose-500/5'
                                  : 'border-zinc-200/80 dark:border-zinc-800'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 text-[10px]">
                                    <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                                      {sel.courseCode}
                                    </span>
                                    <span className="text-zinc-400 tabular-nums">
                                      {formatDifficultyValue(effDiff)}★
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                                    {course?.name ?? sel.courseCode}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeCourseFromSemester(semester.id, sel.courseCode);
                                  }}
                                  className="p-0.5 text-zinc-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>

                              {issues.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {issues.map((issue, idx) => (
                                    <div
                                      key={idx}
                                      className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-600 dark:text-rose-300 flex items-center justify-between gap-1"
                                    >
                                      <span className="truncate">{issue.message}</span>
                                      {issue.type === 'missing_coreq' && issue.relatedCode && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            addCourseToSemester(semester.id, issue.relatedCode!);
                                          }}
                                          className="shrink-0 inline-flex items-center gap-0.5 px-1 rounded bg-indigo-600 text-white cursor-pointer"
                                        >
                                          <PlusCircle className="w-2.5 h-2.5" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="mt-1 pt-1 border-t border-zinc-200/60 dark:border-zinc-800/70 flex items-center justify-between">
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    disabled={!prevSem}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (prevSem) {
                                        moveCourseBetweenSemesters(
                                          semester.id,
                                          prevSem.id,
                                          sel.courseCode
                                        );
                                      }
                                    }}
                                    title="Semestre anterior"
                                    className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowLeft className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!nextSem}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (nextSem) {
                                        moveCourseBetweenSemesters(
                                          semester.id,
                                          nextSem.id,
                                          sel.courseCode
                                        );
                                      }
                                    }}
                                    title="Próximo semestre"
                                    className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    postponeCourseAndSimulate(semIdx, sel.courseCode);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 cursor-pointer"
                                >
                                  <PauseCircle className="w-2.5 h-2.5" />
                                  Trancar
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickerTarget({
                          semesterId: semester.id,
                          semesterIndex: semIdx,
                          label: semester.label,
                        });
                      }}
                      className="mt-2 w-full flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-medium border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Disciplina
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Main 3-Column Area: Left Quick Auto-Balance | Center Schedule Grid | Right Class Options */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* LEFT COLUMN: Quick Auto-Balance Preferences + Confirm Button */}
        <div className="lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              Auto-Balancear
            </div>
            <button
              type="button"
              onClick={() => setAdvancedBalanceOpen(true)}
              title="Abrir regras avançadas (pares proibidos, critérios detalhados)"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              <SlidersHorizontal className="w-3 h-3" />
              Avançado
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {/* Target Graduation Term (Forces soft rules if needed) */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Meta de formatura (forçar data)
              </label>
              <select
                value={balanceCfg.targetGraduationTerm ?? 'auto'}
                onChange={(e) =>
                  setBalanceCfg((p) => ({
                    ...p,
                    targetGraduationTerm: e.target.value === 'auto' ? null : e.target.value,
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="auto">Automática (respeitar todas regras)</option>
                {graduationOptions.map((opt) => (
                  <option key={opt.termCode} value={opt.termCode}>
                    {opt.termCode} ({opt.semestersCount} sem
                    {opt.isMinimum ? ' · Mínimo' : ''})
                  </option>
                ))}
              </select>
            </div>

            {/* Target ★ (Primary) */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Meta de dificuldade (★) / semestre
              </label>
              <select
                value={
                  balanceCfg.targetDifficultyPerSemester === null
                    ? 'auto'
                    : String(balanceCfg.targetDifficultyPerSemester)
                }
                onChange={(e) =>
                  setBalanceCfg((p) => ({
                    ...p,
                    targetDifficultyPerSemester:
                      e.target.value === 'auto' ? null : Number(e.target.value),
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="auto">
                  Automático (~{formatDifficultyValue(balancePreview.effectiveTargetDifficulty)}★)
                </option>
                <option value="10">Leve (~10★)</option>
                <option value="12">Moderado-Leve (~12★)</option>
                <option value="14">Equilibrado (~14★)</option>
                <option value="16">Padrão (~16★)</option>
                <option value="18">Intenso (~18★)</option>
                <option value="20">Pesado (~20★)</option>
              </select>
            </div>

            {/* Max courses & Max credits */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Máx. matérias
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={balanceCfg.maxCoursesPerSemester}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({
                      ...p,
                      maxCoursesPerSemester: Math.max(1, Math.min(10, Number(e.target.value) || 6)),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Teto créditos
                </label>
                <input
                  type="number"
                  min={8}
                  max={60}
                  value={balanceCfg.maxCreditsPerSemester}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({
                      ...p,
                      maxCreditsPerSemester: Math.max(8, Number(e.target.value) || 32),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                />
              </div>
            </div>

            {/* Hard course threshold & max */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Difícil a partir
                </label>
                <select
                  value={String(balanceCfg.hardCourseThreshold)}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({ ...p, hardCourseThreshold: Number(e.target.value) }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                >
                  <option value="3.5">3.5★+</option>
                  <option value="4">4.0★+</option>
                  <option value="4.5">4.5★+</option>
                  <option value="5">5.0★</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Máx. difíceis
                </label>
                <select
                  value={
                    balanceCfg.maxHardCoursesPerSemester === null
                      ? 'none'
                      : String(balanceCfg.maxHardCoursesPerSemester)
                  }
                  onChange={(e) =>
                    setBalanceCfg((p) => ({
                      ...p,
                      maxHardCoursesPerSemester:
                        e.target.value === 'none' ? null : Number(e.target.value),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                >
                  <option value="1">Até 1</option>
                  <option value="2">Até 2</option>
                  <option value="3">Até 3</option>
                  <option value="none">Livre</option>
                </select>
              </div>
            </div>

            {/* Day Condensation Bias */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Condensação de dias (viés)
              </label>
              <div className="grid grid-cols-3 rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-[11px]">
                {(
                  [
                    { id: 'none', label: 'Off' },
                    { id: 'moderate', label: 'Moderado' },
                    { id: 'strong', label: 'Forte' },
                  ] as { id: DayCondensationBias; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setBalanceCfg((p) => ({ ...p, dayCondensationBias: opt.id }))
                    }
                    className={`py-1.5 font-medium cursor-pointer transition-colors ${
                      balanceCfg.dayCondensationBias === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Workload Curve over time (heavier early -> lighter late for internship) */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Curva de carga (Estágio no final)
              </label>
              <div className="grid grid-cols-3 rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-[11px]">
                {(
                  [
                    { id: 'balanced', label: 'Uniforme', tip: 'Mesma carga média em todos os períodos' },
                    { id: 'front_loaded', label: 'Leve no fim', tip: 'Mais pesado agora, mais leve nos últimos períodos (estágio)' },
                    { id: 'strong_front_loaded', label: 'Estágio ++', tip: 'Concentra matérias difíceis agora para deixar o final bem leve' },
                  ] as { id: WorkloadCurve; label: string; tip: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.tip}
                    onClick={() => setBalanceCfg((p) => ({ ...p, workloadCurve: opt.id }))}
                    className={`py-1.5 font-medium cursor-pointer transition-colors ${
                      balanceCfg.workloadCurve === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Checkboxes */}
            <div className="space-y-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
              <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={balanceCfg.respectSchedules}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({ ...p, respectSchedules: e.target.checked }))
                  }
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Viabilidade de horários (0 choques)
              </label>
              {balanceCfg.respectSchedules && (
                <div className="flex items-center justify-between gap-1 pl-4">
                  <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={balanceCfg.respectBlockedSlots}
                      onChange={(e) =>
                        setBalanceCfg((p) => ({ ...p, respectBlockedSlots: e.target.checked }))
                      }
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Respeitar bloqueios ({globalBlockedSlots.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setBlockedModalOpen(true)}
                    className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
                  >
                    + na grade
                  </button>
                </div>
              )}
              <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={balanceCfg.prioritizeCriticalPath}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({ ...p, prioritizeCriticalPath: e.target.checked }))
                  }
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Priorizar Caminho Crítico
              </label>
              <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={balanceCfg.lowPriorityNoUnlock}
                  onChange={(e) =>
                    setBalanceCfg((p) => ({ ...p, lowPriorityNoUnlock: e.target.checked }))
                  }
                  className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                />
                Baixa prioridade p/ Destrava 0
              </label>
            </div>

            {balanceCfg.avoidPairs.length > 0 && (
              <button
                type="button"
                onClick={() => setAdvancedBalanceOpen(true)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
              >
                {balanceCfg.avoidPairs.length} par(es) proibido(s) junto · editar
              </button>
            )}

            {/* Mini Live Preview + Confirm Button */}
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span>Prévia: {balancePreview.scenario.semesters.length} semestres</span>
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                  Fim: {previewLastTerm}
                </span>
              </div>

              {balancePreview.relaxedRules.length > 0 && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2 py-1.5 text-[10px] text-amber-800 dark:text-amber-300 leading-snug">
                  <strong>Para formar em {balanceCfg.targetGraduationTerm}:</strong> flexibilizou{' '}
                  {balancePreview.relaxedRules[balancePreview.relaxedRules.length - 1]}.
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmAutoBalance}
                className="w-full py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Confirmar e Balancear
              </button>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: Spacious Weekly Schedule Grid */}
        <div className="lg:col-span-6 space-y-2.5">
          {currentSemester ? (
            <>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {currentSemester.label}
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {manualSelectedOffers.length}/{currentSemester.selectedCourses.length} turmas
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPickerTarget({
                        semesterId: currentSemester.id,
                        semesterIndex: currentSemesterIndex,
                        label: currentSemester.label,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Matéria
                  </button>

                  <label className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.settings.showSaturday}
                      onChange={(e) => updateSettings({ showSaturday: e.target.checked })}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Sáb
                  </label>

                  <button
                    type="button"
                    onClick={handleExportIcs}
                    disabled={manualSelectedOffers.length === 0}
                    title="Exportar horários deste semestre (.ics)"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-500" />
                    .ics
                  </button>
                </div>
              </div>

              {previewActive && activeSolution && (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-indigo-800 dark:text-indigo-200">
                    Preview <strong>Opção {activeOptionIdx + 1}</strong> (
                    {activeSolution.explanation})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewActive(false)}
                      className="px-2.5 py-1 rounded-md border border-indigo-500/30 hover:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 cursor-pointer"
                    >
                      Sair
                    </button>
                    <button
                      type="button"
                      onClick={handleApplySolution}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              )}

              <WeeklyCalendarGrid
                selectedOffers={displayedOffers}
                blockedSlots={effectiveBlockedSlots}
                coursesMap={coursesMap}
                showSaturday={state.settings.showSaturday}
                isPreview={previewActive}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
              Clique em "+" na barra de semestres acima para criar um semestre.
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Class Options (Turmas / Otimizador) */}
        {currentSemester && (
          <div className="lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="grid grid-cols-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  setSideTab('manual');
                  setPreviewActive(false);
                }}
                className={`py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  sideTab === 'manual'
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900/80'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                Turmas ({currentSemester.selectedCourses.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('optimizer')}
                className={`py-2 text-xs font-medium border-b-2 transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
                  sideTab === 'optimizer'
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900/80'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <Wand2 className="w-3 h-3" />
                Otimizar
              </button>
            </div>

            <div className="p-3 space-y-2.5 max-h-[calc(100vh-240px)] overflow-y-auto">
              {/* TAB 1: TURMAS */}
              {sideTab === 'manual' && (
                <>
                  {currentSemester.selectedCourses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500">
                      Nenhuma matéria neste semestre. Clique em <strong>+ Matéria</strong> acima.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {currentSemester.selectedCourses.map((sel) => {
                        const course = coursesMap.get(sel.courseCode);
                        const offers = activeOffersByCourse.get(sel.courseCode) ?? [];
                        const otherSelectedOffers = manualSelectedOffers.filter(
                          (o) => o.courseCode !== sel.courseCode
                        );

                        return (
                          <div
                            key={sel.courseCode}
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="min-w-0">
                                <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                  {sel.courseCode}
                                </span>{' '}
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {course?.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setQuickAddOfferCourse(sel.courseCode)}
                                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  +Turma
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeCourseFromSemester(currentSemester.id, sel.courseCode)
                                  }
                                  title="Remover matéria deste semestre"
                                  className="p-0.5 text-zinc-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {offers.length === 0 ? (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center justify-between">
                                <span>Sem turma ativa.</span>
                                <button
                                  type="button"
                                  onClick={() => setQuickAddOfferCourse(sel.courseCode)}
                                  className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-medium cursor-pointer"
                                >
                                  Cadastrar
                                </button>
                              </div>
                            ) : (
                              <select
                                value={sel.classOfferId ?? ''}
                                onChange={(e) =>
                                  setSemesterCourseOffer(
                                    currentSemester.id,
                                    sel.courseCode,
                                    e.target.value || null
                                  )
                                }
                                aria-label={`Turma para ${sel.courseCode}`}
                                className="w-full px-2 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                              >
                                <option value="">— Sem turma —</option>
                                {offers.map((off) => {
                                  const collidesCourse = otherSelectedOffers.some((other) =>
                                    offersConflict(off, other.offer)
                                  );
                                  const collidesBlk = offerConflictsWithBlocked(
                                    off,
                                    effectiveBlockedSlots
                                  );
                                  const slotsLabel = off.slots
                                    .map(
                                      (s) =>
                                        `${s.day} ${formatMinutes(s.startMinutes)}-${formatMinutes(
                                          s.endMinutes
                                        )}`
                                    )
                                    .join(', ');
                                  return (
                                    <option key={off.id} value={off.id}>
                                      {collidesCourse || collidesBlk ? '⚠ [CHOQUE] ' : ''}
                                      {off.name}
                                      {off.professor ? ` · ${off.professor}` : ''}
                                      {typeof off.difficultyOverride === 'number'
                                        ? ` [${formatDifficultyValue(off.difficultyOverride)}★]`
                                        : ''}{' '}
                                      ({slotsLabel})
                                    </option>
                                  );
                                })}
                              </select>
                            )}

                            {course && (
                              <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 dark:border-zinc-800/60">
                                <span
                                  className={`text-[10px] px-1.5 py-0.2 rounded border font-medium ${getDifficultyBadgeColors(
                                    course.difficulty
                                  )}`}
                                >
                                  <Star className="w-2.5 h-2.5 inline fill-current mr-0.5" />
                                  {formatDifficultyValue(course.difficulty)}
                                </span>
                                <StarRating
                                  value={course.difficulty}
                                  onChange={(val) => setCourseDifficulty(course.code, val)}
                                  size="xs"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: OPTIMIZER */}
              {sideTab === 'optimizer' && (
                <div className="space-y-2.5">
                  <div className="space-y-1.5">
                    {Object.keys(priorities).map((code) => {
                      const course = coursesMap.get(code);
                      const offerCount = activeOffersByCourse.get(code)?.length ?? 0;
                      const prio = priorities[code];
                      return (
                        <div
                          key={code}
                          className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-2 py-1.5 flex items-center justify-between gap-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-zinc-900 dark:text-zinc-100 truncate">
                              {code}{' '}
                              <span className="font-sans font-normal text-[10px] text-zinc-400">
                                ({offerCount}t)
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-500 truncate">
                              {course?.name}
                            </div>
                          </div>
                          <div className="flex rounded border border-zinc-200 dark:border-zinc-700 overflow-hidden shrink-0 text-[10px]">
                            {(['required', 'optional', 'ignore'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setPriorities((p) => ({ ...p, [code]: opt }))}
                                className={`px-1.5 py-0.5 cursor-pointer ${
                                  prio === opt
                                    ? opt === 'required'
                                      ? 'bg-indigo-600 text-white'
                                      : opt === 'optional'
                                        ? 'bg-sky-600 text-white'
                                        : 'bg-zinc-600 text-white'
                                    : 'bg-white dark:bg-zinc-900 text-zinc-500'
                                }`}
                              >
                                {opt === 'required' ? 'Obr' : opt === 'optional' ? 'Des' : 'Ign'}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {extraCoursesWithOffers.length > 0 && (
                    <div className="flex gap-1">
                      <select
                        value={extraCourseToAdd}
                        onChange={(e) => setExtraCourseToAdd(e.target.value)}
                        className="flex-1 px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      >
                        <option value="">+ Testar matéria...</option>
                        {extraCoursesWithOffers.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!extraCourseToAdd}
                        onClick={() => {
                          if (!extraCourseToAdd) return;
                          setPriorities((p) => ({ ...p, [extraCourseToAdd]: 'optional' }));
                          setExtraCourseToAdd('');
                        }}
                        className="px-2 py-1 rounded-lg text-xs bg-zinc-200 dark:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}

                  <div className="space-y-1 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={respectBlockedSlots}
                        onChange={(e) => setRespectBlockedSlots(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Respeitar bloqueios
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={minimizeDays}
                        onChange={(e) => setMinimizeDays(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Condensar dias na semana
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={minimizeGaps}
                        onChange={(e) => setMinimizeGaps(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Minimizar janelas
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sortByDifficulty}
                        onChange={(e) => setSortByDifficulty(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Mais fáceis primeiro (★)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={balanceDifficulty}
                        onChange={(e) => setBalanceDifficulty(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Limitar difíceis / teto ★
                    </label>
                    {balanceDifficulty && (
                      <div className="grid grid-cols-3 gap-1 pt-1">
                        <select
                          value={maxHardCourses === null ? 'none' : String(maxHardCourses)}
                          onChange={(e) =>
                            setMaxHardCourses(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          title="Máximo de matérias 4–5★"
                          className="px-1 py-1 text-[10px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                        >
                          <option value="none">Dif:∞</option>
                          <option value="1">1 dif</option>
                          <option value="2">2 dif</option>
                          <option value="3">3 dif</option>
                        </select>
                        <select
                          value={
                            maxTotalDifficulty === null ? 'none' : String(maxTotalDifficulty)
                          }
                          onChange={(e) =>
                            setMaxTotalDifficulty(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          title="Teto total de estrelas"
                          className="px-1 py-1 text-[10px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                        >
                          <option value="none">★:∞</option>
                          <option value="12">12★</option>
                          <option value="15">15★</option>
                          <option value="18">18★</option>
                        </select>
                        <select
                          value={targetMaxCourses === null ? 'none' : String(targetMaxCourses)}
                          onChange={(e) =>
                            setTargetMaxCourses(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          title="Máximo de matérias"
                          className="px-1 py-1 text-[10px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                        >
                          <option value="none">Mat:∞</option>
                          <option value="4">≤4m</option>
                          <option value="5">≤5m</option>
                          <option value="6">≤6m</option>
                        </select>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => setSolverMode('zero_conflicts')}
                        className={`py-1 rounded border text-[10px] font-medium cursor-pointer ${
                          solverMode === 'zero_conflicts'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        0 Conflitos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSolverMode('max_courses')}
                        className={`py-1 rounded border text-[10px] font-medium cursor-pointer ${
                          solverMode === 'max_courses'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        Máx. Possível
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunOptimizer}
                    className="w-full py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Otimizar Este Semestre
                  </button>

                  {solverResult && (
                    <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                      {solverResult.solutions.length === 0 ? (
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-[11px] text-rose-600 dark:text-rose-400">
                          Sem grade sem conflito. Tente <strong>Máx. Possível</strong>.
                        </div>
                      ) : (
                        <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/30 p-2 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                            <span>
                              Opção {activeOptionIdx + 1}/{solverResult.solutions.length}
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                disabled={activeOptionIdx === 0}
                                onClick={() => setActiveOptionIdx((i) => Math.max(0, i - 1))}
                                className="p-0.5 rounded border border-indigo-500/30 disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={activeOptionIdx >= solverResult.solutions.length - 1}
                                onClick={() =>
                                  setActiveOptionIdx((i) =>
                                    Math.min(solverResult.solutions.length - 1, i + 1)
                                  )
                                }
                                className="p-0.5 rounded border border-indigo-500/30 disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          {activeSolution && (
                            <>
                              <div className="text-[10px] text-zinc-700 dark:text-zinc-200">
                                {activeSolution.explanation}
                              </div>
                              <button
                                type="button"
                                onClick={handleApplySolution}
                                className="w-full py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                              >
                                Aplicar esta grade
                              </button>
                              {solverResult.solutions.length > 1 && (
                                <div className="max-h-28 overflow-y-auto space-y-1">
                                  {solverResult.solutions.slice(0, 8).map((sol, idx) => (
                                    <button
                                      key={sol.id}
                                      type="button"
                                      onClick={() => {
                                        setActiveOptionIdx(idx);
                                        setPreviewActive(true);
                                      }}
                                      className={`w-full text-left px-2 py-1 rounded text-[10px] flex justify-between cursor-pointer ${
                                        idx === activeOptionIdx
                                          ? 'bg-indigo-600 text-white'
                                          : 'bg-white/70 dark:bg-zinc-900/70'
                                      }`}
                                    >
                                      <span>
                                        #{idx + 1} · {sol.metrics.daysCount}d ·{' '}
                                        {sol.metrics.gapMinutes === 0
                                          ? '0h'
                                          : formatDuration(sol.metrics.gapMinutes)}
                                      </span>
                                      <span className="font-mono">
                                        {sol.metrics.averageDifficulty.toFixed(1)}★
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. DEDICATED BOTTOM PANEL: GLOBAL & MULTI-PERIOD BLOCKED SLOTS */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setBlockedSectionOpen((v) => !v)}
            className="inline-flex items-center gap-2 text-left cursor-pointer"
          >
            <Ban className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Horários Proibidos (Global &amp; Multi-período)
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 tabular-nums">
              {globalBlockedSlots.length} regra(s)
              {currentSemester ? ` · ${effectiveBlockedSlots.length} em ${currentSemester.termCode}` : ''}
            </span>
            {blockedSectionOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={balanceCfg.respectBlockedSlots}
                onChange={(e) =>
                  setBalanceCfg((p) => ({ ...p, respectBlockedSlots: e.target.checked }))
                }
                className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
              />
              Respeitar no Auto-Balanceador
            </label>

            {globalBlockedSlots.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllGlobalBlockedSlots}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:text-rose-600 hover:border-rose-500/40 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Limpar todos
              </button>
            )}

            <button
              type="button"
              onClick={() => setBlockedModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer transition-colors"
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Selecionar na Grade
            </button>
          </div>
        </div>

        {blockedSectionOpen && (
          <div className="p-3.5 space-y-3">
            {sortedGlobalBlockedSlots.length === 0 &&
            (!currentSemester || currentSemester.blockedSlots.length === 0) ? (
              <div className="py-4 px-3 rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <div>
                  Nenhum horário proibido cadastrado. Bloqueios aqui funcionam em{' '}
                  <strong>vários períodos</strong>, não exigem motivo e são respeitados pelo{' '}
                  <strong>Auto-Balanceador</strong>, pelo <strong>Otimizador</strong> e pelo{' '}
                  <strong>Dossiê p/ IA</strong>.
                </div>
                <button
                  type="button"
                  onClick={() => setBlockedModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Pintar horários proibidos
                </button>
              </div>
            ) : (
              <>
                {sortedGlobalBlockedSlots.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                    {sortedGlobalBlockedSlots.map((blk) => {
                      const isAllTerms = !blk.termCodes || blk.termCodes.length === 0;
                      const appliesToCurrent =
                        !currentSemester ||
                        isAllTerms ||
                        blk.termCodes!.includes(currentSemester.termCode);

                      return (
                        <div
                          key={blk.id}
                          className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 text-xs transition-opacity ${
                            appliesToCurrent
                              ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40'
                              : 'border-zinc-200/60 dark:border-zinc-800/60 bg-zinc-50/30 dark:bg-zinc-950/20 opacity-60'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                                {blk.day} {formatMinutes(blk.startMinutes)}–{formatMinutes(blk.endMinutes)}
                              </span>
                              {blk.label.trim() && (
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[140px]">
                                  · {blk.label.trim()}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleToggleBlockScopeAll(blk)}
                                title={
                                  isAllTerms
                                    ? `Clique para restringir apenas a ${currentSemester?.termCode ?? 'este período'}`
                                    : 'Clique para aplicar em todos os períodos'
                                }
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                                  isAllTerms
                                    ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20'
                                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                                }`}
                              >
                                <Calendar className="w-2.5 h-2.5" />
                                {isAllTerms ? 'Todos os períodos' : blk.termCodes!.join(', ')}
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveGlobalBlockedSlot(blk.id)}
                            title="Remover bloqueio"
                            className="p-1 rounded text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Legacy per-semester blocked slots (if any existed before this refactor) */}
                {currentSemester && currentSemester.blockedSlots.length > 0 && (
                  <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70 space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Bloqueios antigos presos apenas em {currentSemester.termCode}:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {currentSemester.blockedSlots.map((b) => (
                        <div
                          key={b.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1 text-xs"
                        >
                          <span className="font-mono font-semibold">
                            {b.day} {formatMinutes(b.startMinutes)}–{formatMinutes(b.endMinutes)}
                          </span>
                          {b.label.trim() && (
                            <span className="text-zinc-500">{b.label}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePromoteLegacyBlockToGlobal(b)}
                            className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Tornar global
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveLegacyBlockedSlot(b.id)}
                            className="text-zinc-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      {blockedModalOpen && (
        <BlockedSlotsModal
          existingBlockedSlots={globalBlockedSlots}
          currentSemesterLabel={state.settings.currentSemesterLabel}
          scenarioTermCodes={activeScenario.semesters.map((s) => s.termCode)}
          defaultShowSaturday={state.settings.showSaturday}
          onSave={handleAddGlobalBlockedSlots}
          onClose={() => setBlockedModalOpen(false)}
        />
      )}
      {pickerTarget && (
        <CoursePickerModal
          semesterId={pickerTarget.semesterId}
          semesterIndex={pickerTarget.semesterIndex}
          semesterLabel={pickerTarget.label}
          onClose={() => setPickerTarget(null)}
        />
      )}

      {quickAddOfferCourse && (
        <ClassOfferFormModal
          courseCode={quickAddOfferCourse}
          offer={null}
          onClose={() => setQuickAddOfferCourse(null)}
          onSaved={(created) => {
            if (currentSemester) {
              setSemesterCourseOffer(currentSemester.id, quickAddOfferCourse, created.id);
            }
          }}
        />
      )}

      {advancedBalanceOpen && (
        <AutoBalanceModal onClose={() => setAdvancedBalanceOpen(false)} />
      )}
    </div>
  );
};
