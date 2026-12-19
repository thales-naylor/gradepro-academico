import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Flame,
  GitBranch,
  HelpCircle,
  Library,
  Lightbulb,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import type { Course, CourseCategory, CourseStatus } from '../../types';
import {
  computeCreditSummary,
  computeCriticalPath,
  computeGraduationForecast,
  evaluateFlowchartCourse,
  getAncestors,
  getDescendants,
  getUnlockCounts,
} from '../../utils/dependencyGraph';
import {
  getCatalogElectives,
  getFlowchartActiveCourses,
} from '../../utils/electives';
import { matchesSearch } from '../../utils/searchUtils';
import { CourseCard, type HoverHighlightRole } from './CourseCard';
import { CourseEditorModal } from './CourseEditorModal';
import { DifficultyCalibrationModal } from './DifficultyCalibrationModal';
import { ElectivesCatalogDrawer } from './ElectivesCatalogDrawer';
import { UniversitySubjectsDrawer } from './UniversitySubjectsDrawer';
import { findBuiltInCourseEntry } from '../../data/universities/resolver';
import { PrerequisitesManagerModal } from './PrerequisitesManagerModal';
import { ProgressDashboard } from './ProgressDashboard';

export const FlowchartTab: React.FC = () => {
  const {
    state,
    activeCatalog,
    activeScenario,
    setActiveTab,
    setPlanSubView,
    openOnboarding,
    openTutorial,
    openAiHub,
    updateSettings,
    cycleCourseStatus,
    jumpToCourseClasses,
  } = useAppState();

  const guideDismissed = Boolean(state.settings.dismissedGuides?.flowchart);
  const dismissGuide = () =>
    updateSettings({
      dismissedGuides: { ...(state.settings.dismissedGuides ?? {}), flowchart: true },
    });
  const reopenGuide = () =>
    updateSettings({
      dismissedGuides: { ...(state.settings.dismissedGuides ?? {}), flowchart: false },
    });

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CourseCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CourseStatus | 'all'>('all');
  const [highlightCritical, setHighlightCritical] = useState(true);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [pinnedCode, setPinnedCode] = useState<string | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null | undefined>(undefined);
  const [prereqManagerOpen, setPrereqManagerOpen] = useState(false);
  const [difficultyModalOpen, setDifficultyModalOpen] = useState(false);
  const [electivesDrawerOpen, setElectivesDrawerOpen] = useState(false);
  const [universityDrawerOpen, setUniversityDrawerOpen] = useState(false);
  // Only official courses know their university (custom catalogs have no university-wide catalog)
  const activeUniversity = useMemo(
    () => findBuiltInCourseEntry(activeCatalog.id)?.university ?? null,
    [activeCatalog.id]
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeMobilePeriod, setActiveMobilePeriod] = useState<number>(
    state.settings.currentPeriod || 1
  );
  const periodColumnRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const jumpToMobilePeriod = (period: number) => {
    setActiveMobilePeriod(period);
    const el = periodColumnRefs.current.get(period);
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const hoverEnterTimerRef = useRef<number | null>(null);
  const hoverLeaveTimerRef = useRef<number | null>(null);

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearHoverTimers();
  }, [clearHoverTimers]);

  useEffect(() => {
    if (!pinnedCode && !hoveredCode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearHoverTimers();
        setPinnedCode(null);
        setHoveredCode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinnedCode, hoveredCode, clearHoverTimers]);

  const handleCardMouseEnter = useCallback(
    (code: string) => {
      if (pinnedCode) return;
      clearHoverTimers();
      hoverEnterTimerRef.current = window.setTimeout(() => {
        setHoveredCode(code);
        hoverEnterTimerRef.current = null;
      }, 500);
    },
    [pinnedCode, clearHoverTimers]
  );

  const handleCardMouseLeave = useCallback(
    (_code: string) => {
      if (hoverEnterTimerRef.current !== null) {
        window.clearTimeout(hoverEnterTimerRef.current);
        hoverEnterTimerRef.current = null;
      }
      if (pinnedCode) return;
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
      }
      hoverLeaveTimerRef.current = window.setTimeout(() => {
        setHoveredCode(null);
        hoverLeaveTimerRef.current = null;
      }, 120);
    },
    [pinnedCode]
  );

  const togglePinCourse = useCallback(
    (code: string) => {
      clearHoverTimers();
      setHoveredCode(null);
      setPinnedCode((prev) => (prev === code ? null : code));
    },
    [clearHoverTimers]
  );

  const activeFocusCode = pinnedCode ?? hoveredCode;
  const pinnedCourse = useMemo(
    () => (pinnedCode ? state.courses.find((c) => c.code === pinnedCode) ?? null : null),
    [pinnedCode, state.courses]
  );

  // Map planned term code for pending courses in the active scenario
  const plannedTermByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const sem of activeScenario.semesters) {
      for (const sel of sem.selectedCourses) {
        if (!map.has(sel.courseCode)) {
          map.set(sel.courseCode, sem.termCode);
        }
      }
    }
    return map;
  }, [activeScenario]);

  const plannedCodes = useMemo(() => new Set(plannedTermByCode.keys()), [plannedTermByCode]);

  // Only mandatory + generic elective slots + student-chosen/completed electives appear on Flowchart!
  const flowchartCourses = useMemo(
    () => getFlowchartActiveCourses(state.courses),
    [state.courses]
  );

  const catalogElectives = useMemo(
    () => getCatalogElectives(state.courses),
    [state.courses]
  );

  const chosenElectivesCount = useMemo(
    () =>
      catalogElectives.filter((c) => c.inStudentPlan || c.status !== 'pendente').length,
    [catalogElectives]
  );

  const unlockCounts = useMemo(() => getUnlockCounts(flowchartCourses), [flowchartCourses]);
  const criticalPath = useMemo(() => computeCriticalPath(flowchartCourses), [flowchartCourses]);
  const creditSummary = useMemo(
    () => computeCreditSummary(flowchartCourses, plannedCodes),
    [flowchartCourses, plannedCodes]
  );
  const forecast = useMemo(
    () => computeGraduationForecast(flowchartCourses, activeScenario, state.settings),
    [flowchartCourses, activeScenario, state.settings]
  );

  const hoverRelations = useMemo(() => {
    if (!activeFocusCode) return null;
    const anc = getAncestors(activeFocusCode, flowchartCourses);
    const desc = getDescendants(activeFocusCode, flowchartCourses);
    return {
      ancestors: anc.allAncestors,
      dependents: desc.allDependents,
    };
  }, [activeFocusCode, flowchartCourses]);

  const offerCountByCourse = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of state.classOffers) {
      map.set(o.courseCode, (map.get(o.courseCode) ?? 0) + 1);
    }
    return map;
  }, [state.classOffers]);

  const filteredCourseSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of flowchartCourses) {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) continue;
      if (statusFilter !== 'all' && c.status !== statusFilter) continue;
      if (!matchesSearch(search, c.code, c.name)) continue;
      set.add(c.code);
    }
    return set;
  }, [flowchartCourses, search, categoryFilter, statusFilter]);

  const periods = useMemo(() => {
    const maxPeriod = Math.max(
      activeCatalog.totalPeriods || 8,
      ...flowchartCourses.map((c) => c.recommendedPeriod || 1),
      1
    );
    return Array.from({ length: maxPeriod }, (_, i) => i + 1);
  }, [activeCatalog.totalPeriods, flowchartCourses]);

  return (
    <div className="space-y-4">
      {/* Step 1 Guided Banner for New / Returning Users (hidden on mobile to keep courses visible immediately) */}
      {!guideDismissed ? (
        <div className="hidden sm:flex rounded-xl border border-indigo-500/35 bg-indigo-500/8 dark:bg-indigo-500/12 px-4 py-3 flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex flex-wrap items-center gap-2">
                <span>
                  Passo 1 de 2 — Confira seu Fluxograma ({state.settings.currentPeriod}º período)
                </span>
                <button
                  type="button"
                  onClick={openOnboarding}
                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  (trocar curso ou período)
                </button>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                <strong>Clique em qualquer matéria</strong> para alternar entre{' '}
                <em>Pendente → Cursando → Concluída</em>. Se quiser ver a cadeia de pré-requisitos,{' '}
                <strong>pause o mouse ou clique com o botão direito</strong> no card. Quando estiver
                certinho, avance para montar sua grade!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openTutorial('flowchart')}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium border border-indigo-500/35 bg-white/80 dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 cursor-pointer transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Ver tutorial animado
            </button>
            <button
              type="button"
              onClick={() => {
                setPlanSubView('semesters');
                setActiveTab('plan');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer transition-colors"
            >
              Próximo passo: Planejar Semestres
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={dismissGuide}
              title="Ocultar aviso"
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-indigo-500/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openTutorial('flowchart')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Ver tutorial animado
            </button>
            <button
              type="button"
              onClick={reopenGuide}
              className="text-[11px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 cursor-pointer"
            >
              Mostrar dica rápida
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setPlanSubView('semesters');
              setActiveTab('plan');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer transition-colors"
          >
            Próximo passo: Planejar Semestres
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <ProgressDashboard
        creditSummary={creditSummary}
        forecast={forecast}
        scenarioName={activeScenario.name}
      />

      {/* Filter & Legend Toolbar */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-2.5 sm:p-3 space-y-2.5 md:space-y-0 md:flex md:flex-wrap md:items-center md:justify-between md:gap-3">
        {/* Primary Row (always visible on mobile & desktop) */}
        <div className="flex items-center gap-2 md:flex-1 md:min-w-[260px]">
          <div className="relative flex-1 md:min-w-[200px] md:max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar disciplina..."
              className="w-full pl-8 pr-3 py-1.5 min-h-[38px] md:min-h-0 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          {/* Mobile compact Filtros toggle */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className={`md:hidden inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
              mobileFiltersOpen || categoryFilter !== 'all' || statusFilter !== 'all'
                ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filtros
          </button>

          {/* Mobile quick Electives access */}
          {catalogElectives.length > 0 && (
            <button
              type="button"
              onClick={() => setElectivesDrawerOpen(true)}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold border border-sky-500/45 bg-sky-500/12 text-sky-700 dark:text-sky-300 cursor-pointer shrink-0"
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>{chosenElectivesCount}</span>
            </button>
          )}
          {activeUniversity && (
            <button
              type="button"
              onClick={() => setUniversityDrawerOpen(true)}
              aria-label="Disciplinas de outros cursos"
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold border border-violet-500/45 bg-violet-500/12 text-violet-700 dark:text-violet-300 cursor-pointer shrink-0"
            >
              <Library className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Desktop inline selects */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CourseCategory | 'all')}
            aria-label="Filtrar por categoria"
            className="hidden md:block px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
          >
            <option value="all">Todas categorias</option>
            <option value="obrigatoria">Obrigatórias</option>
            <option value="restrita">Escolha Restrita</option>
            <option value="condicionada">Escolha Condicionada</option>
            <option value="livre">Escolha Livre</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CourseStatus | 'all')}
            aria-label="Filtrar por status"
            className="hidden md:block px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
          >
            <option value="all">Todos os status</option>
            <option value="concluida">Concluída</option>
            <option value="cursando">Cursando</option>
            <option value="pendente">Pendente</option>
          </select>

          <button
            type="button"
            onClick={() => setHighlightCritical((v) => !v)}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              highlightCritical
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'
                : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Caminho Crítico
          </button>
        </div>

        {/* Collapsible Mobile Filter & Tools Drawer */}
        {mobileFiltersOpen && (
          <div className="md:hidden pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as CourseCategory | 'all')}
                aria-label="Filtrar por categoria"
                className="w-full px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
              >
                <option value="all">Todas categorias</option>
                <option value="obrigatoria">Obrigatórias</option>
                <option value="restrita">Esc. Restrita</option>
                <option value="condicionada">Esc. Condicionada</option>
                <option value="livre">Esc. Livre</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CourseStatus | 'all')}
                aria-label="Filtrar por status"
                className="w-full px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200"
              >
                <option value="all">Todos status</option>
                <option value="concluida">Concluída</option>
                <option value="cursando">Cursando</option>
                <option value="pendente">Pendente</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHighlightCritical((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  highlightCritical
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'
                    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                Caminho Crítico
              </button>
              <button
                type="button"
                onClick={() => setDifficultyModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                Calibrar ★
              </button>
              <button
                type="button"
                onClick={() => setPrereqManagerOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5 text-amber-500" />
                Pré-req
              </button>
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nova
              </button>
              <button
                type="button"
                onClick={openOnboarding}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                Trocar curso/período
              </button>
            </div>
          </div>
        )}

        <div className="hidden md:flex flex-wrap items-center gap-3">
          {/* Compact Legend */}
          <div className="hidden xl:flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/70" />
              Concluída
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/70" />
              Cursando
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500/70" />
              Planejada
            </span>
            <span
              className="flex items-center gap-1"
              title="Pause o mouse por 0,5s ou clique direito no card para travar o foco"
            >
              <span className="w-2.5 h-2.5 rounded-sm border border-amber-400 bg-amber-400/30" />
              Pré-req
            </span>
            <span
              className="flex items-center gap-1"
              title="Pause o mouse por 0,5s ou clique direito no card para travar o foco"
            >
              <span className="w-2.5 h-2.5 rounded-sm border border-cyan-400 bg-cyan-400/30" />
              Desbloqueia
            </span>
          </div>

          {catalogElectives.length > 0 && (
            <button
              type="button"
              onClick={() => setElectivesDrawerOpen(true)}
              title="Escolher matérias eletivas/optativas do catálogo para incluir no Fluxograma ou configurar meta automática"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-sky-500/45 bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 transition-colors cursor-pointer"
            >
              <BookMarked className="w-3.5 h-3.5" />
              Eletivas ({chosenElectivesCount}/{catalogElectives.length})
            </button>
          )}

          {activeUniversity && (
            <button
              type="button"
              onClick={() => setUniversityDrawerOpen(true)}
              title="Incluir qualquer disciplina da universidade (inclusive de outros cursos) como eletiva livre"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/45 bg-violet-500/12 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 transition-colors cursor-pointer"
            >
              <Library className="w-3.5 h-3.5" />
              Outros cursos
            </button>
          )}

          <button
            type="button"
            onClick={() => setDifficultyModalOpen(true)}
            title="Calibrar dificuldades (0.5 a 5.0 ★) de todas as disciplinas e turmas rapidamente"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            Calibrar ★
          </button>

          <button
            type="button"
            onClick={() => setPrereqManagerOpen(true)}
            title="Configurar pré-requisitos e co-requisitos manualmente"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5 text-amber-500" />
            Pré-requisitos
          </button>

          <button
            type="button"
            onClick={() => setEditingCourse(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Disciplina
          </button>
        </div>
      </div>

      {/* Active Pinned Dependency Focus Banner */}
      {pinnedCourse && hoverRelations && (
        <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/8 dark:bg-indigo-500/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300">
              <Pin className="w-3.5 h-3.5" />
              Foco travado:
            </span>
            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {pinnedCourse.code}
            </span>
            <span className="text-zinc-600 dark:text-zinc-300 truncate max-w-xs sm:max-w-md">
              {pinnedCourse.name}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
              {hoverRelations.ancestors.size} pré-req
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
              {hoverRelations.dependents.size} desbloqueada(s)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setPinnedCode(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
            Limpar foco (Esc)
          </button>
        </div>
      )}

      {/* Mobile Period Jump Pills (< md) */}
      <div className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-1 px-1">
        {periods.map((period) => {
          const allInPeriod = flowchartCourses.filter((c) => c.recommendedPeriod === period);
          const allDone =
            allInPeriod.length > 0 && allInPeriod.every((c) => c.status === 'concluida');
          const isCurrent = period === state.settings.currentPeriod;
          const isSelected = activeMobilePeriod === period;
          return (
            <button
              key={period}
              type="button"
              onClick={() => jumpToMobilePeriod(period)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : allDone
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              {period}º{allDone ? ' ✓' : isCurrent ? ' Atual' : ''}
            </button>
          );
        })}
      </div>

      {/* Horizontal Flowchart (Snap Carousel on Mobile, Multi-column on Desktop) */}
      <div
        className="overflow-x-auto pb-3 snap-x snap-mandatory md:snap-none"
        onClick={(e) => {
          if (pinnedCode && !(e.target as HTMLElement).closest('.gp-course-card')) {
            setPinnedCode(null);
          }
        }}
      >
        <div className="inline-flex gap-3 min-w-full">
          {periods.map((period) => {
            const periodCourses = flowchartCourses.filter(
              (c) => c.recommendedPeriod === period && filteredCourseSet.has(c.code)
            );
            const allInPeriod = flowchartCourses.filter((c) => c.recommendedPeriod === period);
            const totalCredits = allInPeriod.reduce((s, c) => s + c.credits.total, 0);
            const doneCount = allInPeriod.filter((c) => c.status === 'concluida').length;

            return (
              <div
                key={period}
                ref={(el) => {
                  if (el) periodColumnRefs.current.set(period, el);
                  else periodColumnRefs.current.delete(period);
                }}
                className="w-[86vw] max-w-[330px] sm:w-64 md:w-60 shrink-0 snap-center md:snap-align-none flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-zinc-100/60 dark:bg-zinc-900/40 p-2.5"
              >
                <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {period}º Período
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {doneCount}/{allInPeriod.length} concluídas
                    </div>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {totalCredits} cr
                  </span>
                </div>

                <div className="space-y-2 flex-1">
                  {periodCourses.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-zinc-400">
                      Sem disciplinas no filtro
                    </div>
                  ) : (
                    periodCourses.map((course) => {
                      const evaluation = evaluateFlowchartCourse(
                        course,
                        state.courses,
                        plannedTermByCode
                      );

                      let hoverRole: HoverHighlightRole = 'none';
                      if (activeFocusCode) {
                        if (activeFocusCode === course.code) hoverRole = 'hovered';
                        else if (hoverRelations?.ancestors.has(course.code))
                          hoverRole = 'ancestor';
                        else if (hoverRelations?.dependents.has(course.code))
                          hoverRole = 'dependent';
                        else hoverRole = 'dimmed';
                      }

                      return (
                        <CourseCard
                          key={course.code}
                          course={course}
                          evaluation={evaluation}
                          unlockCount={unlockCounts.get(course.code) ?? 0}
                          isCritical={criticalPath.criticalSet.has(course.code)}
                          highlightCritical={highlightCritical}
                          hoverRole={hoverRole}
                          isPinned={pinnedCode === course.code}
                          offerCount={offerCountByCourse.get(course.code) ?? 0}
                          onMouseEnter={() => handleCardMouseEnter(course.code)}
                          onMouseLeave={() => handleCardMouseLeave(course.code)}
                          onTogglePin={(e) => {
                            e.stopPropagation();
                            togglePinCourse(course.code);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            togglePinCourse(course.code);
                          }}
                          onClickCycleStatus={() => cycleCourseStatus(course.code)}
                          onEdit={(e) => {
                            e.stopPropagation();
                            setEditingCourse(course);
                          }}
                          onOpenClasses={(e) => {
                            e.stopPropagation();
                            jumpToCourseClasses(course.code);
                          }}
                        />
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editingCourse !== undefined && (
        <CourseEditorModal
          course={editingCourse}
          onClose={() => setEditingCourse(undefined)}
        />
      )}

      {prereqManagerOpen && (
        <PrerequisitesManagerModal onClose={() => setPrereqManagerOpen(false)} />
      )}

      {difficultyModalOpen && (
        <DifficultyCalibrationModal
          onClose={() => setDifficultyModalOpen(false)}
          onOpenAiDifficulties={() => openAiHub('difficulties')}
        />
      )}

      {electivesDrawerOpen && (
        <ElectivesCatalogDrawer onClose={() => setElectivesDrawerOpen(false)} />
      )}

      {universityDrawerOpen && activeUniversity && (
        <UniversitySubjectsDrawer
          universityId={activeUniversity.id}
          universityName={activeUniversity.shortName}
          onClose={() => setUniversityDrawerOpen(false)}
        />
      )}
    </div>
  );
};
