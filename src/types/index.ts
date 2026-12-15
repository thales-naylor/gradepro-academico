export type CourseCategory = 'obrigatoria' | 'restrita' | 'condicionada' | 'livre';

export type CourseStatus = 'pendente' | 'cursando' | 'concluida';

/**
 * Difficulty weight from 0.5 to 5.0 in 0.5 increments.
 */
export type DifficultyLevel = number;

export interface CourseCredits {
  total: number;
  theory: number;
  practice: number;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  recommendedPeriod: number;
  credits: CourseCredits;
  category: CourseCategory;
  prerequisites: string[];
  corequisites: string[];
  /** Equivalent discipline codes accepted by this course (1-to-1 OR pool for class offers) */
  equivalentCodes?: string[];
  minCreditsRequired?: number;
  status: CourseStatus;
  difficulty: DifficultyLevel;
  /** True for generic placeholder slots in the flowchart (e.g. "Escolha Restrita I") */
  isElectiveSlot?: boolean;
  /** True when the student explicitly picked this optional/elective course for their plan */
  inStudentPlan?: boolean;
}

export type DayOfWeek = 'SEG' | 'TER' | 'QUA' | 'QUI' | 'SEX' | 'SAB';

export type SlotType = 'Teórica' | 'Prática' | 'Lab';

export interface TimeSlot {
  id: string;
  day: DayOfWeek;
  startMinutes: number;
  endMinutes: number;
  type?: SlotType;
}

export interface ClassOffer {
  id: string;
  courseCode: string;
  /** When inherited via equivalentCodes, stores the original offered discipline code (e.g. "MAC125") */
  sourceCourseCode?: string;
  name: string;
  professor?: string;
  notes?: string;
  /**
   * Optional difficulty override specific to this class/professor (0.5 to 5.0).
   * When omitted or null, inherits the parent Course's general difficulty.
   */
  difficultyOverride?: DifficultyLevel | null;
  slots: TimeSlot[];
  active: boolean;
}

export interface BlockedSlot {
  id: string;
  day: DayOfWeek;
  startMinutes: number;
  endMinutes: number;
  /** Optional description; empty string means prohibited time without a specific reason */
  label: string;
  /**
   * Optional list of term codes (e.g. ["2026.2", "2027.1"]) where this block applies.
   * When omitted or empty, applies to ALL semesters.
   */
  termCodes?: string[];
}

export interface SelectedSemesterCourse {
  courseCode: string;
  classOfferId?: string | null;
  /** When true, the partial auto-balancer keeps this course anchored in this semester */
  pinned?: boolean;
}

export interface PlannedSemester {
  id: string;
  label: string;
  termCode: string;
  periodNumber: number;
  selectedCourses: SelectedSemesterCourse[];
  blockedSlots: BlockedSlot[];
  /** When true, the partial auto-balancer keeps this entire semester untouched */
  locked?: boolean;
}

export interface Scenario {
  id: string;
  name: string;
  semesters: PlannedSemester[];
}

export type RecommendedOrderWeight = 'low' | 'medium' | 'high';

export type DayCondensationBias = 'none' | 'moderate' | 'strong';

export type WorkloadCurve = 'balanced' | 'front_loaded' | 'strong_front_loaded';

