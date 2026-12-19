import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { type ContactModalMode } from '../utils/contactForm';
import {
  DEFAULT_CATALOG_ID,
  addCustomCatalog,
  createDefaultStateForCatalog,
  deleteCustomCatalog,
  ensureCatalogLoaded,
  getAllCatalogs,
  getCatalogById,
  setActiveCatalogId,
} from '../data/catalogs';
import type {
  ActiveTab,
  AppSettings,
  AppState,
  AutoBalanceConfig,
  BlockedSlot,
  ClassOffer,
  Course,
  CourseCatalog,
  CourseStatus,
  DifficultyLevel,
  Scenario,
} from '../types';
import {
  generateAiDossierMarkdown,
  generateBatchImportPrompt,
  generateDifficultyCalibrationPrompt,
  parseAiPlanImport,
  parseBatchCatalogImport,
  parseDifficultiesImport,
} from '../utils/aiExportImport';
import {
  type PostponeSimulationResult,
  simulatePostponeCourse,
} from '../utils/dependencyGraph';
import { downloadFile } from '../utils/icsExport';
import {
  type AutoBalanceOptions,
  generateBalancedScenario,
} from '../utils/semesterBalancer';
import { nextTermCode, uid } from '../utils/semesterUtils';
import {
  clampDifficulty,
  clearCatalogOverridesKeepingUser,
  createBackupPayload,
  hasSavedUserProfile,
  loadAppState,
  parseBackupPayload,
  saveAppState,
} from '../utils/storage';

export interface ToastAction {
  label: string;
  variant?: 'primary' | 'secondary';
  onClick: () => void;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  actions?: ToastAction[];
}

export interface LastPostponeImpact {
  result: PostponeSimulationResult;
  previousScenarioSnapshot: Scenario;
  courseCode: string;
}

export type AiHubInitialTab = 'import_plan' | 'batch_import' | 'difficulties';

export type TutorialContext = 'flowchart' | 'plan' | 'schedule';

interface AppStateContextValue {
  state: AppState;
  catalogs: CourseCatalog[];
  activeCatalog: CourseCatalog;
  activeScenario: Scenario;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  planSubView: 'semesters' | 'schedule';
  setPlanSubView: (view: 'semesters' | 'schedule') => void;
  showOnboarding: boolean;
  openOnboarding: () => void;
  skipOnboarding: () => void;
  applyOnboardingSetup: (input: {
    catalogId: string;
    currentPeriod: number;
    currentSemesterLabel: string;
    autoFillIdealProgress: boolean;
  }) => void | Promise<void>;
  /** Id do curso oficial sendo baixado agora (null quando nao ha download em andamento) */
  loadingCatalogId: string | null;
  activeTutorialContext: TutorialContext | null;
  openTutorial: (context?: TutorialContext) => void;
  closeTutorial: () => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  catalogModalOpen: boolean;
  catalogModalInitialCreate: boolean;
  setCatalogModalOpen: (open: boolean) => void;
  openCatalogModal: (startCreate?: boolean) => void;
  aiHubTab: AiHubInitialTab | null;
  openAiHub: (tab?: AiHubInitialTab) => void;
  closeAiHub: () => void;
  contactModalMode: ContactModalMode | null;
  openContactModal: (mode?: ContactModalMode) => void;
  closeContactModal: () => void;
  focusedCourseForClasses: string | null;
  setFocusedCourseForClasses: (code: string | null) => void;
  focusedSemesterForBuilder: string | null;
  setFocusedSemesterForBuilder: (semId: string | null) => void;
  jumpToCourseClasses: (courseCode: string) => void;
  jumpToSemesterBuilder: (semesterId: string) => void;

