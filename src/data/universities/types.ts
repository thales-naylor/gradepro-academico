import type {
  CourseCatalog,
  CourseCategory,
  CourseStatus,
  DifficultyLevel,
  TimeSlot,
} from '../../types';

export interface UniversityCourseIndexEntry {
  id: string;
  name: string;
  shortName?: string;
  sigaOid?: string;
  totalPeriods: number;
  totalCredits?: number;
  curriculumFile?: string;
}

export interface UniversityMetadata {
  id: string;
  name: string;
  shortName: string;
  currentTerm: string;
  currentTermLabel?: string;
  maxCreditsPerTerm?: number | null;
  defaultCreditsWarning?: number;
  availableTerms?: string[];
  courses: UniversityCourseIndexEntry[];
}

export interface UniversitySubject {
  code: string;
  name: string;
  credits: [number, number, number] | { total: number; theory: number; practice: number };
  defaultDifficulty?: DifficultyLevel;
  isElectiveSlot?: boolean;
}

export type UniversitySubjectsMap = Record<string, UniversitySubject>;

export interface UniversityOfferRecord {
  id: string;
  /** Optional previous seed ID (e.g. "mural-eel410-el1") for lossless profile migration */
  legacyId?: string;
  courseCode: string;
  name: string;
  professor?: string | null;
  notes?: string | null;
  difficultyOverride?: DifficultyLevel | null;
  /** Human/AI-readable schedule string parsed via parseQuickSlots */
  schedule?: string;
  /** Optional pre-structured slots (used if schedule is omitted) */
  slots?: TimeSlot[];
  active?: boolean;
}

export interface CurriculumCourseRef {
  courseCode: string;
  recommendedPeriod: number;
  category: CourseCategory;
  prerequisites: string[];
  corequisites: string[];
  /** Equivalent discipline codes (1-to-1) accepted by this specific curriculum */
  equivalentCodes?: string[];
  minCreditsRequired?: number;
  isElectiveSlot?: boolean;
  /** Optional course-specific overrides over subjects.json */
  creditsOverride?: [number, number, number];
  /** Nome especifico deste curso (ex.: slots de optativa com grupo proprio) */
  nameOverride?: string;
  defaultDifficultyOverride?: DifficultyLevel;
}

export interface CurriculumDefinition {
  id: string;
  /** Optional previous catalog ID (e.g. "ufrj-eng-eletronica") for backwards compatibility */
  legacyCatalogId?: string;
  sigaOid?: string;
  name: string;
  shortName?: string;
  totalPeriods: number;
  totalCredits?: number;
  maxCreditsPerTerm?: number | null;
  defaultCurrentPeriod?: number;
  description?: string;
  curriculum: CurriculumCourseRef[];
}

export interface ResolveCurriculumOptions {
  startBlank?: boolean;
  /** Optional custom status initializer per recommended period */
  statusResolver?: (ref: CurriculumCourseRef) => CourseStatus;
}

export interface ResolvedCurriculum extends CourseCatalog {
  universityId: string;
  term: string;
  sigaOid?: string;
  totalCredits: number;
  legacyCatalogId?: string;
  /** Maps any legacy offer ID (e.g. mural-*) to the canonical offer ID for this term */
  legacyOfferIdMap: Record<string, string>;
}
