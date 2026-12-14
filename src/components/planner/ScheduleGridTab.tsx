import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Lock,
  MousePointerClick,
  Plus,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { BlockedSlot, ClassOffer } from '../../types';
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
import { DAY_ORDER, formatDuration, formatMinutes } from '../../utils/semesterUtils';
import { formatDifficultyValue } from '../../utils/storage';
import { WeeklyCalendarGrid } from '../builder/WeeklyCalendarGrid';
import { ClassOfferFormModal } from '../classes/ClassOfferFormModal';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { CoursePickerModal } from '../simulator/CoursePickerModal';
import { BlockedSlotsModal } from './BlockedSlotsModal';

/**
 * Tab 3 — Grade Horária (Focada em 1 período por vez):
 * - Barra superior enxuta para trocar de período (< 2026.2 >) e exportar .ics.
 * - Layout limpo em 2 colunas: Grade Semanal ampla (8 cols) + Turmas (4 cols).
 * - Otimizador do semestre fica recolhido atrás do botão "Otimizar horários".
 * - Painel retrátil de Horários Proibidos (Global & Multi-período) logo abaixo da grade.
 */
export const ScheduleGridTab: React.FC = () => {
  const {
    state,
    activeScenario,
    focusedSemesterForBuilder,
    setFocusedSemesterForBuilder,
    addSemester,
    removeCourseFromSemester,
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
  const [rightMode, setRightMode] = useState<'classes' | 'optimizer'>('classes');
  const [mobilePanel, setMobilePanel] = useState<'calendar' | 'classes' | 'optimizer'>('calendar');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quickAddOfferCourse, setQuickAddOfferCourse] = useState<string | null>(null);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [blockedSectionOpen, setBlockedSectionOpen] = useState(true);

  // Per-semester optimizer state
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
    setRightMode('classes');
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
    updateSettings({ blockedSlots: [...globalBlockedSlots, ...created] });
    pushToast({
      title: `${created.length} bloqueio(s) de horário salvo(s)`,
      description: 'Aplicados à grade e ao Auto-Balanceador.',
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
    pushToast({ title: 'Todos os bloqueios globais removidos', tone: 'info' });
  };

  const handleToggleBlockScopeAll = (blk: BlockedSlot) => {
    if (!currentSemester) return;
    const isAll = !blk.termCodes || blk.termCodes.length === 0;
    const nextList = globalBlockedSlots.map((item) => {
      if (item.id !== blk.id) return item;
      if (isAll) return { ...item, termCodes: [currentSemester.termCode] };
      const copy = { ...item };
      delete copy.termCodes;
      return copy;
    });
    updateSettings({ blockedSlots: nextList });
  };

  const handlePromoteLegacyBlockToGlobal = (blk: BlockedSlot) => {
    if (!currentSemester) return;
    updateSettings({
      blockedSlots: [...globalBlockedSlots, { ...blk, termCodes: undefined }],
    });
    updateSemesterBlockedSlots(
      currentSemester.id,
      currentSemester.blockedSlots.filter((b) => b.id !== blk.id)
    );
    pushToast({ title: 'Bloqueio movido para Global', tone: 'success' });
  };

  const handleRemoveLegacyBlockedSlot = (id: string) => {
    if (!currentSemester) return;
    updateSemesterBlockedSlots(
      currentSemester.id,
      currentSemester.blockedSlots.filter((b) => b.id !== id)
    );
  };

  const totalCredits = currentSemester
    ? currentSemester.selectedCourses.reduce(
        (sum, sel) => sum + (coursesMap.get(sel.courseCode)?.credits.total ?? 0),
        0
      )
    : 0;

  return (
    <div className="space-y-3.5">
      {/* 1. Clean 1-Click Period Tabs & Actions Bar */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 shrink-0 hidden sm:inline">
            Período:
          </span>

          {/* 1-Click Horizontal Semester Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0">
            {activeScenario.semesters.map((sem) => {
              const isSelected = currentSemester?.id === sem.id;
              const semOffers: { courseCode: string; offer: ClassOffer }[] = [];
              for (const sel of sem.selectedCourses) {
                if (!sel.classOfferId) continue;
                const off = offersById.get(sel.classOfferId);
                if (off) semOffers.push({ courseCode: sel.courseCode, offer: off });
              }
              const semConflicts = detectScheduleConflicts(
                semOffers,
                getEffectiveBlockedSlotsForTerm(
                  sem.termCode,
                  globalBlockedSlots,
                  sem.blockedSlots
                )
              ).conflicts.length;

              return (
                <button
                  key={sem.id}
                  type="button"
                  onClick={() => setSelectedSemesterId(sem.id)}
                  title={`${sem.label} · ${sem.selectedCourses.length} matéria(s)${
                    semConflicts > 0 ? ` · ${semConflicts} choque(s)` : ''
                  }`}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                      : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-indigo-400/70 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  {sem.locked && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        isSelected ? 'text-indigo-200' : 'text-indigo-500'
                      }`}
                    />
                  )}
                  <span className="font-mono font-semibold">{sem.termCode}</span>
                  <span
                    className={`text-[11px] ${
                      isSelected ? 'text-indigo-100' : 'text-zinc-400'
                    }`}
                  >
                    {sem.periodNumber}º
                  </span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {sem.selectedCourses.length}m
                  </span>
                  {semConflicts > 0 && (
                    <AlertTriangle
                      className={`w-3 h-3 shrink-0 ${
                        isSelected ? 'text-amber-200' : 'text-rose-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={addSemester}
              title="Adicionar novo período"
              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 text-zinc-500 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentSemester && (
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums hidden xl:inline">
              {manualSelectedOffers.length}/{currentSemester.selectedCourses.length} turmas ·{' '}
              {totalCredits} cr
            </span>
          )}
          {currentSemester && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Matéria
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={state.settings.showSaturday}
              onChange={(e) => updateSettings({ showSaturday: e.target.checked })}
              className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
            />
            Sábado
          </label>

          <button
            type="button"
            onClick={handleExportIcs}
            disabled={manualSelectedOffers.length === 0}
            title="Exportar horários deste semestre (.ics)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 text-zinc-700 dark:text-zinc-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-indigo-500" />
            <span className="hidden sm:inline">Exportar .ics</span>
            <span className="sm:hidden">.ics</span>
          </button>
        </div>
      </div>

      {/* Mobile Sub-Panel Switcher (< lg): avoids 1000px vertical scroll between Calendar & Turmas */}
      {currentSemester && (
        <div className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setMobilePanel('calendar')}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mobilePanel === 'calendar'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            Calendário
          </button>
          <button
            type="button"
            onClick={() => {
              setRightMode('classes');
              setMobilePanel('classes');
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mobilePanel === 'classes'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            Turmas ({currentSemester.selectedCourses.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setRightMode('optimizer');
              setMobilePanel('optimizer');
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mobilePanel === 'optimizer'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            Otimizar
          </button>
        </div>
      )}

      {/* 2. Spacious 2-Column Workspace: Calendar (8 cols) + Classes/Optimizer (4 cols) */}
      {currentSemester ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT/CENTER: Wide Weekly Calendar */}
          <div className={`${mobilePanel === 'calendar' ? 'block' : 'hidden lg:block'} lg:col-span-8 space-y-2.5`}>
            {previewActive && activeSolution && (
              <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-indigo-800 dark:text-indigo-200">
                  Prévia <strong>Opção {activeOptionIdx + 1}</strong> ({activeSolution.explanation})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewActive(false)}
                    className="px-2.5 py-1 rounded-md border border-indigo-500/30 hover:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySolution}
                    className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    Aplicar esta grade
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
              onInspectCourse={() => {
                setRightMode('classes');
                setMobilePanel('classes');
              }}
            />
          </div>

          {/* RIGHT: Clean Turmas Selector (with on-demand Optimizer toggle) */}
          <div
            className={`${
              mobilePanel !== 'calendar' ? 'block' : 'hidden lg:block'
            } lg:col-span-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden`}
          >
            <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 flex items-center justify-between gap-2">
              {rightMode === 'classes' ? (
                <>
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Turmas de {currentSemester.termCode} ({currentSemester.selectedCourses.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setRightMode('optimizer')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                  >
                    <Wand2 className="w-3 h-3" />
                    Otimizar horários
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRightMode('classes');
                      setPreviewActive(false);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Voltar às Turmas
                  </button>
                  <span className="text-[11px] font-medium text-zinc-500">
                    Otimizador ({currentSemester.termCode})
                  </span>
                </>
              )}
            </div>

            <div className="p-3 space-y-2.5 max-h-[640px] overflow-y-auto">
              {rightMode === 'classes' ? (
                currentSemester.selectedCourses.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <div className="text-xs text-zinc-500">
                      Nenhuma matéria planejada em <strong>{currentSemester.termCode}</strong>.
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Matéria
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {currentSemester.selectedCourses.map((sel) => {
                      const course = coursesMap.get(sel.courseCode);
                      const offers = activeOffersByCourse.get(sel.courseCode) ?? [];
                      const otherSelectedOffers = manualSelectedOffers.filter(
                        (o) => o.courseCode !== sel.courseCode
                      );

                      return (
                        <div
                          key={sel.courseCode}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-2.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                  {sel.courseCode}
                                </span>
                                {course && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.2 rounded border font-medium ${getDifficultyBadgeColors(
                                      course.difficulty
                                    )}`}
                                  >
                                    <Star className="w-2.5 h-2.5 inline fill-current mr-0.5" />
                                    {formatDifficultyValue(course.difficulty)}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {course?.name}
                              </div>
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
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {offers.length === 0 ? (
                            <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center justify-between">
                              <span>Sem turma ativa cadastrada.</span>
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
                            <div className="flex items-center justify-end pt-0.5">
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
                )
              ) : (
                /* ON-DEMAND PER-SEMESTER OPTIMIZER */
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    {Object.keys(priorities).map((code) => {
                      const course = coursesMap.get(code);
                      const offerCount = activeOffersByCourse.get(code)?.length ?? 0;
                      const prio = priorities[code];
                      return (
                        <div
                          key={code}
                          className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 px-2.5 py-1.5 flex items-center justify-between gap-2"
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
                            {(
                              [
                                { id: 'required', label: 'Obrig' },
                                { id: 'optional', label: 'Opt' },
                                { id: 'ignore', label: 'Off' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setPriorities((p) => ({ ...p, [code]: opt.id }))
                                }
                                className={`px-1.5 py-0.5 font-medium cursor-pointer ${
                                  prio === opt.id
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-white dark:bg-zinc-900 text-zinc-500'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {extraCoursesWithOffers.length > 0 && (
                    <div className="flex gap-1.5">
                      <select
                        value={extraCourseToAdd}
                        onChange={(e) => setExtraCourseToAdd(e.target.value)}
                        className="flex-1 px-2 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      >
                        <option value="">+ Testar matéria extra...</option>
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
                        className="px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-200 dark:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={respectBlockedSlots}
                        onChange={(e) => setRespectBlockedSlots(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Respeitar bloqueios ({effectiveBlockedSlots.length})
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={minimizeDays}
                        onChange={(e) => setMinimizeDays(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                      />
                      Menos dias na semana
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
                      Turmas mais fáceis primeiro (★)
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
                      <div className="grid grid-cols-3 gap-1 pt-0.5">
                        <select
                          value={maxHardCourses === null ? 'none' : String(maxHardCourses)}
                          onChange={(e) =>
                            setMaxHardCourses(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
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
                    Encontrar Melhores Combinações
                  </button>

                  {solverResult && (
                    <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                      {solverResult.solutions.length === 0 ? (
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 text-[11px] text-rose-600 dark:text-rose-400">
                          Sem grade sem conflito. Tente <strong>Máx. Possível</strong>.
                        </div>
                      ) : (
                        <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/30 p-2.5 space-y-2">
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
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
          Nenhum semestre criado. Clique em <strong>Criar Semestre</strong> acima.
        </div>
      )}

      {/* 3. DEDICATED BOTTOM PANEL: GLOBAL & MULTI-PERIOD BLOCKED SLOTS */}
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
              {currentSemester
                ? ` · ${effectiveBlockedSlots.length} em ${currentSemester.termCode}`
                : ''}
            </span>
            {blockedSectionOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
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
                  Nenhum horário proibido cadastrado. Pinte horários direto na grade para aplicar em{' '}
                  <strong>todos os períodos</strong> ou em períodos específicos.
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
                                {blk.day} {formatMinutes(blk.startMinutes)}–
                                {formatMinutes(blk.endMinutes)}
                              </span>
                              {blk.label.trim() && (
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[140px]">
                                  · {blk.label.trim()}
                                </span>
                              )}
                            </div>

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
                          {b.label.trim() && <span className="text-zinc-500">{b.label}</span>}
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
      {pickerOpen && currentSemester && (
        <CoursePickerModal
          semesterId={currentSemester.id}
          semesterIndex={currentSemesterIndex}
          semesterLabel={currentSemester.label}
          onClose={() => setPickerOpen(false)}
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
    </div>
  );
};