export interface AutoBalanceConfig {
  maxCreditsPerSemester: number;
  maxCoursesPerSemester: number;
  /** null => auto-computed evenly across remaining semesters */
  targetDifficultyPerSemester: number | null;
  /** Threshold from which a course counts as "very hard" (e.g. 4.0★) */
  hardCourseThreshold: number;
  /** Max number of hard courses (>= hardCourseThreshold) allowed in the same semester; null => unlimited */
  maxHardCoursesPerSemester: number | null;
  /** Explicit pairs of course codes that should NOT be taken in the same semester */
  avoidPairs: [string, string][];
  /** Prioritize critical path / longest prerequisite chains first */
  prioritizeCriticalPath: boolean;
  /** Lower priority for courses that unlock 0 other courses ("não prendem nada") */
  lowPriorityNoUnlock: boolean;
  /** How strongly to follow recommended curriculum period order */
  respectRecommendedOrder: RecommendedOrderWeight;
  /** Check active classOffers for 0 schedule conflicts and auto-assign valid offers */
  respectSchedules: boolean;
  /** Exclude classOffers that collide with global/per-term blocked slots */
  respectBlockedSlots: boolean;
  /** Bias toward grouping courses/offers into fewer days of the week */
  dayCondensationBias: DayCondensationBias;
  /** Distribution shape over time: uniform vs heavier early & lighter later for internships */
  workloadCurve: WorkloadCurve;
  /** Target graduation ceiling: 'recommended' (default), 'minimum' (intensive), a specific termCode (e.g. "2029.1"), or null (only jubilamento ceiling) */
  targetGraduationTerm: string | null;
  /** Physical weekly class-hours cap (e.g. 40h = four 2h blocks/day); null or 0 means unlimited */
  maxWeeklyHours?: number | null;
  /** Unlocks accelerated deadlines shorter than recommended (only allowed when sufficient class offers exist) */
  allowAcceleratedGraduation?: boolean;
}

export type ThemePalette = 'moderno' | 'academico' | 'pastel' | 'botanico';

export interface AppSettings {
  currentPeriod: number;
  currentSemesterLabel: string;
  /** Soft visual alert threshold for high credit load (e.g. 26 cr) */
  maxCreditsWarning: number;
  /** Hard institutional credit ceiling per semester (e.g. UFRJ = 32 cr) */
  maxCreditsLimit?: number;
  /** Maximum total periods before jubilamento (defaults automatically to 2 * course totalPeriods) */
  maxCoursePeriods?: number;
  theme: 'dark' | 'light';
  /** Visual color palette (each supports both light and dark modes) */
  themePalette?: ThemePalette;
  showSaturday: boolean;
  /** Whether the retractable left sidebar starts open by default (default: false) */
  sidebarDefaultOpen?: boolean;
  /** Whether the first-time onboarding wizard has been completed or skipped */
  onboardingCompleted?: boolean;
  /** Which contextual page tutorials the user has already viewed/dismissed */
  seenTutorials?: {
    flowchart?: boolean;
    plan?: boolean;
    schedule?: boolean;
  };
  /** Legacy flag kept for backwards compatibility */
  tutorialSeen?: boolean;
  /** Optional target number of elective courses required when a curriculum has no generic elective slots */
  requiredElectivesCount?: number;
  /** Which inline tutorial guides the user has dismissed */
  dismissedGuides?: {
    flowchart?: boolean;
    planner?: boolean;
  };
  /** Global & multi-period prohibited time blocks (independent of individual scenarios) */
  blockedSlots?: BlockedSlot[];
  autoBalanceConfig?: Partial<AutoBalanceConfig>;
}

export interface CourseCatalog {
  id: string;
  name: string;
  shortName: string;
  institution: string;
  totalPeriods: number;
  description?: string;
  isBuiltIn?: boolean;
  /** Curso oficial ainda nao baixado: so metadados (a grade completa e carregada ao escolher o curso). */
  isStub?: boolean;
  totalCredits?: number;
  courses: Course[];
  classOffers: ClassOffer[];
  defaultSettings?: Partial<AppSettings>;
}

export interface AppState {
  version: number;
  catalogId?: string;
  offersSeedVersion?: number;
  courses: Course[];
  classOffers: ClassOffer[];
  scenarios: Scenario[];
  activeScenarioId: string;
  settings: AppSettings;
}

export interface UserProfileData {
  schemaVersion: number;
  catalogId?: string;
  updatedAt: string;
  courseStatuses: Record<string, CourseStatus>;
  courseDifficulties: Record<string, DifficultyLevel>;
  courseOverrides: Record<string, Course>;
  customCourses: Course[];
  deletedCourseCodes: string[];
  classOfferOverrides: Record<string, ClassOffer>;
  customClassOffers: ClassOffer[];
  deletedOfferIds: string[];
  scenarios: Scenario[];
  activeScenarioId: string;
  settings: AppSettings;
}

export interface UserProfileBackupFile {
  format: 'gradepro-user-profile';
  schemaVersion: number;
  exportedAt: string;
  profile: UserProfileData;
}

export type ActiveTab = 'flowchart' | 'plan' | 'classes';
