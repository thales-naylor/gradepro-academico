import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  PanelRightClose,
  PanelRightOpen,
  PauseCircle,
  Plus,
  PlusCircle,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { BlockedSlot, ClassOffer, DayOfWeek, PlannedSemester } from '../../types';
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
  offerConflictsWithBlocked,
  offersConflict,
  solveSchedules,
} from '../../utils/scheduleSolver';
import {
  DAY_ORDER,
  formatDuration,
  formatMinutes,
  parseTimeToMinutes,
  uid,
} from '../../utils/semesterUtils';
import { formatDifficultyValue } from '../../utils/storage';
import { WeeklyCalendarGrid } from '../builder/WeeklyCalendarGrid';
import { ClassOfferFormModal } from '../classes/ClassOfferFormModal';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { CoursePickerModal } from '../simulator/CoursePickerModal';
import { ScenarioManagerBar } from '../simulator/ScenarioManagerBar';

type ControlsSideTab = 'manual' | 'optimizer' | 'blocked';

/**
 * Unified Planner & Schedule Workspace:
 * - Left: Vertical collapsible/expandable semesters stack (click a semester to load its schedule).
 * - Center: Live Weekly Calendar Grid for the active semester.
 * - Right: Schedule manipulation (Manual class selection, Branch-and-Bound Optimizer, Blocked slots).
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
    pushToast,
  } = useAppState();

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>(
    focusedSemesterForBuilder ?? activeScenario.semesters[0]?.id ?? ''
  );
  const [expandedSemesters, setExpandedSemesters] = useState<Record<string, boolean>>(() => {
    const firstId = focusedSemesterForBuilder ?? activeScenario.semesters[0]?.id;
    return firstId ? { [firstId]: true } : {};
  });
  const [rightPanelOpen, setRightPanelOpen] = useState(true);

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

  // Blocked slot creation form
  const [blkDay, setBlkDay] = useState<DayOfWeek>('SEX');
  const [blkStart, setBlkStart] = useState('08:00');
  const [blkEnd, setBlkEnd] = useState('12:00');
  const [blkLabel, setBlkLabel] = useState('Estágio / Livre');

  useEffect(() => {
    if (focusedSemesterForBuilder) {
      setSelectedSemesterId(focusedSemesterForBuilder);
      setExpandedSemesters((prev) => ({ ...prev, [focusedSemesterForBuilder]: true }));
      setFocusedSemesterForBuilder(null);
    }
  }, [focusedSemesterForBuilder, setFocusedSemesterForBuilder]);

  // Keep selectedSemesterId valid when switching scenarios/catalogs
  const currentSemester = useMemo(() => {
    return (
      activeScenario.semesters.find((s) => s.id === selectedSemesterId) ??
      activeScenario.semesters[0] ??
      null
    );
  }, [activeScenario.semesters, selectedSemesterId]);

  useEffect(() => {
    if (currentSemester && currentSemester.id !== selectedSemesterId) {
      setSelectedSemesterId(currentSemester.id);
      setExpandedSemesters((prev) => ({ ...prev, [currentSemester.id]: true }));
    }
  }, [currentSemester, selectedSemesterId]);

  // Sync optimizer candidate list when switching semester or adding/removing courses in the semester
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

  // Per-semester stats for the vertical list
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

  const allExpanded =
    activeScenario.semesters.length > 0 &&
    activeScenario.semesters.every((s) => Boolean(expandedSemesters[s.id]));

  const toggleAllExpanded = () => {
    if (allExpanded) {
      setExpandedSemesters({});
    } else {
      const map: Record<string, boolean> = {};
      for (const s of activeScenario.semesters) map[s.id] = true;
      setExpandedSemesters(map);
    }
  };

  const handleSelectSemester = (semId: string) => {
    setSelectedSemesterId(semId);
    setExpandedSemesters((prev) => ({ ...prev, [semId]: true }));
  };

  const handleToggleExpand = (e: React.MouseEvent, semId: string) => {
    e.stopPropagation();
    setExpandedSemesters((prev) => ({ ...prev, [semId]: !prev[semId] }));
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
      blockedSlots: currentSemester.blockedSlots,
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

  const handleAddBlockedSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSemester) return;
    const startMinutes = parseTimeToMinutes(blkStart);
    const endMinutes = parseTimeToMinutes(blkEnd);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      pushToast({
        title: 'Horário de bloqueio inválido',
        description: 'O horário final deve ser maior que o inicial.',
        tone: 'error',
      });
      return;
    }
    const newBlock: BlockedSlot = {
      id: uid('blk'),
      day: blkDay,
      startMinutes,
      endMinutes,
      label: blkLabel.trim() || 'Bloqueado',
    };
    updateSemesterBlockedSlots(currentSemester.id, [
      ...currentSemester.blockedSlots,
      newBlock,
    ]);
  };

  const handleRemoveBlockedSlot = (id: string) => {
    if (!currentSemester) return;
    updateSemesterBlockedSlots(
      currentSemester.id,
      currentSemester.blockedSlots.filter((b) => b.id !== id)
    );
  };

  const maxWarn = state.settings.maxCreditsWarning;
  const maxLimit = state.settings.maxCreditsLimit ?? 32;

  return (
    <div>
      {/* Scenario Bar + Auto-Balance + Forecast */}
      <ScenarioManagerBar forecast={forecast} totalIssues={validation.totalIssues} />

      {/* 3-Column Unified Workspace: Vertical Semesters | Weekly Schedule | Grade Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* LEFT COLUMN: Vertical Collapsible Semesters Stack */}
        <div className="lg:col-span-3 space-y-2.5 lg:max-h-[calc(100vh-170px)] lg:overflow-y-auto lg:pr-1">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Semestres ({activeScenario.semesters.length})
            </span>
            <button
              type="button"
              onClick={toggleAllExpanded}
              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {allExpanded ? 'Recolher todos' : 'Expandir todos'}
            </button>
          </div>

          {activeScenario.semesters.map((semester, semIdx) => {
            const isSelected = currentSemester?.id === semester.id;
            const isExpanded = Boolean(expandedSemesters[semester.id]);
            const issuesMap =
              validation.issuesBySemesterAndCourse.get(semester.id) ??
              new Map<string, CourseValidationIssue[]>();
            const issueCount = Array.from(issuesMap.values()).reduce(
              (acc, arr) => acc + arr.length,
              0
            );

            const semSelectedOffers: { courseCode: string; offer: ClassOffer }[] = [];
            for (const sel of semester.selectedCourses) {
              if (!sel.classOfferId) continue;
              const off = offersById.get(sel.classOfferId);
              if (off) semSelectedOffers.push({ courseCode: sel.courseCode, offer: off });
            }
            const conflictCount = detectScheduleConflicts(
              semSelectedOffers,
              semester.blockedSlots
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
            const avgDifficulty =
              semester.selectedCourses.length > 0
                ? Math.round((totalDifficulty / semester.selectedCourses.length) * 10) / 10
                : 0;

            const isOverLimit = totalCredits > maxLimit;
            const isHighLoad = !isOverLimit && totalCredits > maxWarn;
            const loadRatio = Math.min(
              100,
              Math.round((totalCredits / Math.max(1, maxLimit)) * 100)
            );

            const prevSem = semIdx > 0 ? activeScenario.semesters[semIdx - 1] : null;
            const nextSem =
              semIdx < activeScenario.semesters.length - 1
                ? activeScenario.semesters[semIdx + 1]
                : null;

            return (
              <div
                key={semester.id}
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
                className={`rounded-xl border transition-all ${
                  dragOverSemId === semester.id
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-500/5'
                    : isSelected
                      ? 'border-indigo-500/80 bg-white dark:bg-zinc-900 shadow-sm ring-1 ring-indigo-500/20'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white/75 dark:bg-zinc-900/50 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                {/* Clickable Semester Header */}
                <div
                  onClick={() => handleSelectSemester(semester.id)}
                  className="p-2.5 cursor-pointer select-none space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => handleToggleExpand(e, semester.id)}
                        title={isExpanded ? 'Recolher semestre' : 'Expandir semestre'}
                        className="p-0.5 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer shrink-0"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {semester.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {(issueCount > 0 || conflictCount > 0) && (
                        <span
                          title={`${issueCount} alerta(s) de pré-requisito · ${conflictCount} choque(s) de horário`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-semibold tabular-nums"
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {issueCount + conflictCount}
                        </span>
                      )}
                      {activeScenario.semesters.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSemester(semester.id);
                          }}
                          title="Remover semestre"
                          className="p-1 rounded text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Compact Metrics Row */}
                  <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums pl-5">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {semester.selectedCourses.length} mat ·{' '}
                      <span
                        title={
                          isOverLimit
                            ? `Acima do teto máximo permitido (${maxLimit} cr)`
                            : isHighLoad
                              ? `Alerta de carga alta: acima de ${maxWarn} cr (teto real: ${maxLimit} cr)`
                              : `Dentro da carga recomendada (alerta > ${maxWarn} cr · teto ${maxLimit} cr)`
                        }
                        className={
                          isOverLimit
                            ? 'text-rose-500 font-semibold'
                            : isHighLoad
                              ? 'text-amber-500 font-semibold'
                              : ''
                        }
                      >
                        {totalCredits}/{maxLimit} cr{isHighLoad ? ' ⚠' : ''}
                      </span>
                    </span>
                    {semester.selectedCourses.length > 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border font-medium ${getDifficultyBadgeColors(
                          avgDifficulty
                        )}`}
                      >
                        <Star className="w-2.5 h-2.5 fill-current" />
                        {avgDifficulty.toFixed(1)} ({formatDifficultyValue(totalDifficulty)}★)
                      </span>
                    )}
                  </div>

                  {/* Mini Workload Bar */}
                  <div className="pl-5">
                    <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          isOverLimit
                            ? 'bg-rose-500'
                            : isHighLoad
                              ? 'bg-amber-500'
                              : isSelected
                                ? 'bg-indigo-500'
                                : 'bg-zinc-400 dark:bg-zinc-600'
                        }`}
                        style={{ width: `${loadRatio}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded Courses Stack */}
                {isExpanded && (
                  <div className="px-2.5 pb-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1.5">
                    {semester.selectedCourses.length === 0 ? (
                      <div className="py-3 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-400 text-center">
                        Arraste matérias ou adicione abaixo
                      </div>
                    ) : (
                      semester.selectedCourses.map((sel) => {
                        const course = coursesMap.get(sel.courseCode);
                        const issues = issuesMap.get(sel.courseCode) ?? [];
                        const assignedOffer = sel.classOfferId
                          ? offersById.get(sel.classOfferId)
                          : null;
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
                            className={`group rounded-lg border p-2 bg-zinc-50/70 dark:bg-zinc-950/50 cursor-grab active:cursor-grabbing ${
                              issues.length > 0
                                ? 'border-rose-500/50 bg-rose-500/5'
                                : 'border-zinc-200/80 dark:border-zinc-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                                    {sel.courseCode}
                                  </span>
                                  <span className="text-[10px] text-zinc-400 tabular-nums">
                                    {course?.credits.total ?? 0}cr · {formatDifficultyValue(effDiff)}★
                                  </span>
                                  {assignedOffer && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium truncate max-w-[85px]">
                                      {assignedOffer.name}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-zinc-700 dark:text-zinc-300 leading-tight truncate mt-0.5">
                                  {course?.name ?? sel.courseCode}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  removeCourseFromSemester(semester.id, sel.courseCode)
                                }
                                title="Remover deste semestre"
                                className="p-0.5 rounded text-zinc-400 hover:text-rose-500 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>

                            {issues.length > 0 && (
                              <div className="mt-1.5 space-y-1">
                                {issues.map((issue, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded bg-rose-500/10 px-1.5 py-1 text-[10px] text-rose-600 dark:text-rose-300 flex items-center justify-between gap-1"
                                  >
                                    <span className="truncate">{issue.message}</span>
                                    {issue.type === 'missing_coreq' && issue.relatedCode && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          addCourseToSemester(semester.id, issue.relatedCode!)
                                        }
                                        className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white font-medium cursor-pointer"
                                      >
                                        <PlusCircle className="w-2.5 h-2.5" />
                                        +{issue.relatedCode}
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Move Up/Down & Postpone */}
                            <div className="mt-1.5 pt-1 border-t border-zinc-200/60 dark:border-zinc-800/70 flex items-center justify-between">
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={!prevSem}
                                  onClick={() =>
                                    prevSem &&
                                    moveCourseBetweenSemesters(
                                      semester.id,
                                      prevSem.id,
                                      sel.courseCode
                                    )
                                  }
                                  title="Mover para semestre anterior"
                                  className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!nextSem}
                                  onClick={() =>
                                    nextSem &&
                                    moveCourseBetweenSemesters(
                                      semester.id,
                                      nextSem.id,
                                      sel.courseCode
                                    )
                                  }
                                  title="Mover para próximo semestre"
                                  className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => postponeCourseAndSimulate(semIdx, sel.courseCode)}
                                title="Simular trancamento ou reprovação nesta disciplina"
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

                    <button
                      type="button"
                      onClick={() =>
                        setPickerTarget({
                          semesterId: semester.id,
                          semesterIndex: semIdx,
                          label: semester.label,
                        })
                      }
                      className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 hover:bg-indigo-500/5 text-zinc-600 dark:text-zinc-300 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      Adicionar Disciplina
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={addSemester}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-800 hover:border-indigo-500/60 hover:bg-indigo-500/5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar Semestre
          </button>
        </div>

        {/* CENTER COLUMN: Weekly Schedule Grid */}
        <div className={rightPanelOpen ? 'lg:col-span-5 xl:col-span-6 space-y-2.5' : 'lg:col-span-9 space-y-2.5'}>
          {currentSemester ? (
            <>
              {/* Schedule Header Strip */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    Grade — {currentSemester.label}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {manualSelectedOffers.length}/{currentSemester.selectedCourses.length} matéria(s) com turma atribuída
                    {currentSemester.blockedSlots.length > 0 &&
                      ` · ${currentSemester.blockedSlots.length} bloqueio(s)`}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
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
                    title="Exportar horários deste semestre para Google Calendar / Outlook (.ics)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-500" />
                    .ics
                  </button>

                  <button
                    type="button"
                    onClick={() => setRightPanelOpen((v) => !v)}
                    title={rightPanelOpen ? 'Ocultar painel de manipulação' : 'Mostrar painel de manipulação'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                  >
                    {rightPanelOpen ? (
                      <PanelRightClose className="w-3.5 h-3.5" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {rightPanelOpen ? 'Recolher' : 'Manipular'}
                    </span>
                  </button>
                </div>
              </div>

              {previewActive && activeSolution && (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-indigo-800 dark:text-indigo-200">
                    Pré-visualizando <strong>Opção {activeOptionIdx + 1}</strong> (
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
                      Aplicar ao semestre
                    </button>
                  </div>
                </div>
              )}

              <WeeklyCalendarGrid
                selectedOffers={displayedOffers}
                blockedSlots={currentSemester.blockedSlots}
                coursesMap={coursesMap}
                showSaturday={state.settings.showSaturday}
                isPreview={previewActive}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
              Clique em "+ Adicionar Semestre" à esquerda para começar.
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Schedule Manipulation (Manual / Optimizer / Blocked) */}
        {rightPanelOpen && currentSemester && (
          <div className="lg:col-span-4 xl:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            {/* Sub-tabs */}
            <div className="grid grid-cols-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  setSideTab('manual');
                  setPreviewActive(false);
                }}
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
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
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
                  sideTab === 'optimizer'
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900/80'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Otimizar
              </button>
              <button
                type="button"
                onClick={() => setSideTab('blocked')}
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  sideTab === 'blocked'
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-zinc-900/80'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                Bloqueios ({currentSemester.blockedSlots.length})
              </button>
            </div>

            <div className="p-3 space-y-3 max-h-[calc(100vh-225px)] overflow-y-auto">
              {/* RIGHT SUB-TAB 1: MANUAL CLASS SELECTION */}
              {sideTab === 'manual' && (
                <>
                  {currentSemester.selectedCourses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500">
                      Adicione disciplinas neste semestre à esquerda para escolher turmas ou rodar o Otimizador.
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
                                <span className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                                  — {course?.name ?? sel.courseCode}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setQuickAddOfferCourse(sel.courseCode)}
                                className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                              >
                                + Turma
                              </button>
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
                                <option value="">— Sem turma selecionada —</option>
                                {offers.map((off) => {
                                  const collidesCourse = otherSelectedOffers.some((other) =>
                                    offersConflict(off, other.offer)
                                  );
                                  const collidesBlk = offerConflictsWithBlocked(
                                    off,
                                    currentSemester.blockedSlots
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

                            {/* Inline quick difficulty tweak */}
                            {course && (
                              <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 dark:border-zinc-800/60">
                                <span className="text-[10px] text-zinc-500">Dificuldade:</span>
                                <StarRating
                                  value={course.difficulty}
                                  onChange={(val) => setCourseDifficulty(course.code, val)}
                                  size="xs"
                                  showNumericValue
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

              {/* RIGHT SUB-TAB 2: SCHEDULE OPTIMIZER */}
              {sideTab === 'optimizer' && (
                <div className="space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      1. Candidatas e Prioridade
                    </div>
                    <div className="space-y-1.5">
                      {Object.keys(priorities).map((code) => {
                        const course = coursesMap.get(code);
                        const offerCount = activeOffersByCourse.get(code)?.length ?? 0;
                        const prio = priorities[code];
                        const difficulty = course?.difficulty ?? 3;
                        return (
                          <div
                            key={code}
                            className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-2.5 py-2 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                                    {code}
                                  </span>
                                  <span className="text-[10px] text-zinc-400">
                                    ({offerCount}t)
                                  </span>
                                </div>
                                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {course?.name}
                                </div>
                              </div>

                              <div className="flex rounded-md border border-zinc-200 dark:border-zinc-700 overflow-hidden shrink-0 text-[10px] font-medium">
                                {(['required', 'optional', 'ignore'] as const).map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      setPriorities((p) => ({ ...p, [code]: opt }))
                                    }
                                    className={`px-1.5 py-1 cursor-pointer transition-colors ${
                                      prio === opt
                                        ? opt === 'required'
                                          ? 'bg-indigo-600 text-white'
                                          : opt === 'optional'
                                            ? 'bg-sky-600 text-white'
                                            : 'bg-zinc-600 text-white'
                                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                                  >
                                    {opt === 'required'
                                      ? 'Obrig.'
                                      : opt === 'optional'
                                        ? 'Desej.'
                                        : 'Ign.'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 dark:border-zinc-800/70">
                              <span className="text-[10px] text-zinc-500">Peso:</span>
                              <StarRating
                                value={difficulty}
                                onChange={(val) => setCourseDifficulty(code, val)}
                                size="xs"
                                showNumericValue
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {extraCoursesWithOffers.length > 0 && (
                      <div className="mt-2 flex gap-1.5">
                        <select
                          value={extraCourseToAdd}
                          onChange={(e) => setExtraCourseToAdd(e.target.value)}
                          className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="">+ Testar outra matéria...</option>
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
                            setPriorities((p) => ({
                              ...p,
                              [extraCourseToAdd]: 'optional',
                            }));
                            setExtraCourseToAdd('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-200 dark:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Preferences */}
                  <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2.5 space-y-1.5">
                    <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      2. Preferências
                    </div>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={respectBlockedSlots}
                        onChange={(e) => setRespectBlockedSlots(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Respeitar bloqueios pessoais
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={minimizeGaps}
                        onChange={(e) => setMinimizeGaps(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Minimizar janelas entre aulas
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={minimizeDays}
                        onChange={(e) => setMinimizeDays(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Minimizar dias na semana
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sortByDifficulty}
                        onChange={(e) => setSortByDifficulty(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Ordenar: mais fáceis → difíceis (★)
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={balanceDifficulty}
                        onChange={(e) => setBalanceDifficulty(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Equilibrar dificuldade (★)
                    </label>

                    {balanceDifficulty && (
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-2 grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-zinc-500 mb-0.5">Máx. 4–5★</label>
                          <select
                            value={maxHardCourses === null ? 'none' : String(maxHardCourses)}
                            onChange={(e) =>
                              setMaxHardCourses(
                                e.target.value === 'none' ? null : Number(e.target.value)
                              )
                            }
                            className="w-full px-1 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                          >
                            <option value="none">Livre</option>
                            <option value="1">1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-500 mb-0.5">Teto ★</label>
                          <select
                            value={
                              maxTotalDifficulty === null ? 'none' : String(maxTotalDifficulty)
                            }
                            onChange={(e) =>
                              setMaxTotalDifficulty(
                                e.target.value === 'none' ? null : Number(e.target.value)
                              )
                            }
                            className="w-full px-1 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                          >
                            <option value="none">Livre</option>
                            <option value="12">12★</option>
                            <option value="15">15★</option>
                            <option value="18">18★</option>
                            <option value="20">20★</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-500 mb-0.5">Máx. mat</label>
                          <select
                            value={targetMaxCourses === null ? 'none' : String(targetMaxCourses)}
                            onChange={(e) =>
                              setTargetMaxCourses(
                                e.target.value === 'none' ? null : Number(e.target.value)
                              )
                            }
                            className="w-full px-1 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                          >
                            <option value="none">Todas</option>
                            <option value="3">Até 3</option>
                            <option value="4">Até 4</option>
                            <option value="5">Até 5</option>
                            <option value="6">Até 6</option>
                          </select>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setSolverMode('zero_conflicts')}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          solverMode === 'zero_conflicts'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Zero Conflitos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSolverMode('max_courses')}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          solverMode === 'max_courses'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Máx. Possível
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunOptimizer}
                    className="w-full py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Gerar Melhores Grades
                  </button>

                  {/* Optimizer Results */}
                  {solverResult && (
                    <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2.5 space-y-2">
                      {solverResult.solutions.length === 0 ? (
                        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 space-y-1 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Nenhuma grade sem conflito
                          </div>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                            Tente <strong>Máx. Possível</strong> ou marque alguma matéria como Desejável.
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                              Opção {activeOptionIdx + 1} de {solverResult.solutions.length}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={activeOptionIdx === 0}
                                onClick={() => setActiveOptionIdx((i) => Math.max(0, i - 1))}
                                className="p-1 rounded border border-indigo-500/30 disabled:opacity-30 cursor-pointer"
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
                                className="p-1 rounded border border-indigo-500/30 disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {activeSolution && (
                            <>
                              <div className="text-[11px] font-medium text-zinc-800 dark:text-zinc-100">
                                {activeSolution.explanation}
                              </div>
                              <button
                                type="button"
                                onClick={handleApplySolution}
                                className="w-full py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Aplicar ao semestre
                              </button>

                              {solverResult.solutions.length > 1 && (
                                <div className="max-h-32 overflow-y-auto space-y-1 pt-1 border-t border-indigo-500/20">
                                  {solverResult.solutions.slice(0, 10).map((sol, idx) => (
                                    <button
                                      key={sol.id}
                                      type="button"
                                      onClick={() => {
                                        setActiveOptionIdx(idx);
                                        setPreviewActive(true);
                                      }}
                                      className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-1 cursor-pointer ${
                                        idx === activeOptionIdx
                                          ? 'bg-indigo-600 text-white'
                                          : 'bg-white/70 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-800'
                                      }`}
                                    >
                                      <span className="truncate tabular-nums">
                                        #{idx + 1} · {sol.metrics.courseCount}m · {sol.metrics.daysCount}d ·{' '}
                                        {sol.metrics.gapMinutes === 0
                                          ? '0h jan'
                                          : formatDuration(sol.metrics.gapMinutes)}
                                      </span>
                                      <span className="font-mono font-semibold shrink-0">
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

                      {solverResult.bottlenecks.length > 0 && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1">
                          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Gargalos detectados:
                          </div>
                          <ul className="space-y-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                            {solverResult.bottlenecks.slice(0, 4).map((b) => (
                              <li key={b.courseCode}>
                                <strong className="font-mono">{b.courseCode}</strong>: {b.reason}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* RIGHT SUB-TAB 3: BLOCKED SLOTS */}
              {sideTab === 'blocked' && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Horários indisponíveis em {currentSemester.termCode} (estágio, monitoria, deslocamento).
                  </p>

                  <form
                    onSubmit={handleAddBlockedSlot}
                    className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 p-2.5 bg-zinc-50 dark:bg-zinc-950/50"
                  >
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        value={blkDay}
                        onChange={(e) => setBlkDay(e.target.value as DayOfWeek)}
                        className="px-1.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      >
                        {DAY_ORDER.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <input
                        type="time"
                        value={blkStart}
                        onChange={(e) => setBlkStart(e.target.value)}
                        className="px-1.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                      />
                      <input
                        type="time"
                        value={blkEnd}
                        onChange={(e) => setBlkEnd(e.target.value)}
                        className="px-1.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={blkLabel}
                        onChange={(e) => setBlkLabel(e.target.value)}
                        placeholder="Motivo (ex: Estágio)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </form>

                  {currentSemester.blockedSlots.length === 0 ? (
                    <div className="py-5 text-center text-xs text-zinc-400">
                      Nenhum bloqueio neste semestre.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {currentSemester.blockedSlots.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Ban className="w-3 h-3 text-zinc-400 shrink-0" />
                            <span className="font-mono font-semibold">
                              {b.day} {formatMinutes(b.startMinutes)}–{formatMinutes(b.endMinutes)}
                            </span>
                            <span className="text-zinc-500 truncate">{b.label}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveBlockedSlot(b.id)}
                            className="p-1 rounded text-zinc-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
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
    </div>
  );
};
