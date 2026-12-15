import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns3,
  Flame,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  Lightbulb,
  Lock,
  LockOpen,
  MousePointerClick,
  PauseCircle,
  Pin,
  Plus,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { BlockedSlot, ClassOffer, Course, PlannedSemester } from '../../types';
import {
  type CourseValidationIssue,
  computeCriticalPath,
  computeGraduationForecast,
  getUnlockCounts,
  validateScenarioTimeline,
} from '../../utils/dependencyGraph';
import {
  detectScheduleConflicts,
  getEffectiveBlockedSlotsForTerm,
} from '../../utils/scheduleSolver';
import {
  computeCourseDataCoverage,
  evaluatePlanGraduationImpact,
  getJubilamentoInfo,
} from '../../utils/semesterBalancer';
import { DAY_ORDER, formatMinutes } from '../../utils/semesterUtils';
import { formatDifficultyValue } from '../../utils/storage';
import { StarRating, getDifficultyBadgeColors } from '../common/StarRating';
import { CoursePickerModal } from '../simulator/CoursePickerModal';
import { ScenarioManagerBar } from '../simulator/ScenarioManagerBar';
import { AutoBalanceModal } from './AutoBalanceModal';
import { BlockedSlotsModal } from './BlockedSlotsModal';
import { ScheduleGridTab } from './ScheduleGridTab';

