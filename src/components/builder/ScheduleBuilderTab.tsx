import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { BlockedSlot, ClassOffer, DayOfWeek } from '../../types';
import { downloadFile, generateSemesterICS } from '../../utils/icsExport';
import {
  type CandidatePriority,
  type SolverResult,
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
import { ClassOfferFormModal } from '../classes/ClassOfferFormModal';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { formatDifficultyValue } from '../../utils/storage';
import { WeeklyCalendarGrid } from './WeeklyCalendarGrid';

type BuilderSideTab = 'manual' | 'optimizer' | 'blocked';

export const ScheduleBuilderTab: React.FC = () => {
  const {
    state,
    activeScenario,
    focusedSemesterForBuilder,
    setFocusedSemesterForBuilder,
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
  const [sideTab, setSideTab] = useState<BuilderSideTab>('manual');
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
      setFocusedSemesterForBuilder(null);
    }
  }, [focusedSemesterForBuilder, setFocusedSemesterForBuilder]);

  const currentSemester = useMemo(() => {
    return (
      activeScenario.semesters.find((s) => s.id === selectedSemesterId) ??
      activeScenario.semesters[0]
    );
  }, [activeScenario.semesters, selectedSemesterId]);

  // Reset optimizer preview when changing semester
  useEffect(() => {
    setSolverResult(null);
    setPreviewActive(false);
    setActiveOptionIdx(0);
    if (!currentSemester) return;
    const init: Record<string, CandidatePriority | 'ignore'> = {};
    for (const sel of currentSemester.selectedCourses) {
      init[sel.courseCode] = 'required';
    }
    setPriorities(init);
  }, [currentSemester?.id]);

  const coursesMap = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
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

  // Manual selected offers for the semester
  const manualSelectedOffers = useMemo(() => {
    if (!currentSemester) return [];
    const list: { courseCode: string; offer: ClassOffer }[] = [];
    for (const sel of currentSemester.selectedCourses) {
      if (!sel.classOfferId) continue;
      const offer = state.classOffers.find((o) => o.id === sel.classOfferId);
      if (offer) list.push({ courseCode: sel.courseCode, offer });
    }
    return list;
  }, [currentSemester, state.classOffers]);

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

  // Extra courses that have active offers and can be added to the optimizer candidate list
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

  if (!currentSemester) {
    return (
      <div className="p-8 text-center text-sm text-zinc-500">
        Nenhum semestre planejado encontrado. Crie um semestre no Simulador primeiro.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Semestre:
          </span>
          <select
            value={currentSemester.id}
            onChange={(e) => setSelectedSemesterId(e.target.value)}
            aria-label="Selecionar semestre no montador"
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
          >
            {activeScenario.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({s.selectedCourses.length} matérias)
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={state.settings.showSaturday}
              onChange={(e) => updateSettings({ showSaturday: e.target.checked })}
              className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
            />
            Mostrar Sábado
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportIcs}
            disabled={manualSelectedOffers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-indigo-500" />
            Exportar .ics
          </button>
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Control Panel */}
        <div className="xl:col-span-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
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
              Manual ({currentSemester.selectedCourses.length})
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
              <Sparkles className="w-3.5 h-3.5" />
              Otimizador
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

          <div className="p-3.5 space-y-3 max-h-[680px] overflow-y-auto">
            {/* SUB-TAB 1: MANUAL */}
            {sideTab === 'manual' && (
              <>
                {currentSemester.selectedCourses.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500">
                    Nenhuma disciplina alocada neste semestre. Adicione matérias no Simulador de
                    Semestres ou use o Otimizador.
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
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                {sel.courseCode}
                              </span>{' '}
                              <span className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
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
                              <span>Nenhuma turma ativa cadastrada.</span>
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
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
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
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* SUB-TAB 2: OPTIMIZER */}
            {sideTab === 'optimizer' && (
              <div className="space-y-3.5">
                <div>
                  <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                    1. Disciplinas Candidatas e Prioridade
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
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                                  {code}
                                </span>
                                <span className="text-[10px] text-zinc-400">
                                  ({offerCount} turma{offerCount === 1 ? '' : 's'})
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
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
                                  className={`px-2 py-1 cursor-pointer transition-colors ${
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
                                      : 'Ignorar'}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 dark:border-zinc-800/70">
                            <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                              Dificuldade:
                            </span>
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
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                      >
                        <option value="">+ Incluir outra matéria com turma...</option>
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
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>

                {/* Preferences */}
                <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-2">
                  <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    2. Preferências e Restrições
                  </div>

                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={respectBlockedSlots}
                      onChange={(e) => setRespectBlockedSlots(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Respeitar horários pessoais bloqueados
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={minimizeGaps}
                      onChange={(e) => setMinimizeGaps(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Minimizar janelas (tempo ocioso entre aulas)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={minimizeDays}
                      onChange={(e) => setMinimizeDays(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Minimizar dias letivos na semana
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sortByDifficulty}
                      onChange={(e) => setSortByDifficulty(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Ordenar opções: mais fáceis → mais difíceis (★)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={balanceDifficulty}
                      onChange={(e) => setBalanceDifficulty(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600"
                    />
                    Equilibrar dificuldade (evitar semestre só com difíceis)
                  </label>

                  {balanceDifficulty && (
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-2.5 grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          Máx. difíceis (4–5★)
                        </label>
                        <select
                          value={maxHardCourses === null ? 'none' : String(maxHardCourses)}
                          onChange={(e) =>
                            setMaxHardCourses(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="none">Sem limite</option>
                          <option value="1">1 dif.</option>
                          <option value="2">2 dif.</option>
                          <option value="3">3 dif.</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          Teto ★ total
                        </label>
                        <select
                          value={maxTotalDifficulty === null ? 'none' : String(maxTotalDifficulty)}
                          onChange={(e) =>
                            setMaxTotalDifficulty(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="none">Sem limite</option>
                          <option value="12">12 ★</option>
                          <option value="15">15 ★</option>
                          <option value="18">18 ★</option>
                          <option value="20">20 ★</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          Máx. matérias
                        </label>
                        <select
                          value={targetMaxCourses === null ? 'none' : String(targetMaxCourses)}
                          onChange={(e) =>
                            setTargetMaxCourses(
                              e.target.value === 'none' ? null : Number(e.target.value)
                            )
                          }
                          className="w-full px-1.5 py-1 text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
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

                  <div className="pt-1">
                    <div className="text-[11px] font-medium text-zinc-500 mb-1">
                      Modo de Tolerância:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSolverMode('zero_conflicts')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          solverMode === 'zero_conflicts'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Zero Conflitos (Padrão)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSolverMode('max_courses')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          solverMode === 'max_courses'
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Máximo Possível
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunOptimizer}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Wand2 className="w-4 h-4" />
                  Gerar Melhores Grades
                </button>

                {/* Results */}
                {solverResult && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-2.5">
                    {solverResult.solutions.length === 0 ? (
                      <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="w-4 h-4" />
                          Nenhuma grade sem conflito encontrada
                        </div>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                          Tente ativar o modo <strong>Máximo Possível</strong> ou marcar alguma
                          disciplina como Desejável.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                            Opção {activeOptionIdx + 1} de {solverResult.solutions.length}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={activeOptionIdx === 0}
                              onClick={() => setActiveOptionIdx((i) => Math.max(0, i - 1))}
                              className="p-1 rounded-md border border-indigo-500/30 hover:bg-indigo-500/20 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={activeOptionIdx >= solverResult.solutions.length - 1}
                              onClick={() =>
                                setActiveOptionIdx((i) =>
                                  Math.min(solverResult.solutions.length - 1, i + 1)
                                )
                              }
                              className="p-1 rounded-md border border-indigo-500/30 hover:bg-indigo-500/20 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {activeSolution && (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${getDifficultyBadgeColors(
                                  activeSolution.metrics.averageDifficulty
                                )}`}
                              >
                                <Star className="w-3 h-3 fill-current" />
                                Média {activeSolution.metrics.averageDifficulty.toFixed(1)}★ ·{' '}
                                {formatDifficultyValue(activeSolution.metrics.totalDifficulty)}★ total
                              </span>
                              {activeSolution.metrics.hardCoursesCount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-zinc-200/70 dark:bg-zinc-800 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                                  {activeSolution.metrics.hardCoursesCount} difícil(is) 4–5★
                                </span>
                              )}
                            </div>

                            <div className="text-xs font-medium text-zinc-800 dark:text-zinc-100">
                              {activeSolution.explanation}
                            </div>

                            <div className="flex flex-wrap gap-1">
                              {activeSolution.assignments.map((a) => {
                                const effDiff =
                                  typeof a.offer.difficultyOverride === 'number'
                                    ? a.offer.difficultyOverride
                                    : (coursesMap.get(a.courseCode)?.difficulty ?? 3);
                                return (
                                  <span
                                    key={a.courseCode}
                                    className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/80 dark:bg-zinc-900 border border-indigo-500/25 text-zinc-800 dark:text-zinc-200"
                                  >
                                    {a.courseCode} ({formatDifficultyValue(effDiff)}★):{' '}
                                    {a.offer.name}
                                  </span>
                                );
                              })}
                            </div>

                            {activeSolution.droppedCourses.length > 0 && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-300">
                                Ficaram fora: {activeSolution.droppedCourses.join(', ')}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={handleApplySolution}
                              className="w-full py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Aplicar esta grade ao semestre
                            </button>

                            {solverResult.solutions.length > 1 && (
                              <div className="pt-2 border-t border-indigo-500/20 space-y-1">
                                <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                                  Ranking ({sortByDifficulty ? 'mais fáceis primeiro' : 'melhor encaixe'}):
                                </div>
                                <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                  {solverResult.solutions.slice(0, 10).map((sol, idx) => (
                                    <button
                                      key={sol.id}
                                      type="button"
                                      onClick={() => {
                                        setActiveOptionIdx(idx);
                                        setPreviewActive(true);
                                      }}
                                      className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                        idx === activeOptionIdx
                                          ? 'bg-indigo-600 text-white'
                                          : 'bg-white/70 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                                      }`}
                                    >
                                      <span className="font-medium truncate tabular-nums">
                                        #{idx + 1} · {sol.metrics.courseCount} mat ·{' '}
                                        {sol.metrics.daysCount}d ·{' '}
                                        {sol.metrics.gapMinutes === 0
                                          ? '0h jan'
                                          : formatDuration(sol.metrics.gapMinutes)}
                                      </span>
                                      <span className="font-mono font-semibold shrink-0 tabular-nums">
                                        {sol.metrics.averageDifficulty.toFixed(1)}★
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* Bottlenecks */}
                    {solverResult.bottlenecks.length > 0 && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
                        <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Diagnóstico de Gargalos:
                        </div>
                        <ul className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                          {solverResult.bottlenecks.slice(0, 4).map((b) => (
                            <li key={b.courseCode}>
                              <strong className="font-mono text-zinc-800 dark:text-zinc-200">
                                {b.courseCode}
                              </strong>
                              : {b.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 3: BLOCKED SLOTS */}
            {sideTab === 'blocked' && (
              <div className="space-y-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Cadastre horários pessoais indisponíveis em {currentSemester.termCode} (estágio,
                  monitoria, deslocamento). O Montador e o Otimizador evitarão esses blocos.
                </p>

                <form onSubmit={handleAddBlockedSlot} className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 bg-zinc-50 dark:bg-zinc-950/50">
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={blkDay}
                      onChange={(e) => setBlkDay(e.target.value as DayOfWeek)}
                      className="px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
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
                      className="px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                    <input
                      type="time"
                      value={blkEnd}
                      onChange={(e) => setBlkEnd(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={blkLabel}
                      onChange={(e) => setBlkLabel(e.target.value)}
                      placeholder="Motivo (ex: Estágio)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Bloquear
                    </button>
                  </div>
                </form>

                {currentSemester.blockedSlots.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-400">
                    Nenhum horário bloqueado neste semestre.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {currentSemester.blockedSlots.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Ban className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                            {b.day} {formatMinutes(b.startMinutes)}–{formatMinutes(b.endMinutes)}
                          </span>
                          <span className="text-zinc-500 truncate">{b.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveBlockedSlot(b.id)}
                          className="p-1 rounded text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Weekly Calendar */}
        <div className="xl:col-span-8 space-y-2.5">
          {previewActive && activeSolution && (
            <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-indigo-800 dark:text-indigo-200">
                Pré-visualizando <strong>Opção {activeOptionIdx + 1}</strong> do Otimizador (
                {activeSolution.explanation})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewActive(false)}
                  className="px-2.5 py-1 rounded-md border border-indigo-500/30 hover:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 cursor-pointer"
                >
                  Sair do preview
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
        </div>
      </div>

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
