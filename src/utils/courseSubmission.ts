import type { ClassOffer, Course, CourseCatalog, TimeSlot } from '../types';
import { getCatalogElectives } from './electives';
import { formatMinutes } from './semesterUtils';

export const GITHUB_REPO_OWNER = 'thales-naylor';
export const GITHUB_REPO_NAME = 'gradepro-academico';
export const GITHUB_NEW_ISSUE_BASE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/issues/new`;

/** Conservative encoded URL length limit so GitHub never rejects the pre-filled link */
const MAX_ISSUE_URL_LENGTH = 6500;

export interface CourseSubmissionPayload {
  name: string;
  institution: string;
  totalPeriods: number;
  term?: string;
  maxCreditsPerTerm?: number;
  courses: Array<{
    code: string;
    name: string;
    recommendedPeriod: number;
    credits: { total: number; theory: number; practice: number };
    category: Course['category'];
    prerequisites: string[];
    corequisites: string[];
    minCreditsRequired?: number;
    difficulty: number;
    isElectiveSlot?: boolean;
  }>;
  classOffers: Array<{
    courseCode: string;
    name: string;
    professor?: string;
    difficultyOverride?: number;
    schedule: string;
    notes?: string;
  }>;
}

export interface CourseSubmissionPackage {
  payload: CourseSubmissionPayload;
  /** Pretty-printed JSON for .json file download */
  jsonText: string;
  /** Compact minified JSON for pasting into GitHub Issues without hitting the 65k char limit */
  clipboardJsonText: string;
  fileName: string;
  issueUrl: string;
  jsonEmbeddedInUrl: boolean;
  stats: {
    mandatoryCount: number;
    electiveCatalogCount: number;
    offersCount: number;
  };
}

function formatMinutesCompact(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (m === 0) return String(h).padStart(2, '0');
  return formatMinutes(totalMinutes);
}

export function formatOfferSlotsToSchedule(slots: TimeSlot[]): string {
  return slots
    .map((s) => {
      const suffix = s.type && s.type !== 'Teórica' ? ` (${s.type})` : '';
      return `${s.day} ${formatMinutesCompact(s.startMinutes)}-${formatMinutesCompact(s.endMinutes)}${suffix}`;
    })
    .join(', ');
}

function slugifyFilePart(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'curso'
  );
}

/**
 * Serializes a CourseCatalog (optionally using live edited courses/offers from AppState)
 * into a clean, canonical submission package ready for GitHub Issue or CLI registration.
 */
export function buildCourseSubmissionPackage(options: {
  catalog: CourseCatalog;
  courses?: Course[];
  classOffers?: ClassOffer[];
  termLabel?: string;
  maxCreditsLimit?: number;
  isUpdate?: boolean;
}): CourseSubmissionPackage {
  const { catalog, termLabel, maxCreditsLimit, isUpdate } = options;
  const sourceCourses = options.courses ?? catalog.courses;
  const sourceOffers = (options.classOffers ?? catalog.classOffers).filter(
    (o) => o.active !== false && o.slots.length > 0
  );

  const normalizedCourses: CourseSubmissionPayload['courses'] = sourceCourses.map((c) => ({
    code: c.code.trim().toUpperCase(),
    name: c.name.trim(),
    recommendedPeriod: c.recommendedPeriod,
    credits: {
      total: c.credits.total,
      theory: c.credits.theory,
      practice: c.credits.practice,
    },
    category: c.category,
    prerequisites: [...c.prerequisites],
    corequisites: [...c.corequisites],
    ...(c.minCreditsRequired ? { minCreditsRequired: c.minCreditsRequired } : {}),
    difficulty: c.difficulty ?? 3,
    ...(c.isElectiveSlot ? { isElectiveSlot: true } : {}),
  }));

  const normalizedOffers: CourseSubmissionPayload['classOffers'] = sourceOffers
    .map((o) => {
      const schedule = formatOfferSlotsToSchedule(o.slots);
      if (!schedule) return null;
      const entry: CourseSubmissionPayload['classOffers'][number] = {
        courseCode: o.courseCode.trim().toUpperCase(),
        name: o.name.trim(),
        schedule,
      };
      if (o.professor?.trim()) entry.professor = o.professor.trim();
      if (typeof o.difficultyOverride === 'number') {
        entry.difficultyOverride = o.difficultyOverride;
      }
      if (o.notes?.trim()) entry.notes = o.notes.trim();
      return entry;
    })
    .filter((o): o is NonNullable<typeof o> => o !== null);

  const termCode = termLabel ? termLabel.trim().replace('.', '-') : undefined;
  const payload: CourseSubmissionPayload = {
    name: catalog.name.trim(),
    institution: catalog.institution.trim(),
    totalPeriods: catalog.totalPeriods,
    ...(termCode ? { term: termCode } : {}),
    ...(maxCreditsLimit ? { maxCreditsPerTerm: maxCreditsLimit } : {}),
    courses: normalizedCourses,
    classOffers: normalizedOffers,
  };

  const jsonText = JSON.stringify(payload, null, 2);
  const compactJson = JSON.stringify(payload);
  const fileName = `gradepro-${slugifyFilePart(catalog.institution)}-${slugifyFilePart(catalog.name)}.json`;

  const electiveCatalogCount = getCatalogElectives(sourceCourses).length;
  const mandatoryCount = sourceCourses.length - electiveCatalogCount;

  const prefix = isUpdate || catalog.isBuiltIn ? '[Atualizar Curso]' : '[Novo Curso]';
  const title = `${prefix} ${payload.name} (${payload.institution})`;

  const headerLines = [
    `### Solicitação de ${isUpdate || catalog.isBuiltIn ? 'Atualização de Curso' : 'Novo Curso'} no Catálogo Oficial`,
    '',
    `- **Curso:** ${payload.name}`,
    `- **Instituição:** ${payload.institution}`,
    `- **Duração:** ${payload.totalPeriods} períodos`,
    `- **Resumo:** ${mandatoryCount} obrigatória(s), ${electiveCatalogCount} optativa(s) no catálogo, ${normalizedOffers.length} turma(s)`,
    '',
  ];

  // Try embedding compact JSON directly inside the Issue URL when it fits safely
  const bodyWithEmbeddedJson = [
    ...headerLines,
    '```json',
    compactJson,
    '```',
  ].join('\n');

  const candidateParams = new URLSearchParams({
    title,
    labels: 'course-submission',
    body: bodyWithEmbeddedJson,
  });
  const candidateUrl = `${GITHUB_NEW_ISSUE_BASE_URL}?${candidateParams.toString()}`;

  if (candidateUrl.length <= MAX_ISSUE_URL_LENGTH) {
    return {
      payload,
      jsonText,
      clipboardJsonText: compactJson,
      fileName,
      issueUrl: candidateUrl,
      jsonEmbeddedInUrl: true,
      stats: {
        mandatoryCount,
        electiveCatalogCount,
        offersCount: normalizedOffers.length,
      },
    };
  }

  // Large course (e.g. 100+ courses): keep URL short and instruct paste / drag-and-drop
  const bodyPlaceholder = [
    ...headerLines,
    '> 📋 **O JSON compacto já foi copiado para a sua área de transferência.**',
    '> Cole abaixo com **Ctrl+V** (ou arraste o arquivo `.json` baixado para esta caixa):',
    '',
    '```json',
    'COLE O JSON COPIADO AQUI',
    '```',
  ].join('\n');

  const fallbackParams = new URLSearchParams({
    title,
    labels: 'course-submission',
    body: bodyPlaceholder,
  });

  return {
    payload,
    jsonText,
    clipboardJsonText: compactJson,
    fileName,
    issueUrl: `${GITHUB_NEW_ISSUE_BASE_URL}?${fallbackParams.toString()}`,
    jsonEmbeddedInUrl: false,
    stats: {
      mandatoryCount,
      electiveCatalogCount,
      offersCount: normalizedOffers.length,
    },
  };
}