const CATEGORY_TAG: Record<Course['category'], { label: string; cls: string }> = {
  obrigatoria: {
    label: 'OBR',
    cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400',
  },
  restrita: {
    label: 'REST',
    cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  condicionada: {
    label: 'COND',
    cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  livre: {
    label: 'LIV',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
};

const TUTORIAL_STEPS = [
  {
    id: 'blocked',
    title: '1/4 · Defina horários proibidos primeiro (opcional)',
    body: 'Tem estágio, trabalho ou quer deixar um turno livre? Clique em "+ Pintar horários" na faixa logo abaixo. O balanceador nunca vai colocar aulas nos blocos que você pintar.',
  },
  {
    id: 'pin',
    title: '2/4 · Fixe matérias (📌), períodos (🔒) ou arraste cards',
    body: 'Quer fazer alguma matéria específica no próximo período (ou com um professor específico)? Arraste o card para o período desejado e clique no 📌 (fixa só a matéria) ou 🔒 (trava o período inteiro).',
  },
  {
    id: 'balance',
    title: '3/4 · Deixe o Auto-Balancear montar o resto',
    body: 'Clique em "Auto-Balancear" para distribuir automaticamente o restante do curso respeitando suas fixações, seu prazo máximo de formatura e horários sem choques. Você pode Desfazer com 1 clique!',
  },
  {
    id: 'schedule',
    title: '4/4 · Veja a Grade Horária de qualquer período',
    body: 'Para ver como as aulas se encaixam na semana, trocar turmas/professores ou exportar (.ics), clique em "Ver Grade Horária →" no rodapé de qualquer período ou alterne no topo.',
  },
] as const;

/**
 * Step 2 — Planejar Semestres & Horários:
 * - Unifies the Flowchart-style Semesters Plan + Top Blocked Slots Strip + Integrated Schedule Grid view.
 * - Interactive 4-step tutorial coachmarks guiding first-time users clearly.
 */
export const SemesterPlanTab: React.FC = () => {
  const {
    state,
    activeCatalog,
    activeScenario,
    planSubView,
    setPlanSubView,
    addSemester,
    removeSemester,
    toggleSemesterLocked,
    toggleCoursePinnedInSemester,
    removeCourseFromSemester,
    moveCourseBetweenSemesters,
    postponeCourseAndSimulate,
    lastPostponeImpact,
    clearPostponeImpact,
    undoLastPostpone,
    setCourseDifficulty,
    canUndoAutoBalance,
    undoLastAutoBalance,
    jumpToSemesterBuilder,
    openTutorial,
    updateSettings,
    setActiveTab,
    openAiHub,
    pushToast,
  } = useAppState();

  const [layoutMode, setLayoutMode] = useState<'columns' | 'grid'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'grid' : 'columns'
  );
  const [expandedMobileSemIds, setExpandedMobileSemIds] = useState<Set<string>>(() => {
    const firstId = activeScenario.semesters[0]?.id;
    return firstId ? new Set([firstId]) : new Set();
  });
  const [autoBalanceOpen, setAutoBalanceOpen] = useState(false);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [coverageBannerDismissed, setCoverageBannerDismissed] = useState(false);
  const [tutorialStepIdx, setTutorialStepIdx] = useState<number>(0);

  const toggleMobileSemesterExpanded = (semId: string) => {
    setExpandedMobileSemIds((prev) => {
      const next = new Set(prev);
      if (next.has(semId)) next.delete(semId);
      else next.add(semId);
      return next;
    });
  };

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

  const guideDismissed = Boolean(state.settings.dismissedGuides?.planner);
  const activeTutorialStep = !guideDismissed ? TUTORIAL_STEPS[tutorialStepIdx] ?? null : null;

  const dismissTutorial = () =>
    updateSettings({
      dismissedGuides: { ...(state.settings.dismissedGuides ?? {}), planner: true },
    });

  const coursesMap = useMemo(
    () => new Map(state.courses.map((c) => [c.code, c])),
    [state.courses]
  );

  const offersById = useMemo(
    () => new Map(state.classOffers.map((o) => [o.id, o])),
    [state.classOffers]
  );

  const unlockCounts = useMemo(() => getUnlockCounts(state.courses), [state.courses]);
  const criticalPath = useMemo(() => computeCriticalPath(state.courses), [state.courses]);

  const validation = useMemo(
    () => validateScenarioTimeline(state.courses, activeScenario),
    [state.courses, activeScenario]
  );

  const forecast = useMemo(
    () => computeGraduationForecast(state.courses, activeScenario, state.settings),
    [state.courses, activeScenario, state.settings]
  );

  const dataCoverage = useMemo(
    () =>
      computeCourseDataCoverage(
        state.courses,
        state.classOffers,
        state.settings.requiredElectivesCount
      ),
    [state.courses, state.classOffers, state.settings.requiredElectivesCount]
  );

  const graduationImpact = useMemo(
    () =>
      evaluatePlanGraduationImpact(
        state.courses,
        activeScenario,
        state.settings,
        activeCatalog.totalPeriods,
        state.classOffers
      ),
    [state.courses, activeScenario, state.settings, activeCatalog.totalPeriods, state.classOffers]
  );

  const jubInfo = useMemo(
    () => getJubilamentoInfo(state.settings, activeCatalog.totalPeriods),
    [state.settings, activeCatalog.totalPeriods]
  );
  const exceedsJubilamento =
    graduationImpact.projectedSemesters > jubInfo.remainingSemesters;

  const globalBlockedSlots = useMemo(
    () => state.settings.blockedSlots ?? [],
    [state.settings.blockedSlots]
  );

  const sortedGlobalBlockedSlots = useMemo(() => {
    const dayIdx = new Map(DAY_ORDER.map((d, i) => [d, i]));
    return [...globalBlockedSlots].sort(
      (a, b) =>
        (dayIdx.get(a.day) ?? 99) - (dayIdx.get(b.day) ?? 99) ||
        a.startMinutes - b.startMinutes ||
        a.endMinutes - b.endMinutes
    );
  }, [globalBlockedSlots]);

  const handleAddGlobalBlockedSlots = (created: BlockedSlot[]) => {
    if (created.length === 0) return;
    updateSettings({ blockedSlots: [...globalBlockedSlots, ...created] });
    pushToast({
      title: `${created.length} horário(s) proibido(s) salvo(s)`,
      description: 'O Auto-Balanceador e as Grades Horárias já vão evitar esses blocos.',
      tone: 'success',
    });
  };

  const handleRemoveGlobalBlockedSlot = (id: string) => {
    updateSettings({
      blockedSlots: globalBlockedSlots.filter((b) => b.id !== id),
    });
  };

  // Keep the big View Switcher pinned at the top on sm+ (mobile uses the fixed Bottom Nav Bar
  // for 1-tap access to 1. Progresso | 2. Planejar | Horários, saving vertical space!)
  const renderTopViewSwitcher = () => (
    <div className="hidden sm:flex rounded-xl border border-indigo-500/30 bg-white dark:bg-zinc-900/80 px-3.5 py-2.5 flex-wrap items-center justify-between gap-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Visualização:
        </span>
        <div
          role="tablist"
          aria-label="Alternar entre Fluxograma de Semestres e Grade Horária Semanal"
          className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950 p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={planSubView === 'semesters'}
            onClick={() => setPlanSubView('semesters')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              planSubView === 'semesters'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Fluxograma de Semestres
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={planSubView === 'schedule'}
            onClick={() => setPlanSubView('schedule')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              planSubView === 'schedule'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800'
            } ${
              planSubView === 'semesters' && activeTutorialStep?.id === 'schedule'
                ? 'ring-2 ring-indigo-500'
                : ''
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Grade Horária Semanal
          </button>
        </div>
      </div>

      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
        {planSubView === 'semesters'
          ? 'Troque para Grade Horária Semanal para ver os horários na semana e escolher turmas.'
          : 'Troque para Fluxograma de Semestres para arrastar matérias entre períodos ou Auto-Balancear.'}
      </span>
    </div>
  );

  // Integrated Schedule Grid View (with the exact same top view switcher!)
  if (planSubView === 'schedule') {
    return (
      <div className="space-y-3.5">
        {renderTopViewSwitcher()}
        <ScheduleGridTab />
      </div>
    );
  }

  const maxWarn = state.settings.maxCreditsWarning;
  const maxLimit = state.settings.maxCreditsLimit ?? 32;

  const getSelectedDifficulty = (sel: PlannedSemester['selectedCourses'][number]): number => {
    if (sel.classOfferId) {
      const offer = offersById.get(sel.classOfferId);
      if (typeof offer?.difficultyOverride === 'number') {
        return offer.difficultyOverride;
      }
    }
    return coursesMap.get(sel.courseCode)?.difficulty ?? 3;
  };

  return (
    <div className="space-y-3.5">
      {/* 0. Unmistakable Top View Switcher: Semesters Flowchart <-> Weekly Schedule Grid */}
      {renderTopViewSwitcher()}

      {/* 1. Compact Scenario Bar */}
      <ScenarioManagerBar forecast={forecast} totalIssues={validation.totalIssues} />

      {/* 2. Interactive 4-Step Tutorial Coachmark Bubble (desktop/tablet; mobile uses full-screen ? tutorial) */}
      {activeTutorialStep && (
        <div className="hidden sm:flex rounded-xl border border-indigo-500/40 bg-indigo-500/8 dark:bg-indigo-500/12 px-4 py-3 flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 text-xs">
              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                {activeTutorialStep.title}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {activeTutorialStep.body}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openTutorial('plan')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-indigo-500/35 bg-white/80 dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 cursor-pointer"
            >
              Ver em tela cheia
            </button>
            {tutorialStepIdx > 0 && (
              <button
                type="button"
                onClick={() => setTutorialStepIdx((i) => Math.max(0, i - 1))}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 cursor-pointer"
              >
                Anterior
              </button>
            )}
            {tutorialStepIdx < TUTORIAL_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setTutorialStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
              >
                Próxima dica
                <ArrowRight className="w-3 h-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={dismissTutorial}
                className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Entendi!
              </button>
            )}
            <button
              type="button"
              onClick={dismissTutorial}
              title="Fechar guia"
              className="p-1 rounded-lg text-zinc-500 hover:bg-indigo-500/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 3. TOP HORÁRIOS PROIBIDOS STRIP (compact 1-row pill on mobile, full chips on sm+) */}
      <button
        type="button"
        onClick={() => setBlockedModalOpen(true)}
        className="sm:hidden w-full rounded-xl border border-rose-500/35 bg-rose-500/8 px-3 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300 truncate">
          <Ban className="w-3.5 h-3.5 shrink-0" />
          {sortedGlobalBlockedSlots.length === 0
            ? 'Definir horários proibidos (ex.: estágio)'
            : `${sortedGlobalBlockedSlots.length} horário(s) proibido(s)`}
        </span>
        <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shrink-0">
          Editar ›
        </span>
      </button>

      <div
        className={`hidden sm:flex rounded-xl border bg-white dark:bg-zinc-900/70 px-3.5 py-2.5 flex-wrap items-center justify-between gap-2.5 transition-all ${
          activeTutorialStep?.id === 'blocked'
            ? 'border-indigo-500 ring-2 ring-indigo-500/35'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 shrink-0">
            <Ban className="w-3.5 h-3.5 text-rose-500" />
            Horários Proibidos:
          </span>

          {sortedGlobalBlockedSlots.length === 0 ? (
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Nenhum bloqueio ainda — pinte dias/turnos livres (ex.: estágio) antes de balancear.
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {sortedGlobalBlockedSlots.map((blk) => {
                const isAll = !blk.termCodes || blk.termCodes.length === 0;
                return (
                  <span
                    key={blk.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-500/25 bg-rose-500/8 text-[11px] text-zinc-800 dark:text-zinc-200"
                  >
                    <span className="font-mono font-semibold">
                      {blk.day} {formatMinutes(blk.startMinutes)}–{formatMinutes(blk.endMinutes)}
                    </span>
                    {blk.label.trim() && (
                      <span className="text-zinc-500 dark:text-zinc-400">
                        · {blk.label.trim()}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                      <Calendar className="w-2.5 h-2.5" />
                      {isAll ? 'Todos' : blk.termCodes!.join(',')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveGlobalBlockedSlot(blk.id)}
                      title="Remover bloqueio"
                      className="text-zinc-400 hover:text-rose-500 cursor-pointer ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setBlockedModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 cursor-pointer shrink-0 transition-colors"
        >
          <MousePointerClick className="w-3.5 h-3.5" />
          Pintar horários proibidos
        </button>
      </div>

      {/* 3.5 PROMINENT LOW OFFER COVERAGE WARNING BANNER */}
      {!coverageBannerDismissed &&
        dataCoverage.pendingCount > 0 &&
        !dataCoverage.hasSufficientOffers && (
          <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-snug">
                <span className="font-semibold">
                  {dataCoverage.pendingWithOffersCount === 0
                    ? `Curso sem turmas cadastradas (0 de ${dataCoverage.pendingCount} pendentes).`
                    : `Cobertura parcial de turmas: ${dataCoverage.pendingWithOffersCount} de ${dataCoverage.pendingCount} pendentes (${Math.round(dataCoverage.offerCoverageRatio * 100)}%).`}
                </span>{' '}
                <span className="text-[11px] opacity-90">
                  O planejador estima os semestres pela grade, pré-requisitos e limite físico, mas só consegue validar <strong>choques reais de horário</strong> e liberar o <strong>adiantamento de formatura</strong> após cadastrar as turmas.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('classes')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                Cadastrar turmas
              </button>
              <button
                type="button"
                onClick={() => openAiHub('batch_import')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-amber-600/40 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 cursor-pointer"
              >
                Importar via IA
              </button>
              <button
                type="button"
                onClick={() => setCoverageBannerDismissed(true)}
                title="Ocultar aviso nesta sessão"
                className="p-1 rounded-lg text-amber-700/70 dark:text-amber-300/70 hover:bg-amber-500/15 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* 4. MAIN ACTION BAR: Graduation Impact + Auto-Balance + View Switcher */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Graduation Impact & Jubilamento Status */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {graduationImpact.minimumSemesters === 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Todas as disciplinas pendentes já foram concluídas!
            </span>
          ) : graduationImpact.delaySemesters === 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Formatura prevista: <strong>{graduationImpact.projectedTermCode}</strong> · Sem atraso
                {graduationImpact.unscheduledPendingCount > 0 && (
                  <span className="font-normal opacity-85">
                    {' '}
                    ({graduationImpact.unscheduledPendingCount} pendente(s) fora do plano)
                  </span>
                )}
              </span>
            </span>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Seu plano adia a formatura em{' '}
                <strong>+{graduationImpact.delaySemesters} semestre(s)</strong> (de{' '}
                {graduationImpact.minimumTermCode} para{' '}
                <strong>{graduationImpact.projectedTermCode}</strong>)
              </span>
              {graduationImpact.skippedCriticalCodes.length > 0 && (
                <span className="text-[11px] font-mono opacity-90">
                  · Crítica fora do 1º sem:{' '}
                  {graduationImpact.skippedCriticalCodes.slice(0, 3).join(', ')}
                </span>
              )}
            </div>
          )}

          {exceedsJubilamento && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 border border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              Risco de jubilamento (teto: {jubInfo.maxCoursePeriods} per. → {jubInfo.deadlineTermCode})
            </span>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {guideDismissed && (
            <button
              type="button"
              onClick={() => openTutorial('plan')}
              title="Abrir tutorial animado desta tela"
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Tutorial
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoBalanceOpen(true)}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer transition-all ${
              activeTutorialStep?.id === 'balance' ? 'ring-2 ring-offset-2 ring-indigo-500' : ''
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Auto-Balancear Semestres
          </button>

          {canUndoAutoBalance && (
            <button
              type="button"
              onClick={undoLastAutoBalance}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-300 cursor-pointer transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Desfazer
            </button>
          )}

          <button
            type="button"
            onClick={addSemester}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Semestre
          </button>

          {/* Discreet Columns | Grid toggle (tablet/desktop) */}
          <div
            className="hidden md:inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-0.5"
            title="Alternar visualização: Colunas (estilo Fluxograma) ou Grid"
          >
            <button
              type="button"
              onClick={() => setLayoutMode('columns')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                layoutMode === 'columns'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Colunas
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                layoutMode === 'grid'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
          </div>
        </div>
      </div>

      {/* Postpone Simulation Feedback Banner */}
      {lastPostponeImpact && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <PauseCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{lastPostponeImpact.courseCode}</strong> adiada (+1 sem).{' '}
              {lastPostponeImpact.result.newlyBroken.length > 0
                ? `Quebrou pré-requisito de ${lastPostponeImpact.result.newlyBroken.length} matéria(s): ${lastPostponeImpact.result.newlyBroken
                    .map((b) => b.courseCode)
                    .join(', ')}.`
                : 'Nenhuma dependente foi afetada.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={undoLastPostpone}
              className="px-2.5 py-1 rounded-md border border-amber-500/40 bg-white/80 dark:bg-zinc-900 text-amber-800 dark:text-amber-200 font-medium cursor-pointer"
            >
              Desfazer
            </button>
            <button
              type="button"
              onClick={clearPostponeImpact}
              className="p-1 text-amber-700 dark:text-amber-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 5. FLOWCHART-STYLE SEMESTER COLUMNS (OR RESPONSIVE GRID) */}
      <div
        className={`rounded-xl transition-all ${
          layoutMode === 'columns' ? 'overflow-x-auto pb-4' : ''
        } ${
          activeTutorialStep?.id === 'pin'
            ? 'ring-2 ring-indigo-500/45 p-1.5 -m-1.5'
            : ''
        }`}
      >
        <div
          className={
            layoutMode === 'columns'
              ? 'inline-flex gap-3.5 min-w-full items-start'
              : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-start'
          }
        >
          {activeScenario.semesters.map((semester, semIndex) => {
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

            const hasHardLimit = maxLimit > 0;
            const isOverLimit = hasHardLimit && totalCredits > maxLimit;
            const isHighLoad = !isOverLimit && totalCredits > maxWarn;
            const isLocked = Boolean(semester.locked);
            const isDragTarget = dragOverSemId === semester.id;
            const isMobileExpanded = expandedMobileSemIds.has(semester.id);

            return (
              <div
                key={semester.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverSemId !== semester.id) setDragOverSemId(semester.id);
                }}
                onDragLeave={() => {
                  if (dragOverSemId === semester.id) setDragOverSemId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverSemId(null);
                  if (dragPayload && dragPayload.fromSemesterId !== semester.id) {
                    moveCourseBetweenSemesters(
                      dragPayload.fromSemesterId,
                      semester.id,
                      dragPayload.courseCode
                    );
                  }
                  setDragPayload(null);
                }}
                className={`${
                  layoutMode === 'columns' ? 'w-72 shrink-0' : 'w-full min-w-0'
                } flex flex-col rounded-xl border p-2.5 transition-all ${
                  isDragTarget
                    ? 'border-indigo-500 bg-indigo-500/8 ring-2 ring-indigo-500/30'
                    : isLocked
                      ? 'border-indigo-500/45 bg-indigo-500/5 dark:bg-indigo-500/8'
                      : 'border-zinc-200 dark:border-zinc-800/90 bg-zinc-100/60 dark:bg-zinc-900/40'
                }`}
              >
                {/* Column Header (tappable accordion header on mobile) */}
                <div
                  className={`${
                    isMobileExpanded ? 'pb-2.5 mb-2.5 border-b border-zinc-200 dark:border-zinc-800' : 'md:pb-2.5 md:mb-2.5 md:border-b md:border-zinc-200 md:dark:border-zinc-800'
                  } space-y-2`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleMobileSemesterExpanded(semester.id)}
                      className="min-w-0 flex-1 text-left md:cursor-default cursor-pointer"
                    >
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <span className="md:hidden text-zinc-400">
                          {isMobileExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>{semester.termCode}</span>
                        <span className="font-normal text-zinc-500 dark:text-zinc-400">
                          · {semester.periodNumber}º Período
                        </span>
                        <span className="md:hidden text-[10px] font-normal text-zinc-400">
                          ({semester.selectedCourses.length} mat.)
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                        <span
                          className={`font-mono px-1.5 py-0.5 rounded border ${
                            isOverLimit
                              ? 'border-rose-500/50 bg-rose-500/12 text-rose-700 dark:text-rose-300 font-semibold'
                              : isHighLoad
                                ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {hasHardLimit ? `${totalCredits}/${maxLimit} cr` : `${totalCredits} cr`}
                        </span>
                        <span className="font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-amber-700 dark:text-amber-300">
                          {formatDifficultyValue(totalDifficulty)}★
                        </span>
                        {(issueCount > 0 || conflictCount > 0) && (
                          <span
                            title={`${issueCount} pré-req(s) pendente(s) · ${conflictCount} choque(s) de horário`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {issueCount + conflictCount}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSemesterLocked(semester.id)}
                        title={
                          isLocked
                            ? 'Período travado (o Auto-Balanceador não mexe nele). Clique para liberar.'
                            : 'Travar este período inteiro para o Auto-Balanceador não alterá-lo'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                          isLocked
                            ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-500'
                            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {isLocked ? (
                          <>
                            <Lock className="w-3 h-3" /> Fixo
                          </>
                        ) : (
                          <>
                            <LockOpen className="w-3 h-3" /> Auto
                          </>
                        )}
                      </button>

                      {activeScenario.semesters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSemester(semester.id)}
                          title="Remover semestre"
                          className="p-1 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Big Flowchart-Style Draggable Course Cards (collapsible accordion on mobile) */}
                <div className={`${isMobileExpanded ? 'block' : 'hidden md:block'} space-y-2 flex-1 min-h-[96px]`}>
                  {semester.selectedCourses.length === 0 ? (
                    <div className="py-8 px-3 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center text-xs text-zinc-400">
                      Arraste matérias para cá ou clique em <strong>+ Matéria</strong>.
                    </div>
                  ) : (
                    semester.selectedCourses.map((sel) => {
                      const course = coursesMap.get(sel.courseCode);
                      if (!course) return null;
                      const offer = sel.classOfferId ? offersById.get(sel.classOfferId) : null;
                      const effDiff = getSelectedDifficulty(sel);
                      const isPinned = Boolean(sel.pinned);
                      const isCritical = criticalPath.criticalSet.has(course.code);
                      const unlockCount = unlockCounts.get(course.code) ?? 0;
                      const courseIssues = issuesMap.get(course.code) ?? [];
                      const hasIssue = courseIssues.length > 0;
                      const canMoveLeft = semIndex > 0;
                      const canMoveRight = semIndex < activeScenario.semesters.length - 1;

                      return (
                        <div
                          key={course.code}
                          draggable
                          data-state={hasIssue ? 'bloqueada' : 'planejada'}
                          data-critical={isCritical ? 'true' : 'false'}
                          data-hover-role="none"
                          onDragStart={() =>
                            setDragPayload({
                              courseCode: course.code,
                              fromSemesterId: semester.id,
                            })
                          }
                          onDragEnd={() => {
                            setDragPayload(null);
                            setDragOverSemId(null);
                          }}
                          className={`gp-course-card group relative rounded-xl border p-2.5 transition-all cursor-grab active:cursor-grabbing select-none ${
                            hasIssue
                              ? 'bg-rose-500/8 border-rose-500/55 text-zinc-900 dark:text-zinc-100'
                              : isPinned
                                ? 'bg-indigo-500/12 dark:bg-indigo-500/18 border-indigo-500/65 text-zinc-900 dark:text-zinc-100'
                                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 hover:border-indigo-400/70'
                          }`}
                        >
                          {/* Top Row */}
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <GripVertical className="hidden md:block w-3.5 h-3.5 text-zinc-400 shrink-0" />
                              <span className="font-mono text-[11px] font-bold tracking-tight truncate">
                                {course.code}
                              </span>
                              <span
                                className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${CATEGORY_TAG[course.category].cls}`}
                              >
                                {CATEGORY_TAG[course.category].label}
                              </span>
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleCoursePinnedInSemester(semester.id, course.code);
                                }}
                                title={
                                  isPinned
                                    ? 'Matéria fixada neste período (clique para liberar no Auto-Balancear)'
                                    : 'Fixar matéria neste período (o Auto-Balanceador mantém ela aqui)'
                                }
                                className={`p-1.5 md:p-1 rounded transition-all cursor-pointer ${
                                  isPinned
                                    ? 'bg-indigo-600 text-white hover:bg-indigo-500 opacity-100'
                                    : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 bg-zinc-100/80 dark:bg-zinc-800/80 md:bg-transparent hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-500 dark:text-zinc-300'
                                }`}
                              >
                                <Pin className="w-3.5 h-3.5 md:w-3 md:h-3" />
                              </button>

                              <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                                {canMoveLeft && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      moveCourseBetweenSemesters(
                                        semester.id,
                                        activeScenario.semesters[semIndex - 1].id,
                                        course.code
                                      )
                                    }
                                    title="Mover para período anterior"
                                    className="p-1.5 md:p-1 rounded bg-zinc-100/80 dark:bg-zinc-800/80 md:bg-transparent hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-600 dark:text-zinc-300 md:text-zinc-500 cursor-pointer"
                                  >
                                    <ArrowLeft className="w-3.5 h-3.5 md:w-3 md:h-3" />
                                  </button>
                                )}
                                {canMoveRight && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      moveCourseBetweenSemesters(
                                        semester.id,
                                        activeScenario.semesters[semIndex + 1].id,
                                        course.code
                                      )
                                    }
                                    title="Mover para próximo período"
                                    className="p-1.5 md:p-1 rounded bg-zinc-100/80 dark:bg-zinc-800/80 md:bg-transparent hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-600 dark:text-zinc-300 md:text-zinc-500 cursor-pointer"
                                  >
                                    <ArrowRight className="w-3.5 h-3.5 md:w-3 md:h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    postponeCourseAndSimulate(semIndex, course.code)
                                  }
                                  title="Adiar (+1 semestre)"
                                  className="hidden md:inline-flex p-1 rounded hover:bg-amber-500/15 text-zinc-500 hover:text-amber-600 cursor-pointer"
                                >
                                  <PauseCircle className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeCourseFromSemester(semester.id, course.code)
                                  }
                                  title="Remover deste período"
                                  className="p-1.5 md:p-1 rounded hover:bg-rose-500/15 text-zinc-500 hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5 md:w-3 md:h-3" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Course Name */}
                          <div className="mt-1 text-xs font-medium leading-snug line-clamp-2 min-h-[2rem]">
                            {course.name}
                          </div>

                          {/* Meta Row */}
                          <div className="mt-2 flex items-center justify-between gap-1 text-[10px] tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-zinc-500 dark:text-zinc-400">
                                {course.credits.total} cr
                              </span>
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-medium ${getDifficultyBadgeColors(
                                  effDiff
                                )}`}
                              >
                                <Star className="w-2.5 h-2.5 fill-current" />
                                {formatDifficultyValue(effDiff)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              {isCritical && (
                                <span
                                  title="Caminho Crítico"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium"
                                >
                                  <Flame className="w-2.5 h-2.5" />
                                  Crítica
                                </span>
                              )}
                              {unlockCount > 0 && (
                                <span
                                  title={`Desbloqueia ${unlockCount} matéria(s)`}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-medium"
                                >
                                  <Unlock className="w-2.5 h-2.5 text-zinc-400" />
                                  {unlockCount}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Footer Strip */}
                          <div className="mt-1.5 pt-1.5 border-t border-zinc-200/60 dark:border-zinc-800/60 flex items-center justify-between gap-1 text-[10px]">
                            {hasIssue ? (
                              <span className="text-rose-600 dark:text-rose-400 font-medium truncate">
                                ⚠ {courseIssues[0].message}
                              </span>
                            ) : offer ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium truncate">
                                ● {offer.name}
                                {offer.professor ? ` · ${offer.professor}` : ''}
                              </span>
                            ) : (
                              <span className="text-zinc-400">○ Sem turma</span>
                            )}

                            <div className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                              <StarRating
                                value={course.difficulty}
                                onChange={(val) => setCourseDifficulty(course.code, val)}
                                size="xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Column Footer: + Matéria & Ver Grade Horária -> */}
                <div className={`${isMobileExpanded ? 'flex' : 'hidden md:flex'} mt-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 items-center justify-between gap-2`}>
                  <button
                    type="button"
                    onClick={() =>
                      setPickerTarget({
                        semesterId: semester.id,
                        semesterIndex: semIndex,
                        label: semester.label,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-indigo-400 text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-indigo-500" />
                    Matéria
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToSemesterBuilder(semester.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 cursor-pointer transition-all ${
                      activeTutorialStep?.id === 'schedule' && semIndex === 0
                        ? 'ring-2 ring-indigo-500'
                        : ''
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    Ver Grade Horária →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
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

      {autoBalanceOpen && (
        <AutoBalanceModal onClose={() => setAutoBalanceOpen(false)} />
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