  // Multi-course Catalogs
  switchCatalog: (catalogId: string) => void | Promise<void>;
  createCourseCatalog: (input: {
    name: string;
    institution: string;
    totalPeriods: number;
    courses?: Course[];
    classOffers?: ClassOffer[];
  }) => CourseCatalog;
  removeCustomCatalog: (catalogId: string) => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>, autoDismissMs?: number) => string;
  dismissToast: (id: string) => void;

  // Courses
  cycleCourseStatus: (courseCode: string) => void;
  setCourseStatus: (courseCode: string, status: CourseStatus, includePrereqs?: boolean) => void;
  setCourseDifficulty: (courseCode: string, difficulty: DifficultyLevel) => void;
  toggleElectiveInStudentPlan: (courseCode: string) => void;
  updateCourseDependencies: (
    courseCode: string,
    prerequisites: string[],
    corequisites: string[]
  ) => void;
  addCourse: (course: Omit<Course, 'id'>) => void;
  /** Adds any university subject (free elective) to the flowchart together with its term offers */
  addUniversityCourse: (course: Course, offers: ClassOffer[]) => void;
  updateCourse: (originalCode: string, updated: Course) => void;
  deleteCourse: (courseCode: string) => void;

  // Class Offers
  addClassOffer: (offer: Omit<ClassOffer, 'id'>) => ClassOffer;
  updateClassOffer: (offer: ClassOffer) => void;
  deleteClassOffer: (offerId: string) => void;
  toggleClassOfferActive: (offerId: string) => void;

  // Scenarios & Semesters
  setActiveScenario: (scenarioId: string) => void;
  createScenario: (name: string) => void;
  duplicateScenario: (scenarioId: string) => void;
  renameScenario: (scenarioId: string, newName: string) => void;
  deleteScenario: (scenarioId: string) => void;
  createAutoBalancedScenario: (
    customConfig?: Partial<AutoBalanceConfig>,
    scenarioName?: string
  ) => void;
  applyAutoBalance: (
    options?: Partial<AutoBalanceOptions>,
    mode?: 'update_current' | 'new_scenario',
    scenarioName?: string
  ) => void;
  canUndoAutoBalance: boolean;
  undoLastAutoBalance: () => void;
  addSemester: () => void;
  removeSemester: (semesterId: string) => void;
  toggleSemesterLocked: (semesterId: string) => void;
  toggleCoursePinnedInSemester: (semesterId: string, courseCode: string) => void;
  addCourseToSemester: (semesterId: string, courseCode: string, classOfferId?: string | null) => void;
  removeCourseFromSemester: (semesterId: string, courseCode: string) => void;
  moveCourseBetweenSemesters: (
    fromSemesterId: string,
    toSemesterId: string,
    courseCode: string
  ) => void;
  setSemesterCourseOffer: (
    semesterId: string,
    courseCode: string,
    classOfferId: string | null
  ) => void;
  applyScheduleToSemester: (
    semesterId: string,
    assignments: { courseCode: string; classOfferId: string }[]
  ) => void;
  updateSemesterBlockedSlots: (semesterId: string, blockedSlots: BlockedSlot[]) => void;

  // Postpone simulation
  lastPostponeImpact: LastPostponeImpact | null;
  clearPostponeImpact: () => void;
  postponeCourseAndSimulate: (fromSemesterIndex: number, courseCode: string) => void;
  undoLastPostpone: () => void;

  // AI Dossier, Difficulties & Batch Import
  getAiDossierText: () => string;
  exportAiDossierFile: () => void;
  copyAiDossierToClipboard: () => Promise<boolean>;
  getDifficultyPromptText: () => string;
  copyDifficultyPromptToClipboard: () => Promise<boolean>;
  getBatchImportPromptText: () => string;
  copyBatchImportPromptToClipboard: () => Promise<boolean>;
  importAiPlan: (jsonText: string) => { ok: boolean; error?: string; warnings?: string[] };
  importDifficulties: (
    jsonText: string
  ) => {
    ok: boolean;
    error?: string;
    coursesUpdated?: number;
    offersUpdated?: number;
    warnings?: string[];
  };
  importBatchIntoCurrentCourse: (
    jsonText: string
  ) => { ok: boolean; error?: string; coursesAdded?: number; offersAdded?: number; warnings?: string[] };

  // Settings & Backup
  updateSettings: (patch: Partial<AppSettings>) => void;
  exportBackup: () => void;
  importBackup: (jsonText: string) => boolean | Promise<boolean>;
  refreshCatalogKeepingUser: () => void;
  resetProgressOnly: () => void;
  resetToDefault: (startBlank?: boolean) => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [catalogs, setCatalogs] = useState<CourseCatalog[]>(() => getAllCatalogs());
  const [loadingCatalogId, setLoadingCatalogId] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    const hasSaved = hasSavedUserProfile();
    if (!hasSaved) return true;
    const loaded = loadAppState();
    return loaded.settings.onboardingCompleted === false;
  });
  const [state, setState] = useState<AppState>(() => {
    const hasSaved = hasSavedUserProfile();
    const loaded = loadAppState();
    if (!hasSaved && loaded.settings.onboardingCompleted === undefined) {
      return {
        ...loaded,
        settings: { ...loaded.settings, onboardingCompleted: false },
      };
    }
    return loaded;
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('flowchart');
  const [planSubView, setPlanSubView] = useState<'semesters' | 'schedule'>('semesters');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    const initial = loadAppState().settings.sidebarDefaultOpen;
    if (typeof initial === 'boolean') return initial;
    return false;
  });
  const [catalogModalOpen, setCatalogModalOpen] = useState<boolean>(false);
  const [catalogModalInitialCreate, setCatalogModalInitialCreate] = useState<boolean>(false);
  const [activeTutorialContext, setActiveTutorialContext] = useState<TutorialContext | null>(null);
  const [aiHubTab, setAiHubTab] = useState<AiHubInitialTab | null>(null);
  const [contactModalMode, setContactModalMode] = useState<ContactModalMode | null>(null);
  const [focusedCourseForClasses, setFocusedCourseForClasses] = useState<string | null>(null);
  const [focusedSemesterForBuilder, setFocusedSemesterForBuilder] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [lastPostponeImpact, setLastPostponeImpact] = useState<LastPostponeImpact | null>(null);
  const [lastBalanceUndoSnapshot, setLastBalanceUndoSnapshot] = useState<Scenario | null>(null);

  const activeCatalog = useMemo(() => {
    const id = state.catalogId ?? DEFAULT_CATALOG_ID;
    return catalogs.find((c) => c.id === id) ?? getCatalogById(id);
  }, [catalogs, state.catalogId]);

  // Sync dark mode class and color theme palette on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-theme', state.settings.themePalette ?? 'moderno');
  }, [state.settings.theme, state.settings.themePalette]);

  // Automatically show the contextual mini-tutorial the first time the user visits each screen
  useEffect(() => {
    if (showOnboarding) return;
    let ctx: TutorialContext | null = null;
    if (activeTab === 'flowchart') ctx = 'flowchart';
    else if (activeTab === 'plan') ctx = planSubView === 'schedule' ? 'schedule' : 'plan';
    if (!ctx) return;

    const alreadySeen = Boolean(state.settings.seenTutorials?.[ctx]);
    if (!alreadySeen) {
      setActiveTutorialContext(ctx);
    }
  }, [showOnboarding, activeTab, planSubView, state.settings.seenTutorials]);

  // Persist to localStorage
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  const activeScenario = useMemo(() => {
    return (
      state.scenarios.find((s) => s.id === state.activeScenarioId) ?? state.scenarios[0]
    );
  }, [state.scenarios, state.activeScenarioId]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>, autoDismissMs = 5500) => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (autoDismissMs > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, autoDismissMs);
      }
      return id;
    },
    []
  );

  /** Baixa (1 vez) a grade completa de um curso oficial e atualiza a lista de cursos. */
  const loadCatalogOnDemand = useCallback(
    async (catalogId: string): Promise<boolean> => {
      setLoadingCatalogId(catalogId);
      try {
        await ensureCatalogLoaded(catalogId);
        setCatalogs(getAllCatalogs());
        return true;
      } catch {
        pushToast({
          title: 'Não consegui baixar esse curso',
          description: 'Verifique sua conexão e tente novamente.',
          tone: 'error',
        });
        return false;
      } finally {
        setLoadingCatalogId(null);
      }
    },
    [pushToast]
  );

  const switchCatalog = useCallback(
    async (catalogId: string) => {
      saveAppState(state);
      if (!(await loadCatalogOnDemand(catalogId))) return;
      setActiveCatalogId(catalogId);
      const nextState = loadAppState(catalogId);
      setState(nextState);
      setLastPostponeImpact(null);
      setFocusedCourseForClasses(null);
      setFocusedSemesterForBuilder(null);
      const target = getCatalogById(catalogId);
      pushToast({
        title: `Curso alterado: ${target.shortName}`,
        description: 'Seu progresso em cada curso é salvo separadamente.',
        tone: 'info',
      });
    },
    [state, pushToast, loadCatalogOnDemand]
  );

  const createCourseCatalog = useCallback(
    (input: {
      name: string;
      institution: string;
      totalPeriods: number;
      courses?: Course[];
      classOffers?: ClassOffer[];
    }): CourseCatalog => {
      const cleanName = input.name.trim() || 'Novo Curso';
      const cleanInst = input.institution.trim() || 'Universidade';
      const slug = cleanName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 28);
      const id = `custom-${slug || 'curso'}-${Date.now().toString(36).slice(-4)}`;

      const catalog: CourseCatalog = {
        id,
        name: cleanName,
        shortName:
          cleanName.length > 22
            ? `${cleanName.slice(0, 20).trim()}… (${cleanInst})`
            : `${cleanName} (${cleanInst})`,
        institution: cleanInst,
        totalPeriods: Math.max(1, Math.min(16, Math.round(input.totalPeriods) || 8)),
        isBuiltIn: false,
        courses: input.courses ?? [],
        classOffers: input.classOffers ?? [],
        defaultSettings: {
          currentPeriod: 1,
          currentSemesterLabel: state.settings.currentSemesterLabel,
          maxCreditsWarning: state.settings.maxCreditsWarning,
        },
      };

      saveAppState(state);
      const updatedList = addCustomCatalog(catalog);
      setCatalogs(updatedList);
      setActiveCatalogId(id);
      const nextState = createDefaultStateForCatalog(id, false);
      setState(nextState);
      setLastPostponeImpact(null);
      pushToast({
        title: `Curso "${cleanName}" criado`,
        description:
          catalog.courses.length > 0
            ? `${catalog.courses.length} disciplina(s) e ${catalog.classOffers.length} turma(s) carregadas.`
            : 'Adicione disciplinas no Fluxograma ou importe em lote via IA/JSON.',
        tone: 'success',
      });
      return catalog;
    },
    [state, pushToast]
  );

  const removeCustomCatalog = useCallback(
    (catalogId: string) => {
      if (catalogId === DEFAULT_CATALOG_ID) return;
      const updatedList = deleteCustomCatalog(catalogId);
      setCatalogs(updatedList);
      if ((state.catalogId ?? DEFAULT_CATALOG_ID) === catalogId) {
        setActiveCatalogId(DEFAULT_CATALOG_ID);
        setState(loadAppState(DEFAULT_CATALOG_ID));
      }
      pushToast({ title: 'Curso personalizado removido', tone: 'info' });
    },
    [state.catalogId, pushToast]
  );

  const jumpToCourseClasses = useCallback((courseCode: string) => {
    setFocusedCourseForClasses(courseCode);
    setActiveTab('classes');
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const openAiHub = useCallback((tab: AiHubInitialTab = 'import_plan') => {
    setAiHubTab(tab);
  }, []);

  const closeAiHub = useCallback(() => {
    setAiHubTab(null);
  }, []);

  const openCatalogModal = useCallback((startCreate = false) => {
    setCatalogModalInitialCreate(startCreate);
    setCatalogModalOpen(true);
  }, []);

  const openTutorial = useCallback(
    (context?: TutorialContext) => {
      const resolved: TutorialContext =
        context ??
        (activeTab === 'plan'
          ? planSubView === 'schedule'
            ? 'schedule'
            : 'plan'
          : 'flowchart');
      setActiveTutorialContext(resolved);
    },
    [activeTab, planSubView]
  );

  const closeTutorial = useCallback(() => {
    setActiveTutorialContext((currentCtx) => {
      if (currentCtx) {
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            tutorialSeen: true,
            seenTutorials: {
              ...(prev.settings.seenTutorials ?? {}),
              [currentCtx]: true,
            },
          },
        }));
      }
      return null;
    });
  }, []);

  const openOnboarding = useCallback(() => {
    setShowOnboarding(true);
  }, []);

  const skipOnboarding = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        onboardingCompleted: true,
      },
    }));
    setShowOnboarding(false);
  }, []);

  const applyOnboardingSetup = useCallback(
    async (input: {
      catalogId: string;
      currentPeriod: number;
      currentSemesterLabel: string;
      autoFillIdealProgress: boolean;
    }) => {
      const targetId = input.catalogId || DEFAULT_CATALOG_ID;
      if (!(await loadCatalogOnDemand(targetId))) return;
      const period = Math.max(1, Math.min(16, Math.round(input.currentPeriod) || 1));
      const semLabel = input.currentSemesterLabel.trim() || state.settings.currentSemesterLabel;
      const targetCatalog = getCatalogById(targetId);

      // Load fresh base or switch to chosen catalog
      setActiveCatalogId(targetId);
      const baseState =
        (state.catalogId ?? DEFAULT_CATALOG_ID) === targetId
          ? state
          : loadAppState(targetId);

      const nextCourses: Course[] = input.autoFillIdealProgress
        ? baseState.courses.map((c) => {
            // Never auto-mark unselected catalog electives (e.g. 60 optional courses) as completed!
            if (c.category !== 'obrigatoria' && !c.isElectiveSlot && !c.inStudentPlan) {
              return { ...c, status: 'pendente' as CourseStatus };
            }
            const status: CourseStatus =
              c.recommendedPeriod < period
                ? 'concluida'
                : c.recommendedPeriod === period
                  ? 'cursando'
                  : 'pendente';
            return { ...c, status };
          })
        : baseState.courses.map((c) => ({ ...c, status: 'pendente' as CourseStatus }));

      // Build clean initial upcoming semester matching the student's current period
      const nextTerm = nextTermCode(semLabel);
      const nextPeriodNum = period + 1;
      const recommendedNextCourses = nextCourses
        .filter(
          (c) =>
            c.status === 'pendente' &&
            c.recommendedPeriod === nextPeriodNum &&
            (c.category === 'obrigatoria' || c.isElectiveSlot || c.inStudentPlan)
        )
        .map((c) => ({ courseCode: c.code, classOfferId: null }));

      const freshScenario: Scenario = {
        id: uid('scenario'),
        name: 'Plano Principal',
        semesters: [
          {
            id: uid('sem'),
            termCode: nextTerm,
            periodNumber: nextPeriodNum,
            label: `${nextTerm} (${nextPeriodNum}º Período)`,
            selectedCourses: recommendedNextCourses,
            blockedSlots: [],
          },
        ],
      };

      const updated: AppState = {
        ...baseState,
        catalogId: targetId,
        courses: nextCourses,
        scenarios: [freshScenario],
        activeScenarioId: freshScenario.id,
        settings: {
          ...baseState.settings,
          currentPeriod: period,
          currentSemesterLabel: semLabel,
          maxCoursePeriods:
            baseState.settings.maxCoursePeriods ?? targetCatalog.totalPeriods * 2,
          onboardingCompleted: true,
          dismissedGuides: {},
          seenTutorials: {},
        },
      };

      setState(updated);
      setShowOnboarding(false);
      setActiveTab('flowchart');
      setPlanSubView('semesters');
      setLastPostponeImpact(null);
      setLastBalanceUndoSnapshot(null);

      pushToast({
        title: `Tudo pronto para o ${period}º período!`,
        description: input.autoFillIdealProgress
          ? 'Ajuste no Fluxograma qualquer matéria diferente da grade ideal e avance para planejar.'
          : 'Clique nas matérias do Fluxograma para marcar o que já cursou.',
        tone: 'success',
      });
    },
    [state, pushToast, loadCatalogOnDemand]
  );

  const jumpToSemesterBuilder = useCallback((semesterId: string) => {
    setFocusedSemesterForBuilder(semesterId);
    setPlanSubView('schedule');
    setActiveTab('plan');
  }, []);

  const setCourseStatus = useCallback(
    (courseCode: string, status: CourseStatus, includePrereqs = false) => {
      setState((prev) => {
        const byCode = new Map(prev.courses.map((c) => [c.code, c]));
        const toComplete = new Set<string>([courseCode]);

        if (status === 'concluida' && includePrereqs) {
          const queue = [...(byCode.get(courseCode)?.prerequisites ?? [])];
          while (queue.length > 0) {
            const p = queue.shift()!;
            if (toComplete.has(p)) continue;
            toComplete.add(p);
            for (const gp of byCode.get(p)?.prerequisites ?? []) {
              if (!toComplete.has(gp)) queue.push(gp);
            }
          }
        }

        return {
          ...prev,
          courses: prev.courses.map((c) => {
            if (c.code === courseCode) return { ...c, status };
            if (includePrereqs && toComplete.has(c.code) && c.status !== 'concluida') {
              return { ...c, status: 'concluida' };
            }
            return c;
          }),
        };
      });
    },
    []
  );

  const cycleCourseStatus = useCallback(
    (courseCode: string) => {
      const target = state.courses.find((c) => c.code === courseCode);
      if (!target) return;

      const nextStatus: CourseStatus =
        target.status === 'pendente'
          ? 'cursando'
          : target.status === 'cursando'
            ? 'concluida'
            : 'pendente';

      setCourseStatus(courseCode, nextStatus, false);

      if (nextStatus === 'concluida') {
        const byCode = new Map(state.courses.map((c) => [c.code, c]));
        const pendingPrereqs = target.prerequisites.filter(
          (p) => byCode.get(p)?.status !== 'concluida'
        );
        if (pendingPrereqs.length > 0) {
          const toastId = pushToast(
            {
              title: `${target.code} marcada como concluída`,
              description: `Pré-requisitos ainda pendentes/em andamento: ${pendingPrereqs.join(', ')}. Deseja concluí-los também?`,
              tone: 'warning',
              actions: [
                {
                  label: 'Concluir pré-requisitos',
                  variant: 'primary',
                  onClick: () => {
                    setCourseStatus(courseCode, 'concluida', true);
                    dismissToast(toastId);
                    pushToast({
                      title: 'Pré-requisitos atualizados',
                      description: `Todos os pré-requisitos de ${target.code} foram marcados como concluídos.`,
                      tone: 'success',
                    });
                  },
                },
                {
                  label: 'Manter como está',
                  variant: 'secondary',
                  onClick: () => dismissToast(toastId),
                },
              ],
            },
            10000
          );
        }
      }
    },
    [state.courses, setCourseStatus, pushToast, dismissToast]
  );

  const setCourseDifficulty = useCallback(
    (courseCode: string, difficulty: DifficultyLevel) => {
      const clamped = clampDifficulty(difficulty);
      setState((prev) => ({
        ...prev,
        courses: prev.courses.map((c) =>
          c.code === courseCode ? { ...c, difficulty: clamped } : c
        ),
      }));
    },
    []
  );

  const toggleElectiveInStudentPlan = useCallback((courseCode: string) => {
    setState((prev) => {
      const target = prev.courses.find((c) => c.code === courseCode);
      if (!target) return prev;
      const nextInPlan = !target.inStudentPlan;
      return {
        ...prev,
        courses: prev.courses.map((c) =>
          c.code === courseCode ? { ...c, inStudentPlan: nextInPlan } : c
        ),
        scenarios: nextInPlan
          ? prev.scenarios
          : prev.scenarios.map((sc) => ({
              ...sc,
              semesters: sc.semesters.map((sem) => ({
                ...sem,
                selectedCourses: sem.selectedCourses.filter(
                  (sel) => sel.courseCode !== courseCode
                ),
              })),
            })),
      };
    });
  }, []);

  const updateCourseDependencies = useCallback(
    (courseCode: string, prerequisites: string[], corequisites: string[]) => {
      const cleanPrereqs = Array.from(new Set(prerequisites.filter((p) => p !== courseCode)));
      const cleanCoreqs = Array.from(new Set(corequisites.filter((co) => co !== courseCode)));
      setState((prev) => ({
        ...prev,
        courses: prev.courses.map((c) =>
          c.code === courseCode
            ? { ...c, prerequisites: cleanPrereqs, corequisites: cleanCoreqs }
            : c
        ),
      }));
      pushToast({
        title: `Requisitos de ${courseCode} atualizados`,
        description: 'Alteração salva no seu perfil pessoal.',
        tone: 'success',
      });
    },
    [pushToast]
  );

  const addCourse = useCallback(
    (courseData: Omit<Course, 'id'>) => {
      const normalizedCode = courseData.code.trim().toUpperCase();
      setState((prev) => {
        if (prev.courses.some((c) => c.code === normalizedCode)) return prev;
        const newCourse: Course = {
          ...courseData,
          id: normalizedCode,
          code: normalizedCode,
          difficulty: clampDifficulty(courseData.difficulty),
        };
        return {
          ...prev,
          courses: [...prev.courses, newCourse],
        };
      });
      pushToast({
        title: `Disciplina ${normalizedCode} adicionada`,
        tone: 'success',
      });
    },
    [pushToast]
  );

  const addUniversityCourse = useCallback(
    (course: Course, offers: ClassOffer[]) => {
      setState((prev) => {
        if (prev.courses.some((c) => c.code === course.code)) return prev;
        const existingOfferIds = new Set(prev.classOffers.map((o) => o.id));
        return {
          ...prev,
          courses: [...prev.courses, course],
          // shortcut: turmas copiadas para o perfil do aluno; nao atualizam sozinhas quando o periodo muda
          classOffers: [...prev.classOffers, ...offers.filter((o) => !existingOfferIds.has(o.id))],
        };
      });
      pushToast({
        title: `${course.code} incluída no Fluxograma`,
        description: offers.length > 0 ? `${offers.length} turma(s) disponíveis` : 'Sem turmas neste período',
        tone: 'success',
      });
    },
    [pushToast]
  );

  const updateCourse = useCallback(
    (originalCode: string, updated: Course) => {
      const nextCode = updated.code.trim().toUpperCase();
      const clampedDiff = clampDifficulty(updated.difficulty);
      setState((prev) => {
        const renamed = originalCode !== nextCode;
        const courses = prev.courses.map((c) => {
          let next =
            c.code === originalCode
              ? { ...updated, id: nextCode, code: nextCode, difficulty: clampedDiff }
              : c;
          if (renamed) {
            next = {
              ...next,
              prerequisites: next.prerequisites.map((p) => (p === originalCode ? nextCode : p)),
              corequisites: next.corequisites.map((co) => (co === originalCode ? nextCode : co)),
            };
          }
          return next;
        });

        const classOffers = renamed
          ? prev.classOffers.map((o) =>
              o.courseCode === originalCode ? { ...o, courseCode: nextCode } : o
            )
          : prev.classOffers;

        const scenarios = renamed
          ? prev.scenarios.map((sc) => ({
              ...sc,
              semesters: sc.semesters.map((sem) => ({
                ...sem,
                selectedCourses: sem.selectedCourses.map((sel) =>
                  sel.courseCode === originalCode ? { ...sel, courseCode: nextCode } : sel
                ),
              })),
            }))
          : prev.scenarios;

        return { ...prev, courses, classOffers, scenarios };
      });
      pushToast({
        title: `Disciplina ${nextCode} atualizada`,
        tone: 'success',
      });
    },
    [pushToast]
  );

  const deleteCourse = useCallback(
    (courseCode: string) => {
      setState((prev) => ({
        ...prev,
        courses: prev.courses
          .filter((c) => c.code !== courseCode)
          .map((c) => ({
            ...c,
            prerequisites: c.prerequisites.filter((p) => p !== courseCode),
            corequisites: c.corequisites.filter((co) => co !== courseCode),
          })),
        classOffers: prev.classOffers.filter((o) => o.courseCode !== courseCode),
        scenarios: prev.scenarios.map((sc) => ({
          ...sc,
          semesters: sc.semesters.map((sem) => ({
            ...sem,
            selectedCourses: sem.selectedCourses.filter((s) => s.courseCode !== courseCode),
          })),
        })),
      }));
      pushToast({ title: `Disciplina ${courseCode} removida`, tone: 'info' });
    },
    [pushToast]
  );

  const addClassOffer = useCallback(
    (offerData: Omit<ClassOffer, 'id'>): ClassOffer => {
      const created: ClassOffer = {
        ...offerData,
        id: uid('offer'),
      };
      setState((prev) => ({
        ...prev,
        classOffers: [...prev.classOffers, created],
      }));
      pushToast({
        title: `${created.name} salva em ${created.courseCode}`,
        tone: 'success',
      });
      return created;
    },
    [pushToast]
  );

  const updateClassOffer = useCallback(
    (offer: ClassOffer) => {
      setState((prev) => ({
        ...prev,
        classOffers: prev.classOffers.map((o) => (o.id === offer.id ? offer : o)),
      }));
      pushToast({ title: `Turma ${offer.name} atualizada`, tone: 'success' });
    },
    [pushToast]
  );

  const deleteClassOffer = useCallback(
    (offerId: string) => {
      setState((prev) => ({
        ...prev,
        classOffers: prev.classOffers.filter((o) => o.id !== offerId),
        scenarios: prev.scenarios.map((sc) => ({
          ...sc,
          semesters: sc.semesters.map((sem) => ({
            ...sem,
            selectedCourses: sem.selectedCourses.map((s) =>
              s.classOfferId === offerId ? { ...s, classOfferId: null } : s
            ),
          })),
        })),
      }));
      pushToast({ title: 'Turma removida', tone: 'info' });
    },
    [pushToast]
  );

  const toggleClassOfferActive = useCallback((offerId: string) => {
    setState((prev) => ({
      ...prev,
      classOffers: prev.classOffers.map((o) =>
        o.id === offerId ? { ...o, active: !o.active } : o
      ),
    }));
  }, []);

  const setActiveScenario = useCallback((scenarioId: string) => {
    setLastPostponeImpact(null);
    setState((prev) => ({ ...prev, activeScenarioId: scenarioId }));
  }, []);

  const createScenario = useCallback(
    (name: string) => {
      const id = uid('scenario');
      setState((prev) => {
        const nextTerm = nextTermCode(prev.settings.currentSemesterLabel);
        const nextPeriod = prev.settings.currentPeriod + 1;
        const created: Scenario = {
          id,
          name: name.trim() || 'Novo Cenário',
          semesters: [
            {
              id: uid('sem'),
              termCode: nextTerm,
              periodNumber: nextPeriod,
              label: `${nextTerm} (${nextPeriod}º Período)`,
              selectedCourses: [],
              blockedSlots: [],
            },
          ],
        };
        return {
          ...prev,
          scenarios: [...prev.scenarios, created],
          activeScenarioId: id,
        };
      });
      setLastPostponeImpact(null);
      pushToast({ title: 'Novo cenário criado', tone: 'success' });
    },
    [pushToast]
  );

  const undoLastAutoBalance = useCallback(() => {
    if (!lastBalanceUndoSnapshot) return;
    const snap = lastBalanceUndoSnapshot;
    setState((prev) => ({
      ...prev,
      scenarios: prev.scenarios.map((sc) => (sc.id === snap.id ? snap : sc)),
      activeScenarioId: snap.id,
    }));
    setLastBalanceUndoSnapshot(null);
    pushToast({ title: 'Balanceamento desfeito', tone: 'info' });
  }, [lastBalanceUndoSnapshot, pushToast]);

  const applyAutoBalance = useCallback(
    (
      options?: Partial<AutoBalanceOptions>,
      mode: 'update_current' | 'new_scenario' = 'update_current',
      scenarioName?: string
    ) => {
      const configPatch: Partial<AutoBalanceConfig> | undefined = options
        ? {
            ...(options.maxCreditsPerSemester !== undefined
              ? { maxCreditsPerSemester: options.maxCreditsPerSemester }
              : {}),
            ...(options.maxCoursesPerSemester !== undefined
              ? { maxCoursesPerSemester: options.maxCoursesPerSemester }
              : {}),
            ...(options.targetDifficultyPerSemester !== undefined
              ? { targetDifficultyPerSemester: options.targetDifficultyPerSemester }
              : {}),
            ...(options.hardCourseThreshold !== undefined
              ? { hardCourseThreshold: options.hardCourseThreshold }
              : {}),
            ...(options.maxHardCoursesPerSemester !== undefined
              ? { maxHardCoursesPerSemester: options.maxHardCoursesPerSemester }
              : {}),
            ...(options.avoidPairs !== undefined ? { avoidPairs: options.avoidPairs } : {}),
            ...(options.prioritizeCriticalPath !== undefined
              ? { prioritizeCriticalPath: options.prioritizeCriticalPath }
              : {}),
            ...(options.lowPriorityNoUnlock !== undefined
              ? { lowPriorityNoUnlock: options.lowPriorityNoUnlock }
              : {}),
            ...(options.respectRecommendedOrder !== undefined
              ? { respectRecommendedOrder: options.respectRecommendedOrder }
              : {}),
            ...(options.respectSchedules !== undefined
              ? { respectSchedules: options.respectSchedules }
              : {}),
            ...(options.respectBlockedSlots !== undefined
              ? { respectBlockedSlots: options.respectBlockedSlots }
              : {}),
            ...(options.dayCondensationBias !== undefined
              ? { dayCondensationBias: options.dayCondensationBias }
              : {}),
            ...(options.workloadCurve !== undefined
              ? { workloadCurve: options.workloadCurve }
              : {}),
            ...(options.targetGraduationTerm !== undefined
              ? { targetGraduationTerm: options.targetGraduationTerm }
              : {}),
            ...(options.maxWeeklyHours !== undefined
              ? { maxWeeklyHours: options.maxWeeklyHours }
              : {}),
            ...(options.allowAcceleratedGraduation !== undefined
              ? { allowAcceleratedGraduation: options.allowAcceleratedGraduation }
              : {}),
          }
        : undefined;

      const nextSettings: AppSettings =
        configPatch && Object.keys(configPatch).length > 0
          ? {
              ...state.settings,
              autoBalanceConfig: {
                ...(state.settings.autoBalanceConfig ?? {}),
                ...configPatch,
              },
            }
          : state.settings;

      const base =
        options?.baseScenario ?? (options?.scopeMode === 'scratch' ? undefined : activeScenario);

      const result = generateBalancedScenario(state.courses, nextSettings, {
        ...(options ?? {}),
        baseScenario: base,
        catalogTotalPeriods: options?.catalogTotalPeriods ?? activeCatalog.totalPeriods,
        classOffers: state.classOffers,
        blockedSlots: nextSettings.blockedSlots ?? [],
        scenarioName:
          scenarioName?.trim() ||
          (mode === 'update_current'
            ? activeScenario.name
            : `Auto-Balanceado (${new Date().toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })})`),
      });

      const snapshotBefore: Scenario = {
        ...activeScenario,
        semesters: activeScenario.semesters.map((s) => ({
          ...s,
          selectedCourses: s.selectedCourses.map((c) => ({ ...c })),
          blockedSlots: s.blockedSlots.map((b) => ({ ...b })),
        })),
      };

      if (mode === 'update_current') {
        const updatedScenario: Scenario = {
          ...result.scenario,
          id: activeScenario.id,
          name: activeScenario.name,
        };
        setLastBalanceUndoSnapshot(snapshotBefore);
        setState((prev) => ({
          ...prev,
          settings: nextSettings,
          scenarios: prev.scenarios.map((sc) =>
            sc.id === activeScenario.id ? updatedScenario : sc
          ),
        }));
      } else {
        setLastBalanceUndoSnapshot(null);
        setState((prev) => ({
          ...prev,
          settings: nextSettings,
          scenarios: [...prev.scenarios, result.scenario],
          activeScenarioId: result.scenario.id,
        }));
      }

      setLastPostponeImpact(null);
      const relaxedNote =
        result.relaxedRules.length > 0
          ? ` (flexibilizou: ${result.relaxedRules[result.relaxedRules.length - 1]})`
          : '';
      const toastId = pushToast(
        {
          title:
            mode === 'update_current'
              ? `Plano atualizado (${result.scenario.semesters.length} semestres)`
              : `Novo cenário gerado (${result.scenario.semesters.length} semestres)`,
          description: `${result.scheduledCount} matérias alocadas com ${result.assignedOffersCount} turma(s) sem choque${relaxedNote}.`,
          tone:
            result.unscheduledCodes.length > 0 && options?.scopeMode !== 'selected_semesters'
              ? 'warning'
              : result.relaxedRules.length > 0
                ? 'warning'
                : 'success',
          actions:
            mode === 'update_current'
              ? [
                  {
                    label: 'Desfazer',
                    variant: 'secondary',
                    onClick: () => {
                      setState((prev) => ({
                        ...prev,
                        scenarios: prev.scenarios.map((sc) =>
                          sc.id === snapshotBefore.id ? snapshotBefore : sc
                        ),
                        activeScenarioId: snapshotBefore.id,
                      }));
                      setLastBalanceUndoSnapshot(null);
                      dismissToast(toastId);
                    },
                  },
                ]
              : undefined,
        },
        8000
      );
    },
    [state.courses, state.classOffers, state.settings, activeCatalog.totalPeriods, activeScenario, pushToast, dismissToast]
  );

  const createAutoBalancedScenario = useCallback(
    (customConfig?: Partial<AutoBalanceConfig>, scenarioName?: string) => {
      applyAutoBalance({ ...(customConfig ?? {}), scopeMode: 'scratch' }, 'new_scenario', scenarioName);
    },
    [applyAutoBalance]
  );

  const duplicateScenario = useCallback(
    (scenarioId: string) => {
      setState((prev) => {
        const source = prev.scenarios.find((s) => s.id === scenarioId);
        if (!source) return prev;
        const newId = uid('scenario');
        const copy: Scenario = {
          id: newId,
          name: `${source.name} (Cópia)`,
          semesters: source.semesters.map((sem) => ({
            ...sem,
            id: uid('sem'),
            selectedCourses: sem.selectedCourses.map((c) => ({ ...c })),
            blockedSlots: sem.blockedSlots.map((b) => ({ ...b, id: uid('blk') })),
          })),
        };
        return {
          ...prev,
          scenarios: [...prev.scenarios, copy],
          activeScenarioId: newId,
        };
      });
      setLastPostponeImpact(null);
      pushToast({ title: 'Cenário duplicado', tone: 'success' });
    },
    [pushToast]
  );

  const renameScenario = useCallback((scenarioId: string, newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      scenarios: prev.scenarios.map((s) => (s.id === scenarioId ? { ...s, name: clean } : s)),
    }));
  }, []);

  const deleteScenario = useCallback(
    (scenarioId: string) => {
      setState((prev) => {
        if (prev.scenarios.length <= 1) return prev;
        const remaining = prev.scenarios.filter((s) => s.id !== scenarioId);
        return {
          ...prev,
          scenarios: remaining,
          activeScenarioId:
            prev.activeScenarioId === scenarioId ? remaining[0].id : prev.activeScenarioId,
        };
      });
      setLastPostponeImpact(null);
      pushToast({ title: 'Cenário excluído', tone: 'info' });
    },
    [pushToast]
  );

  const updateActiveScenario = useCallback(
    (updater: (sc: Scenario) => Scenario) => {
      setState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((sc) =>
          sc.id === prev.activeScenarioId ? updater(sc) : sc
        ),
      }));
    },
    []
  );

  const addSemester = useCallback(() => {
    setState((prev) => {
      const sc =
        prev.scenarios.find((s) => s.id === prev.activeScenarioId) ?? prev.scenarios[0];
      const last = sc.semesters[sc.semesters.length - 1];
      const nextTerm = last
        ? nextTermCode(last.termCode)
        : nextTermCode(prev.settings.currentSemesterLabel);
      const nextPeriod = last ? last.periodNumber + 1 : prev.settings.currentPeriod + 1;
      const newSem = {
        id: uid('sem'),
        termCode: nextTerm,
        periodNumber: nextPeriod,
        label: `${nextTerm} (${nextPeriod}º Período)`,
        selectedCourses: [],
        blockedSlots: [],
      };
      return {
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === sc.id ? { ...s, semesters: [...s.semesters, newSem] } : s
        ),
      };
    });
  }, []);

  const removeSemester = useCallback(
    (semesterId: string) => {
      updateActiveScenario((sc) => {
        if (sc.semesters.length <= 1) return sc;
        return {
          ...sc,
          semesters: sc.semesters.filter((s) => s.id !== semesterId),
        };
      });
    },
    [updateActiveScenario]
  );

  const toggleSemesterLocked = useCallback(
    (semesterId: string) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) =>
          sem.id === semesterId ? { ...sem, locked: !sem.locked } : sem
        ),
      }));
    },
    [updateActiveScenario]
  );

  const toggleCoursePinnedInSemester = useCallback(
    (semesterId: string, courseCode: string) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) =>
          sem.id === semesterId
            ? {
                ...sem,
                selectedCourses: sem.selectedCourses.map((sel) =>
                  sel.courseCode === courseCode ? { ...sel, pinned: !sel.pinned } : sel
                ),
              }
            : sem
        ),
      }));
    },
    [updateActiveScenario]
  );

  const addCourseToSemester = useCallback(
    (semesterId: string, courseCode: string, classOfferId: string | null = null) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) => {
          if (sem.id !== semesterId) return sem;
          if (sem.selectedCourses.some((c) => c.courseCode === courseCode)) return sem;
          return {
            ...sem,
            selectedCourses: [...sem.selectedCourses, { courseCode, classOfferId }],
          };
        }),
      }));
    },
    [updateActiveScenario]
  );

  const removeCourseFromSemester = useCallback(
    (semesterId: string, courseCode: string) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) =>
          sem.id === semesterId
            ? {
                ...sem,
                selectedCourses: sem.selectedCourses.filter((c) => c.courseCode !== courseCode),
              }
            : sem
        ),
      }));
    },
    [updateActiveScenario]
  );

  const moveCourseBetweenSemesters = useCallback(
    (fromSemesterId: string, toSemesterId: string, courseCode: string) => {
      if (fromSemesterId === toSemesterId) return;
      updateActiveScenario((sc) => {
        const fromSem = sc.semesters.find((s) => s.id === fromSemesterId);
        const existing = fromSem?.selectedCourses.find((c) => c.courseCode === courseCode);
        if (!existing) return sc;
        return {
          ...sc,
          semesters: sc.semesters.map((sem) => {
            if (sem.id === fromSemesterId) {
              return {
                ...sem,
                selectedCourses: sem.selectedCourses.filter((c) => c.courseCode !== courseCode),
              };
            }
            if (sem.id === toSemesterId) {
              if (sem.selectedCourses.some((c) => c.courseCode === courseCode)) return sem;
              return {
                ...sem,
                selectedCourses: [...sem.selectedCourses, { ...existing }],
              };
            }
            return sem;
          }),
        };
      });
    },
    [updateActiveScenario]
  );

  const setSemesterCourseOffer = useCallback(
    (semesterId: string, courseCode: string, classOfferId: string | null) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) => {
          if (sem.id !== semesterId) return sem;
          const exists = sem.selectedCourses.some((c) => c.courseCode === courseCode);
          if (!exists) {
            return {
              ...sem,
              selectedCourses: [...sem.selectedCourses, { courseCode, classOfferId }],
            };
          }
          return {
            ...sem,
            selectedCourses: sem.selectedCourses.map((c) =>
              c.courseCode === courseCode ? { ...c, classOfferId } : c
            ),
          };
        }),
      }));
    },
    [updateActiveScenario]
  );

  const applyScheduleToSemester = useCallback(
    (semesterId: string, assignments: { courseCode: string; classOfferId: string }[]) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) => {
          if (sem.id !== semesterId) return sem;
          const assignMap = new Map(assignments.map((a) => [a.courseCode, a.classOfferId]));
          const updatedExisting = sem.selectedCourses.map((c) => ({
            ...c,
            classOfferId: assignMap.has(c.courseCode)
              ? assignMap.get(c.courseCode)!
              : c.classOfferId,
          }));
          for (const a of assignments) {
            if (!updatedExisting.some((c) => c.courseCode === a.courseCode)) {
              updatedExisting.push({ courseCode: a.courseCode, classOfferId: a.classOfferId });
            }
          }
          return { ...sem, selectedCourses: updatedExisting };
        }),
      }));
      pushToast({
        title: 'Grade aplicada ao semestre',
        description: `${assignments.length} turmas atribuídas com sucesso.`,
        tone: 'success',
      });
    },
    [updateActiveScenario, pushToast]
  );

  const updateSemesterBlockedSlots = useCallback(
    (semesterId: string, blockedSlots: BlockedSlot[]) => {
      updateActiveScenario((sc) => ({
        ...sc,
        semesters: sc.semesters.map((sem) =>
          sem.id === semesterId ? { ...sem, blockedSlots } : sem
        ),
      }));
    },
    [updateActiveScenario]
  );

  const postponeCourseAndSimulate = useCallback(
    (fromSemesterIndex: number, courseCode: string) => {
      const snapshot: Scenario = {
        ...activeScenario,
        semesters: activeScenario.semesters.map((s) => ({
          ...s,
          selectedCourses: s.selectedCourses.map((c) => ({ ...c })),
          blockedSlots: s.blockedSlots.map((b) => ({ ...b })),
        })),
      };

      const result = simulatePostponeCourse(
        activeScenario,
        fromSemesterIndex,
        courseCode,
        state.courses,
        state.settings
      );

      setState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((sc) =>
          sc.id === activeScenario.id ? result.nextScenario : sc
        ),
      }));

      setLastPostponeImpact({
        result,
        previousScenarioSnapshot: snapshot,
        courseCode,
      });
    },
    [activeScenario, state.courses, state.settings]
  );

  const undoLastPostpone = useCallback(() => {
    if (!lastPostponeImpact) return;
    const prevSnapshot = lastPostponeImpact.previousScenarioSnapshot;
    setState((prev) => ({
      ...prev,
      scenarios: prev.scenarios.map((sc) =>
        sc.id === prevSnapshot.id ? prevSnapshot : sc
      ),
    }));
    setLastPostponeImpact(null);
    pushToast({ title: 'Simulação desfeita', tone: 'info' });
  }, [lastPostponeImpact, pushToast]);

  const clearPostponeImpact = useCallback(() => {
    setLastPostponeImpact(null);
  }, []);

  // AI Dossier & Batch Import
  const getAiDossierText = useCallback(() => {
    return generateAiDossierMarkdown(state, activeScenario, activeCatalog);
  }, [state, activeScenario, activeCatalog]);

  const exportAiDossierFile = useCallback(() => {
    const md = generateAiDossierMarkdown(state, activeScenario, activeCatalog);
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadFile(`dossie-gradepro-${dateTag}.md`, md, 'text/markdown;charset=utf-8');
    pushToast({
      title: 'Dossiê para IA exportado (.md)',
      description: 'Envie este arquivo ao AGY ou Gemini para gerar uma grade balanceada.',
      tone: 'success',
    });
  }, [state, activeScenario, activeCatalog, pushToast]);

  const copyAiDossierToClipboard = useCallback(async (): Promise<boolean> => {
    const md = generateAiDossierMarkdown(state, activeScenario, activeCatalog);
    try {
      await navigator.clipboard.writeText(md);
      pushToast({
        title: 'Dossiê copiado para a área de transferência',
        description: 'Cole direto no AGY ou Gemini.',
        tone: 'success',
      });
      return true;
    } catch {
      pushToast({
        title: 'Não foi possível copiar automaticamente',
        description: 'Use o botão Baixar .md ou copie o texto manualmente.',
        tone: 'warning',
      });
      return false;
    }
  }, [state, activeScenario, activeCatalog, pushToast]);

  const getDifficultyPromptText = useCallback(() => {
    return generateDifficultyCalibrationPrompt(state, activeCatalog);
  }, [state, activeCatalog]);

  const copyDifficultyPromptToClipboard = useCallback(async (): Promise<boolean> => {
    const prompt = generateDifficultyCalibrationPrompt(state, activeCatalog);
    try {
      await navigator.clipboard.writeText(prompt);
      pushToast({
        title: 'Prompt de dificuldades copiado',
        description: 'Cole no AGY/Gemini (junto com opiniões de veteranos se quiser) e traga o JSON de volta.',
        tone: 'success',
      });
      return true;
    } catch {
      pushToast({
        title: 'Não foi possível copiar automaticamente',
        tone: 'warning',
      });
      return false;
    }
  }, [state, activeCatalog, pushToast]);

  const getBatchImportPromptText = useCallback(() => {
    return generateBatchImportPrompt(state, activeCatalog);
  }, [state, activeCatalog]);

  const copyBatchImportPromptToClipboard = useCallback(async (): Promise<boolean> => {
    const prompt = generateBatchImportPrompt(state, activeCatalog);
    try {
      await navigator.clipboard.writeText(prompt);
      pushToast({
        title: 'Prompt de importação copiado',
        description: 'Cole na IA junto com o PDF, print ou horários e traga o JSON retornado.',
        tone: 'success',
      });
      return true;
    } catch {
      pushToast({
        title: 'Não foi possível copiar automaticamente',
        tone: 'warning',
      });
      return false;
    }
  }, [state, activeCatalog, pushToast]);

  const importDifficulties = useCallback(
    (jsonText: string) => {
      const parsed = parseDifficultiesImport(jsonText, state);
      if (!parsed.ok) {
        pushToast({
          title: 'Falha ao importar dificuldades',
          description: parsed.error,
          tone: 'error',
        });
        return { ok: false, error: parsed.error };
      }

      const coursesUpdated = Object.keys(parsed.courseDifficulties).length;
      const offersUpdated = Object.keys(parsed.offerDifficulties).length;

      setState((prev) => ({
        ...prev,
        courses: prev.courses.map((c) =>
          c.code in parsed.courseDifficulties
            ? { ...c, difficulty: parsed.courseDifficulties[c.code] }
            : c
        ),
        classOffers: prev.classOffers.map((o) =>
          o.id in parsed.offerDifficulties
            ? { ...o, difficultyOverride: parsed.offerDifficulties[o.id] }
            : o
        ),
      }));

      pushToast({
        title: 'Dificuldades atualizadas',
        description: `${coursesUpdated} disciplina(s) e ${offersUpdated} turma(s) calibradas.`,
        tone: 'success',
      });
      return {
        ok: true,
        coursesUpdated,
        offersUpdated,
        warnings: parsed.warnings,
      };
    },
    [state, pushToast]
  );

  const importAiPlan = useCallback(
    (jsonText: string) => {
      const parsed = parseAiPlanImport(jsonText, state);
      if (!parsed.ok) {
        pushToast({ title: 'Falha ao importar plano da IA', description: parsed.error, tone: 'error' });
        return { ok: false, error: parsed.error };
      }
      setState((prev) => ({
        ...prev,
        scenarios: [...prev.scenarios, parsed.scenario],
        activeScenarioId: parsed.scenario.id,
      }));
      setActiveTab('plan');
      setLastPostponeImpact(null);
      pushToast({
        title: `Cenário "${parsed.scenario.name}" importado`,
        description: `${parsed.scenario.semesters.length} semestre(s) prontos no Plano de Semestres.`,
        tone: 'success',
      });
      return { ok: true, warnings: parsed.warnings };
    },
    [state, pushToast]
  );

  const importBatchIntoCurrentCourse = useCallback(
    (jsonText: string) => {
      const parsed = parseBatchCatalogImport(jsonText);
      if (!parsed.ok) {
        pushToast({ title: 'Falha na importação em lote', description: parsed.error, tone: 'error' });
        return { ok: false, error: parsed.error };
      }

      let coursesAdded = 0;
      let offersAdded = 0;

      setState((prev) => {
        const existingByCode = new Map(prev.courses.map((c) => [c.code, c]));
        const nextCourses = [...prev.courses];

        for (const incoming of parsed.data.courses) {
          if (existingByCode.has(incoming.code)) {
            const idx = nextCourses.findIndex((c) => c.code === incoming.code);
            if (idx >= 0) {
              // Update structure while preserving user's existing status
              nextCourses[idx] = {
                ...incoming,
                status: nextCourses[idx].status,
              };
            }
          } else {
            nextCourses.push(incoming);
            existingByCode.set(incoming.code, incoming);
            coursesAdded++;
          }
        }

        const existingOfferIds = new Set(prev.classOffers.map((o) => o.id));
        const nextOffers = [...prev.classOffers];
        for (const off of parsed.data.classOffers) {
          if (existingOfferIds.has(off.id)) {
            const idx = nextOffers.findIndex((o) => o.id === off.id);
            if (idx >= 0) nextOffers[idx] = off;
          } else {
            nextOffers.push(off);
            existingOfferIds.add(off.id);
            offersAdded++;
          }
        }

        return {
          ...prev,
          courses: nextCourses,
          classOffers: nextOffers,
        };
      });

      pushToast({
        title: 'Importação em lote concluída',
        description: `${parsed.data.courses.length} disciplina(s) e ${parsed.data.classOffers.length} turma(s) processadas.`,
        tone: 'success',
      });
      return {
        ok: true,
        coursesAdded,
        offersAdded,
        warnings: parsed.data.warnings,
      };
    },
    [pushToast]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const exportBackup = useCallback(() => {
    const payload = createBackupPayload(state);
    const json = JSON.stringify(payload, null, 2);
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadFile(`gradepro-perfil-${dateTag}.json`, json, 'application/json');
    pushToast({
      title: 'Perfil e dados exportados (.json)',
      description: 'Inclui seu progresso, pesos em estrelas, turmas personalizadas e cenários.',
      tone: 'success',
    });
  }, [state, pushToast]);

  const importBackup = useCallback(
    async (jsonText: string): Promise<boolean> => {
      try {
        // Backup de um curso oficial ainda nao baixado: baixa a grade antes de restaurar
        const idMatch = jsonText.match(/"catalogId"\s*:\s*"([^"]+)"/);
        if (idMatch && !(await loadCatalogOnDemand(idMatch[1]))) return false;
        const parsed = JSON.parse(jsonText);
        const restored = parseBackupPayload(parsed);
        if (!restored) {
          pushToast({
            title: 'Arquivo inválido',
            description: 'O JSON selecionado não corresponde ao formato do GradePro.',
            tone: 'error',
          });
          return false;
        }
        setState(restored);
        setLastPostponeImpact(null);
        pushToast({ title: 'Perfil restaurado com sucesso', tone: 'success' });
        return true;
      } catch {
        pushToast({
          title: 'Erro ao ler JSON',
          description: 'Verifique se o arquivo não está corrompido.',
          tone: 'error',
        });
        return false;
      }
    },
    [pushToast, loadCatalogOnDemand]
  );

  const refreshCatalogKeepingUser = useCallback(() => {
    setState((prev) => clearCatalogOverridesKeepingUser(prev));
    pushToast({
      title: 'Catálogo padrão sincronizado',
      description: 'Progresso, estrelas e cenários do usuário foram preservados.',
      tone: 'success',
    });
  }, [pushToast]);

  const resetProgressOnly = useCallback(() => {
    setState((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => ({ ...c, status: 'pendente' })),
    }));
    pushToast({
      title: 'Progresso zerado',
      description: 'Todas as disciplinas voltaram para Pendente. Estrelas e cenários mantidos.',
      tone: 'info',
    });
  }, [pushToast]);

  const resetToDefault = useCallback(
    (startBlank = false) => {
      const catId = state.catalogId ?? DEFAULT_CATALOG_ID;
      setState(createDefaultStateForCatalog(catId, startBlank));
      setLastPostponeImpact(null);
      pushToast({
        title: startBlank ? 'Grade zerada para início limpo' : 'Grade restaurada para o padrão',
        tone: 'info',
      });
    },
    [state.catalogId, pushToast]
  );

  const openContactModal = useCallback((mode: ContactModalMode = 'suggestion') => {
    setContactModalMode(mode);
  }, []);

  const closeContactModal = useCallback(() => {
    setContactModalMode(null);
  }, []);

  const value: AppStateContextValue = {
    state,
    catalogs,
    loadingCatalogId,
    activeCatalog,
    activeScenario,
    activeTab,
    setActiveTab,
    planSubView,
    setPlanSubView,
    showOnboarding,
    openOnboarding,
    skipOnboarding,
    applyOnboardingSetup,
    activeTutorialContext,
    openTutorial,
    closeTutorial,
    sidebarOpen,
    setSidebarOpen,
    toggleSidebar,
    catalogModalOpen,
    catalogModalInitialCreate,
    setCatalogModalOpen,
    openCatalogModal,
    aiHubTab,
    openAiHub,
    closeAiHub,
    contactModalMode,
    openContactModal,
    closeContactModal,
    focusedCourseForClasses,
    setFocusedCourseForClasses,
    focusedSemesterForBuilder,
    setFocusedSemesterForBuilder,
    jumpToCourseClasses,
    jumpToSemesterBuilder,
    switchCatalog,
    createCourseCatalog,
    removeCustomCatalog,
    toasts,
    pushToast,
    dismissToast,
    cycleCourseStatus,
    setCourseStatus,
    setCourseDifficulty,
    toggleElectiveInStudentPlan,
    updateCourseDependencies,
    addCourse,
    addUniversityCourse,
    updateCourse,
    deleteCourse,
    addClassOffer,
    updateClassOffer,
    deleteClassOffer,
    toggleClassOfferActive,
    setActiveScenario,
    createScenario,
    duplicateScenario,
    renameScenario,
    deleteScenario,
    createAutoBalancedScenario,
    applyAutoBalance,
    canUndoAutoBalance: lastBalanceUndoSnapshot !== null,
    undoLastAutoBalance,
    addSemester,
    removeSemester,
    toggleSemesterLocked,
    toggleCoursePinnedInSemester,
    addCourseToSemester,
    removeCourseFromSemester,
    moveCourseBetweenSemesters,
    setSemesterCourseOffer,
    applyScheduleToSemester,
    updateSemesterBlockedSlots,
    lastPostponeImpact,
    clearPostponeImpact,
    postponeCourseAndSimulate,
    undoLastPostpone,
    getAiDossierText,
    exportAiDossierFile,
    copyAiDossierToClipboard,
    getDifficultyPromptText,
    copyDifficultyPromptToClipboard,
    getBatchImportPromptText,
    copyBatchImportPromptToClipboard,
    importAiPlan,
    importDifficulties,
    importBatchIntoCurrentCourse,
    updateSettings,
    exportBackup,
    importBackup,
    refreshCatalogKeepingUser,
    resetProgressOnly,
    resetToDefault,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}
